# 007 — Blog writer + approval queue + GitHub publish

**Status:** in-progress · **Depends on:** 006 · **Route(s):** `/topics`, `/drafts`, `/drafts/[id]`, `/brands/[id]`

## Goal
The owner turns a topic into a Calmisu blog article without leaving the dashboard: **Blog draft** on a topic card → Sonnet writes a Markdown article that fits the `calmisu_landing` blog (frontmatter, SEO, FAQ, no medical claims) → the draft waits in **Drafts** → the owner reads it (on a phone too), edits it, regenerates it with a note, rejects it or approves it → **Publish** commits one `.md` file to `calmisu_landing` through Octokit, and its Pages workflow builds the site. Nothing is published without that approval. This is the first optional module (`blog_writer`), so it also proves the module pattern that 008 (Instagram) repeats.

## Scope
- In: `blog_writer` becomes an available module with a per-brand config (repo, branch, content folder, author); "Blog draft" action on topic cards for brands with the module on; blog writer pipeline (Trigger.dev task + inline path, coin hold → charge → release, `usage_events`, fixture mode); `/drafts` approval queue (tabs by status) and `/drafts/[id]` (preview, edit, regenerate with a note, reject, approve, publish); GitHub client with fixture mode; publisher task that commits the article for an `approved` draft only and stores the commit sha; topic → `used` while it has a live draft; all screen states.
- Out: images (cover image comes with `image_gen`, 008; posts publish without `image`), deep research (own spec later), Instagram (008), scheduling a publish time, editing or deleting already-published posts, pull-request flow, Telegram approvals (005), coin top-ups (010).

