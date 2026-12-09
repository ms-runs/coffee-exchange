/* Client script for /cards/. Wires the form, draws the live preview from layoutCard (the same ops the PDF draws),
   reads bag colours, runs the roaster lookup and saves to the record. Pure logic lives in src/lib/. */
import { darkenToContrast, contrast, dominantColours, pickDefault } from '../brand/colour';
import { bagUrl } from '../lib/bags';
import { layoutCard, renderSvg, type CardLayout, type Measure } from '../lib/card-layout';
import {
  applyLookup, blankCard, fileSlug, fromCoffee, lookupSummary, nextNumber, pad2, toSavePayload, type CardState,
} from '../lib/card-model';
import { a4Pdf, a6Pdf, loadFontData, pdfMeasure, type FontData } from '../lib/card-pdf';
import type { Coffee } from '../lib/db';
import type { LookupResult } from '../lib/lookup';
import { removeFromSite } from './remove-dialog';

interface PageData { coffees: (Coffee & { pickedByName: string })[]; people: string[]; next: string; origin: string; me: string }

const dataEl = document.getElementById('cards-data');
if (dataEl) void init(JSON.parse(dataEl.textContent || '{}') as PageData);

async function init(d: PageData) {
  const $ = <T = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
  const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
  const X = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  const PHOTO_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>';

  let coffees = d.coffees;
  let card: CardState = blankCard();
  let detected: string[] = [];
  let sheet: CardState[] = [];
  let undo: { card: CardState; detected: string[]; start: string } | null = null;
  let lookupBusy = false;

  /* ----- PDF engine and Outfit metrics (loaded once; the preview waits for it so line breaks match the PDF) ----- */
  type JsPdfModule = typeof import('jspdf');
  let JsPDF: JsPdfModule['jsPDF'] | null = null;
  let fonts: FontData | null = null;
  let measure: Measure = (t, size, bold) => t.length * size * (bold ? 0.56 : 0.52); // until the real metrics arrive
  const engine = (async () => {
    try {
      [JsPDF, fonts] = await Promise.all([import('jspdf').then((m) => m.jsPDF), loadFontData()]);
      measure = pdfMeasure(JsPDF, fonts);
    } catch (e) { console.warn('PDF tools did not load', e); }
    try { await Promise.all([document.fonts.load("400 16px 'Outfit'"), document.fonts.load("600 16px 'Outfit'")]); } catch { /* preview falls back to Arial */ }
  })();

  let layout: CardLayout = { ops: [], warnings: [] };
  const build = (c: CardState) => layoutCard(c, measure, { origin: d.origin });

  /* ----- toast ----- */
  const toast = (msg: string) => { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout((t as any)._h); (t as any)._h = setTimeout(() => t.classList.remove('on'), 2400); };

  /* ----- render ----- */
  function render() {
    layout = build(card);
    $('paper').innerHTML = renderSvg(layout, `Card for ${card.name || 'a coffee'}`);
    const w = $('warn'); w.hidden = !layout.warnings.length; w.textContent = layout.warnings.join(' ');
    syncContrast(); syncSave(); syncButtons(); syncRemove(); remember();
  }
  const changed = () => render();

  /* ----- remember the last card (this browser only) ----- */
  const KEY = 'round-cards:last';
  let rememberT: ReturnType<typeof setTimeout> | undefined;
  function remember() {
    clearTimeout(rememberT);
    rememberT = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify({ card, detected })); }
      catch { try { localStorage.setItem(KEY, JSON.stringify({ card: { ...card, bagImage: null }, detected: [] })); } catch { /* storage full or blocked */ } }
    }, 300);
  }
  function recall(): { card: CardState; detected: string[] } | null {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return v && v.card && typeof v.card.number === 'string' && Array.isArray(v.card.details) ? { card: { ...blankCard(), ...v.card }, detected: Array.isArray(v.detected) ? v.detected : [] } : null;
    } catch { return null; }
  }

  /* ----- remove from the site ----- */
  const onRecord = () => coffees.find((c) => c.number === pad2(card.number)) ?? null;
  function syncRemove() {
    const c = onRecord();
    $('remove-row').hidden = !c;
    if (c) $('remove-site').textContent = `Remove coffee ${c.number} from the site`;
  }

  /* ----- form ----- */
  function fillStart() {
    const sel = $<HTMLSelectElement>('start');
    sel.innerHTML = coffees.map((c) => `<option value="${esc(c.number)}">${esc(c.number)} ${esc(c.name)} · ${esc(c.roaster)}</option>`).join('') +
      `<option value="new">New coffee (${nextNumber(coffees.map((c) => c.number))})</option>`;
  }
  function fillPeople() {
    $<HTMLSelectElement>('picked-by').innerHTML = '<option value="">Nobody yet</option>' + d.people.map((n) => `<option>${esc(n)}</option>`).join('');
  }
  function fillForm() {
    document.querySelectorAll<HTMLInputElement>('[data-k]').forEach((el) => {
      const k = el.dataset.k as keyof CardState, v = card[k];
      if (k === 'pickedBy' && v && ![...(el as unknown as HTMLSelectElement).options].some((o) => o.value === v)) {
        (el as unknown as HTMLSelectElement).add(new Option(String(v), String(v)));
      }
      el.value = k === 'tastingNotes' ? (v as string[]).join(', ') : String(v ?? '');
    });
    $<HTMLSelectElement>('status').value = card.status;
    renderDetails(); syncPhoto(); renderSwatches();
  }
  const grow = (t: HTMLTextAreaElement) => { t.style.height = 'auto'; t.style.height = `${Math.max(44, t.scrollHeight + 2)}px`; };
  function renderDetails(focus?: number) {
    const box = $('details'); box.innerHTML = '';
    card.details.forEach((r, i) => {
      const row = document.createElement('div'); row.className = 'drow';
      row.innerHTML = `<input type="text" aria-label="Row ${i + 1} label" value="${esc(r[0])}" /><textarea rows="1" aria-label="${esc(r[0] || `Row ${i + 1}`)} value">${esc(r[1])}</textarea><button type="button" class="icon-btn" aria-label="Remove ${esc(r[0] || 'row')}">${X}</button>`;
      const [li, vi, rm] = [...row.children] as [HTMLInputElement, HTMLTextAreaElement, HTMLButtonElement];
      li.addEventListener('input', () => { card.details[i]![0] = li.value; changed(); });
      vi.addEventListener('input', () => { card.details[i]![1] = vi.value; grow(vi); changed(); });
      rm.addEventListener('click', () => { card.details.splice(i, 1); renderDetails(Math.min(i, card.details.length - 1)); changed(); });
      box.appendChild(row); grow(vi);
    });
    if (focus !== undefined && focus >= 0) (box.children[focus]?.children[0] as HTMLInputElement | undefined)?.focus();
  }

  /* ----- colour ----- */
  function renderSwatches() {
    const box = $('swatches'); box.innerHTML = '';
    const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
    detected.forEach((hex, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'sw'; b.style.background = hex;
      b.setAttribute('aria-pressed', String(same(hex, card.colour)));
      b.setAttribute('aria-label', `Bag colour ${i + 1}, ${hex}`); b.textContent = hex.slice(1);
      b.addEventListener('click', () => { card.colour = hex; changed(); renderSwatches(); });
      box.appendChild(b);
    });
    const custom = !detected.some((h) => same(h, card.colour));
    const cw = document.createElement('label'); cw.className = 'sw custom'; cw.title = 'Choose a colour';
    if (custom) { cw.style.background = card.colour; cw.style.border = '0'; cw.style.color = '#fff'; cw.style.alignItems = 'flex-end'; cw.style.justifyContent = 'flex-start'; cw.style.padding = '6px'; cw.setAttribute('aria-pressed', 'true'); }
    cw.innerHTML = (custom ? card.colour.slice(1) : '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>') +
      `<input type="color" aria-label="Choose your own colour" value="${card.colour.toLowerCase()}" />`;
    const ci = cw.querySelector('input')!;
    ci.addEventListener('input', () => { card.colour = ci.value.toUpperCase(); changed(); });
    ci.addEventListener('change', () => renderSwatches());
    box.appendChild(cw);
    $('swatch-note').textContent = detected.length
      ? 'From the bag photo, darkened just enough to read on white. Or choose your own.'
      : 'Add a bag photo to get its three main colours, darkened to read on white. Or choose your own.';
    syncContrast();
  }
  function syncContrast() {
    const r = contrast(card.colour, '#FFFFFF'), box = $('contrast');
    box.classList.toggle('bad', r < 3);
    $('contrast-val').innerHTML = `${r.toFixed(1)}:1` + (r < 3 ? ' · <button type="button" class="btn ghost sm" id="fix-contrast">Darken to 3:1</button>' : '');
    $('fix-contrast')?.addEventListener('click', () => { card.colour = darkenToContrast(card.colour); changed(); renderSwatches(); });
    $('colour-label').textContent = card.colour;
  }

  /* ----- photo ----- */
  const loadImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  function syncPhoto() {
    const has = !!card.bagImage?.src;
    $('thumb').innerHTML = has ? `<img src="${card.bagImage!.src}" alt="" />` : PHOTO_ICON;
    $('drop-title').textContent = has ? 'Replace photo' : 'Add a photo of the bag';
    $('drop-sub').textContent = has ? 'Drop a new image or tap to choose.' : 'Drop an image here or tap to choose. Its colours become number options.';
    $('photo-actions').hidden = !has;
  }
  /** Flatten onto white and cap at 600 px (about 300 dpi at the card's 25 x 32 mm photo). Optionally read the bag's colours. */
  function takeImage(img: HTMLImageElement, o: { fresh: boolean }) {
    const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = cv.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
    card.bagImage = { src: cv.toDataURL('image/jpeg', 0.88), iw: cv.width, ih: cv.height };
    card.photoNew = o.fresh;
    const s = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight));
    const sm = document.createElement('canvas'); sm.width = Math.max(1, Math.round(img.naturalWidth * s)); sm.height = Math.max(1, Math.round(img.naturalHeight * s));
    const sx = sm.getContext('2d', { willReadFrequently: true })!; sx.drawImage(img, 0, 0, sm.width, sm.height);
    detected = dominantColours(sx.getImageData(0, 0, sm.width, sm.height).data);
    if (o.fresh && detected.length) card.colour = pickDefault(detected) ?? card.colour;
    renderSwatches(); render(); syncPhoto();
  }
  async function readPhoto(file: File | undefined) {
    if (!file || !/^image\//.test(file.type)) { toast('That file is not an image'); return; }
    $('drop-title').textContent = 'Reading photo';
    try {
      const raw = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
      takeImage(await loadImage(raw), { fresh: true });
    } catch (e) { console.error(e); toast('Could not read that image'); }
    syncPhoto();
  }
  async function attachRecordPhoto(c: Coffee) {
    if (!c.bagImage) return;
    try { const img = await loadImage(bagUrl(c.bagImage, c.updatedAt)); if (card.from === c.number) takeImage(img, { fresh: false }); } catch { /* no photo on file */ }
  }

  /* ----- print ----- */
  const download = (doc: { save: (n: string) => void }, name: string) => doc.save(name);
  async function busy(btn: HTMLButtonElement, label: string, fn: () => void) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = label;
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    try { fn(); } catch (e) { console.error(e); toast('Something went wrong making the PDF'); }
    btn.textContent = old; syncButtons();
  }
  function syncButtons() {
    const ready = !!JsPDF && !!fonts;
    ($('pdf-a6') as HTMLButtonElement).disabled = !ready;
    const a4 = $('pdf-a4') as HTMLButtonElement;
    a4.disabled = !ready || !sheet.length;
    a4.textContent = sheet.length > 4 ? `Download A4 sheets (${Math.ceil(sheet.length / 4)})` : 'Download A4 sheet';
  }
  function renderSheet() {
    const box = $('sheet');
    if (!sheet.length) box.innerHTML = '<p class="sheet-empty">The A4 sheet is empty. Add this card, or fill all four spots with it.</p>';
    else {
      const pages = Math.ceil(sheet.length / 4);
      box.innerHTML = `<ul class="sheet-list" aria-label="Cards on the sheet">${sheet.map((c, i) =>
        `<li><span class="n" style="color:${esc(c.colour)}">${esc(c.number || '00')}</span><span>${esc(c.name || 'Untitled')}<span class="who">${c.pickedBy ? ` · ${esc(c.pickedBy)}` : ''}</span></span><button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove ${esc(c.name || 'card')} from sheet">${X}</button></li>`).join('')}</ul>` +
        `<p class="muted">${sheet.length} card${sheet.length > 1 ? 's' : ''} · ${pages} A4 page${pages > 1 ? 's' : ''}</p>`;
      box.querySelectorAll<HTMLElement>('[data-rm]').forEach((b) => b.addEventListener('click', () => { sheet.splice(Number(b.dataset.rm), 1); renderSheet(); }));
    }
    syncButtons();
  }

  /* ----- roaster lookup ----- */
  const smallerImage = (src: string) => { // Shopify serves resized photos; 800 px is plenty
    try { const u = new URL(src); if (/cdn\.shopify\.com$|\/cdn\/shop\//.test(u.hostname + u.pathname)) u.searchParams.set('width', '800'); return u.href; } catch { return src; }
  };
  const lookupStatus = (html: string, bad = false) => { const el = $('lookup-status'); el.classList.toggle('bad', bad); el.innerHTML = html; };
  async function lookupLink() {
    if (lookupBusy) return;
    const raw = $<HTMLInputElement>('lookup-url').value.trim();
    if (!raw) { $('lookup-url').focus(); return; }
    const link = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (!/^https:\/\//i.test(link)) { lookupStatus('The link has to start with https://', true); return; }
    lookupBusy = true;
    const btn = $<HTMLButtonElement>('lookup-go'); btn.disabled = true; btn.textContent = 'Reading';
    lookupStatus('<span class="spin" aria-hidden="true"></span>Reading the shop page');
    try {
      const r = await fetch(`/api/lookup?url=${encodeURIComponent(link)}`);
      if (r.status === 401) { lookupStatus('Log in again, then paste the link.', true); return; }
      const res = (await r.json().catch(() => ({}))) as LookupResult | { ok: false; error?: string };
      if (!res.ok) { lookupStatus(esc(('error' in res && res.error) || 'Could not read that page. Fill the card in by hand.'), true); return; }
      const out: LookupResult = res;

      const sel = $<HTMLSelectElement>('start');
      undo = { card: clone(card), detected: [...detected], start: sel.value };
      const onRecord = coffees.some((c) => c.number === card.from);
      card = applyLookup(card, out, link, onRecord ? nextNumber(coffees.map((c) => c.number)) : card.number || nextNumber(coffees.map((c) => c.number)));
      detected = [];
      if (onRecord) sel.value = 'new';
      fillForm(); render();

      let photo = false;
      if (out.image) {
        lookupStatus('<span class="spin" aria-hidden="true"></span>Getting the bag photo');
        try {
          const ir = await fetch(`/api/image?url=${encodeURIComponent(smallerImage(out.image))}`);
          if (!ir.ok) throw new Error(`image ${ir.status}`);
          const url = URL.createObjectURL(await ir.blob());
          try { takeImage(await loadImage(url), { fresh: true }); photo = true; } finally { URL.revokeObjectURL(url); }
        } catch (e) { console.warn(e); }
      }
      lookupStatus(`<span>${esc(lookupSummary(out, photo, new URL(link).hostname))}</span><button type="button" class="btn ghost sm" id="lookup-undo">Undo</button>`);
      $('lookup-undo').addEventListener('click', undoLookup);
    } catch (e) {
      console.error(e);
      lookupStatus('Could not reach the lookup. Check your connection, or fill the card in by hand.', true);
    } finally {
      lookupBusy = false; btn.disabled = false; btn.textContent = 'Fill in';
    }
  }
  function undoLookup() {
    if (!undo) return;
    card = undo.card; detected = undo.detected; $<HTMLSelectElement>('start').value = undo.start; undo = null;
    fillForm(); render();
    lookupStatus('Put back what was there before.');
  }

  /* ----- save ----- */
  const saveStatus = (html: string, bad = false) => { const el = $('save-status'); el.classList.toggle('bad', bad); el.innerHTML = html; };
  function syncSave() {
    const b = $<HTMLButtonElement>('save-site'); if (b.dataset.busy) return;
    b.disabled = !card.number.trim() || !card.name.trim();
  }
  async function uploadPhoto(): Promise<string | null> {
    if (!card.bagImage?.src || !card.photoNew) return card.bagKey;
    const blob = await (await fetch(card.bagImage.src)).blob();
    const form = new FormData();
    form.set('file', new File([blob], 'bag.jpg', { type: 'image/jpeg' })); form.set('number', pad2(card.number)); form.set('name', card.name);
    const r = await fetch('/api/bags', { method: 'POST', body: form });
    const out = (await r.json().catch(() => ({}))) as { ok?: boolean; key?: string; error?: string };
    if (!r.ok || !out.key) throw new Error(out.error || 'The photo did not upload.');
    return out.key;
  }
  async function saveToRecord(replace: boolean) {
    const btn = $<HTMLButtonElement>('save-site');
    btn.dataset.busy = '1'; btn.disabled = true; btn.textContent = 'Saving';
    saveStatus('<span class="spin" aria-hidden="true"></span>Saving to the record');
    try {
      // number taken by another coffee? ask before uploading anything
      const n = pad2(card.number), existing = coffees.find((c) => c.number === n);
      if (existing && !replace && card.from !== n) { offerReplace(n, existing.name); return; }
      const key = await uploadPhoto();
      const res = await fetch('/api/coffees/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toSavePayload(card, key, replace || card.from === n)) });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; exists?: boolean; name?: string; replaced?: boolean; number?: string };
      if (res.status === 401) { saveStatus('Your login has run out. Log in again, then save.', true); return; }
      if (res.status === 409 && out.exists) { offerReplace(n, out.name ?? ''); return; }
      if (!res.ok || !out.ok) { saveStatus(esc(out.error || 'Could not save. Try again in a minute.'), true); return; }
      const saved = (await (await fetch('/api/coffees.json?status=' + encodeURIComponent(card.status))).json().catch(() => null)) as { coffees?: (Coffee & { pickedByName?: string })[] } | null;
      const fresh = saved?.coffees?.find((c) => c.number === n);
      if (fresh) {
        const i = coffees.findIndex((c) => c.number === n);
        const entry = { ...fresh, pickedByName: card.pickedBy };
        if (i >= 0) coffees[i] = entry; else coffees.push(entry);
        coffees.sort((a, b) => a.number.localeCompare(b.number));
      }
      card.number = n; card.from = n; card.bagKey = key; card.photoNew = false;
      fillStart(); $<HTMLSelectElement>('start').value = n; fillForm();
      saveStatus(`${out.replaced ? 'Updated' : 'Saved'}. <a href="/coffee/${esc(n)}/">Open Coffee ${esc(n)}</a>`);
    } catch (e) {
      console.error(e); saveStatus(esc(e instanceof Error && e.message ? e.message : 'Could not reach the site. Check your connection and try again.'), true);
    } finally {
      delete btn.dataset.busy; btn.textContent = 'Save to the record'; syncSave();
    }
  }
  function offerReplace(n: string, name: string) {
    saveStatus(`Coffee ${esc(n)} is already on the record${name ? ` as ${esc(name)}` : ''}. <button type="button" class="btn ghost sm" id="save-replace">Replace it</button><button type="button" class="btn ghost sm" id="save-cancel">Cancel</button>`, true);
    $('save-replace').addEventListener('click', () => void saveToRecord(true));
    $('save-cancel').addEventListener('click', () => { saveStatus('Not saved. Change the number to save it as a new coffee.'); $('save-site').focus(); });
    $('save-replace').focus();
  }

  /* ----- wire up ----- */
  $('lookup-go').addEventListener('click', () => void lookupLink());
  $('lookup-url').addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); void lookupLink(); } });
  $('lookup-url').addEventListener('paste', () => setTimeout(() => { if (/^https?:\/\/\S+\.\S+/i.test($<HTMLInputElement>('lookup-url').value.trim())) void lookupLink(); }, 0));
  document.querySelectorAll<HTMLInputElement>('[data-k]').forEach((el) => el.addEventListener('input', () => {
    const k = el.dataset.k as 'number' | 'name' | 'roaster' | 'roasterCity' | 'pickedBy' | 'tastingNotes';
    if (k === 'tastingNotes') card.tastingNotes = el.value.split(',').map((s) => s.trim()).filter(Boolean);
    else card[k] = el.value;
    changed();
  }));
  $('status').addEventListener('change', (e) => { card.status = (e.target as HTMLSelectElement).value; });
  $('add-row').addEventListener('click', () => { card.details.push(['', '']); renderDetails(card.details.length - 1); changed(); });
  $('file').addEventListener('change', (e) => { const t = e.target as HTMLInputElement; void readPhoto(t.files?.[0]); t.value = ''; });
  const drop = $('drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => void readPhoto((e as DragEvent).dataTransfer?.files[0]));
  $('photo-remove').addEventListener('click', () => { card.bagImage = null; card.photoNew = false; card.bagKey = null; detected = []; syncPhoto(); renderSwatches(); changed(); });
  $('start').addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value;
    detected = []; undo = null;
    if (v === 'new') card = blankCard(nextNumber(coffees.map((c) => c.number)), card.pickedBy);
    else { const c = coffees.find((x) => x.number === v); if (c) { card = fromCoffee(c, () => c.pickedByName); void attachRecordPhoto(c); } }
    fillForm(); render();
  });
  $('pdf-a6').addEventListener('click', (e) => void busy(e.currentTarget as HTMLButtonElement, 'Making PDF', () => {
    download(a6Pdf(JsPDF!, fonts!, layout, `Coffee ${card.number} ${card.name}`.trim()), `${fileSlug(card)}-a6.pdf`);
  }));
  $('pdf-a4').addEventListener('click', (e) => void busy(e.currentTarget as HTMLButtonElement, 'Making PDF', () => {
    download(a4Pdf(JsPDF!, fonts!, sheet.map(build)), 'round-cards-a4.pdf');
  }));
  $('sheet-add').addEventListener('click', () => { sheet.push(clone(card)); renderSheet(); toast(`Added ${card.number} ${card.name || 'card'} to the sheet`.replace(/\s+/g, ' ')); });
  $('sheet-fill').addEventListener('click', () => { const n = 4 - (sheet.length % 4); for (let i = 0; i < n; i++) sheet.push(clone(card)); renderSheet(); toast(`Added ${n} cop${n === 1 ? 'y' : 'ies'} to the sheet`); });
  $('save-site').addEventListener('click', () => void saveToRecord(false));
  $('remove-site').addEventListener('click', async (e) => {
    const c = onRecord(); if (!c) return;
    const r = await removeFromSite(c.number, c.name, e.currentTarget as HTMLElement);
    if (!r.removed) return;
    coffees = coffees.filter((x) => x.number !== c.number);
    // the card stays so it can be fixed and saved again; it is no longer tied to a record or its stored photo
    card.from = null; card.bagKey = null; card.photoNew = !!card.bagImage?.src;
    fillStart(); $<HTMLSelectElement>('start').value = 'new'; render();
    saveStatus(`Removed coffee ${esc(c.number)}${r.removedReviews ? ` and ${r.removedReviews} ${r.removedReviews === 1 ? 'rating' : 'ratings'}` : ''}. The card is still here if you want to fix it and save again.`);
  });

  /* ----- start ----- */
  fillStart(); fillPeople(); renderSheet();
  const last = coffees[coffees.length - 1];
  const kept = recall();
  if (kept) {
    card = kept.card; detected = kept.detected;
    // a card that came from a coffee which has since gone is treated as new
    if (card.from && !coffees.some((c) => c.number === card.from)) { card.from = null; card.bagKey = null; card.photoNew = !!card.bagImage?.src; }
    $<HTMLSelectElement>('start').value = card.from ?? 'new';
  } else if (last) { card = fromCoffee(last, () => last.pickedByName); $<HTMLSelectElement>('start').value = last.number; }
  else { card = blankCard(d.next); $<HTMLSelectElement>('start').value = 'new'; }
  fillForm();
  await engine;
  render(); renderSheet();
  if (!kept && last) void attachRecordPhoto(last);
  else if (kept && card.from && !card.bagImage?.src) { const c = coffees.find((x) => x.number === card.from); if (c) void attachRecordPhoto(c); }
  if (!JsPDF) toast('PDF tools did not load. Refresh to try again.');
}
