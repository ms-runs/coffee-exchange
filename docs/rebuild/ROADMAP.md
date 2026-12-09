# Round rebuild: findings and roadmap

Written 8 Dec 2026. This plans the replacement for the current Round site (`ms-runs/coffee-exchange`, live at https://ms-runs.github.io/coffee-exchange/). Nothing in the current site is deleted or changed by this plan: the new build lives in `app/` on the `rebuild` branch until it is ready to take over.

Brand rules for the new build: [`BRAND.md`](BRAND.md). Data model draft: [`../../app/db/migrations/0001_v2.sql`](../../app/db/migrations/0001_v2.sql).

## 1. What exists today

**The idea.** Round is a coffee club for four friends, one per city: Sergio (Barcelona), Francisco (New York), Ben (Cincinnati) and Miguel (London). On each turn one person picks one or two coffees and posts a bag of each to the other three, with a printed A6 card. Everyone tastes and rates it, and the record keeps score. Later, maybe a multi-roaster bar and goods.

**Where things live.**

| What | Where |
| --- | --- |
| Code, data, docs | GitHub `ms-runs/coffee-exchange` (public), 41 commits, 11 Nov to 8 Dec 2026 |
| Site | GitHub Pages, vanilla JS, no build step |
| API | Cloudflare Worker `coffee-exchange.migsousa2.workers.dev`, D1 database `coffee-exchange` |
| Brand guidelines | `Round brand guidelines.pdf` (v1.0, Nov 2026, 35 pages) in the Coffee-Exchange folder |
| Brand files | `round-tape-A.svg` (parcel tape), app icons and fonts in `assets/` |
| Passcodes | `coffee-exchange-passcodes.xlsx` in the Coffee-Exchange folder (private; only hashes are in D1) |
| Earlier design work | Claude artifacts: brand identity routes, logo ideas, colour palettes, labels canvas, brand system, project brief |
| Parked idea | `Factory Idea/` (Factory Coffee "ff" steam logo): not part of Round |

**Pages and features today.**

| Page | What it does | State |
| --- | --- | --- |
| Home (`/`) | The record: a grid of cups by number, a page per coffee with its ratings, the globe beside it, an empty "next turn" cup | Draft |
| Card maker (`/cards/`) | Paste a roaster link to fill a card (Shopify `.json` + page scraping), bag photo with colour detection, A6 and 4-up A4 PDF via jsPDF, saves the coffee to the repo through the Worker | Working |
| Rate a coffee (`/ratings/?coffee=02`) | Score out of 10, verdict, tasting chips, five-step profile, brew method and recipe, "buy again", notes; saves to D1 | Working |
| Globe (`/globe/`) | Dot globe with cup pins on the four seats, swap routes, local times; "coffees we've tried" lights origin countries | Working |
| About (`/about/`) | Who we are and how a turn works | Bios empty |
| Log in | Pick your name, enter personal passcode, 90-day token | Working |

**Data today.** Three coffees in `data/coffees.json` (8 Dec: Miguel confirmed only Companion is real; in v2 it is Coffee 01, picked by Miguel, in the post, and the other two are dropped): 01 Alchemy (Deeper Roots), 02 Companion (Little Wolf), 03 Bread & Butter (Carter). All three say "picked by Miguel" as placeholders. `data/reviews.json` and `data/rounds/` are empty. Reviews live in D1. People and seats are in `data/people.json` and `data/cities.json`.

## 2. Pain points the rebuild should fix

1. **No idea of status.** A coffee is just an entry in a JSON file. There is no way to say whether it is planned, in the post, being tasted or done, who has tasted it, or which turn it belongs to. This is why it is hard to see which coffees we have actually tasted.
2. **Placeholders mixed with real data.** All three coffees carry Miguel as a stand-in picker, 01 has no bag photo and links to a retailer, bios are empty, and the home page always shows a "next turn" tile. There is no way to mark something as a draft so it stays off the public record.
3. **Two sources of truth.** Coffees are JSON in Git, written by the Worker with a GitHub token that expires and takes a minute or two to republish. Reviews are in D1. Editing or removing a coffee means a commit.
4. **Big single-file pages.** Globe 92 KB, card maker 68 KB, ratings 48 KB, home 26 KB, each with its own inline CSS and JS. The menu, login and layout are repeated in every page. No types, no tests.
5. **No turns.** The brand is built on "whose round is it?", but turns are not modelled anywhere, so the site cannot show whose turn is next, sweep the handle to the next picker, or group coffees by turn.
6. **No domain.** The site lives on a github.io address. The brand guide lists "domain and handles secured" as a next step.
7. **Brand roll-out left open.** Trademark search, group sign-off, Pantone values and the default handle question are still open (guide page 34).

## 3. Decisions to confirm

| Decision | Recommendation | Why |
| --- | --- | --- |
| Stack | **Chosen 8 Dec 2026:** Astro + TypeScript, deployed as one Cloudflare Worker that serves the pages and the API | Shared layouts and components stop the copy-paste between pages; Astro outputs plain HTML so pages stay fast; the existing vanilla JS (mark, globe, card layout) moves in as modules with little change |
| Data | Everything in D1 (people, seats, turns, coffees, reviews); bag photos in R2 | One source of truth, no GitHub token, edits show instantly, and status becomes a column |
| Hosting | Stay on free Cloudflare; no Supabase | Same constraint as before; Worker, D1 and R2 free tiers cover a group of four many times over |
| Domain | Buy through Cloudflare Registrar (at-cost pricing) and point it at the Worker | See section 5 |
| Old site | Keep live on GitHub Pages until the new one reaches parity, then redirect | Nothing is lost while we build |

## 4. Prioritized backlog

Priority: **P0** needed before the new site can replace the old one, **P1** soon after, **P2** later.

### Phase 0: set up (P0)

- [x] Confirm the stack (Astro + TypeScript on Cloudflare, chosen 8 Dec 2026).
- [x] Scaffold Astro 7 + TypeScript (strict) in `app/` with `@astrojs/cloudflare` 14 and `wrangler.jsonc`. `npm run dev`, `npm run build`, `npm run check` work.
- [ ] Create the v2 D1 database (`npx wrangler d1 create round`) and put its id in `app/wrangler.jsonc`.
- [x] Brand layer: `tokens.css`, `base.css`, Outfit 400/600 in `public/fonts`, the mark as a typed module (`src/brand/mark.ts`).
- [x] First record page (`src/pages/index.astro`) reading today's JSON through `src/lib/seed.ts`.
- [x] Base layout (`src/layouts/Base.astro`): header with the horizontal lockup (30 px, small cut), menu, theme toggle (system first), footer. Every page uses it.
- [x] D1 schema v2 (`app/db/migrations/0001_v2.sql`, `0002_auth.sql`) and `npm run db:seed`, which imports today's coffees, people and seats into local D1. Reviews still to copy from the live database.
- [x] Move bag photos to R2.
- [x] Checks: `npm run check`, `npm test` (vitest: colour contrast, bag colours, the mark), CI in `.github/workflows/rebuild-ci.yml`. Card layout tests come with the card maker port.

### Phase 1: the record and managing coffees (P0)

- [x] **Coffee status (API):** draft, planned, in the post, tasting, tasted, archived; drafts only visible to members (`POST /api/coffees/NN/status`).
- [x] **Turns:** a turn has a picker, a date posted and the coffees in it. The next turn follows the seat order (Cincinnati, New York, London, Barcelona) unless changed.
- [x] **Manage page** (members only): list of every coffee with its status, picker, turn and who has rated it; change status in one tap; edit or remove a coffee; mark placeholders as drafts.
- [x] **Who has tasted it:** each coffee shows which of the four have rated it, and the home page shows "waiting on Ben and Sergio" for coffees still being tasted.
- [x] **Record page:** grid of cups, number in the coffee colour, handle at the picker's seat; the empty cup for the next turn shows only when a turn is open; filter by status and picker.
- [x] **Coffee page:** card details, bag photo, ratings in plain numbers (no stars), average and spread.
- [x] **Clean up placeholders:** set the real picker for 01, 02 and 03 (or move them to drafts), replace 01's retailer link with Deeper Roots' own page, add 01's bag photo, write the four bios. Needs answers from Miguel.

### Phase 2: parity with today (P0)

- [x] **Rate a coffee:** port the form (score, verdict, chips with roaster notes dotted, five-step profile, brew and recipe, buy again, notes), one action per screen on phones, 44 px targets, drafts saved on the phone.
- [x] **Card maker:** port the Swiss-grid A6 card and jsPDF export with Outfit embedded, roaster lookup, bag colour detection (3:1 on white), 4-up A4 with cut guides (dotted, very light `#E4E9F3`, 0.25 mm round dots every 1.2 mm, so miscuts barely show; Miguel's ask, 8 Dec 2026, live in PR #9). Saves straight to D1 and R2 instead of Git. Add the QR code that opens the coffee's rating page.
- [x] **Globe:** port as a component; cups at seats; "coffees we've tried" view reads from the API.
- [x] **Log in:** keep personal passcodes and the existing hashes (the reviewers table carries over), members-only menu items.
- [x] **About:** who we are, how a turn works, from the people table.
- [x] **CSV export** for the Google Sheet (`/api/reviews.csv`) keeps working.

### Phase 3: domain and launch (P0)

Step-by-step: [`LAUNCH.md`](LAUNCH.md). Data copy: `npm run db:copy-v1` (v1 Companion ratings, numbered 02 there, become Coffee 01). Smoke test: `npm run smoke -- <url>`.


- [ ] Pick and buy a domain (section 5), attach it to the Worker, HTTPS on.
- [ ] Favicon (micro cut at 16 px, small cut at 32), app icon, social preview image.
- [ ] Redirect the old github.io pages to the new domain, update the README and the globe embed snippet.
- [ ] Send each friend their passcode privately (the sheet shows none sent yet).

### Phase 4: brand details and polish (P1)

- [ ] The handle sweep: when a new turn starts, the handle sweeps to the next picker's seat (240 ms ease-out); loading spinner is the cup turning once every 1.2 s; both snap with Reduce Motion.
- [ ] Every component has default, hover, focus, loading, disabled, error and empty states drawn before it is built.
- [ ] Voice pass over every string: sentence case, no exclamation marks, no emoji, the seven words used the same way (Round, a turn, Coffee 01, Picked by, the record, seat, rate).
- [ ] Dark mode check: coffee colours lifted to 4.5:1 on Midnight; printed cards stay white.
- [ ] Check the muted grey: the guide says `#6B7590`, the current site uses the darker `#5F6984`. Pick one.

### Phase 5: later (P2)

- [ ] Roaster lookup for non-Shopify shops; roaster directory.
- [ ] Notifications ("your turn", "a bag is on its way") by email.
- [ ] Sergio's Cafecito journal: link or import his ratings.
- [ ] Print kit: post label, 40 mm sticker, tape (`round-tape-A.svg`) as downloadable files.
- [ ] Bar menu board ("On the bar this week") for the possible bar.

### Brand roll-out, outside the code (from guide page 34)

- [ ] Trademark search for "Round" in the UK, EU and US (Troca is the fallback).
- [ ] Domain and social handles.
- [ ] Group sign-off: Sergio, Francisco and Ben have not seen the guide yet.
- [ ] Default handle: three o'clock is also London's seat; swap if the group minds.
- [ ] Pantone and CMYK for Atlantic blue from a printer's drawdown.

## 5. Domain options

Checked on Cloudflare Registrar on 8 Dec 2026. Cloudflare sells at cost; the first price is the first year where there is an offer, then the renewal.

| Domain | First year | Renews | Notes |
| --- | --- | --- | --- |
| **roundcoffeeclub.com** | $11.17 | $11.17 | Recommended. A .com, says what it is. The guide avoids "Round Coffee Club" as a name in copy, but a domain is fine |
| whoseround.coffee | $37.20 | $37.20 | The brand's own question; pricier |
| roundcoffee.uk | $5.30 | $5.30 | Cheap, but reads as UK-only for a group in two countries |
| roundcoffee.org | $8.50 | $11.20 | |
| roundcoffee.app | $8.20 | $14.20 | |
| roundcoffee.dev | $8.20 | $12.20 | |
| whoseround.net | $11.86 | $11.86 | |
| trocacoffee.org | $8.50 | $11.20 | Only if the fallback name is used |

Taken: roundcoffee.com, round.coffee, roundtable.coffee, whoseround.com, whoseround.app, roundcoffee.co.uk, trocacoffee.com.

Run the trademark search before buying, and buying needs a Cloudflare account with a payment method, so Miguel does that step.

## 6. Open questions for Miguel

1. Who really picked 01, 02 and 03, and in which turns? Or should they go to drafts?
2. Which domain?
3. Turn length: monthly or quarterly?
4. Should Sergio's Cafecito journal feed into the record?
