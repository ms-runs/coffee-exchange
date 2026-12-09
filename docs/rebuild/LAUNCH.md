# Launch checklist (Round v2)

For Miguel. Each step says what to do, the exact command, and what you should see. Nothing here touches the old site until step 11. Do the steps in order and tick them off.

Run every command from the `app/` folder unless a step says otherwise. Each `wrangler` command in this guide needs the two env settings in front (they turn off telemetry); they are written out so you can paste them as they are. To save typing, set them once per terminal window:

```sh
export ASTRO_TELEMETRY_DISABLED=1 WRANGLER_SEND_METRICS=false
```

Account steps (anything with `--remote`, deploys, the domain) are yours: nobody else has the Cloudflare login. Never paste a passcode into a file, chat or issue. Only the hashes move, and only inside the scripts.

> **Status 9 Dec 2026.** Done through the Cloudflare connector: D1 database `round` created (id `6cd0afe9-b61b-41d9-9694-df49a4a1d855`, already in `app/wrangler.jsonc`), migrations 0001 to 0003 applied, seats, people, the turn and Coffee 01 (Companion, picked by Miguel, in the post) loaded, the four logins and Miguel's Companion rating copied from the old database. R2 is not enabled on the account, so bag photos are stored in D1 for now (steps 2 and 5 are not needed). Next: step 6 (first deploy). The domain (steps 8 and 9) waits until the group has picked one.

## 0. Before you start

- [ ] On the `rebuild` branch with everything merged: `git checkout rebuild && git pull`
- [ ] `cd app && npm ci`
- [ ] `npm run check && npm test && npm run build` all pass.
- [ ] Log in to Cloudflare from the terminal: `npx wrangler login` (opens a browser, click Allow). Check with `npx wrangler whoami`; it should show your account (the one that owns `coffee-exchange.migsousa2.workers.dev`).
- [ ] Optional dry run first: `npm run db:seed && npm run dev`, then in a second terminal `npm run smoke -- http://localhost:4321`. All checks should say `ok`.

## 1. Create the D1 database

```sh
npx wrangler d1 create round
```

It prints a block with a `database_id` (a long code like `a1b2c3d4-...`). Open `app/wrangler.jsonc`, find the `d1_databases` entry and replace `00000000-0000-0000-0000-000000000000` with that id. Keep `"database_name": "round"` and the binding `DB`.

This is a new database. The live v1 database `coffee-exchange` is not touched.

- [ ] Id pasted into `app/wrangler.jsonc`, and committed.
- [ ] Check: dashboard, Storage and Databases, D1 SQL database, you see both `coffee-exchange` and `round`.

## 2. Create the R2 bucket for bag photos

First time only: dashboard, R2 object storage, "Purchase R2 Plan" (the free plan; it asks for a card but the free allowance, 10 GB, is far more than four friends need). Then:

```sh
npx wrangler r2 bucket create round-bags
```

- [ ] Dashboard, R2, you see `round-bags`.
- [ ] `app/wrangler.jsonc` has the R2 binding for `round-bags` (added with the photo feature). If the file has no `r2_buckets` entry yet, stop and ask before deploying, because the pages cannot show photos without it.

## 3. Create the tables and load the starting data

```sh
npx wrangler d1 migrations apply round --remote
```

It lists the migrations (0001_v2, 0002_auth, and any newer ones) and asks to confirm. Type `y`. Then load the seats, people, turns and Coffee 01:

```sh
npm run db:seed:remote
```

This regenerates `db/seed.sql` and runs it on the live `round` database.

- [ ] Check: `npx wrangler d1 execute round --remote --command "SELECT number, name, status FROM coffees"` shows one row: `01`, `Companion`, `posted` (Coffee 01, picked by Miguel, being distributed).
- [ ] Check: `npx wrangler d1 execute round --remote --command "SELECT id, name FROM people"` shows Sergio, Francisco, Ben and Miguel.

The seed is safe to run twice (it replaces rows), but never run it after people have started rating if you have edited coffees on the Manage page: it would put them back to the seed values.

## 4. Copy the logins and ratings from the old site

This brings over each friend's login (name, key and the password hash, so the existing passcodes keep working) and their ratings of Companion.

Export the old database. This only reads from it:

```sh
npx wrangler d1 export coffee-exchange --remote --output v1.sql
```

Run the copy script on the file:

```sh
npm run db:copy-v1 -- v1.sql
```

It prints a report and writes `db/copy-v1.out.sql`. Read the report:

| In the old site | In the new site |
| --- | --- |
| Coffee 02 (Companion) | Coffee 01 |
| Coffee 01 (Alchemy) | Not copied (placeholder) |
| Coffee 03 (Bread & Butter) | Not copied (placeholder) |

Reviewers copied should be 4 (or however many logins exist). Reviews copied is however many ratings of Companion exist. Skipped reviews of Alchemy and Bread & Butter are listed by name; that is expected. If it lists reviews skipped because the person is not in the new `people` table, or a number that is not in the table, stop and ask.

