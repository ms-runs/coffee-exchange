/* Personal login for the friends who rate and save coffees. The passcode is swapped once for a session token
   (kept on this device, valid for 90 days); the passcode itself is never stored here. */
(() => {
  const KEY = 'cx-auth';
  const api = () => (window.CX_API || '').replace(/\/$/, '');
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} window.dispatchEvent(new CustomEvent('cx-auth', { detail: { name: v.name || '' } })); };
  window.CXAuth = {
    get token() { return read().token || ''; },
    get name() { return read().name || ''; },
    headers(extra) { const t = read().token; return { ...(extra || {}), ...(t ? { Authorization: 'Bearer ' + t } : {}) }; },
    clear() { write({}); },
    /* the names to pick from, or [] if the Worker can't be reached */
    async members() {
      try { const r = await fetch(api() + '/api/members'); const o = await r.json(); return Array.isArray(o.members) ? o.members : []; }
      catch (e) { return []; }
    },
    /* resolves { ok, name } or { ok:false, error } */
    async login(name, passcode) {
      try {
        const res = await fetch(api() + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, passcode }) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.ok) return { ok: false, error: out.error || 'Could not log in right now.' };
        write({ token: out.token, name: out.name });
        return { ok: true, name: out.name };
      } catch (e) { return { ok: false, error: 'Could not reach the site. Check your connection.' }; }
    },
    /* is the stored session still good? resolves { ok, name } and clears it if the Worker says no */
    async check() {
      if (!read().token) return { ok: false };
      try {
        const res = await fetch(api() + '/api/me', { headers: this.headers(), cache: 'no-store' });
        if (res.status === 401) { this.clear(); return { ok: false }; }
        const out = await res.json().catch(() => ({}));
        return out.ok ? { ok: true, name: out.name } : { ok: false };
      } catch (e) { const n = read().name; return n ? { ok: true, name: n, offline: true } : { ok: false }; }
    },
    async logout() {
      try { await fetch(api() + '/api/logout', { method: 'POST', headers: this.headers() }); } catch (e) {}
      this.clear();
    },
  };
})();
