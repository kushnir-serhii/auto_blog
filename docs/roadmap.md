# Roadmap

The single source of truth for what is done, what is next, and in which order. `/run-implement` reads this file. The process behind it is in [process.md](process.md).

## Phases
1. **MVP core:** Supabase schema + auth (owner = `super_admin`), brands + scout schedules (Calmisu, freelancer IG), Topic Scout job + dedupe, Topics inbox in the dashboard with Save / Skip, `usage_events` logging. Telegram is out of MVP.
2. **Blog module:** blog_writer → approval → Octokit commit to `calmisu_landing` → Pages build.
3. **Instagram + images:** ig_post + image_gen, IG Graph API publish.
4. **Video:** Remotion templates, optional AI b-roll.
5. **SaaS:** coin ledger enforcement, Stripe top-ups, admin panel, onboarding, analytics feedback into topic scoring.
6. **Later:** Telegram bot (alerts, Save / Skip, approvals from the phone).

## Status

| # | Spec | Phase | Status | Depends on |
| --- | --- | --- | --- | --- |
| 001 | [Scaffold: Next.js + Supabase + Trigger.dev](specs/001-scaffold.md) | 1 | done | — |
| 002 | [Data model + auth](specs/002-data-model-auth.md) | 1 | done | 001 |
| 003 | [Brands + scout schedules (dashboard)](specs/003-brands-schedules.md) | 1 | done | 002 |
| 004 | Topic Scout job (Trigger.dev task, sources, dedupe, Haiku scoring, usage logging; "Search now" button and a run-time form on the brand page) | 1 | not written | 002 |
| 005 | Telegram bot: chat link, alerts, Save / Skip (out of MVP) | 6 | not written | 004, 006 |
| 006 | Topics inbox in the dashboard (manual scout run with a custom prompt) | 1 | not written | 003, 004 |
| 007 | Blog writer + approval queue + Octokit publish | 2 | not written | 006 |
| 008 | Instagram post + image gen + Graph API publish | 3 | not written | 007 |
| 009 | Video (Remotion, optional AI b-roll) | 4 | not written | 008 |
| 010 | SaaS: coins, Stripe top-ups, admin panel | 5 | not written | 007 |

Statuses: `draft` → `ready` → `in-progress` → `done` (see [process.md](process.md#statuses)). `not written`: the spec file is drafted when the loop reaches it. The status here and in the spec's header must match.

## Plan

Read top to bottom; the next spec is the first one that isn't `done`. Specs in one wave don't depend on each other and can run in parallel.

| Wave | Specs (in order) |
| --- | --- |
| 1 | 001 |
| 2 | 002 |
| 3 | 003, 004 |
| 4 | 006 |
| 5 | 007 |
| 6 | 008 |
| 7 | 009 |
| 8 | 010 |
| 9 | 005 (later, not MVP) |