## Data
- Migration `..._blog_writer.sql`:
  - `drafts` + `owner_id` (→ profiles, via `(brand_id, owner_id)` → `brands (id, owner_id)`), `job_id` (→ jobs, set null), `updated_at` (+ the existing `set_updated_at` trigger pattern), `published_at`, `error text`.
  - Partial unique index: one live blog draft per topic (`drafts (topic_id) where channel = 'blog' and status in ('generating','pending_review','approved')`).
  - `jobs.kind` gains nothing new (`write`, `publish` already exist).
  - Status changes owners may make through RLS: `pending_review → approved | rejected`, `approved → pending_review` (unapprove); `generating`, `published`, `failed` are set by the service role only (trigger, like 006's `used` guard).
- `brand_modules.config` for `blog_writer` (zod, `src/features/blog/config.ts`): `{ repo: "owner/name", branch: "main", contentDir: "src/content/blog", authorName?, authorBio?, language? }`; Calmisu defaults: `kushnir-serhii/calmisu_landing`, `main`, `src/content/blog`, author name `Serhii K`, author bio = the site default ("Notes on anxiety, attention, and calm, practical tools.").
- Draft `content` (zod, `src/features/blog/draft-schema.ts`), mirrors `calmisu_landing/src/content/config.ts`: `title`, `description` (≤ 160), `slug` (kebab-case, ≤ 80), `tags` (1–5), `faq` (0–5 `{question, answer}`), `quizCta?` (`panic | anxiety | racingThoughts | sleep | default`), `body` (Markdown, no H1, no "## FAQ" heading), `intent` (`quick_answer | explainer | guide`), `wordCount`. The file written is frontmatter (`pubDate` = publish day, `draft: false`, author fields from config) + body.
- Env: `GITHUB_TOKEN` (fine-grained PAT, Contents read / write on `calmisu_landing` only). Empty = fixture mode (the publisher records a fake sha, nothing leaves the machine). `ANTHROPIC_API_KEY` already exists.
- Coins: estimate 20 (hold 30, enough for a 2,400-word guide), charge actual from usage (`docs/coins-and-costs.md` → Blog article). Publish costs 0.
- New dependencies (approved 2026-12-23): `octokit` (already listed under Stack in `conventions.md`), `react-markdown` + `remark-gfm` for the preview.

## Slices

### [x] 1. Drafts data layer + blog module config
- **Build:** migration above (+ types); `src/lib/db/drafts.ts` (cookie client): `listDrafts({ status, brandId?, page })`, `countDrafts`, `getDraft(id)` (with topic title + brand name), `updateDraftContent(id, content)` (only `pending_review`), `setDraftStatus(id, next)` (allowed moves only, readable refusals), `ok | not_configured | not_found | error` unions; task side `src/lib/db/drafts-tasks.ts` (service role): create (`generating`), finish (`pending_review` + content), fail, mark published (sha, time), topic `used` / back to `saved` on reject. `blog_writer` added to `AVAILABLE_MODULES`; module config schema + read / save in `brands.ts`; a small config form on the brand page under the module switch (repo, branch, folder, author name / bio). Local DB tests: RLS (other owner can't read / change), allowed and refused status moves, unique live draft per topic, topic `used` / `saved` round trip.
- **Files:** `supabase/migrations/*`, `src/lib/supabase/database.types.ts`, `src/lib/db/drafts*.ts`, `src/lib/db/brands.ts`, `src/features/blog/config.ts`, `src/features/brands/*` (module config form), tests, `docs/data-model.md`, `docs/setup.md`
- **Agent:** backend
- **Accept:**
  - [x] `supabase db reset` applies cleanly; types regenerated; RLS on every changed table
  - [x] DB tests for every function pass; skipped when the DB is down
  - [x] the brand page shows the Blog writer switch as available and saves its config

### [x] 2. Blog writer pipeline
- **Build:** `src/features/blog/write-blog-draft.ts` (pure orchestration, testable): topic + brand (niche, voice, language, config) + optional regenerate note → hold 30 coins → Sonnet (`TASK_MODEL.article`) with a structured-JSON prompt (`src/features/blog/blog-prompt.ts`: brand voice, length by search intent — the writer classifies the topic as quick answer 800–1,100 words · explainer / how-to 1,200–1,600 (default) · complete guide 1,800–2,400, FAQ not counted; a regenerate note can ask for longer / shorter; H2 sections, practical steps, sources cited inline as links, 3–5 FAQ, no medical claims / diagnoses / cure promises, "talk to a professional" line for clinical topics, topic and note as delimited untrusted text) → zod-validated `content` (one repair retry on invalid JSON) → draft `pending_review` + topic `used` → charge actual, release the rest; failure → draft `failed` with a readable error, coins released, topic back to its previous status. Trigger.dev task `src/trigger/blog/blog-write.ts` (idempotency key = job id) and an inline path for local dev, like `startScoutRunFor`. Fixture mode (no key): a fixed valid article built from the topic. Every LLM call writes `usage_events` via `runLlmWithUsage`.
- **Files:** `src/features/blog/*`, `src/trigger/blog/blog-write.ts`, `src/lib/llm/models.ts` (if needed), tests
- **Agent:** backend
- **Accept:**
  - [x] fixture run: a draft becomes `pending_review` with schema-valid content, the topic is `used`, `usage_events` + hold / charge / release rows are written
  - [x] the prompt contains the safety rules and the delimited topic / note; invalid model output → one repair, then `failed` with coins released; a second start for a topic with a live draft is refused

### [x] 3. "Blog draft" on topics
- **Build:** `topicModuleActions` returns **Blog draft** for brands with `blog_writer` on; button → `startBlogDraftAction(topicId)` → status on the card (Writing… → "Draft ready · Open" link / error with Retry; polling on the Trigger.dev path, shared with `useScoutSearch` where it fits); a topic that already has a live draft shows "Open draft" instead. Saved and New tabs both show it; a `used` topic leaves the inbox lists (it's in Drafts).
- **Files:** `src/features/topics/*`, `src/features/blog/actions.ts`, `src/features/blog/*` (client status)
- **Agent:** designer
- **Accept:**
  - [x] with the local DB and fixtures: Blog draft on a topic creates a draft and links to it; the refused / error states work
  - [x] 44px targets, results announced; 375px and 1280px, light and dark

### [ ] 4. Drafts queue + draft page
- **Build:** `/drafts`: tabs **To review** (`pending_review`, also `generating` / `failed` shown with their state) / **Approved** / **Published** / **Rejected** with counts, brand filter, pagination, draft cards (title, brand, topic, word count, status, date). `/drafts/[id]`: rendered preview (Markdown → HTML with `react-markdown`, links open in a new tab, no raw HTML), frontmatter summary (description, slug, tags, FAQ, quiz CTA), **Edit** (form: title, description, slug, tags, quiz CTA, FAQ list, body textarea; zod; only `pending_review`), **Regenerate** (optional note ≤ 500 chars; a new write job on the same draft, coins shown), **Reject** (topic back to Saved), **Approve** / **Unapprove**, and a reminder line "No medical claims · check every source link before approving". States: loading, empty per tab, error with retry, not configured, generating (polls), failed (with Retry), long titles / bodies.
- **Files:** `src/app/(dashboard)/drafts/*`, `src/features/drafts/*`
- **Agent:** designer
- **Accept:**
  - [ ] with the local DB: a fixture draft can be edited, regenerated, rejected and approved; changes persist on reload
  - [ ] every state designed; 375px and 1280px, light and dark; 44px targets; results announced

### [ ] 5. GitHub publisher
- **Build:** `src/lib/github/` client (Octokit, timeout, zod-validated responses, fixture mode with `src/lib/github/fixtures/`): `commitFile({ repo, branch, path, content, message })` → sha; refuses to overwrite an existing path (slug taken → readable error "A post with this slug already exists. Change the slug."). `src/features/blog/publish-blog-draft.ts`: loads the draft **inside the task**, refuses unless `approved`, builds the file (`renderBlogFile(content, config, pubDate)`, YAML-safe frontmatter), commits `"<contentDir>/<slug>.md"` with message `blog: <title>`, stores `published_ref` (sha) + `published_at`, status `published`; failure → stays `approved` with `error` shown. Task `src/trigger/blog/blog-publish.ts` (idempotency key = draft id + content hash) + inline path. **Publish** button on an approved draft (confirm: "Commit to <repo> on <branch>? The site rebuilds in a few minutes."), then "Published · View commit" link. Fixture tests: file content matches the `calmisu_landing` schema (parsed back with the same zod rules), refused when not approved, slug clash, idempotent retry.
- **Files:** `src/lib/github/*`, `src/features/blog/*`, `src/trigger/blog/blog-publish.ts`, `src/features/drafts/*` (button), `.env.example`, `src/lib/env.ts`, `docs/setup.md`, tests
- **Agent:** backend (button: designer, small)
- **Accept:**
  - [ ] fixture publish of an approved draft: file path / content correct, `published_ref` stored, status `published`; not approved → refused inside the task
  - [ ] no network call without `GITHUB_TOKEN`; `GITHUB_TOKEN` in `.env.example` and setup.md with the exact fine-grained permissions

## External needs
- `GITHUB_TOKEN`: fine-grained personal access token, repository `kushnir-serhii/calmisu_landing` only, permission Contents: read and write (setup.md).
- Apply the new migration (setup.md "Migrations to apply").
- `ANTHROPIC_API_KEY` for real articles (already in setup.md); Trigger.dev deploy for the new tasks (`blog-write`, `blog-publish`).
- Turn on **Blog writer** for Calmisu on its brand page and check its config.

## Open questions
- **Decided 2026-12-23:** spec moved to `ready`.
  - Publishing: **Approve, then Publish** — two deliberate steps; Publish (with a confirm) commits the `.md` straight to `main` of `calmisu_landing`; no pull request.
  - Author on generated posts: **Serhii K**, bio = the site default; both editable in the brand's Blog writer config.
  - Dependencies: add `react-markdown`, `remark-gfm` and `octokit`.
  - Length: by search intent (Google doesn't rank by word count): quick answer 800–1,100 · explainer / how-to 1,200–1,600 (default) · complete guide 1,800–2,400; 3–5 FAQ on top; the draft shows its word count and intent. Existing hand-written posts are mostly 720–830 words.
  - Kept defaults: the writer picks a `quizCta` (or none); no cover image until 008; topic `used` while a draft is live and back to Saved on Reject; Regenerate takes an optional note; ~20 coins per article; a slug that already exists in the repo is refused.

- **Open (slice 1):** owners can't delete drafts, and an approved draft must be unapproved before it can be rejected (recommended: keep both).
- **Decided 2026-12-23 (slice 1, by the orchestrator):** Vitest runs with `maxWorkers: 2`: with more workers the local Supabase gateway failed random local-DB tests ("invalid response from the upstream server"; seen in 006 too); 2 workers passed 6 of 6 full runs (~14 s).
- **Decided 2026-12-23 (slice 2, by the orchestrator):** a failed regenerate of a `pending_review` draft returns it to `pending_review` with its previous content and the error shown ("Regenerate failed: … Your previous draft is unchanged."); only a first write or a regenerate from `failed` ends `failed` with the topic restored. An owner's edit / approve / unapprove clears `error` (migration `20261223160000_drafts_clear_error.sql`). Heading checks skip fenced code blocks.
- **Open (slice 2):** a long article plus a repair call can cost ~50 coins, more than the 30 held; the actual amount is charged (recommended: keep, revisit in 010).
- **Open (slice 3):** switching tab / brand / page while a Trigger.dev draft is being written stops the card's polling; the draft still finishes and shows in Drafts (recommended: fine).

## Log
| Date | Slice | Result | Notes / files |
| --- | --- | --- | --- |
| 2026-12-23 | 1 | done: `drafts` + owner_id (composite key to the brand's owner), job_id, updated_at, published_at, error, topic_status_before; one live blog draft per topic; owners only approve / unapprove / edit while pending_review (trigger), reject via `reject_draft()` (topic back to Saved); `drafts.ts` / `drafts-tasks.ts`; Blog writer available with a config form on the brand page; Vitest capped at 2 workers; 445 tests green | `supabase/migrations/20261223140000_blog_writer.sql`, `src/lib/db/drafts*.ts` (+ test), `src/lib/db/brands.ts`, `src/features/blog/{config,draft-schema,draft-status}.ts`, `src/features/brands/*`, `eslint.config.mjs`, `vitest.config.mts`, docs |
| 2026-12-23 | 2 | done: `writeBlogDraft` (job `write`, hold 30 → Sonnet JSON → cleanup + strict schema, one repair → draft `pending_review`, topic `used`, charge actual / release), failure → `failed` (or back to review with the error on a regenerate), `blog-write` Trigger.dev task + inline path, actions `startBlogDraftAction` / `regenerateBlogDraftAction` / `getBlogDraftStatusAction`, blog fixture built from the topic; billed replies that fail validation now write `usage_events`; 472 tests green | `src/features/blog/*`, `src/trigger/blog/blog-write.ts`, `src/lib/llm/{client,run-llm-with-usage}.ts`, `src/lib/llm/fixtures/blog-article.json`, `src/lib/db/drafts*.ts`, `supabase/migrations/20261223160000_drafts_clear_error.sql`, `eslint.config.mjs`, `docs/setup.md` |
| 2026-12-23 | 3 | done: Blog draft on topic cards (Writing… → "Draft ready for … · Open draft" notice that outlives the card, failed + Retry, refused, live draft → Open draft, 5-minute polling on the Trigger.dev path), live drafts read in one query, shared `usePoll` (Search now keeps its 2 s / 2 min); checked with Playwright on the local DB; 478 tests green | `src/features/blog/{topic-blog-*,use-blog-draft}.ts(x)`, `src/lib/use-poll.ts`, `src/features/topics/*`, `src/lib/db/drafts.ts` (+ test), `src/features/scout/use-scout-search.ts` |
