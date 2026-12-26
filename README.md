# Resume Assistant

A modern Next.js website featuring an XSLT-rendered resume with an integrated AI chat assistant powered by Google Gemini Flash.

## Overview

This project combines a beautifully rendered resume (transformed from XML via XSLT) with an intelligent chat interface. Users can ask questions about the resume, and the assistant finds the most relevant resume sections in Postgres and has Gemini answer from those sections only.

**Key Features:**
- ✨ Resume rendered from XML using XSLT for clean, semantic markup
- 💬 AI-powered chat with suggested starter questions
- 🎯 RAG (Retrieval-Augmented Generation) using Postgres full-text and keyword search
- 📱 Responsive side-by-side layout (70% resume, 30% fixed chat panel)
- 🔎 Instant resume search in the browser (Fuse.js) before any AI call
- 🗄️ Shared answer cache for repeated questions
- ⚡ Real-time streaming responses with loading indicators
- 📝 Markdown rendering for rich chat formatting
- 🔄 Auto-scrolling chat with smooth UX

## Tech Stack

- **Framework:** Next.js 16 (App Router) with React 19
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **LLM:** Google Gemini Flash via AI SDK v6
- **Database:** Neon Postgres (resume sections, search and answer cache)
- **Browser search:** Fuse.js
- **Testing:** Vitest
- **XML Processing:** xslt-processor (pure JavaScript XSLT)
- **Chat UI:** React Markdown for formatted responses

## Getting Started

### Prerequisites

Use Node.js 22.12 or later:

```bash
nvm use 22
```

### Installation

```bash
npm install
```

### Environment Setup

Create a `.env.development.local` file in the project root. Both `npm run dev` and `npm run seed` read it:

```bash
# Google Generative AI API
GOOGLE_GENERATIVE_AI_API_KEY=your_google_api_key_here

# Neon Postgres (resume sections and answer cache)
DATABASE_URL=postgresql://user:password@host/database

# Optional cache TTL in days (defaults to 7)
CHAT_CACHE_TTL_DAYS=7
```

### Development

Before the first run, create the tables in the Neon SQL Editor (or your preferred Postgres client):

```sql
-- Where content comes from
CREATE TABLE IF NOT EXISTS sources (
	id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
	slug TEXT NOT NULL UNIQUE,
	label TEXT NOT NULL,
	last_synced_at TIMESTAMPTZ,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Required: the seed script saves sections under this source
INSERT INTO sources (slug, label) VALUES ('xml', 'Resume XML')
ON CONFLICT (slug) DO NOTHING;

-- Resume sections the chatbot searches
CREATE TABLE IF NOT EXISTS content_sections (
	id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
	source_id UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
	section_key TEXT NOT NULL,
	title TEXT NOT NULL,
	content TEXT NOT NULL,
	keywords TEXT[] NOT NULL DEFAULT '{}',
	updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	UNIQUE (source_id, section_key)
);

CREATE INDEX IF NOT EXISTS idx_sections_keywords
	ON content_sections USING GIN (keywords);

CREATE INDEX IF NOT EXISTS idx_sections_fts
	ON content_sections USING GIN (to_tsvector('english', title || ' ' || content));

-- Answer cache
CREATE TABLE IF NOT EXISTS query_cache (
	id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
	question_hash TEXT NOT NULL UNIQUE,
	question_norm TEXT NOT NULL,
	answer TEXT NOT NULL,
	sources_used TEXT[] NOT NULL DEFAULT '{}',
	hit_count INT NOT NULL DEFAULT 0,
	expires_at TIMESTAMPTZ NOT NULL,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	last_hit_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_query_cache_expires_at
	ON query_cache(expires_at);

-- Counts how often each cached answer is reused
CREATE OR REPLACE FUNCTION touch_cache_hit(p_hash TEXT) RETURNS VOID
LANGUAGE sql AS $$
	UPDATE query_cache
	SET hit_count = hit_count + 1, last_hit_at = NOW()
	WHERE question_hash = p_hash AND expires_at > NOW();
$$;
```