Apply it to the new database:

```sh
npx wrangler d1 execute round --remote --file db/copy-v1.out.sql
```

- [ ] Check: `npx wrangler d1 execute round --remote --command "SELECT name, key, active FROM reviewers"` lists the friends.
- [ ] Check: `npx wrangler d1 execute round --remote --command "SELECT person_id, number, score FROM reviews"` shows ratings under number `01`.
- [ ] Delete the two files that hold hashes once done: `rm v1.sql db/copy-v1.out.sql`. Both are in `.gitignore`, but do not leave them lying around.

You can run step 4 again later (for example just before switching over) to pick up ratings made on the old site in the meantime. It updates rather than duplicates.

## 5. Upload the bag photo

The photo is in the repo at `app/public/bags/01-companion.jpg`. The database row for Coffee 01 points at the key `bags/01-companion.jpg`, so upload it under exactly that name:

```sh
npx wrangler r2 object put round-bags/bags/01-companion.jpg --file public/bags/01-companion.jpg --content-type image/jpeg --remote
```

- [ ] Check: dashboard, R2, `round-bags`, Objects: `bags/01-companion.jpg` is there. (After the first deploy the Coffee 01 page should show the photo too.)

## 6. First deploy

Pick one way. The first is quickest; the second means every merge deploys by itself.

**A. From your terminal**

```sh
npm run deploy
```

It builds the site and deploys the Worker `round-app`. The last line shows its address, like `https://round-app.<your-subdomain>.workers.dev`. Open it.

**B. Workers Builds (deploys from GitHub)**

1. Dashboard, Workers & Pages, Create, "Import a repository", pick `ms-runs/coffee-exchange`.
2. Project name `round-app` (must match `name` in `wrangler.jsonc`).
3. Production branch: `rebuild` while testing, then change it to `main` once the rebuild is merged (Settings, Builds, Branch control).
4. Root directory: `app`
5. Build command: `npm run build` Deploy command: `npx wrangler deploy`
6. Save and Deploy, and watch the build log.

Either way, if the deploy fails with a D1 error, the id from step 1 is wrong or not committed.

- [ ] Worker address opens and shows Coffee 01.

## 7. Smoke test

```sh
npm run smoke -- https://round-app.<your-subdomain>.workers.dev
```

(later the same with your domain). It checks that the home, about, login and Coffee 01 pages load, that Manage and Rate send a logged-out visitor to the login page, that `/api/coffees.json` lists Coffee 01 and that `/api/reviews.csv` has its header row. Every line should say `ok`.

Then by hand, on your phone and your laptop:

- [ ] Home page shows Coffee 01, picked by Miguel, status in the post, with the bag photo.
- [ ] Log in with your own passcode (the same one as the old site). Wrong passcode shows an error, not a crash.
- [ ] After login, the menu shows Manage and Rate. Log out and they disappear.
- [ ] Rate Coffee 01 (score and a note), save, reload: your rating is still there. Open `/api/reviews.csv` and see it as a row.
- [ ] The ratings copied from the old site show on the Coffee 01 page.
- [ ] Manage page: change the status of Coffee 01 and change it back.
- [ ] Dark mode toggle works. No page shows a placeholder or an error.
- [ ] If the Google Sheet uses `IMPORTDATA(".../api/reviews.csv")`, update it to the new address (step 10).

Do not go further until this all passes.

## 8. Buy the domain

Do the trademark search for "Round" first (UK, EU, US; Troca is the fallback, see ROADMAP section 6). Prices from ROADMAP section 5, checked 8 Dec 2026 (check again on the day):

| Domain | First year | Renews | |
| --- | --- | --- | --- |
| **roundcoffeeclub.com** | $11.17 | $11.17 | Recommended |
| whoseround.coffee | $37.20 | $37.20 | The brand's own question |
| roundcoffee.uk | $5.30 | $5.30 | Reads as UK-only |
| roundcoffee.org | $8.50 | $11.20 | |
| roundcoffee.app | $8.20 | $14.20 | |
| roundcoffee.dev | $8.20 | $12.20 | |
| whoseround.net | $11.86 | $11.86 | |

1. Dashboard, Domain Registration, Register Domains. Search the name, Purchase. It uses the card on the account. Leave auto-renew on.
2. Wait for it to appear under Domain Registration, Manage Domains (usually a few minutes). Cloudflare adds the domain to your account as a zone automatically.

- [ ] Domain bought: ______________________

## 9. Attach the domain to the Worker

1. Dashboard, Workers & Pages, `round-app`, Settings, Domains & Routes, Add, **Custom Domain**.
2. Type the domain (for example `roundcoffeeclub.com`), Add Custom Domain. Cloudflare creates the DNS record and the HTTPS certificate itself. It can take a few minutes to say Active.
3. Repeat for `www.<domain>` if you want it to work too (or add a redirect rule from www to the bare domain: Rules, Redirect Rules).

