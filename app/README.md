# Round v2 (the new build)

Work in progress on the `rebuild` branch. The current site at the repo root stays live on GitHub Pages until this one reaches parity. Plan: [`docs/rebuild/ROADMAP.md`](../docs/rebuild/ROADMAP.md). Brand: [`docs/rebuild/BRAND.md`](../docs/rebuild/BRAND.md).

## Stack (chosen 8 Dec 2026)

Astro + TypeScript, deployed as one Cloudflare Worker that serves the pages and the API. D1 for all data, R2 for bag photos. Free tier, no Supabase.

## Running it

```sh
cd app
npm install
npm run dev      # http://localhost:4321
npm run check    # type check
npm run build
```

## Layout (the parts not built yet are planned)

```
app/
  astro.config.mjs        Cloudflare adapter
  wrangler.jsonc          D1 (new 'round' database, separate from the live v1 one) + R2 bindings
  db/
    migrations/0001_v2.sql  v2 data model (draft)
    migrate-v1.ts         copies data/*.json and v1 reviews into v2 tables
  public/
    fonts/                Outfit 400/600 (from assets/fonts)
    icons/                favicon, app icon
  src/
    brand/
      tokens.css          colour, type, shape, motion tokens
      mark.ts             cup, lockup, drawCup (ported from assets/round.js)
      colour.ts           bag colour detection, contrast fixes (3:1 on white, 4.5:1 on Midnight)
      icons.svg           line icon sprite
    layouts/Base.astro    header (lockup at 30 px), menu, theme toggle, footer
    components/           CoffeeTile, Cup, RatingForm, StatusChip, Globe, ...
    pages/
      index.astro         the record
      coffee/[number].astro
      rate/[number].astro
      manage.astro        members only: status, turns, placeholders
      cards.astro         card maker
      globe.astro
      about.astro
      api/                reviews, coffees, turns, login, lookup, image, reviews.csv
    lib/
      db.ts, auth.ts, lookup.ts (from worker/src), card-layout.ts (shared by preview and PDF)
  tests/                  contrast, seat angles, card layout, lookup parsing
```

## Deploys

Cloudflare Workers Builds deploys the Worker `round-app` from this folder on every push to the `rebuild` branch (build `npm run build`, deploy `npx wrangler deploy`). Address until the domain is chosen: https://round-app.migsousa2.workers.dev. Database: D1 `round`. Check a deploy with `npm run smoke -- https://round-app.migsousa2.workers.dev`.
