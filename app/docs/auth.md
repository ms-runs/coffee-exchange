# Logins in Round v2

Each friend has a personal passcode. There are no signups: people exist only as rows in D1. Tables (same as v1, carried over unchanged): `reviewers` (name, key, `pass_sha256`, active), `sessions` (hashed token, expiry) and `login_fails` (rate limit). `people.id` matches `reviewers.key`, so a login maps straight to a person. Code: `src/lib/auth.ts`, `src/middleware.ts`, `src/pages/api/`.

## How it works

- `POST /api/login` with `{name, passcode}`. The passcode is lower-cased and stripped to letters and digits (so `abcd-efgh-jkmn-pqrs` and `ABCDEFGHJKMNPQRS` are the same), then hashed with SHA-256 and compared with `reviewers.pass_sha256`.
- Wrong tries are limited to 8 per 15 minutes per IP and 12 per name, then the answer is 429.
- A good login makes a random 90-day token. Only its SHA-256 is stored. The token comes back in the JSON and in an `HttpOnly; Secure; SameSite=Lax` cookie `round_session`. Later calls can send either the cookie or `Authorization: Bearer <token>`.
- The middleware sets `Astro.locals.person` (`{id, name}` or null). It skips the database when there is no cookie or header.
- Writes (POST, PATCH) must come from the same origin as the site. A browser request from another origin gets 403.
- Reviews are always saved under the logged-in person.

## Add a friend

1. Add them to `people` (and a seat) if they are not there yet.
2. Make a passcode of 16 random letters and digits, and give it to them privately. Do not write it in the repo, chat or an issue.
3. Hash it (lower-case letters and digits only) and insert the hash:

```sh
printf '%s' '<their passcode, lower-case, no dashes>' | shasum -a 256
```

```sql
INSERT INTO reviewers (name, key, pass_sha256) VALUES ('Name', 'name', '<hash>');
```

`key` is the lower-case name and must equal `people.id`.

## Reset a passcode

```sql
UPDATE reviewers SET pass_sha256 = '<new hash>' WHERE key = 'name';
DELETE FROM sessions WHERE reviewer_id = (SELECT id FROM reviewers WHERE key = 'name');
```

The second line signs them out on every device.

## Lock someone out

```sql
UPDATE reviewers SET active = 0 WHERE key = 'name';
```

Their sessions stop working at once and they drop out of `/api/members.json`. Set `active = 1` to let them back in.

## Running SQL

Local database: `npx wrangler d1 execute round --local --command "<sql>"`. Live database: the Cloudflare dashboard, Storage and Databases, D1, `round`, Console. Remember the env prefixes from `package.json` (`ASTRO_TELEMETRY_DISABLED=1 WRANGLER_SEND_METRICS=false`) on direct wrangler calls.
