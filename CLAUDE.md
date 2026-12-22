# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Auto blog — agent instructions

AI research-to-content system: scheduled topic discovery → dashboard Topics inbox → optional drafts (blog / Instagram / images / video) → human approval → publish. First brands: Calmisu blog (`calmisu_landing` repo, Astro on GitHub Pages) and a freelancer Instagram (EN/UA).

All knowledge about this project lives in this repo. Read `docs/` before coding.

## Commands
```sh
pnpm dev                      # next dev
pnpm typecheck && pnpm lint && pnpm test && pnpm build   # run before every commit
pnpm vitest run src/lib/env.test.ts        # one test file (-t "<name>" for one test)
SPEC=001 ROUTES=root,topics pnpm ui-check  # Playwright: 375/1280 × light/dark, screenshots → e2e/screenshots/<spec>/
pnpm db:start | db:stop | db:types         # local Supabase in Docker (see docs/setup.md)
```
`pnpm trigger:dev` / `trigger:deploy` and anything with real keys are for the owner only. Work runs through `/run-implement` (see `docs/process.md`): one spec per branch `spec/<NNN>-<slug>`, created from the previous spec's branch.

## Docs map
- `docs/product.md` — what we build, core vs optional modules
- `docs/architecture.md` — stack, pipelines, integrations
- `docs/data-model.md` — roles enum, tables, SQL draft
- `docs/coins-and-costs.md` — coin system, price table, monthly cost
- `docs/roadmap.md` — phases, spec status and build order (read by `/run-implement`)
- `docs/process.md` — spec → slices → commit loop, safety rules, Definition of Done
- `docs/conventions.md` — rules every slice is checked against
- `docs/setup.md` — accounts, keys and migrations the owner connects by hand
- `docs/specs/` — one spec per task (`_template.md` to start)

## Rules
- MVP is single-user (owner = `super_admin`), but code must be multi-tenant ready (every row has `owner_id` / `brand_id`, RLS on).
- Core = Topic Scout + the dashboard Topics inbox (Save / Skip). Telegram is **out of MVP** (spec 005, later). Every other feature is an optional module behind `brand_modules` (default OFF); module actions appear only for enabled modules.
- Nothing is published without human approval. No auto-publish in MVP.
- Every paid API call writes a `usage_events` row with real cost; coin charges go through `coin_ledger` only.
- Cost first: free tiers, cheapest model that works (Haiku for scout/scoring, Sonnet for long writing).
- Code style: TypeScript strict, one component per file, folders by group, reuse components, batch tests per feature.
- Keep docs in `docs/` updated when a decision changes.

## Cross-cutting design (spans several docs)
- **Scout run** must stay fast (target 10–20 s) and cheap: fetch sources in parallel with no LLM → normalize → embed + dedupe against past topics (pgvector) → Haiku scores → top 3–5 topics → saved to the Topics inbox.
- **Module pipeline**: topic → [deep_research] → writer (blog | ig) → [image_gen] → [video_gen] → approval queue → publisher. Each step is a Trigger.dev task: idempotent, retried, writes `usage_events`.
- **Coin flow**: estimate → `hold` → run → `charge` actual (from API usage) → `release` remainder. `coin_ledger` is append-only; balance is the `coin_balances` view. `super_admin` skips balance checks but usage is still logged.
- **Telegram (later, not MVP)**: one bot; chats link via `/start <link_token>` → `telegram_links`. Callback data is `<action>:<topic_id>`; always verify the webhook secret header.
- **Publishing**: blog = Octokit commit of `.md` + images into `calmisu_landing` (its Pages workflow builds); Instagram = Graph API container → publish (50 posts / 24h), media served from Supabase Storage public URLs.
- **Content safety**: Calmisu is wellness/anxiety content, so no medical claims and human review is mandatory. Label AI-generated media (`is_ai_generated=true` on Instagram).
