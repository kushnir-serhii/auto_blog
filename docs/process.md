# Development process

How work moves from a spec to code. What to build and in which order lives in [roadmap.md](roadmap.md); the rules the code is checked against live in [conventions.md](conventions.md).

Every task gets one spec file in [specs/](specs/), written from [specs/_template.md](specs/_template.md). Every spec is split into **slices**. A slice is the unit of work, review and commit.

## Statuses

**Spec:** `draft` → `ready` → `in-progress` → `done`

- `draft`: still being shaped. Not built.
- `ready`: the user has approved the scope and slices. It can be built.
- `in-progress`: at least one slice is done.
- `done`: every slice is done and the Definition of Done holds.

**Slices and acceptance criteria:** `[ ]` not done · `[x]` done. A slice is `[x]` only when every one of its criteria is `[x]`. To drop a slice, delete it and say why in the log.

## What a slice is

- A vertical increment you can see or check. Not a layer ("all tables", then "all UI").
- It leaves the app building, type-checking, linting and testing green.
- It can be reviewed in about 15 minutes and is about one commit.
- It has its own acceptance criteria that can be verified.
- It may name a model or agent (`**Model:** haiku`, `**Agent:** backend`); see **Models and delegation**.

## Models and delegation

- The main session orchestrates: it picks and plans slices, delegates the implementation to subagents, reviews their diffs against the spec and the conventions, runs the verification, and records the result. It doesn't write slice code itself unless a fix is trivial.
- Implementation goes to subagents (the model is set in each agent's file): the `designer` agent for slices that are mostly dashboard UI, the `backend` agent for schema, jobs, pipelines and integrations.
- The simplest mechanical work goes to **Haiku**: moving or renaming files, copy changes, adding a shadcn primitive.
- A slice's `**Model:**` / `**Agent:**` line overrides this choice.
- Subagents can run in parallel when their slices are independent: their dependencies are `done` and they don't touch the same files (never two migrations in parallel). Each parallel agent works in its own worktree (`isolation: "worktree"`).

## Safety rules (every agent)

- Never call a remote service with real keys: Supabase, Trigger.dev, Claude API, fal.ai, Telegram, Instagram Graph API, GitHub (Octokit), Stripe. No deploys, no `supabase db push`, no `trigger deploy`, no `trigger dev` (it logs into the account). Fixture modes are the default; a local Supabase (Docker) is optional. The user applies migrations and deploys.
- Never commit to the `calmisu_landing` repo or publish anything anywhere. Publishers are tested against fixtures only.
- Never commit `.env*` (except `.env.example`) or `.claude/settings.local.json`. A new env var goes into `.env.example` with a comment.
- Never edit an applied migration; add a new one.
- A new migration, account or key also goes into [setup.md](setup.md), so the user can connect everything later.

## The loop (`/run-implement`)

Arguments: none (next slice from the plan) · `005` (next open slice of that spec) · `005 slice 3` (exactly that slice) · `parallel` (also the other independent specs of the current wave).

1. **Pick.** Read [roadmap.md](roadmap.md). Walk the **Plan** top to bottom and take the first spec that isn't `done` (or the one from the arguments), then its first `[ ]` slice. If the next spec has no file yet, write it from the template as `draft` first. Stop without writing code, and say why, if:
   - a dependency in **Status** isn't `done`: name it;
   - every spec in the plan is `done`.
2. **Ask up front (once per spec).** The first time a spec is taken up, before its first slice is delegated:
   - **Read the frame:** [product.md](product.md), [architecture.md](architecture.md), [data-model.md](data-model.md), [coins-and-costs.md](coins-and-costs.md), [roadmap.md](roadmap.md), [conventions.md](conventions.md), the whole spec, the specs it depends on, and the code it touches.
   - **Pin down purpose and aims:** who it serves, what they can do when it's done, why it matters, how it fits the plan. A gap or conflict with the docs becomes a question.
   - **Collect every question for all remaining slices** (scope, slice split and order, criteria, choices between options, copy, edge cases, what needs a key) and ask them in one batch, grouped by slice, each with a recommended answer.
   - **Write the answers into the spec** (**Goal**, **Scope**, slices, or **Decided:** under Open questions) before any code.
   - **Move a `draft` to `ready`:** the same batch asks for it. On yes, set `ready` in the spec header and in [roadmap.md](roadmap.md); on no, stop and report what's left.
   - A question that only shows up during the work is collected and brought with the report; stop early only when the slice can't go on without the answer.
3. **Plan.** Re-read the spec, [conventions.md](conventions.md) and the files the slice touches. If something is unclear or conflicts with the code, stop and ask. Choose the model and agent.
4. **Delegate.** Start a subagent with a self-contained prompt: the spec path, the slice number and its full text (Build, Files, Accept), plus facts it would otherwise rediscover; follow `docs/conventions.md` and `CLAUDE.md`; change only what this slice needs; don't commit, create branches or touch the spec's checkboxes and log; follow the safety rules; run typecheck, lint, test and build; report files changed, how each criterion was met, open questions.
5. **Verify.** Don't trust the report. Read the diff and check it against every criterion and the conventions. From the repo root:
   ```sh
   pnpm typecheck
   pnpm lint
   pnpm test
   pnpm build
   ```
   For UI slices also check 375px width and every state in the slice. For schema slices check RLS on every new table and regenerated types. For paid-API code check that every call writes `usage_events`. Send problems back to the agent with specifics; after two rounds, report what still fails.
6. **Record.** In the spec: mark criteria and the slice `[x]`, add one **Log** row (date, slice, result, files), add new **Open questions** and **External needs**. Update the status in the spec header and in [roadmap.md](roadmap.md).
7. **Commit and go on.** One branch per spec (`spec/<NNN>-<slug>`), created from the **previous spec's branch**, not from `main`; only the first spec starts from `main`. Commit each slice (`feat: <spec #> slice <n> — <summary>`) and start the next `[ ]` slice at step 3 without stopping.
8. **UI check (end of a UI spec, Playwright).**
   ```sh
   SPEC=<spec #> ROUTES=<route>,<route> pnpm ui-check
   ```
   Routes without the leading slash (`root` is `/`). Each route is opened at 375px and 1280px, light and dark. It runs with no keys, fails on console or page errors, on requests to non-`localhost` hosts and on horizontal scroll, and saves screenshots to `e2e/screenshots/<spec #>/` (git-ignored). Review every screenshot; fix like a slice (`fix: <spec #> — <summary>`) and run it again.
9. **Report once, when the spec is done** (or blocked): what was built per slice, commits, open questions, external needs, what to look at, what comes next. The user merges the branch into `main`.

Scope changes go into the spec first, then into the code.

## Other commands you can give

- `spec <topic>`: draft a new spec from the template. No code.
- `questions <spec #>`: step 2 on its own. No code.
- `status`: summarize [roadmap.md](roadmap.md) and the open slices.

## Definition of Done (every spec)

- All slices `[x]`; typecheck, lint, test and build green.
- UI specs: the Playwright UI check passes and its screenshots were reviewed; every state is designed (loading, empty, error with retry, long values); WCAG 2.1 AA.
- Follows [conventions.md](conventions.md).
- New tables have RLS and `owner_id` / `brand_id`; secrets stay on the server.
- Every external call has a fixture mode; every paid call writes `usage_events`; nothing publishes without an approval.
- Whatever needs the user (keys, accounts, migrations to apply) is listed under **External needs** and in [setup.md](setup.md).
