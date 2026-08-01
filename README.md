# Tutor · Español — a personal voice Spanish tutor

A mobile-friendly web app that holds **spoken Spanish conversations that stay inside the vocabulary you actually know**. Your spreadsheet is the source of truth: the tutor's every sentence is checked by a code-level validator before it is spoken — not just prompted.

## How vocabulary control works (the important part)

```
your voice ──► STT (Whisper) ──► tutor engine (GPT) ──► VALIDATOR ──► TTS ──► tutor voice
                                        ▲                   │
                                        └── rewrite (×2) ◄──┘ fail
                                                            │ still failing
                                                    safe fallback sentence
```

1. Your approved vocabulary + exact known verb forms + an editable "grammar glue" list (articles, pronouns, basic ser/estar/tener forms…) are loaded into a knowledge base.
2. The model generates a response **as text**.
3. `src/lib/services/validator.ts` tokenizes it (accents preserved, contractions expanded, phrases matched longest-first) and checks every token against your knowledge.
4. If it fails the strictness threshold, the model must rewrite (max 2 retries), then a deterministic safe fallback is used. Failures are logged to `generation_failures` for debugging.
5. Only approved text is converted to speech.

Knowing an infinitive does **not** unlock its conjugations — only recorded exact forms count (per-entry "allow related forms" relaxes this deliberately).

This is a hybrid voice pipeline rather than raw speech-to-speech, on purpose: it is the only design where validation is a hard gate. Turn latency is ~2–4 s.

## Features

- **Vocabulary manager** — CRUD, search/filter, statuses (active/passive/learning/mastered/paused), topics, familiarity scores, exact verb forms, per-entry tutor permission
- **CSV/XLSX import** — preview, column auto-detection + manual mapping, row validation, duplicate handling (skip/merge/overwrite), import log; sample template at `/sample-vocabulary.csv`
- **Conversation modes** — Controlled, Review (weak/overdue words woven in), Scenario (restaurant, airport, taxi, …)
- **Strictness levels** — Locked (default, 100% known), Comfortable (~95%), Growth (~85–90%), Challenge
- **Explanation mode** — ask "what does that mean?" anytime (or press the button); brief English explanation + simple Spanish example, then back to Spanish
- **Session check-in** — tutor asks what you've learned since last time; your spoken answer is extracted into entries you **confirm before saving**
- **Voice** — push-to-talk mic, live transcript with optional English, repeat / repeat-slower, Castilian voice
- **Session results** — words practiced/heard/used/explained, validator-blocked words, corrections, recommendations, full transcript
- **Analytics** — transparent scoring in `src/lib/services/scoring.ts` updates comprehension/speaking scores and active/passive status after each session

## Setup

### 1. Prerequisites

- Node.js 20+
- A [Supabase](https://supabase.com) project (free tier is fine)
- An [OpenAI API key](https://platform.openai.com/api-keys)

### 2. Install

```bash
npm install
```

### 3. Supabase

1. Create a project at supabase.com → note the **Project URL** and **anon public key** (Project Settings → API).
2. Open the SQL editor in the Supabase dashboard and run the entire contents of
   [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).
   (Or use the Supabase CLI: `supabase db push`.)
3. Authentication → Providers → Email: leave email/password enabled. For instant local testing you can disable "Confirm email"; otherwise the confirmation link flow is already wired (`/auth/confirm`).

### 4. Environment

```bash
cp .env.example .env.local
```

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (safe for browser; RLS protects data) |
| `OPENAI_API_KEY` | **Server-side only** — never exposed to the browser |
| `OPENAI_CHAT_MODEL` | default `gpt-4o-mini` |
| `OPENAI_STT_MODEL` | default `whisper-1` |
| `OPENAI_TTS_MODEL` | default `gpt-4o-mini-tts` |
| `OPENAI_TTS_VOICE` | default `nova` |
| `NEXT_PUBLIC_APP_URL` | base URL for auth redirects (your Vercel URL in production) |

### 5. Run

```bash
npm run dev        # http://localhost:3000
npm test           # unit tests (validator, normalization, import, scoring, fallback)
npm run build      # production build
```

Create an account, import `public/sample-vocabulary.csv` (or your own sheet), then go to **Practice**.

### 6. Deploy to Vercel (for phone use)

Microphone access requires HTTPS, so deploy to use it on your phone:

1. Push this folder to a GitHub repo.
2. [vercel.com](https://vercel.com) → New Project → import the repo.
3. Add all the environment variables above (set `NEXT_PUBLIC_APP_URL` to the Vercel URL).
4. In Supabase → Authentication → URL Configuration, add the Vercel URL to **Site URL / Redirect URLs**.

## Data & privacy

- Every table has row-level security: users can only ever read/write their own rows.
- **Audio is never stored.** Learner audio is transcribed in memory and discarded; only text transcripts are kept (`turns` table) so summaries and history work.
- The OpenAI key lives server-side only; all AI calls go through API routes with per-user rate limits.
- Rejected tutor generations are logged (`generation_failures`) with text only, for debugging the validator.

## Architecture

```
src/lib/services/
  normalization.ts     tokenizer, accent-preserving normalization, contraction + plural/gender rules
  validator.ts         THE enforcement layer (phrase-first matching, strictness thresholds)
  fallback.ts          deterministic safe sentences when generation keeps failing
  glueService.ts       per-user editable grammar-glue sets (seeded from config/glueSets.ts, Castilian)
  vocabService.ts      vocabulary CRUD + form storage
  importService.ts     column detection, row coercion (shared client/server)
  retrievalService.ts  picks the prompt vocabulary subset (topic/weak/recent) — validator still sees everything
  tutorPromptService.ts system prompts, scenario definitions, structured-output schemas
  conversationService.ts generate → validate → rewrite → fallback loop, turn storage, practice events
  scoring.ts           transparent score deltas + status transitions
  analyticsService.ts  applies scoring, builds session summaries
```

Provider calls are isolated in `src/lib/openai.ts` + the speech/chat call sites, so swapping AI providers later is contained.

## Known limitations (MVP)

- The morphology rules are deliberately simple: regular plural/gender variants are auto-generated at import, but irregular forms and clitic-attached verbs (e.g. *dímelo*) must be entered as exact forms or they'll be treated as unknown (the tutor just avoids them — fail-safe).
- "Used correctly" is inferred from your words appearing without the tutor correcting them; it is a heuristic, not a grading system.
- Whisper occasionally mishears beginner pronunciation — the transcript shows what it heard so you can spot it.
- Turn latency is a few seconds by design (validation before speech).
- Rate limiting is in-memory per server instance.

## Next improvements

- Hands-free voice-activity detection mode
- Per-form confidence tracking surfaced in the UI
- Real morphological analyzer behind the same validator interface
- Spaced-repetition scheduling for review mode
- Additional languages (schema already carries a `language` column)
