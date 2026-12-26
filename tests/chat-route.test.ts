import { simulateReadableStream } from 'ai';
import { MockLanguageModelV3 } from 'ai/test';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Only the network edges are faked: the Neon client and the Gemini model.
// The route, the cache helpers in lib/db.ts and the AI SDK all run for real.
const fake = vi.hoisted(() => ({
  cache: new Map<string, { answer: string; sources_used: string[]; hit_count: number }>(),
  sections: [] as Record<string, unknown>[],
  // Set this to return different sections for different searches.
  search: undefined as undefined | ((words: string[]) => Record<string, unknown>[]),
  retrievals: [] as unknown[][],
  model: undefined as unknown,
}));

vi.mock('@neondatabase/serverless', () => ({
  neonConfig: {},
  neon: () => async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const query = strings.join('?');
    if (query.includes('INSERT INTO query_cache')) {
      const [hash, , answer, sources] = values as [string, string, string, string[]];
      fake.cache.set(hash, { answer, sources_used: sources, hit_count: 0 });
      return [];
    }
    if (query.includes('touch_cache_hit')) return [];
    if (/FROM\s+query_cache/.test(query)) {
      const row = fake.cache.get(values[0] as string);
      return row ? [row] : [];
    }
    if (/FROM\s+content_sections/.test(query)) {
      fake.retrievals.push(values);
      const words = values.find(Array.isArray) as string[];
      return fake.search ? fake.search(words) : fake.sections;
    }
    throw new Error(`Unexpected query: ${query}`);
  },
}));

vi.mock('@ai-sdk/google', () => ({ google: () => fake.model }));

import { POST } from '@/app/api/chat/route';

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/** Makes the fake Gemini give these answers, one per call. */
function geminiAnswers(...answers: string[]) {
  const model = new MockLanguageModelV3({
    doStream: async () => {
      const text = answers.shift();
      if (text === undefined) throw new Error('Gemini was called more often than expected');
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: 'text-start' as const, id: '1' },
            { type: 'text-delta' as const, id: '1', delta: text },
            { type: 'text-end' as const, id: '1' },
            { type: 'finish' as const, finishReason: { unified: 'stop' as const, raw: 'stop' }, usage },
          ],
        }),
      };
    },
  });
  fake.model = model;
  return model;
}

/** Sends a conversation, alternating user and assistant and ending with the user. */
async function chat(...turns: string[]) {
  const messages = turns.map((text, i) => ({
    id: String(i),
    role: i % 2 === 0 ? 'user' : 'assistant',
    parts: [{ type: 'text', text }],
  }));
  const res = await POST(
    new Request('http://test/api/chat', { method: 'POST', body: JSON.stringify({ messages }) })
  );
  // Reading the whole body lets the route finish saving to the cache.
  return { status: res.status, cache: res.headers.get('X-Cache'), body: await res.text() };
}

beforeEach(() => {
  fake.cache.clear();
  fake.retrievals.length = 0;
  fake.search = undefined;
  fake.sections = [
    {
      id: '1',
      source_slug: 'xml',
      section_key: 'experience.acme',
      title: 'Engineer at Acme',
      content: 'Built Angular apps.',
      keywords: ['acme', 'angular'],
    },
  ];
});