- [ ] `https://<domain>` opens the site with the padlock.
- [ ] `npm run smoke -- https://<domain>` passes.
- [ ] Turn on Always Use HTTPS: dashboard, the domain, SSL/TLS, Edge Certificates.

## 10. Switch the friends over

- [ ] Send each friend their passcode privately (Messages or in person, not the repo). Passcodes are unchanged from the old site.
- [ ] Tell them the new address. Use `https://<domain>/login/` as the link.
- [ ] Update the Google Sheet's `IMPORTDATA` address to `https://<domain>/api/reviews.csv`.
- [ ] Update ROADMAP Phase 3 (tick domain, redirect, README).

## 11. Retire the old site

Do this after at least a day of the new site working for everyone.

### 11a. Redirect GitHub Pages to the new domain

This is a change on `main` in the repo (not on `rebuild`). Do not make it until the new domain is live. The old site is a static site with these pages: `index.html`, `about/index.html`, `cards/index.html`, `globe/index.html`, `ratings/index.html`.

The simplest, safe way: on `main`, add a line at the very top of the `<head>` of each of those five pages, plus a `404.html`, and put the new address in once.

```html
<meta http-equiv="refresh" content="0; url=https://<domain>/">
<link rel="canonical" href="https://<domain>/">
<script>location.replace('https://<domain>' + ({'/coffee-exchange/about/':'/about/','/coffee-exchange/globe/':'/globe/','/coffee-exchange/ratings/':'/rate/01/','/coffee-exchange/cards/':'/'}[location.pathname] || '/'));</script>
```

Notes on that:

- The script goes to the matching new page where there is one, and the meta refresh is the fallback if scripts are off. Old rating links like `/ratings/?coffee=02` should land on `/rate/01/` because Companion is now 01; if you want that exact, add a line mapping `?coffee=02` to `/rate/01/`.
- `404.html` at the repo root with the same three lines catches any other old address under `ms-runs.github.io/coffee-exchange/`. GitHub Pages serves it for unknown paths.
- Keep the old files (do not delete them). They stay in history and the redirect needs them to exist.
- Commit to `main`, wait a minute or two for Pages to republish, then open `https://ms-runs.github.io/coffee-exchange/about/` and check you land on the new site.
- Leave this in place for good. GitHub Pages redirects are free.

### 11b. Keep the v1 Worker running for a week

Leave `coffee-exchange` (the Worker) and its D1 database alone for 7 days. The redirect means nobody should be calling it, but this keeps a way back and a copy of the old data. During the week:

- [ ] Day 7: export a final backup: `npx wrangler d1 export coffee-exchange --remote --output ~/Documents/coffee-exchange-v1-final.sql` and keep it somewhere private (it contains password hashes).
- [ ] Run step 4 once more to catch any ratings left on the old site.
- [ ] Remove the v1 Worker: dashboard, Workers & Pages, `coffee-exchange`, Settings, Delete. (Or `npx wrangler delete --name coffee-exchange`.)
- [ ] Keep the v1 D1 database `coffee-exchange` for another month as a backup, then delete it (Storage and Databases, D1, `coffee-exchange`, Settings, Delete).
- [ ] Revoke the `GITHUB_TOKEN` fine-grained token used by the v1 Worker (GitHub, Settings, Developer settings, Personal access tokens). The new site does not write to the repo.

### 11c. Update the README

On `main`: change the Live link at the top of `README.md` from the github.io address to `https://<domain>/`, change the globe embed snippet's `src` to `https://<domain>/globe/?bg=transparent` (once the globe is ported), and add a line saying the old site redirects. Update `docs/rebuild/ROADMAP.md`: tick the Phase 3 items and note the date. Update `worker/README.md` with "retired on <date>".

## Rollback notes

| Problem | What to do |
| --- | --- |
| A deploy is broken | Dashboard, Workers & Pages, `round-app`, Deployments, find the last good one, "Rollback". Or from the terminal: `npx wrangler rollback`. The database is not affected by a rollback |
| A bad migration or data load | Take a copy first: `npx wrangler d1 export round --remote --output round-backup.sql`. D1 also has Time Travel: `npx wrangler d1 time-travel restore round --timestamp=<time before the mistake>` (works for the last 30 days) |
| The copy script put in wrong reviews | `DELETE FROM reviews;` then run step 4 again (check the report). Only do this before friends start rating on the new site |
| The domain does not work | Remove the Custom Domain under the Worker's Domains & Routes; the `workers.dev` address keeps working. Nothing else depends on the domain yet |
| The new site has a serious problem after the redirect | Revert the redirect commit on `main` (`git revert <commit>` and push). The old site is back within a couple of minutes, and the v1 Worker is still running if it is within the first week. After the week, restore the v1 data from the final backup |
| A friend cannot log in | Their passcode is unchanged from the old site. Check `SELECT name, key, active FROM reviewers`, and the reset steps in `app/docs/auth.md` |

If a step does not look like its description, stop and note the exact message on screen before going on.
