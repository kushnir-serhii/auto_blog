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

## Migrations to apply
None yet.
