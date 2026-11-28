// Coffee exchange Worker: saves and serves the group's reviews (D1), and a CSV for Google Sheets.
//
//   GET  /api/reviews            → { scale, reviews: [...] }   (optional ?number=01)
//   GET  /api/reviews.csv        → CSV, one row per review     (for =IMPORTDATA in Google Sheets)
//   GET  /api/members            → { members: [names] } for the log-in name picker
//   POST /api/login              → { name, passcode } → { ok, token, name }
//   POST /api/logout             → end this session
//   GET  /api/me                 → { name } for the logged-in person
//   POST /api/reviews            → save a review; one per person per coffee, saving again updates it
//   GET  /api/lookup?url=…       → draft card fields from a roaster's product link (see lookup.js)
//   GET  /api/image?url=…        → a product photo passed through, so the card maker can read its colours
//   POST /api/coffees            → save a coffee from the card maker into the GitHub repo (see coffees.js)
//   POST /api/coffees/remove     → take a coffee off the site (and, if asked, its ratings)
//
// Logins: each friend picks their name and enters their own passcode (table reviewers, stored as a SHA-256 hash; the passcodes are long
// and random, so a fast hash is enough). POST /api/login {name, passcode} swaps them for a session token, kept hashed in
// the sessions table and sent as "Authorization: Bearer <token>". Saving reviews and coffees, the roaster lookup and
// the image pass-through all need a session. Reading reviews stays public, but with a session each review also
// says whether it is yours. A review is always saved under the logged-in person's name. No signups: people are
// added in D1 only. Wrong tries are rate-limited per IP and per name.

import { lookup } from './lookup.js';
import { saveCoffee, removeCoffee, SaveError } from './coffees.js';