Then load the resume into the database:

```bash
npm run seed
```

The seed also creates a `token_usage_log` table, which is reserved for usage tracking. Nothing writes to it yet.

Run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. The page will auto-update as you make changes.

### Production Build

```bash
npm run build
npm start
```

### Tests

```bash
npm test
```

The tests cover the resume parser, search words and the chat route. They use a fake database and a fake Gemini, so they need no API keys and cost nothing to run. Use `npm run test:watch` to rerun them as you edit.

## Project Structure

```
my-site/
├── app/
│   ├── api/
│   │   ├── chat/route.ts             # Answers questions: cache, search, Gemini
│   │   └── sections/route.ts         # Sends sections to the browser for Fuse.js
│   ├── components/
│   │   └── chat.tsx                  # Chat UI and instant search
│   ├── lib/
│   │   ├── knowledge.ts              # Not used yet
│   │   └── render-resume-html.ts     # XSLT transformation helper
│   ├── resume/page.tsx               # Resume on its own page
│   ├── globals.css                   # Global styles
│   ├── layout.tsx                    # Root layout
│   └── page.tsx                      # Home page (70/30 resume + chat)
├── lib/
│   ├── db.ts                         # Neon client, resume search and answer cache
│   ├── keywords.ts                   # Search words, shared by seeding and search
│   ├── resume-parser.ts              # Splits the resume XML into sections
│   ├── suggested-questions.ts        # Starter and follow-up suggestions
│   ├── category-search.ts            # Lists a whole category, such as every job
│   ├── chat-errors.ts                # What to show when an answer fails
│   ├── chunker.ts                    # Vector search experiment
│   ├── embeddings.ts                 # Vector search experiment
│   └── pinecone.ts                   # Vector search experiment
├── public/assets/docs/
│   ├── resume_template.xml           # Resume source data
│   └── resume_template.xslt          # XSLT stylesheet for rendering
├── scripts/
│   ├── seed-xml.ts                   # Loads the resume into Neon
│   ├── ingest.ts                     # Vector search experiment
│   ├── test-embeddings.ts            # Vector search experiment
│   └── test-pinecone.ts              # Vector search experiment
├── tests/                            # Vitest tests and a fictional test resume
├── next.config.ts
├── package.json
├── tsconfig.json
└── vitest.config.mts
```

## Features in Detail

### Resume Rendering (XSLT)

- Source: `public/assets/docs/resume_template.xml`
- Stylesheet: `public/assets/docs/resume_template.xslt`
- Helper: `app/lib/render-resume-html.ts`

The resume is transformed server-side from XML to HTML using XSLT, ensuring:
- Clean semantic markup
- Scoped CSS to prevent conflicts with page styles
- Print-friendly responsive design

### Chat Interface

**Components:**
- `app/components/chat.tsx` - Main chat UI with suggested questions
- `app/api/chat/route.ts` - API endpoint with safety guardrails

**Features:**
- **Suggested Questions:** 3 starter prompts appear when no messages exist
- **Keep Exploring:** After each answer, up to 3 questions on topics not covered yet, answered in the browser without using Gemini
- **Error Message:** If an answer fails, says so and offers **Try again**; if the Gemini quota has run out, points to browser search instead
- **Start Over:** Clears the conversation and returns to the starter prompts
- **Auto-scroll:** Messages container auto-scrolls to latest when new messages arrive
- **Loading Indicator:** Animated spinner + 3 pulsing dots during response generation
- **Markdown Rendering:** Chat responses support full Markdown formatting
- **Status Chip:** Shows "Thinking" while generating, "Ready" when idle

### RAG (Retrieval-Augmented Generation)

**Preparing the resume:** `npm run seed` splits the resume XML into sections (each job, project, skill group and so on) and saves them in Postgres with search keywords.

**Answering a question:**

