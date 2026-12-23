# Coins & costs (prices checked Dec 2026)

## Coin rules
- 1 coin = $0.01 retail; retail ≈ 3× provider cost (retries, failures, fees).
- Flow: estimate → `hold` → run → `charge` actual (from API usage) → `release` remainder.
- `super_admin` skips balance checks, but `usage_events` is always written.

## Unit prices
- Claude Sonnet 5.5: $2 / 1M input, $10 / 1M output
- Claude Haiku 5.5: $0.10 / 1M input, $0.50 / 1M output (prompts ≤100k)
- Claude web search: $10 / 1,000 searches (+ tokens); web fetch: no extra fee
- Voyage `voyage-3.5-lite` embeddings: $0.02 / 1M tokens (first 200M tokens free; `usage_events` logs list price so runs stay comparable)
- Supabase gte-small embeddings (Edge Function `embed`): $0 on the Edge Function free tier (logged with cost 0 and its units)
- Flux schnell (fal): ~$0.003 / MP; Flux 2 pro: ~$0.03 / image
- Veo 3.1: $0.05/s (Lite 720p) … $0.40/s (Standard, audio)
- Instagram Graph API, Telegram Bot API, GitHub Actions (public repo): free

## Price per feature
| Feature | Model | Cost | Coins |
|---|---|---|---|
| Topic Scout run | Haiku 5.5 scoring + embeddings dedupe (no web search) | ~$0.002–0.01 | 1–3 (hold 5) |
| Deep research | Sonnet 5.5 + ~5 searches | ~$0.20 | 60 |
| Blog article (~1.5k words) | Sonnet 5.5 | ~$0.06 | 20 |
| IG caption + carousel script | Haiku 5.5 | <$0.01 | 3 |
| Image, draft | Flux schnell | ~$0.003 | 2 |
| Image, final | Flux 2 pro | ~$0.03 | 10 |
| Carousel (5 images) | Flux 2 pro | ~$0.15 | 45 |
| AI clip 8 s, budget | Veo 3.1 Lite | ~$0.40 | 120 |
| AI clip 8 s, premium | Veo 3.1 + audio | ~$3.20 | 960 |
| Reel template render | Remotion | ~$0 | 5 |
| Publish IG / push blog | Graph API / GitHub | $0 | 0 |

## Monthly estimate (owner MVP)
- Scout only, per brand: ~$0.06–0.30/mo (daily) – ~$0.25–1.20/mo (4×/day)
- Full use (8 articles, 12 carousels, 4 Reels): ~$8–10/mo; with premium video ~$20
- Infra: $0 on free tiers. When charging users: Vercel Pro ($20/mo, Hobby is non-commercial) + Stripe fees.