const ALLOWED_ORIGINS = [
  'https://ms-runs.github.io',
];
const SCALE = 10;
const PROFILE_KEYS = ['acidity', 'body', 'sweetness', 'bitterness', 'finish'];
const AGAIN = ['yes', 'maybe', 'no'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === '/api/login' && request.method === 'POST') return await login(request, env, cors);
      if (url.pathname === '/api/members' && request.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT name FROM reviewers WHERE active = 1 ORDER BY id').all();
        return json({ members: results.map(r => r.name) }, 200, { ...cors, 'Cache-Control': 'public, max-age=300' });
      }

      const who = await sessionReviewer(request, env);   // null when not logged in

      if (url.pathname === '/api/logout' && request.method === 'POST') {
        const t = tokenOf(request);
        if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_sha256 = ?1').bind(await sha256(t)).run();
        return json({ ok: true }, 200, cors);
      }

      if (url.pathname === '/api/me' && request.method === 'GET') {
        return who ? json({ ok: true, name: who.name }, 200, { ...cors, 'Cache-Control': 'no-store' }) : unauth(cors);
      }

      if (url.pathname === '/api/reviews' && request.method === 'GET') {
        const number = url.searchParams.get('number');
        const rows = await listReviews(env, number);
        const out = who ? rows.map(r => ({ ...r, mine: r.by.toLowerCase() === who.key })) : rows;
        return json({ scale: SCALE, ...(who ? { me: who.name } : {}), reviews: out }, 200, { ...cors, 'Cache-Control': 'no-store' });
      }

      if (url.pathname === '/api/reviews.csv' && request.method === 'GET') {
        const rows = await listReviews(env);
        return new Response(toCSV(rows), {
          headers: { ...cors, 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
            'Content-Disposition': 'inline; filename="coffee-exchange-reviews.csv"' },
        });
      }

      if (url.pathname === '/api/reviews' && request.method === 'POST') {
        let body;
        try { body = await request.json(); } catch { return json({ error: 'Send the review as JSON.' }, 400, cors); }

        if (!who) return unauth(cors);
        body.by = who.name;                                   // always the logged-in person, never what the browser says

        const r = validate(body);
        if (r.error) return json({ error: r.error }, 400, cors);

        await env.DB.prepare(
          `INSERT INTO reviews (number, by_name, by_key, city, date, score, tasting, profile, method, recipe, again, notes, verdict, brew)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
           ON CONFLICT (number, by_key) DO UPDATE SET
             by_name = excluded.by_name, city = excluded.city, date = excluded.date, score = excluded.score,
             tasting = excluded.tasting, profile = excluded.profile, method = excluded.method, recipe = excluded.recipe,
             again = excluded.again, notes = excluded.notes, verdict = excluded.verdict, brew = excluded.brew, updated_at = datetime('now')`
        ).bind(r.number, r.by, r.by.toLowerCase(), r.city, r.date, r.score,
               JSON.stringify(r.tasting), JSON.stringify(r.profile), JSON.stringify(r.method),
               r.recipe, r.again, r.notes, r.verdict, JSON.stringify(r.brew)).run();

        const saved = await listReviews(env, r.number);
        return json({ ok: true, review: saved.find(x => x.by.toLowerCase() === r.by.toLowerCase()) }, 200, cors);
      }

      if (url.pathname === '/api/coffees/remove' && request.method === 'POST') {
        let body;
        try { body = await request.json(); } catch { return json({ error: 'Send the request as JSON.' }, 400, cors); }
        if (!who) return unauth(cors);
        try {
          return json(await removeCoffee(env, body), 200, cors);
        } catch (err) {
          if (err instanceof SaveError) return json({ error: err.message, ...err.extra }, err.status, cors);
          throw err;
        }
      }

      if (url.pathname === '/api/coffees' && request.method === 'POST') {
        if (Number(request.headers.get('Content-Length') || 0) > 3e6) return json({ error: 'That is too big to save. Try a smaller bag photo.' }, 413, cors);
        let body;
        try { body = await request.json(); } catch { return json({ error: 'Send the coffee as JSON.' }, 400, cors); }
        if (!who) return unauth(cors);
        try {
          return json(await saveCoffee(env, body), 200, cors);
        } catch (err) {
          if (err instanceof SaveError) return json({ error: err.message, ...err.extra }, err.status, cors);
          throw err;
        }
      }

      if (url.pathname === '/api/lookup' && request.method === 'GET') {
        if (!who) return unauth(cors);
        const target = url.searchParams.get('url') || '';
        if (!/^https?:\/\//i.test(target)) return json({ ok: false, error: 'Paste the full link, starting with https://' }, 400, cors);
        const result = await lookup(target);
        return json(result, result.ok ? 200 : 422, { ...cors, 'Cache-Control': result.ok ? 'public, max-age=3600' : 'no-store' });
      }

      if (url.pathname === '/api/image' && request.method === 'GET') {
        if (!who) return unauth(cors);
        return await passImage(url.searchParams.get('url') || '', cors);
      }

      if (url.pathname === '/' || url.pathname === '/api') {
        return new Response('Coffee exchange API. POST /api/login, GET /api/me, GET /api/reviews, GET /api/reviews.csv, POST /api/reviews, POST /api/coffees, POST /api/coffees/remove, GET /api/lookup?url=, GET /api/image?url=\n',
          { headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8' } });
      }

      return json({ error: 'Not found' }, 404, cors);
    } catch (err) {
      console.error(err);
      return json({ error: url.pathname.startsWith('/api/lookup') ? 'The lookup failed. Try again, or fill the card in by hand.' : url.pathname.startsWith('/api/coffees') ? 'Something went wrong changing the coffee list. Try again in a minute.' : 'Something went wrong saving or reading reviews.' }, 500, cors);
    }
  },
};

