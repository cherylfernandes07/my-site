import { describe, expect, it } from 'vitest';
import { toSearchWords } from '@/lib/keywords';

describe('toSearchWords', () => {
  it.each([
    ['What did she do at EY?', 'ey'],
    ['Does she know Go?', 'go'],
    ['Any AI or AWS work?', 'ai'],
    ['Any AI or AWS work?', 'aws'],
  ])('keeps the short name in "%s"', (question, name) => {
    expect(toSearchWords(question)).toContain(name);
  });

  it('drops common short words', () => {
    expect(toSearchWords('Did she do it at the VitalConnect office?')).toEqual(['vitalconnect', 'office']);
  });

  it('lowercases, strips punctuation and removes duplicates', () => {
    expect(toSearchWords('Next.js, next.js & React!')).toEqual(['nextjs', 'react']);
  });
});
