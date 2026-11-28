/* Member menu: a Log in item in the site menu that opens a small form (pick your name, enter your passcode).
   Once logged in, the same spot shows your name and the member-only links (Rate a coffee, Card maker, Log out).
   Needs assets/auth.js first. Other scripts can call CXMember.openLogin(). */
(() => {
  const here = document.currentScript.src;
  const root = new URL('../', here).href;                 // site root, whatever page we're on
  const nav = document.getElementById('site-nav');
  if (!nav || !window.CXAuth) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const css = document.createElement('style');
  css.textContent = `
  .member{position:relative;display:flex;align-items:center}
  .m-btn{all:unset;box-sizing:border-box;cursor:pointer;font:inherit;font-size:15px;line-height:1;color:var(--ink);padding:9px 14px;border:1px solid var(--rule);border-radius:8px;transition:background-color .15s ease-out,border-color .15s ease-out}
  .m-btn:hover{background:var(--wash)}
  .m-btn:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
  .m-btn svg{width:10px;height:10px;margin-left:8px;vertical-align:1px}
  .m-pop{position:absolute;right:0;top:calc(100% + 8px);min-width:210px;z-index:30;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:4px;box-shadow:0 12px 32px rgba(16,22,42,.14);opacity:0;transform:translateY(-4px);pointer-events:none;visibility:hidden;transition:opacity .15s ease-out,transform .15s ease-out,visibility 0s linear .15s}
  .m-pop.open{opacity:1;transform:none;pointer-events:auto;visibility:visible;transition:opacity .15s ease-out,transform .15s ease-out}
  .m-lab{display:block;font-size:13px;color:var(--ink-3);padding:8px 12px 4px}
  .m-lab b{font-weight:500;color:var(--ink)}
  .m-pop a,.m-pop button.m-item{all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;font-size:15px;padding:11px 12px;border-radius:8px;color:var(--ink)}
  .m-pop a:hover,.m-pop button.m-item:hover{background:var(--wash);text-decoration:none}
  .m-pop a:focus-visible,.m-pop button.m-item:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
  .m-pop a[aria-current=page]{color:var(--blue);background:var(--wash)}
  .m-sep{height:1px;background:var(--line);margin:4px 8px}
  .member[hidden],.m-out[hidden],.m-in[hidden]{display:none}
  @media (max-width:760px){
    .member{display:block;border-top:1px solid var(--line);margin-top:6px;padding-top:6px}
    .m-out .m-btn{all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;font-size:inherit;font-weight:500;padding:13px 12px;border-radius:10px;color:var(--blue)}
    .m-out .m-btn:hover{background:var(--wash)}
    .m-out .m-btn:focus-visible{outline:none;box-shadow:inset 0 0 0 1.5px var(--rule)}
    .m-in>.m-btn{display:none}
    .m-pop{position:static;opacity:1;transform:none;pointer-events:auto;visibility:visible;border:0;box-shadow:none;background:none;padding:0;min-width:0}
    .m-pop a,.m-pop button.m-item{padding:13px 12px;border-radius:10px;font-size:inherit}
    .m-lab{padding:8px 12px 2px}
  }
  dialog.m-dlg{box-sizing:border-box;width:min(400px,calc(100vw - 32px));border:1px solid var(--line);border-radius:16px;background:var(--bg);color:var(--ink);padding:20px;font-family:var(--font);box-shadow:0 24px 64px rgba(16,22,42,.22)}
  dialog.m-dlg::backdrop{background:rgba(11,17,36,.45)}
  .m-dlg h2{font-size:20px;font-weight:500;margin:0 0 4px}
  .m-dlg .m-sub{margin:0 0 16px;font-size:14px;color:var(--ink-2)}
  .m-dlg fieldset{border:0;margin:0 0 16px;padding:0;min-width:0}
  .m-dlg legend,.m-dlg label.m-l{display:block;font-size:14px;color:var(--ink-2);padding:0;margin:0 0 8px}
  .m-names{display:flex;flex-wrap:wrap;gap:8px}
  .m-names label{position:relative}
  .m-names input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
  .m-names span{display:block;padding:10px 14px;min-height:44px;box-sizing:border-box;border:1px solid var(--rule);border-radius:10px;font-size:15px;transition:background-color .15s ease-out,border-color .15s ease-out}
  .m-names input:hover+span{background:var(--wash)}
  .m-names input:checked+span{border-color:var(--blue);background:var(--wash);color:var(--blue);font-weight:500}
  .m-names input:focus-visible+span{outline:2px solid var(--blue);outline-offset:2px}
  .m-pw{display:flex;align-items:stretch;border:1px solid var(--rule);border-radius:10px;background:var(--field);margin-bottom:16px}
  .m-pw:focus-within{border-color:var(--blue);box-shadow:0 0 0 1px var(--blue)}
  .m-pw input{all:unset;box-sizing:border-box;flex:1;min-width:0;padding:12px 14px;font-size:16px;font-variant-numeric:tabular-nums;letter-spacing:.5px}
  .m-pw button{all:unset;cursor:pointer;padding:0 14px;font-size:14px;color:var(--blue);display:grid;place-items:center;border-radius:0 9px 9px 0}
  .m-pw button:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
  .m-uname{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden}
  .m-err{min-height:20px;margin:-6px 0 8px;font-size:14px;color:var(--warn)}
  .m-row{display:flex;gap:8px}
  .m-go{all:unset;box-sizing:border-box;flex:1;cursor:pointer;text-align:center;font-size:16px;font-weight:500;padding:13px 16px;border-radius:10px;background:var(--blue);color:var(--on-blue);transition:background-color .15s ease-out}
  .m-go:hover{background:var(--blue-press)}
  .m-go:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
  .m-go[aria-busy=true]{opacity:.7;cursor:progress}
  .m-x{all:unset;box-sizing:border-box;cursor:pointer;padding:13px 16px;border-radius:10px;border:1px solid var(--rule);font-size:16px}
  .m-x:hover{background:var(--wash)}
  .m-x:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
  @media (max-width:560px){dialog.m-dlg{margin:auto auto 16px;width:calc(100vw - 24px)}}
  @media (prefers-reduced-motion:reduce){.m-pop{transition:none}}`;
  document.head.appendChild(css);

  const caret = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3.5l3 3 3-3"/></svg>';
  const box = document.createElement('div');
  box.className = 'member';
  const here_ = location.pathname.replace(/\/index\.html$/, '/');
  const cur = path => (new URL(root + path).pathname === here_ ? ' aria-current="page"' : '');
  box.innerHTML = `
    <div class="m-out"><button type="button" class="m-btn" id="m-open">Log in</button></div>
    <div class="m-in" hidden>
      <button type="button" class="m-btn" id="m-user" aria-expanded="false" aria-haspopup="true" aria-controls="m-pop"><span id="m-uname"></span>${caret}</button>
      <div class="m-pop" id="m-pop">
        <span class="m-lab">Signed in as <b id="m-who"></b></span>
        <a href="${root}ratings/"${cur('ratings/')}>Rate a coffee</a>
        <a href="${root}cards/"${cur('cards/')}>Card maker</a>
        <div class="m-sep"></div>
        <button type="button" class="m-item" id="m-logout">Log out</button>
      </div>
    </div>`;
  nav.appendChild(box);
  const $ = id => box.querySelector('#' + id);

  const dlg = document.createElement('dialog');
  dlg.className = 'm-dlg';
  dlg.setAttribute('aria-labelledby', 'm-title');
  dlg.innerHTML = `
    <form id="m-form" method="post" action="#" autocomplete="on">
      <h2 id="m-title">Log in</h2>
      <p class="m-sub">Pick your name, then enter your personal passcode.</p>
      <fieldset><legend>Who's this?</legend><div class="m-names" id="m-names"></div></fieldset>
      <input class="m-uname" id="m-username" name="username" type="text" autocomplete="username" tabindex="-1" aria-hidden="true">
      <label class="m-l" for="m-pass">Passcode</label>
      <div class="m-pw"><input id="m-pass" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required>
        <button type="button" id="m-show" aria-pressed="false" aria-label="Show passcode">Show</button></div>
      <p class="m-err" id="m-err" role="alert"></p>
      <div class="m-row"><button type="submit" class="m-go" id="m-go">Log in</button><button type="button" class="m-x" id="m-cancel">Cancel</button></div>
    </form>`;
  document.body.appendChild(dlg);
  const d = id => dlg.querySelector('#' + id);

  // ---- state
  function render(){
    const name = CXAuth.token ? CXAuth.name : '';
    box.querySelector('.m-out').hidden = !!name;
    box.querySelector('.m-in').hidden = !name;
    $('m-uname').textContent = name; $('m-who').textContent = name;
    document.documentElement.classList.toggle('cx-member', !!name);
    if (!name) pop(false);
  }
  const pop = open => {
    $('m-pop').classList.toggle('open', open);
    $('m-user').setAttribute('aria-expanded', open);
  };
  $('m-user').addEventListener('click', () => pop(!$('m-pop').classList.contains('open')));
  document.addEventListener('click', e => { if (!e.target.closest('.member')) pop(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('m-pop').classList.contains('open') && matchMedia('(min-width:761px)').matches){ pop(false); $('m-user').focus(); } });
  $('m-logout').addEventListener('click', async () => { await CXAuth.logout(); render(); closeBurger(); });

  const closeBurger = () => { const b = document.getElementById('burger'); if (b && b.getAttribute('aria-expanded') === 'true') b.click(); };

  // ---- login form
  let names = [], opener = null;
  async function fillNames(){
    if (!names.length) names = await CXAuth.members();
    const keep = (dlg.querySelector('#m-names input:checked') || {}).value || localStorage.getItem('cx-last-name') || '';
    d('m-names').innerHTML = names.length
      ? names.map(n => `<label><input type="radio" name="who" value="${esc(n)}"${n === keep ? ' checked' : ''} required><span>${esc(n)}</span></label>`).join('')
      : '<span style="font-size:14px;color:var(--ink-2)">Could not load the names. Check your connection and try again.</span>';
    sync();
  }
  function sync(){ const c = dlg.querySelector('#m-names input:checked'); d('m-username').value = c ? c.value : ''; }
  dlg.addEventListener('change', e => { if (e.target.name === 'who'){ sync(); d('m-err').textContent = ''; d('m-pass').focus(); } });
  d('m-show').addEventListener('click', () => {
    const p = d('m-pass'), on = p.type === 'password';
    p.type = on ? 'text' : 'password';
    d('m-show').textContent = on ? 'Hide' : 'Show'; d('m-show').setAttribute('aria-pressed', on); d('m-show').setAttribute('aria-label', on ? 'Hide passcode' : 'Show passcode');
  });
  d('m-cancel').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { d('m-pass').value = ''; d('m-pass').type = 'password'; d('m-show').textContent = 'Show'; d('m-err').textContent = ''; if (opener && opener.isConnected) opener.focus({preventScroll:true}); opener = null; });
  d('m-form').addEventListener('submit', async e => {
    e.preventDefault();
    const who = dlg.querySelector('#m-names input:checked'), err = d('m-err'), go = d('m-go');
    if (!who){ err.textContent = 'Pick your name first.'; return; }
    if (!d('m-pass').value.trim()){ err.textContent = 'Enter your passcode.'; d('m-pass').focus(); return; }
    go.setAttribute('aria-busy', 'true'); go.textContent = 'Logging in…'; err.textContent = '';
    const r = await CXAuth.login(who.value, d('m-pass').value);
    go.removeAttribute('aria-busy'); go.textContent = 'Log in';
    if (!r.ok){ err.textContent = r.error; d('m-pass').select(); return; }
    try { localStorage.setItem('cx-last-name', r.name); } catch (x) {}
    opener = null; dlg.close(); render();
  });

  async function openLogin(){
    opener = document.activeElement; closeBurger();
    dlg.showModal(); d('m-err').textContent = '';
    await fillNames();
    const c = dlg.querySelector('#m-names input:checked');
    (c ? d('m-pass') : dlg.querySelector('#m-names input') || d('m-cancel')).focus();
  }
  $('m-open').addEventListener('click', openLogin);

  window.CXMember = { openLogin };
  window.addEventListener('cx-auth', render);
  window.addEventListener('storage', e => { if (e.key === 'cx-auth') render(); });
  render();
  if (CXAuth.token) CXAuth.check().then(render);        // drop a login the Worker no longer accepts
})();
