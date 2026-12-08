# Round (coffee exchange)

- The current site is at the repo root (vanilla JS on GitHub Pages) with the API in `worker/` (Cloudflare Worker + D1). See README.md.
- A replacement is being built in `app/` on the `rebuild` branch. Read `docs/rebuild/ROADMAP.md` for the plan and backlog, and `docs/rebuild/BRAND.md` before any UI work.
- Do not delete or rewrite the current site while the rebuild is in progress.
- Brand: one blue (#1A3FA0), Outfit 400/600 only, sentence case, no exclamation marks or emoji, coffees named "Coffee 01", "Picked by <name>".
- Free Cloudflare services only; no Supabase.
- Never commit passcodes. Only SHA-256 hashes live in D1.