describe('input checks', () => {
  it.each([
    ['an empty message', '   '],
    ['a blocked topic', 'What is the admin password?'],
  ])('rejects %s without calling Gemini', async (_name, text) => {
    const model = geminiAnswers();
    expect((await chat(text)).status).toBe(400);
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it('rejects a request with no messages', async () => {
    expect((await chat()).status).toBe(400);
  });
});

describe('answering', () => {
  it('gives Gemini the retrieved resume sections and streams its answer', async () => {
    const model = geminiAnswers('Angular apps.');
    const res = await chat('What was built at Acme?');

    expect(res).toMatchObject({ status: 200, cache: 'MISS' });
    expect(res.body).toContain('Angular apps.');
    expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain('Built Angular apps.');
  });

  it('returns 400 without calling Gemini when nothing relevant is found', async () => {
    fake.sections = [];
    const model = geminiAnswers();
    expect((await chat('Favourite pizza topping?')).status).toBe(400);
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it('sends earlier messages to Gemini', async () => {
    const model = geminiAnswers('Yes.');
    await chat('What was built at Acme?', 'Angular apps.', 'Was testing involved?');
    expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain('What was built at Acme?');
  });
});

it('searches for short names such as EY and Go', async () => {
  geminiAnswers('Yes.');
  await chat('Was Go used at EY?');
  expect(fake.retrievals[0]).toContainEqual(['go', 'used', 'ey']);
});

describe('cache', () => {
  it('answers a repeated question from the cache, ignoring case and punctuation', async () => {
    const model = geminiAnswers('Angular apps.');
    await chat('What was built at Acme?');
    const repeat = await chat('what was built at acme');

    expect(repeat).toMatchObject({ status: 200, cache: 'HIT' });
    expect(repeat.body).toContain('Angular apps.');
    expect(model.doStreamCalls).toHaveLength(1);
  });

  it('does not cache a failed answer', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    geminiAnswers(); // throws when called
    await chat('What was built at Acme?');
    expect(fake.cache.size).toBe(0);
    log.mockRestore();
  });

  it('does not reuse an answer from a different conversation', async () => {
    geminiAnswers('More about Acme.', 'More about Globex.');
    await chat('What was built at Acme?', 'Angular apps.', 'Tell me more');
    const other = await chat('What was built at Globex?', 'Reports.', 'Tell me more');
    expect(other.body).toContain('More about Globex.');
  });

  it('does not save a follow-up answer for someone starting a new chat', async () => {
    geminiAnswers('More about Acme.', 'More about what?');
    await chat('What was built at Acme?', 'Angular apps.', 'Tell me more');
    const newChat = await chat('Tell me more');
    expect(newChat).toMatchObject({ cache: 'MISS' });
    expect(newChat.body).toContain('More about what?');
  });

  it('does not answer a follow-up from a cached first question', async () => {
    geminiAnswers('More about what?', 'More about Acme.');
    await chat('Tell me more');
    const followUp = await chat('What was built at Acme?', 'Angular apps.', 'Tell me more');
    expect(followUp.body).toContain('More about Acme.');
  });
});

describe('follow-up questions', () => {
  const section = (id: string, content: string) => ({
    id, content, source_slug: 'xml', section_key: id, title: id, keywords: [],
  });
  const acme = section('acme', 'Built Angular apps.');
  const degree = section('degree', 'Studied computer science.');

  beforeEach(() => {
    fake.search = words => [
      ...(words.includes('acme') ? [acme] : []),
      ...(words.includes('degree') ? [degree] : []),
    ];
  });

  it.each([
    ['the previous question', ['What was built at Acme?', 'Apps.', 'What technology was used there?']],
    ['an earlier question', ['What was built at Acme?', 'Apps.', 'Which tools?', 'Several.', 'Tell me more']],
  ])('finds the topic from %s', async (_name, turns) => {
    const model = geminiAnswers('Angular.');
    expect((await chat(...turns)).status).toBe(200);
    expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain('Built Angular apps.');
  });

  it('puts the new topic first when the subject changes', async () => {
    const model = geminiAnswers('Computer science.');
    await chat('What was built at Acme?', 'Apps.', 'What degree?');
    const prompt = JSON.stringify(model.doStreamCalls[0].prompt);
    expect(prompt).toContain('Studied computer science.');
    expect(prompt.indexOf('Studied computer science.')).toBeLessThan(prompt.indexOf('Built Angular apps.'));
  });

  it('includes a section only once when both searches find it', async () => {
    const model = geminiAnswers('Angular.');
    await chat('What was built at Acme?', 'Apps.', 'Was Acme fun?');
    expect(JSON.stringify(model.doStreamCalls[0].prompt).split('Built Angular apps.')).toHaveLength(2);
  });

  it('does not search assistant replies', async () => {
    geminiAnswers();
    expect((await chat('Hello there', 'Ask me about Acme.', 'Tell me more')).status).toBe(400);
  });
});
