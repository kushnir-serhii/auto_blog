# Setup

Everything the owner connects by hand: accounts, keys, migrations. Agents add a row here whenever a spec needs something new; they never create accounts or use real keys themselves.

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

## Edge Functions to deploy
Owner only; agents never deploy or call them.

| Function | Spec | What it does | Deploy | Local |
| --- | --- | --- | --- | --- |
| `embed` | 004 | gte-small embeddings (384 dims, `Supabase.ai.Session`) for the `supabase_gte` duplicate check; POST `{ input: string[] }` (1–64 texts, ≤ 2,000 chars each) → `{ embeddings }` | `pnpm exec supabase functions deploy embed` | `pnpm exec supabase functions serve embed` (while the local stack runs) |
