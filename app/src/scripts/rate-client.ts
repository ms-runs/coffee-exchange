/* Client script for /rate/NN/. Reads the page's JSON, wires the controls, saves drafts to localStorage
   as you type and POSTs the rating to /api/reviews. Pure logic lives in rate-logic.ts. */
import {
  PROFILE, SCORE_WORDS, blankState, brewLine, chatText, fieldForError, isBlank, normaliseState, ownNote, ownNotes,
  parseDraft, ratio, roasterLists, sameState, serialiseDraft, summaryRows, toPayload, toggle, validate,
  type Errors, type RateState,
} from './rate-logic';

interface PageData {
  number: string; name: string; roaster: string; pickedBy: string | null; city: string | null; by: string;
  draftKey: string; saved: RateState | null; roasterNotes: string[]; today: string;
}

const dataEl = document.getElementById('rate-data');
if (dataEl) init(JSON.parse(dataEl.textContent || '{}') as PageData);

function init(d: PageData) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const all = <T extends HTMLElement = HTMLElement>(sel: string, root: Pick<Document, 'querySelectorAll'> = document) => [...root.querySelectorAll<T>(sel)];
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const tick = '<svg class="tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';

  const form = $<HTMLFormElement>('rate-form');
  const saveBtn = $<HTMLButtonElement>('save');
  const store = {
    get: () => { try { return localStorage.getItem(d.draftKey); } catch { return null; } },
    set: (v: string) => { try { localStorage.setItem(d.draftKey, v); } catch { /* storage off: drafts are best effort */ } },
    clear: () => { try { localStorage.removeItem(d.draftKey); } catch { /* ignore */ } },
  };

  const saved = d.saved ? normaliseState(d.saved) : null;
  let s: RateState = saved ? normaliseState(saved) : blankState();
  let busy = false;
  let lastSaved: RateState | null = saved;

  /* ---------- errors ---------- */
  const brewFieldIds = { dose: 'b-dose', water: 'b-water', temp: 'b-temp', time: 'b-time' } as const;
  function showErrors(e: Errors) {
    const setErr = (id: string, msg?: string) => { const p = $(id); p.textContent = msg ?? ''; p.hidden = !msg; };
    setErr('err-score', e.score);
    $('scale').classList.toggle('invalid', !!e.score);
    for (const k of Object.keys(brewFieldIds) as (keyof typeof brewFieldIds)[]) {
      setErr('err-' + k, e[k]);
      $(brewFieldIds[k]).setAttribute('aria-invalid', String(!!e[k]));
    }
    setErr('form-error', e.form);
    if (Object.keys(brewFieldIds).some((k) => e[k as keyof Errors])) ($('more') as HTMLDetailsElement).open = true;
  }
  const clearErrors = () => showErrors({});

  /* ---------- paint state into the DOM ---------- */
  function paint() {
    const sc = s.score;
    $('score-num').textContent = sc ? String(sc) : '–';
    $('score-big').classList.toggle('empty', !sc);
    $('score-word').textContent = sc ? SCORE_WORDS[sc]! : 'Pick a number';
    all('#scale button').forEach((b, i) => {
      b.setAttribute('aria-checked', String(sc === i + 1));
      b.classList.toggle('on', !!sc && i + 1 < sc);
      b.tabIndex = (sc ? sc === i + 1 : i === 0) ? 0 : -1;
    });
    ($('verdict') as HTMLInputElement).value = s.verdict;
    all('[data-quick]').forEach((b) => b.setAttribute('aria-pressed', String(s.verdict === b.dataset.quick)));

    all('[data-note]').forEach((b) => b.setAttribute('aria-pressed', String(s.tasting.includes(b.dataset.note!))));
    paintOwn();

    for (const p of PROFILE) {
      const v = s.profile[p.key] ?? 0;
      all(`[data-key="${p.key}"]`).forEach((b, i) => {
        b.classList.toggle('on', v >= i + 1);
        b.setAttribute('aria-checked', String(v === i + 1));
        b.tabIndex = (v ? v === i + 1 : i === 0) ? 0 : -1;
      });
    }
    all('[data-method]').forEach((b) => b.setAttribute('aria-pressed', String(s.method.includes(b.dataset.method!))));
    const ids: Record<string, string> = { dose: 'b-dose', water: 'b-water', grinder: 'b-grinder', setting: 'b-setting', temp: 'b-temp', time: 'b-time' };
    for (const [k, id] of Object.entries(ids)) ($(id) as HTMLInputElement).value = s.brew[k as keyof RateState['brew']];
    ($('recipe') as HTMLInputElement).value = s.recipe;
    ($('more') as HTMLDetailsElement).open = !!(brewLine(s.brew, s.recipe) || s.brew.dose || s.brew.water);
    paintRatio();
    all('[data-again]').forEach((b) => b.setAttribute('aria-pressed', String(s.again === b.dataset.again)));
    ($('text') as HTMLTextAreaElement).value = s.notes;
    paintStatus();
  }
  function paintOwn() {
    const box = $('own-chips');
    all('[data-own]', box).forEach((c) => c.remove());
    const add = $('own-add');
    for (const t of ownNotes(s.tasting)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.note = t; b.dataset.own = '1';
      b.setAttribute('aria-pressed', 'true');
      b.innerHTML = tick + esc(t) + (roasterLists(d.roasterNotes, t) ? '<span class="dot" aria-hidden="true"></span><span class="sr">, the roaster lists this</span>' : '');
      box.insertBefore(b, add);
    }
  }
  const paintRatio = () => { $('ratio').textContent = ratio(s.brew.dose, s.brew.water) || '–'; };
  function paintStatus() {
    const bits = [
      s.score ? `<b>${s.score}/10</b>` : '',
      s.tasting.length ? `${s.tasting.length} note${s.tasting.length > 1 ? 's' : ''}` : '',
      s.method.length ? esc(s.method[0]!) + (s.method.length > 1 ? ` +${s.method.length - 1}` : '') : '',
    ].filter(Boolean);
    $('progress').innerHTML = bits.length ? bits.join(' · ') : 'Pick a score to save';
    if (!busy) saveBtn.disabled = !s.score;
  }

  /* ---------- drafts ---------- */
  let draftTimer: number | undefined;
  function changed() {
    clearErrors();
    paintStatus();
    clearTimeout(draftTimer);
    draftTimer = window.setTimeout(saveDraft, 200);
  }
  function saveDraft() {
    if (isBlank(s) || (lastSaved && sameState(s, lastSaved)) || (!lastSaved && isBlank(s))) store.clear();
    else store.set(serialiseDraft(s));
  }
  const draft = parseDraft(store.get());
  if (draft && !sameState(draft.state, s)) {
    s = draft.state;
    $('draft-note').hidden = false;
  }
  $('draft-discard').addEventListener('click', () => {
    s = lastSaved ? normaliseState(lastSaved) : blankState();
    store.clear(); $('draft-note').hidden = true; clearErrors(); paint();
  });
  window.addEventListener('pagehide', () => { clearTimeout(draftTimer); saveDraft(); });

  /* ---------- radio rows: arrow keys move and pick ---------- */
  function radioKeys(group: HTMLElement, pick: (i: number) => void) {
    group.addEventListener('keydown', (e) => {
      const btns = all<HTMLButtonElement>('button[role=radio]', group);
      const i = btns.indexOf(document.activeElement as HTMLButtonElement);
      const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
      if (i < 0 || !step) return;
      e.preventDefault();
      const n = Math.min(btns.length - 1, Math.max(0, i + step));
      pick(n); btns[n]!.focus();
    });
  }

  /* ---------- wiring ---------- */
  all('#scale button').forEach((b, i) => b.addEventListener('click', () => { s.score = i + 1; paint(); changed(); }));
  radioKeys($('scale'), (i) => { s.score = i + 1; paint(); changed(); });

  const verdict = $<HTMLInputElement>('verdict');
  verdict.addEventListener('input', () => { s.verdict = verdict.value; paint2(); });
  all('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    s.verdict = s.verdict === b.dataset.quick ? '' : b.dataset.quick!; paint(); changed();
  }));
  // light repaint while typing, so the field being typed in is not rewritten
  function paint2() {
    all('[data-quick]').forEach((b) => b.setAttribute('aria-pressed', String(s.verdict === b.dataset.quick)));
    changed();
  }

  $('rate-form').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-note]');
    if (!b) return;
    s.tasting = toggle(s.tasting, b.dataset.note!);
    b.setAttribute('aria-pressed', String(s.tasting.includes(b.dataset.note!)));
    if (b.dataset.own) paintOwn();
    changed();
  });
  const ownRow = $('own-row'), ownText = $<HTMLInputElement>('own-text');
  $('own-add').addEventListener('click', () => { ownRow.hidden = false; ownText.focus(); });
  function addOwn() {
    const t = ownNote(ownText.value);
    if (!t) { ownText.focus(); return; }
    if (!s.tasting.includes(t)) s.tasting = [...s.tasting, t];
    ownText.value = ''; paint(); changed(); ownText.focus();
  }
  $('own-ok').addEventListener('click', addOwn);
  ownText.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } });

  // profile steps and the "what does this mean" lines
  all('#profile .steps').forEach((g) => {
    const btns = all<HTMLButtonElement>('button', g);
    const key = btns[0]!.dataset.key!;
    const set = (v: number) => { if (s.profile[key] === v) delete s.profile[key]; else s.profile[key] = v; paint(); changed(); };
    btns.forEach((b, i) => b.addEventListener('click', () => set(i + 1)));
    radioKeys(g, (i) => { s.profile[key] = i + 1; paint(); changed(); });
  });
  const tips = all<HTMLButtonElement>('.plab');
  const showTip = (b: HTMLButtonElement, open: boolean) => {
    b.setAttribute('aria-expanded', String(open));
    $(b.getAttribute('aria-controls')!).hidden = !open;
  };
  tips.forEach((b) => b.addEventListener('click', () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    tips.forEach((t) => showTip(t, t === b && open));
  }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tips.forEach((t) => showTip(t, false)); });

  all('[data-method]').forEach((b) => b.addEventListener('click', () => {
    s.method = toggle(s.method, b.dataset.method!); b.setAttribute('aria-pressed', String(s.method.includes(b.dataset.method!))); changed();
  }));
  const brewIds: [string, keyof RateState['brew']][] = [
    ['b-dose', 'dose'], ['b-water', 'water'], ['b-grinder', 'grinder'], ['b-setting', 'setting'], ['b-temp', 'temp'], ['b-time', 'time'],
  ];
  for (const [id, k] of brewIds) {
    $<HTMLInputElement>(id).addEventListener('input', (e) => { s.brew[k] = (e.target as HTMLInputElement).value; paintRatio(); changed(); });
  }
  $<HTMLInputElement>('recipe').addEventListener('input', (e) => { s.recipe = (e.target as HTMLInputElement).value; changed(); });
  all('[data-again]').forEach((b) => b.addEventListener('click', () => {
    s.again = s.again === b.dataset.again ? '' : (b.dataset.again as RateState['again']);
    all('[data-again]').forEach((x) => x.setAttribute('aria-pressed', String(s.again === x.dataset.again))); changed();
  }));
  $<HTMLTextAreaElement>('text').addEventListener('input', (e) => { s.notes = (e.target as HTMLTextAreaElement).value; changed(); });

  /* ---------- submit ---------- */
  function setBusy(on: boolean) {
    busy = on;
    saveBtn.setAttribute('aria-busy', String(on));
    saveBtn.disabled = on || !s.score;
    $('save-label').textContent = on ? 'Saving' : 'Save rating';
    form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea').forEach((el) => { el.readOnly = on; });
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const errs = validate(s);
    if (Object.keys(errs).length) {
      showErrors(errs);
      const first = errs.score ? 'scale' : (Object.entries(brewFieldIds).find(([k]) => errs[k as keyof Errors])?.[1] ?? '');
      (first === 'scale' ? $('scale').querySelector<HTMLElement>('[tabindex="0"]') : first ? $(first) : null)?.focus();
      return;
    }
    clearErrors(); setBusy(true);
    const snapshot: RateState = JSON.parse(JSON.stringify(s));
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toPayload(d.number, snapshot, d.today)),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 401) {
        showErrors({ form: `Your login has run out. Log in again to save; your draft is kept on this phone.` });
        $('form-error').insertAdjacentHTML('beforeend', ` <a href="/login/?next=/rate/${d.number}/">Log in</a>`);
        return;
      }
      if (!res.ok) {
        const msg = out.error || 'Could not save right now. Your draft is kept on this phone; try again.';
        showErrors(fieldForError(msg) === 'score' ? { score: msg } : { form: msg });
        $('form-error').hidden = fieldForError(msg) === 'score';
        return;
      }
      lastSaved = snapshot; store.clear(); showDone(snapshot);
    } catch {
      showErrors({ form: 'Could not reach the site. Your draft is kept on this phone; try again.' });
    } finally {
      setBusy(false);
    }
  });

  /* ---------- saved summary ---------- */
  const done = $('rate-done');
  function showDone(r: RateState) {
    const rows = summaryRows(r).map(([k, v]) => `<div class="sum-row"><span>${esc(k)}</span><span>${esc(v).replace(/\n/g, '<br>')}</span></div>`).join('');
    done.innerHTML = `
      <h2>Saved, ${esc(d.by)}.</h2>
      <p class="hint">Your rating of Coffee ${esc(d.number)}, ${esc(d.name)}.</p>
      <div class="sum-head"><span class="s">${r.score}</span><b>${esc(d.name)}</b><span class="small">${esc(r.verdict.trim() || SCORE_WORDS[r.score!]!)} · ${esc(d.by)}${d.city ? ', ' + esc(d.city) : ''}</span></div>
      ${rows}
      <div class="done-actions">
        <button type="button" class="button" id="copy-chat">Copy for the group chat</button>
        <button type="button" class="btn line" id="edit">Edit rating</button>
      </div>
      <p class="note">Saved to the record. Change your mind? Edit and save again; it replaces this one.</p>
      <p class="note"><a href="/coffee/${esc(d.number)}/">See Coffee ${esc(d.number)} on the record</a></p>`;
    form.hidden = true; done.hidden = false; done.focus(); scrollTo({ top: 0 });
    $('copy-chat').addEventListener('click', () => copy(chatText(d, d.by, d.city, r), 'Copied. Paste it in the group chat.'));
    $('edit').addEventListener('click', () => { form.hidden = false; done.hidden = true; paint(); });
  }
  async function copy(text: string, msg: string) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { toast('Could not copy. Select the text and copy it by hand.'); }
  }
  let toastTimer: number | undefined;
  function toast(m: string) {
    const t = $('toast'); t.textContent = m; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t.classList.remove('on'), 2400);
  }

  paint();
}