1. The browser looks for an instant answer, with no AI call. A question about a whole category, such as "Summarize work experience", lists every section in it. Anything else is searched with Fuse.js, which shows the closest matches. The visitor can then choose **Ask Gemini**. If nothing matches, the question goes straight to Gemini.
2. For the first question in a chat, the API checks the answer cache. Follow-ups skip it, because a question like "tell me more" means something different in each chat.
3. Postgres finds up to 6 matching sections, ranked by full-text search and keyword overlap. For follow-ups, up to 3 more come from a search of the last three questions, which keeps the topic.
4. Gemini gets those sections with the conversation, and is told to answer only from them and to say when the answer isn't there.
5. The answer streams to the browser. Answers to first questions are saved in the cache.

Search matches words, not meaning: the chatbot doesn't use embeddings. The Pinecone code in this repo is an earlier vector search experiment that isn't connected to the chat.

### Why Fuse.js Runs First

Many resume questions can be answered by showing the matching section, so the chat searches in the browser before calling Gemini:

- **Saves tokens:** Gemini is only called when the visitor clicks **Ask Gemini**, or when nothing matches.
- **Shows complete lists:** category questions show every job, project or skill group, not just the closest matches.
- **Responds instantly:** the sections load once with the page, so searching them needs no further server requests.
- **Works as a backup:** if the Gemini quota runs out, visitors can still search the resume.

The tradeoff is one extra click to get an AI answer.

## Chat Integration

Chat is implemented with:

- API route: `app/api/chat/route.ts`
- Client component: `app/components/chat.tsx`
- Home page mount point: `app/page.tsx`

## Deployment

### Vercel

When deploying to Vercel, configure these environment variables in your project settings:

**Path:** Vercel Dashboard → Project → Settings → Environment Variables

**Required variables:**
- `GOOGLE_GENERATIVE_AI_API_KEY` - Google Generative AI API key
- `DATABASE_URL` - Neon Postgres connection string (resume sections and answer cache)

After saving, redeploy the project so the API route can access these variables at runtime.

### Environment Variables Reference

| Variable | Purpose | Required |
|----------|---------|----------|
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini Flash LLM | ✅ Yes |
| `DATABASE_URL` | Neon Postgres: resume sections and answer cache | ✅ Yes |
| `CHAT_CACHE_TTL_DAYS` | Cache expiration window in days (default 7) | Optional |
| `PINECONE_API_KEY`, `PINECONE_INDEX`, `WEBSITE_URL` | Vector search experiment only | No |

## Scripts

### Load the Resume into Neon

```bash
npm run seed
```