// Product photos: images only, up to 8 MB, so the browser can read the bag's colours (needs CORS)
async function passImage(target, cors) {
  let u; try { u = new URL(target); } catch { return json({ error: 'Bad image link.' }, 400, cors); }
  if (!/^https?:$/.test(u.protocol)) return json({ error: 'Bad image link.' }, 400, cors);
  const r = await fetch(u.href, { headers: { 'Accept': 'image/avif,image/webp,image/png,image/jpeg,image/*' }, signal: AbortSignal.timeout(9000), cf: { cacheTtl: 86400 } });
  const type = r.headers.get('Content-Type') || '';
  if (!r.ok || !/^image\//i.test(type)) return json({ error: 'That link is not an image.' }, 415, cors);
  if (Number(r.headers.get('Content-Length') || 0) > 8e6) return json({ error: 'That image is too big.' }, 413, cors);
  const body = await r.arrayBuffer();
  if (body.byteLength > 8e6) return json({ error: 'That image is too big.' }, 413, cors);
  return new Response(body, { headers: { ...cors, 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
}

const SESSION_DAYS = 90, MAX_FAILS_IP = 8, MAX_FAILS_NAME = 12, FAIL_WINDOW_MS = 15 * 60 * 1000;
const normPass = c => String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const unauth = cors => json({ error: 'Log in with your passcode to do that.', code: 'auth' }, 401, cors);
const tokenOf = request => (/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '') || [])[1] || null;

// the person behind this request's session, or null
async function sessionReviewer(request, env) {
  const t = tokenOf(request);
  if (!t) return null;
  return await env.DB.prepare(
    `SELECT r.id, r.name, r.key FROM sessions s JOIN reviewers r ON r.id = s.reviewer_id
     WHERE s.token_sha256 = ?1 AND s.expires_at > ?2 AND r.active = 1`
  ).bind(await sha256(t), Date.now()).first();
}

const sameText = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

async function login(request, env, cors) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now(), since = now - FAIL_WINDOW_MS;
  let body = {}; try { body = await request.json(); } catch {}
  const key = String(body.name || '').trim().toLowerCase().slice(0, 40);
  const [byIp, byName] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM login_fails WHERE ip = ?1 AND at > ?2').bind(ip, since).first(),
    key ? env.DB.prepare('SELECT COUNT(*) AS n FROM login_fails WHERE name = ?1 AND at > ?2').bind(key, since).first() : { n: 0 },
  ]);
  if (byIp.n >= MAX_FAILS_IP || byName.n >= MAX_FAILS_NAME) {
    return json({ ok: false, error: 'Too many tries. Wait 15 minutes and try again.', code: 'rate_limited' }, 429, { ...cors, 'Retry-After': '900' });
  }
  const pass = normPass(body.passcode);
  const row = key ? await env.DB.prepare('SELECT id, name, pass_sha256 FROM reviewers WHERE key = ?1 AND active = 1').bind(key).first() : null;
  const given = await sha256(pass);
  if (!row || pass.length !== 16 || !sameText(given, row.pass_sha256)) {
    await env.DB.prepare('INSERT INTO login_fails (ip, at, name) VALUES (?1, ?2, ?3)').bind(ip, now, key || null).run();
    return json({ ok: false, error: "That name and passcode don't match." }, 401, cors);
  }
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  const expires = now + SESSION_DAYS * 864e5;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_sha256, reviewer_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)').bind(await sha256(token), row.id, expires, now),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(now),
    env.DB.prepare('DELETE FROM login_fails WHERE at < ?1').bind(now - FAIL_WINDOW_MS),
  ]);
  return json({ ok: true, token, name: row.name, expires }, 200, { ...cors, 'Cache-Control': 'no-store' });
}

