# Architecture

## Stack
| Layer | Choice |
|---|---|
| Dashboard + API | Next.js (App Router, TS) on Vercel |
| DB / Auth / Storage | Supabase (Postgres + RLS, pgvector, Storage with public URLs for IG media) |
| Jobs / schedules | Trigger.dev (free tier: $5/mo usage, schedules, retries, logs). Fallback: GitHub Actions cron |
| Embeddings (dedupe) | Selectable per brand (`scout_schedules.dedupe`): `basic` (links + titles, free), `voyage` (Voyage `voyage-3.5-lite`, 512 dims, plain fetch), `supabase_gte` (gte-small in the Supabase Edge Function `embed`, 384 dims, free). Vectors in `topic_embeddings` (pgvector, per provider); compared with `pnpm eval:dedupe` |
| LLM | Claude API — Haiku 5.5 (scout, scoring, captions), Sonnet 5.5 (research, articles); structured JSON outputs; web search + web fetch tools |
| Images | fal.ai — Flux schnell (drafts), Flux 2 pro (final) |
| Video | Remotion (templates, render in job/Actions) + optional Veo 3.1 Lite / Kling via fal.ai |
| Notifications (later, not MVP) | Telegram Bot API (sendMessage + inline_keyboard, webhook → Next.js route) |
| Publish: blog | Octokit commit `.md` + images to `calmisu_landing` (Astro content collection) → existing Pages workflow builds |
| Publish: Instagram | Instagram Graph API (professional account): create container → publish. Limit 50 posts / 24h |
| Payments (later) | Stripe Checkout → coin top-ups |

## Scout pipeline
```
schedule/manual → fetch sources (parallel, no LLM) → normalize → dedupe (basic | voyage | supabase_gte)
→ Haiku score/summarize → save topics → Topics inbox (dashboard) → owner action
```
`scout-run` task → `runScoutJob` (`src/features/scout/run-scout-job.ts`): coin hold 5 → fetch → dedupe → Haiku scores ≤ 60 newest items (skipped when none are left) → up to 5 topics with score ≥ 0.6; a scored topic whose title matches a recent topic is dropped, and with an embedding strategy one whose `title — angle` vector is above the provider threshold too → save topics + their vectors → `jobs.result` stats → charge actual / release on failure. A retry that finds topics with its job id finishes the job without scoring or saving again.

`scout-dispatch` task (hourly at :00 UTC) → `dispatchDueScouts` (`src/features/scout/dispatch-due-scouts.ts`): active schedules due this hour in their own time zone (`schedule-time.ts`) → one `scout-run` per brand, job id and global idempotency key from brand + UTC hour; a brand whose latest scout job is queued / running and changed < 15 min ago is skipped (older = stuck, a new run starts).

## Module pipeline (on button / dashboard action)
```
topic → [deep_research] → writer (blog | ig) → [image_gen] → [video_gen]
→ approval queue → approve → publisher (GitHub commit | IG Graph API)
```
Each step is a Trigger.dev task: idempotent, retried, writes `usage_events`.

## Telegram (later, not MVP)
- One bot; user links chat via `/start <link_token>` → stored in `telegram_links`.
- Callback data: `<action>:<topic_id>`; verify webhook secret header.

## Repos
- This repo: app (dashboard, API, jobs).
- `calmisu_landing` (Astro, GitHub Pages): target for blog commits.
