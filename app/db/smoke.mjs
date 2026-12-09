// Smoke test for a running Round site (local dev or production).
// Usage (from app/):  npm run smoke -- http://localhost:4321     or     npm run smoke -- https://roundcoffeeclub.com
// Exit code 0 when every check passes. Read only: it sends GET requests and never logs in.
const base = (process.argv[2] ?? '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error('Usage: npm run smoke -- <base-url>   e.g. npm run smoke -- http://localhost:4321');
  process.exit(1);
}

const get = (path) => fetch(base + path, { redirect: 'manual', headers: { 'User-Agent': 'round-smoke' } });
const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push([true, name]);
    console.log(`ok    ${name}`);
  } catch (e) {
    results.push([false, name]);
    console.log(`FAIL  ${name}: ${e.message}`);
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

// Public pages return 200.
for (const path of ['/', '/about/', '/login/', '/coffee/01/']) {
  await check(`${path} returns 200`, async () => {
    const res = await get(path);
    expect(res.status === 200, `status ${res.status}`);
    expect((res.headers.get('content-type') ?? '').includes('text/html'), 'not html');
  });
}

// Members pages send a logged-out visitor to the login page.
for (const path of ['/manage/', '/rate/01/']) {
  await check(`${path} redirects to login when logged out`, async () => {
    const res = await get(path);
    expect([301, 302, 303, 307, 308].includes(res.status), `status ${res.status}, expected a redirect`);
    expect((res.headers.get('location') ?? '').includes('/login/'), `redirects to ${res.headers.get('location')}`);
  });
}

await check('/api/coffees.json lists Coffee 01', async () => {
  const res = await get('/api/coffees.json');
  expect(res.status === 200, `status ${res.status}`);
  const body = await res.json();
  expect(Array.isArray(body.coffees), 'no coffees array');
  const one = body.coffees.find((c) => c.number === '01');
  expect(one, 'Coffee 01 is missing (is the database seeded?)');
  console.log(`      01 is ${one.name ?? '(no name)'}, status ${one.status ?? '?'}`);
});

await check('/api/reviews.csv has the header', async () => {
  const res = await get('/api/reviews.csv');
  expect(res.status === 200, `status ${res.status}`);
  expect((res.headers.get('content-type') ?? '').includes('text/csv'), `content-type ${res.headers.get('content-type')}`);
  const first = (await res.text()).split(/\r?\n/)[0];
  expect(first.startsWith('Coffee,Name,City,Date,Score,Verdict'), `header is "${first}"`);
});

await check('/api/me says 401 when logged out', async () => {
  const res = await get('/api/me');
  expect(res.status === 401, `status ${res.status}`);
});

const failed = results.filter(([ok]) => !ok).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed against ${base}`);
process.exit(failed ? 1 : 0);
