# Setup

Everything the owner connects by hand: accounts, keys, migrations. Agents add a row here whenever a spec needs something new; they never create accounts or use real keys themselves.

## Owner checklist (pending)
Everything the agents built but couldn't switch on without you, in the order to do it. Tick items off here; details are in the sections below. Agents append to this list; they never do these steps.

- [ ] **Supabase project** (002): create it, set the env vars in Vercel and Trigger.dev, follow "Production auth", create yourself as `super_admin`.
- [ ] **Apply migrations** (002–007): every row of "Migrations to apply", in order.
- [ ] **Claude API key** (004): `ANTHROPIC_API_KEY` in the Trigger.dev project env (and Vercel while Search now runs inline).
- [ ] **Voyage AI key** (004): `VOYAGE_API_KEY` in the Trigger.dev env, for the `voyage` duplicate check (the default).
- [ ] **Edge Function `embed`** (004): `supabase functions deploy embed`, only if you use the gte-small duplicate check.
- [ ] **Trigger.dev** (004): create the project, set `TRIGGER_PROJECT_REF`, run `pnpm trigger:deploy`; in its env set `SUPABASE_*`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `SCOUT_SOURCES=live`. Then `TRIGGER_SECRET_KEY` + `TRIGGER_PROJECT_REF` in Vercel so Search now hands runs to Trigger.dev (inline runs of 10–20 s can hit Vercel's time limit).
- [ ] **Turn a schedule on** (004): on each brand page pick a cadence, run time and time zone.
- [ ] **Dedupe eval** (004): `pnpm eval:dedupe --live` with the keys; copy the best thresholds into `src/features/scout/dedupe/dedupe-thresholds.ts`.
- [ ] **Review defaults decided without you** (006): `docs/specs/006-topics-inbox.md` → Open questions.

## Accounts and keys

| Service | Needed from spec | Env vars | Notes |
| --- | --- | --- | --- |
| Supabase | 002 | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | free tier; pgvector extension |
| Trigger.dev | 004 | `TRIGGER_SECRET_KEY`, `TRIGGER_PROJECT_REF` | free tier ($5/mo usage) |
| Claude API | 004 | `ANTHROPIC_API_KEY` | Haiku 5.5 / Sonnet 5.5 |
| Voyage AI | 004 | `VOYAGE_API_KEY` | embeddings for the `voyage` duplicate check (`voyage-3.5-lite`, 512 dims); free tier: first 200M tokens. Empty = fixture vectors, no network. Set it in the Trigger.dev project env (and `.env.local` only to try it live). |
| Topic Scout sources | 004 | `SCOUT_SOURCES` | `live` = fetch the real RSS / Reddit / Google News sources (no keys needed); unset or anything else = canned fixtures, no network. Set `SCOUT_SOURCES=live` in the Trigger.dev project env only; leave it unset locally and in CI. Reddit may answer 403 / 429 from cloud IPs: the run reports it per source and goes on. |
| Telegram bot (later, not MVP) | 005 | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | create via @BotFather |
| Vercel | deploy | — | Hobby while single-user |

## Local Supabase (Docker)
1. Start Docker Desktop (its data lives on `D:\Docker\DockerDesktopWSL`).
2. `pnpm db:start`, then copy the API URL (`http://127.0.0.1:55321`), the anon key and the service role key from its output into `.env.local`.
3. `pnpm db:owner <email>` once (creates you as `super_admin` + the two brands with their real prompts, and an inactive scout schedule with default sources for each; re-runs never overwrite edits), then sign in at `http://localhost:3000/login` with the link from Mailpit (`http://127.0.0.1:55324`).
4. `pnpm db:types` after every migration; `pnpm db:stop` when done (the volume stays).
- Own ports (553xx) so it runs next to other local Supabase projects: API 55321, DB 55322, Studio 55323, Mailpit 55324, analytics 55327.
- The CLI is pinned at 2.98.2 (newer versions crash pnpm on Windows); ignore its "new version" notice.

## Production auth (Supabase project)
1. Authentication → Sign In / Providers: email on, **Allow new users to sign up: off**.
2. URL configuration: Site URL = the dashboard URL; redirect URLs: `https://<domain>/auth/callback` and `https://<domain>/auth/callback?next=**` (Supabase matches the query string too).
3. Create the owner (Authentication → Users → Add user, email confirmed), then in the SQL editor:
   ```sql
   update public.profiles set role = 'super_admin'
   where id = (select id from auth.users where email = '<owner email>');
   ```
4. Locally the same is `pnpm db:owner <email>` (also seeds the two brands).

## Migrations to apply
Apply in this order to the Supabase project (SQL editor, or `supabase db push` by the owner). Locally `pnpm exec supabase db reset` applies them all.

| Migration | Spec | What it does |
| --- | --- | --- |
| `20261222120000_core_schema.sql` | 002 | profiles, brands, modules, schedules, topics, drafts, Telegram links; RLS |
| `20261222130000_jobs_usage_ledger.sql` | 002 | jobs, usage events, append-only coin ledger and coin functions |
| `20261222140000_scout_schedule_per_brand.sql` | 003 | one scout schedule per brand, cron not blank |
| `20261222140100_create_brand_function.sql` | 003 | `create_brand()`: brand + all modules off + inactive schedule in one transaction |
| `20261223100000_topic_scout.sql` | 004 | `topics.job_id`, `topic_embeddings` (pgvector, per provider) + `match_brand_topics()`, schedule run hour / time zone / dedupe, `jobs.result` |
| `20261223120000_one_scout_run_per_brand.sql` | 006 | one queued / running scout job per brand (partial unique index; older duplicates are marked failed first), `topics.status = 'used'` settable by the service role only (trigger) |
| `20261223140000_blog_writer.sql` | 007 | `drafts.owner_id` / `job_id` / `updated_at` / `published_at` / `error` / `topic_status_before`, one live blog draft per topic (partial unique index), owners may only approve / unapprove / edit while in review (trigger, column grants, no insert / delete), `reject_draft()` (draft rejected + topic back to saved) |
| `20261223160000_drafts_clear_error.sql` | 007 | an owner's edit / approve / unapprove clears `drafts.error` (the "Regenerate failed" note on a draft that kept its previous article) |

## Edge Functions to deploy
Owner only; agents never deploy or call them.

| Function | Spec | What it does | Deploy | Local |
| --- | --- | --- | --- | --- |
| `embed` | 004 | gte-small embeddings (384 dims, `Supabase.ai.Session`) for the `supabase_gte` duplicate check; POST `{ input: string[] }` (1–64 texts, ≤ 2,000 chars each) → `{ embeddings }` | `pnpm exec supabase functions deploy embed` | `pnpm exec supabase functions serve embed` (while the local stack runs) |

## Dedupe eval (`pnpm eval:dedupe`)
Compares the three duplicate checks (`basic`, `voyage`, `supabase_gte`) on the labeled pairs in `evals/dedupe/dataset.json` (80 hand-written EN / UK pairs: same story reworded, same link with tracking / `www` / trailing-slash variants, same topic but a different story, unrelated). Spec 004 slice 8.

- `pnpm eval:dedupe` — fixture mode: every provider uses hashed fixture vectors even when keys are set, no network. It checks the harness only; its thresholds mean nothing.
- `pnpm eval:dedupe --live` — **owner only**, real embeddings. Needs `VOYAGE_API_KEY` for `voyage`, and `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` with the `embed` Edge Function reachable for `supabase_gte` (deployed, or `pnpm exec supabase functions serve embed` next to the local stack). The script reads `.env.local` and refuses to start when a chosen strategy's env is missing. One run embeds ~150 short texts per strategy (~4k tokens ≈ $0.0001 on Voyage, $0 on gte).
- `--strategy <id>` (repeatable; default all three), `--threshold <0..1>` (report at that value instead of the best one).
- Live cost is **printed, not written to `usage_events`** (the eval has no job or owner to attach it to; deviation from the spec's "logged when a DB is configured").

Reading the report: the terminal table and `evals/dedupe/results/<timestamp>.md` (+ `.json`, git-ignored) show per strategy the `current` row (the value in `DEDUPE_THRESHOLDS`) and the `best` row (highest F1 over 0.70–0.95, tie → higher precision), with precision / recall / F1 / accuracy, TP/FP/FN/TN, embedding latency, tokens and cost; then per-kind rates (recall for the duplicate kinds, false-positive rate for "same topic" and "unrelated") and the full sweep. A false positive drops a genuinely new topic, so prefer a threshold with a low "same topic" FP rate even at a little less recall. To adopt a value, change `DEDUPE_THRESHOLDS` in `src/features/scout/dedupe/dedupe-thresholds.ts` (run `pnpm test`); to switch a brand's strategy, use its Duplicate check select.
