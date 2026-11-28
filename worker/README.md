# Cloudflare Worker

Saves the group's reviews in Cloudflare D1 and serves them to the site, looks up roaster links, and saves new coffees from the card maker into this repo. Free plan.

| Route | What |
| --- | --- |
| `GET /api/reviews` | `{scale, reviews:[...]}`, optional `?number=01`. Public; with a login it also returns `me` and `mine` on each review |
| `GET /api/reviews.csv` | One row per review, for Google Sheets: `=IMPORTDATA("https://<worker>/api/reviews.csv")` |
| `GET /api/members` | `{members:[names]}` for the log-in name picker |
| `POST /api/login` | `{name, passcode}` → `{ok, token, name}`. The token goes in `Authorization: Bearer <token>` on later calls (90 days). Wrong tries: 8 per 15 minutes per IP and 12 per name, then 429 |
| `GET /api/me`, `POST /api/logout` | Who the token belongs to; end the session |
| `POST /api/reviews` | Save a review (needs a login). Always saved under the logged-in person's name. One per person per coffee; saving again replaces it |
| `POST /api/coffees` | Save a coffee from the card maker (needs a login). Commits `data/coffees.json` and the bag photo (`assets/bags/NN-name.jpg`) to `main` in one commit; Pages republishes in a minute or two. A number already on the site answers 409 unless `replace` is set. See `src/coffees.js` |
| `POST /api/coffees/remove` | Take a coffee off the site (needs a login): removes its entry and bag photo (unless another coffee uses it) in one commit. If it has ratings, answers 409 with the count unless `withReviews` is set; then deletes those ratings from D1 too |
| `GET /api/lookup?url=` | Draft card fields (needs a login) from a roaster's product link: `{ok, source, name, roaster, details:[[label,value]], tastingNotes, origins, image, images}`. Cached for an hour |
| `GET /api/image?url=` | A product photo (needs a login) passed through (images only, up to 8 MB) so the card maker can read its colours |

- Database: D1 `coffee-exchange` (id in `wrangler.toml`), table from `migrations/0001_reviews.sql` (already applied to the live database).
- Allowed sites (CORS): ms-runs.github.io and localhost. The site is standalone (not embedded on migsousa.com).
- Logins: each friend has a personal passcode (`migrations/0004_logins.sql`: tables `reviewers`, `sessions`, `login_fails`). Passcodes are 16 random letters and digits (shown as `abcd-efgh-jkmn-pqrs`) and only their SHA-256 is stored, so nobody can read them back. There are no signups: people exist only as rows in `reviewers`. The site menu's Log in item (pick your name, enter the passcode) logs in once per device; Rate a coffee and Card maker only show in the menu once logged in, and both pages are `noindex`. `migrations/0005_login_name.sql` adds the name to the failed-tries log.
  - Add a friend: make a passcode, hash its lower-case letters and digits (`printf '%s' abcdefghjkmnpqrs | shasum -a 256`), then `INSERT INTO reviewers (name, key, pass_sha256) VALUES ('Name', 'name', '<hash>');` (`key` = lower-case name).
  - Reset a passcode: `UPDATE reviewers SET pass_sha256 = '<new hash>' WHERE key = 'name'; DELETE FROM sessions WHERE reviewer_id = (SELECT id FROM reviewers WHERE key = 'name');`
  - Lock someone out: `UPDATE reviewers SET active = 0 WHERE key = 'name';` (their sessions stop working at once).
- The pages find the Worker through `assets/config.js` (`window.CX_API`). Empty means the review page falls back to copy and paste.

## Saving coffees: one-time setup

The Worker writes to GitHub with a token, kept as a Worker secret (never in the repo):

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   Repository access: **Only select repositories** → `ms-runs/coffee-exchange`. Permissions: **Contents: Read and write** (Metadata read-only is added for you). Pick the longest expiry and note the date.
2. Cloudflare dashboard → Workers & Pages → `coffee-exchange` → Settings → Variables and Secrets → Add → Type **Secret**, name `GITHUB_TOKEN`, paste the token → Deploy.

Until the secret is there, `POST /api/coffees` answers 503 and the card maker says to use Copy JSON. When the token expires, saving shows "The token on the Worker may have expired": make a new one and replace the secret.

Commits show as made by the token's owner, with the message `Add coffee 03: <name>, picked by <name>`.

## Deploy

Live at https://coffee-exchange.migsousa2.workers.dev (deployed 17 Nov 2026).

Connected to GitHub through Cloudflare Workers Builds: Workers & Pages → Create → Import a repository → `ms-runs/coffee-exchange`, root directory `worker`. Every push to `main` that touches `worker/` redeploys.

Local: `npx wrangler d1 migrations apply coffee-exchange --local` then `npx wrangler dev`.

## Manual checks and fixes

- Read: the Google Sheet above (refreshes about every hour), or open `/api/reviews.csv`.
- Fix or delete a review: Cloudflare dashboard → Storage & Databases → D1 → `coffee-exchange` → Console, e.g. `DELETE FROM reviews WHERE number = '01' AND by_key = 'ben';`

## Roaster lookup (`src/lookup.js`)

Reads the Shopify feed (`<product link>.json`) and the product page together:

- **Name and roaster:** feed title and vendor; a generic vendor ("My Store") falls back to the page's `og:site_name` or title. Bracketed origins and `| Espresso blend` suffixes come off the name (the suffix becomes a Style row).
- **Details:** `Label: value` lines (Origin, Blend/Components, Process, Variety, Altitude, Roast, Harvest, Producer) in the description first, then the page. Several origins collapse to countries; altitudes become one range.
- **Fallbacks:** countries named in the description or a "Coffee profile" section; washed/natural words for process; roast words or tags.
- **Tasting notes:** a labelled line, a "Tasting notes" heading with short lines under it, or prose like "we are tasting …" / "layers of …".
- Page forms, variant pickers and shop text ("sold out") are skipped. Countries match case-sensitively, so a shop's initials (e.g. DRC) don't count.

Checked on Carter Coffee, Little Wolf, Deeper Roots and Seattle Coffee Gear (Nov 2026). Retailers (like Seattle Coffee Gear) give less than the roaster's own shop.
