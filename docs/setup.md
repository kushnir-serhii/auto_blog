# Setup

Everything the owner connects by hand: accounts, keys, migrations. Agents add a row here whenever a spec needs something new; they never create accounts or use real keys themselves.

## Accounts and keys

| Service | Needed from spec | Env vars | Notes |
| --- | --- | --- | --- |
| Supabase | 002 | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | free tier; pgvector extension |
| Trigger.dev | 004 | `TRIGGER_SECRET_KEY`, `TRIGGER_PROJECT_REF` | free tier ($5/mo usage) |
| Claude API | 004 | `ANTHROPIC_API_KEY` | Haiku 5.5 / Sonnet 5.5 |
| Telegram bot | 005 | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | create via @BotFather |
| Vercel | deploy | — | Hobby while single-user |

## Local Supabase (Docker)
1. Start Docker Desktop (its data lives on `D:\Docker\DockerDesktopWSL`).
2. `pnpm db:start`, then copy the API URL (`http://127.0.0.1:54321`), the anon key and the service role key from its output into `.env.local`.
3. `pnpm db:types` after every migration; `pnpm db:stop` when done (the volume stays).
- Only one local Supabase can hold the default ports: stop another one with `supabase stop --project-id <id>`. Studio is on 54323, Mailpit on 54324.
- The CLI is pinned at 2.98.2 (newer versions crash pnpm on Windows); ignore its "new version" notice.

## Migrations to apply
None yet.