See [If the resume.xml file changes](#if-the-resumexml-file-changes) for what it does.

### Vector Search Experiment

The chatbot doesn't use these. They embed the resume with Gemini and upload it to Pinecone.

Chunk, embed and upload the resume:

```bash
npx dotenv -e .env.development.local -- npx tsx scripts/ingest.ts
```

Verify embedding generation is working:

```bash
npx dotenv -e .env.development.local -- npx tsx scripts/test-embeddings.ts
```

Verify Pinecone connection and index:

```bash
npx dotenv -e .env.development.local -- npx tsx scripts/test-pinecone.ts
```

## Safety Guardrails

This project uses a layered guardrails approach (defense-in-depth), not a "guard summary".

Current layers are implemented in `app/api/chat/route.ts`:

1. Input guardrails:
	- Checks the latest user message for blocked sensitive terms (for example: password, credit card, ssn, social security).
	- Returns `400` without calling the model when blocked content is detected.
2. Behavioral guardrails:
	- Tells Gemini to answer only from the resume sections it is given.
	- Tells it to say so clearly when the answer isn't there.

Why this helps:

- Prevents some risky prompts before they reach Gemini.
- Reduces made-up answers about the resume.
- Uses multiple checks instead of relying on a single safety mechanism.

## AI SDK v6 Protocol Pairing

For `useChat` with `@ai-sdk/react`, the server should:

1. Convert incoming UI messages to model messages.
2. Return a UI message stream response.

Recommended pattern in `app/api/chat/route.ts`:

```ts
import { convertToModelMessages, streamText } from "ai";
import { google } from "@ai-sdk/google";

export async function POST(req: Request) {
	const { messages } = await req.json();

	const result = streamText({
		model: google("gemini-flash-latest"),
		messages: await convertToModelMessages(messages),
	});

	return result.toUIMessageStreamResponse();
}
```

## Troubleshooting

### 200 OK but no response in UI

Symptom:

- Request to `/api/chat` returns 200, but no assistant message appears.

Most common cause:

- Stream format mismatch between client and server.

Fix checklist:

1. Confirm `app/api/chat/route.ts` uses `await convertToModelMessages(messages)`.
2. Confirm `app/api/chat/route.ts` returns `toUIMessageStreamResponse()`.
3. Confirm `app/components/chat.tsx` imports `useChat` from `@ai-sdk/react`.
4. In browser dev tools, confirm response header `x-vercel-ai-ui-message-stream: v1`.
5. Restart dev server after route or env changes.

### Cannot find useChat in ai/react

Cause:

- AI SDK v6 moved hooks out of `ai/react`.

Fix:

- Install `@ai-sdk/react` and import `useChat` from `@ai-sdk/react`.

### Tailwind oxide native binding missing (macOS)

Symptom:

- Build errors mention `@tailwindcss/oxide-darwin-arm64` or optional dependencies.

Fix in project root:

```bash
rm -rf node_modules package-lock.json
npm install
```

## References

- Next.js docs: [https://nextjs.org/docs](https://nextjs.org/docs)
- AI SDK docs: [https://ai-sdk.dev/docs](https://ai-sdk.dev/docs)
- Google AI Studio API keys: [https://aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey)

## Future Work

### Client localStorage cache

Planned Phase 2 optimization:

- Add a per-user localStorage cache in the chat client for instant repeat answers.
- Check local cache before sending requests to `/api/chat`.
- Keep Neon as the shared server-side cache and localStorage as a fast device-level cache.
- Add TTL and a clear-cache UI control to avoid stale answers.

## If the resume.xml file changes

After editing `public/assets/docs/resume_template.xml`, run one command from the project root:

```bash
npm run seed
```

This updates the resume content the chat uses and clears all cached answers, so there is no need to run any SQL in Neon first.

### What happens when it runs

The command loads `DATABASE_URL` from `.env.development.local`, then runs `scripts/seed-xml.ts`, which:

1. **Checks the token usage table.** Creates `token_usage_log` and its index if they don't exist yet.
2. **Reads and parses the XML.** Splits the resume into sections such as contact, summary, each skill category, each job, an overview of all jobs, education and projects, and extracts search keywords for each one. If the file is missing, can't be parsed or produces no sections, the script stops here and leaves the existing resume content and cache untouched.
3. **Removes obsolete sections.** Deletes `xml` rows in `content_sections` that no longer match anything in the file, such as a job you removed or renamed.
4. **Upserts the current sections.** Updates existing rows and inserts new ones, so running it repeatedly never creates duplicates.
5. **Marks the source as synced.** Updates `last_synced_at` for the `xml` source, but only if every section was upserted.
6. **Clears the answer cache.** Deletes every row in `query_cache`, including answers built from other sources, since new resume content could change those too. The next time someone asks a question, the answer is generated from the current content and cached again.

### Check the output

A successful run reports that all sections were upserted (for example, `26/26 sections upserted`), then `Cache cleared. ✓`, and ends with `Done.`

If a section fails to upsert or the cache can't be cleared, the command ends with `Seed incomplete`, says what went wrong and exits with an error. Fix the problem and run `npm run seed` again; it is safe to repeat.

### Good to know

- **Database:** only the database in `.env.development.local` is updated. If production uses a different Neon database or branch, seed that one separately.
- **Resume page:** `/resume` reads the XML file directly, not the database. Commit and deploy the updated file for the change to appear on the live site.
- **Different file:** to seed from another XML file, pass its path: `npm run seed -- path/to/resume.xml`.