async function listReviews(env, number) {
  const sql = `SELECT number, by_name, city, date, score, tasting, profile, method, recipe, again, notes, verdict, brew, created_at, updated_at
               FROM reviews ${number ? 'WHERE number = ?1' : ''} ORDER BY number, created_at`;
  const stmt = number ? env.DB.prepare(sql).bind(number) : env.DB.prepare(sql);
  const { results } = await stmt.all();
  return results.map(row => ({
    number: row.number, by: row.by_name, city: row.city, date: row.date, score: row.score,
    tasting: parse(row.tasting, []), profile: parse(row.profile, {}), method: parse(row.method, []),
    recipe: row.recipe, again: row.again, notes: row.notes, verdict: row.verdict || '', brew: parse(row.brew, {}),
    created: row.created_at, updated: row.updated_at,
  }));
}

function validate(b) {
  const str = (v, max) => String(v ?? '').trim().slice(0, max);
  const list = (v, n, max) => (Array.isArray(v) ? v : []).map(x => str(x, max)).filter(Boolean).slice(0, n);
  const number = str(b.number, 3);
  if (!/^\d{1,3}$/.test(number)) return { error: 'Which coffee is this for?' };
  const by = str(b.by, 40);
  if (!by) return { error: 'Add your name.' };
  const score = Number(b.score);
  if (!Number.isInteger(score) || score < 1 || score > SCALE) return { error: `Score must be 1 to ${SCALE}.` };
  const profile = {};
  for (const k of PROFILE_KEYS) {
    const v = Number(b.profile?.[k]);
    if (Number.isInteger(v) && v >= 1 && v <= 5) profile[k] = v;
  }
  const num = (v, lo, hi) => { const n = Math.round(Number(v) * 10) / 10; return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined; };
  const bw = b.brew || {}, brew = {};
  const dose = num(bw.dose, 1, 100), water = num(bw.water, 1, 2000), temp = num(bw.temp, 40, 100);
  if (dose !== undefined) brew.dose = dose;
  if (water !== undefined) brew.water = water;
  if (temp !== undefined) brew.temp = temp;
  if (str(bw.grinder, 40)) brew.grinder = str(bw.grinder, 40);
  if (str(bw.setting, 20)) brew.setting = str(bw.setting, 20);
  if (/^\d{1,2}:\d{2}$/.test(str(bw.time, 5))) brew.time = str(bw.time, 5);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? String(b.date) : new Date().toISOString().slice(0, 10);
  return {
    number, by, score, profile, date,
    city: str(b.city, 40) || null,
    tasting: list(b.tasting, 40, 40),
    method: list(b.method, 10, 30),
    recipe: str(b.recipe, 200),
    again: AGAIN.includes(b.again) ? b.again : null,
    notes: str(b.notes, 4000),
    verdict: str(b.verdict, 80),
    brew,
  };
}

function toCSV(rows) {
  const head = ['Coffee', 'Name', 'City', 'Date', 'Score', 'Verdict', 'Tasting notes', ...PROFILE_KEYS.map(k => k[0].toUpperCase() + k.slice(1)),
                'Brew method', 'Coffee (g)', 'Water (g)', 'Ratio', 'Grinder', 'Setting', 'Water temp (C)', 'Brew time', 'Recipe', 'Buy a bag', 'Notes', 'Saved', 'Updated'];
  const cell = v => {
    const s = v == null ? '' : String(v);
    // stop spreadsheets reading text as formulas
    const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
    return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  const lines = rows.map(r => [
    '#' + r.number, r.by, r.city, r.date, r.score, r.verdict, r.tasting.join(', '),
    ...PROFILE_KEYS.map(k => r.profile[k] ?? ''),
    r.method.join(', '), r.brew.dose ?? '', r.brew.water ?? '', r.brew.dose && r.brew.water ? '1:' + (r.brew.water / r.brew.dose).toFixed(1) : '',
    r.brew.grinder ?? '', r.brew.setting ?? '', r.brew.temp ?? '', r.brew.time ?? '', r.recipe, r.again, r.notes, r.created, r.updated,
  ].map(cell).join(','));
  return [head.map(cell).join(','), ...lines].join('\r\n') + '\r\n';
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const ok = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
const parse = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };
