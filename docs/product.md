# Product

## Goal
1. Keep the Calmisu blog and the freelancer Instagram fed with fresh, relevant topics and drafts.
2. Showcase AI-based workflow skills (agents, tool use, scheduling, cost tracking).
3. Later: SaaS for paying users, billed in coins.

## Core (always on): Topic Scout
- Runs on a schedule per brand (e.g. daily or every 6h) or on demand with a custom prompt.
- Must be **fast** (target 10–20 s per run) and **cheap**.
- Steps: fetch sources in parallel (RSS, Google News RSS, Reddit JSON, 2–3 web searches) → dedupe vs past topics (pgvector) → Haiku scores against brand niche → top 3–5 topics with one-line angle + sources.
- Saves findings to the dashboard **Topics inbox** with actions:
  `Blog` · `IG` · `Save` · `Skip` — module actions shown only for enabled modules.
- Telegram alerts with the same buttons are **out of MVP** (spec 005, later).

## Optional modules (toggle per brand, default OFF)
| Module | What it does |
|---|---|
| deep_research | Sonnet + web search, structured research brief |
| blog_writer | Markdown article + frontmatter + SEO → commit to site repo → GitHub Actions build |
| ig_post | Caption, hashtags, carousel script; publish via Instagram Graph API |
| image_gen | Covers, carousel slides (Flux via fal.ai) |
| video_gen | Reels: Remotion templates + optional AI b-roll (Veo 3.1 Lite / Kling) |
| threads_post | Later |

## Approval
- Every draft lands in an approval queue in the dashboard (Telegram later).
- Actions: approve, edit, regenerate, reject. Auto-publish is not in MVP.
- Calmisu is wellness/anxiety content — no medical claims; human review mandatory.
- AI-generated media is labeled (`is_ai_generated=true` on Instagram).

## Roles
`super_admin` (owner, no balance check, usage still logged), `admin` (manage users, brands, coins, ledger), `user` (own brands, spends own coins).
