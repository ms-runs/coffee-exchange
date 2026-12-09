/* The globe: dot globe, cup pins at the seats, swap ring, drag, click to fly, local times,
   and the "Coffees we've tried" view. Ported from globe/index.html. Seats come in as JSON. */
import { drawCup, BLUE as ATLANTIC } from '../../brand/mark';
import { liftForDark } from '../../brand/colour';
import {
  RAD, DURATION, SPEED, project, meanLonLat, toVec, ringArcs, easeOut, publicCoffees, resolveOrigins, groupDots,
  labelLayout, localTime,
  type GlobeSeat, type GlobeCoffee, type GlobeOptions, type LandData, type Origin,
} from './geo';

export interface GlobeConfig { seats: GlobeSeat[]; options: GlobeOptions; landUrl?: string; coffeesUrl?: string }
type Mode = 'cities' | 'coffees';
interface Hit { kind: 'city' | 'origin'; id?: string; coffee?: number; x: number; y: number; r: number }

const TAU = Math.PI * 2;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function mountGlobe(root: HTMLElement, cfg: GlobeConfig): void {
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const cv = root.querySelector<HTMLCanvasElement>('canvas')!;
  const zbox = root.querySelector<HTMLElement>('[data-zoom]')!;
  const box = root.querySelector<HTMLElement>('[data-list]')!;
  const segButtons = root.querySelectorAll<HTMLButtonElement>('[data-mode]');
  const ctx = cv.getContext('2d')!;
  const opt = cfg.options, seats = cfg.seats;
  const html = document.documentElement;
  if (opt.theme) html.setAttribute('data-theme', opt.theme);

  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  const dur = (ms: number) => (rm.matches ? 1 : ms);

  // ---- palette from tokens; coffee colours lifted on dark ----
  let BLUE = '', INK = '', INK2 = '', PAPER = '', dark = false, landA = 1;
  const FONT = "'Outfit',Arial,sans-serif";
  const tone = (hex: string) => (dark ? liftForDark(hex) : hex);
  function palette(): void {
    const css = getComputedStyle(root), v = (n: string) => css.getPropertyValue(n).trim();
    dark = html.getAttribute('data-theme') === 'dark';
    BLUE = opt.color ? tone(opt.color) : v('--accent') || ATLANTIC;
    INK = v('--text'); INK2 = v('--text-2'); PAPER = v('--globe-ground') || v('--bg') || '#fff';
    // land dots: solid on dark; on light they sit back as a tint of the blue so the pins and ring lead
    landA = dark ? 1 : 0.62;
  }

  // ---- data ----
  let land: LandData | null = null, N = 0;
  let cLat = new Float32Array(0), sLat = new Float32Array(0), lonR = new Float32Array(0);
  let coffees: GlobeCoffee[] = [], origins: Origin[] = [], dotGroup: Int16Array = new Int16Array(0);
  const arcs = ringArcs(seats);

  function index(): void {
    if (!land) return;
    origins = resolveOrigins(coffees, land, BLUE, tone);
    dotGroup = groupDots(land.cidx, origins);
  }
  function setLand(d: LandData): void {
    land = d; N = d.dots.length / 2;
    cLat = new Float32Array(N); sLat = new Float32Array(N); lonR = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const lo = (d.dots[2 * i]! / 10) * RAD, la = (d.dots[2 * i + 1]! / 10) * RAD;
      lonR[i] = lo; cLat[i] = Math.cos(la); sLat[i] = Math.sin(la);
    }
    index();
  }

  // ---- view state ----
  const view = { lon: -40, lat: 28 };
  let resumeAt = 0, anim: { t0: number; dur: number; lon0: number; lon1: number; lat0: number; lat1: number } | null = null;
  let active: string | null = null, activeCoffee: number | null = null;
  let mode: Mode = 'cities', modeT = 0, modeAnim: { t0: number; dur: number; from: number; to: number } | null = null;
  let W = 0, H = 0, R = 0, R0 = 0, CX = 0, CY = 0, dpr = 1, zoom = 1, zoomTo = 1, dragging = false;
  const ZMIN = 1, ZMAX = 4;
  const hits: Hit[] = [];

  function resize(): void {
    const r = stage.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    R0 = Math.min(W, H) / 2 - Math.max(24, W * 0.07); R = R0 * zoom; CX = W / 2; CY = H / 2 + R0 * 0.02;
  }

  function halo(text: string, x: number, y: number, fill: string): void {
    ctx.lineWidth = 4; ctx.strokeStyle = PAPER; ctx.lineJoin = 'round';
    ctx.globalAlpha *= 0.92; ctx.strokeText(text, x, y); ctx.globalAlpha /= 0.92;
    ctx.fillStyle = fill; ctx.fillText(text, x, y);
  }

  function draw(now: number): void {
    if (!W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    R = R0 * zoom;
    const dotR = Math.max(1, (R0 / 190) * Math.sqrt(zoom)), t = modeT;
    hits.length = 0;
    ctx.beginPath(); ctx.arc(CX, CY, R, 0, TAU);
    ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.22; ctx.lineWidth = 1; ctx.stroke();
    // land dots; in coffee mode origin countries take their coffee's colour and the rest fades
    const c0 = Math.cos(view.lat * RAD), s0 = Math.sin(view.lat * RAD), L0 = view.lon * RAD;
    const back = new Path2D(), front = new Path2D(), groups = origins.map(() => new Path2D());
    for (let i = 0; i < N; i++) {
      const l = lonR[i]! - L0, cL = Math.cos(l), cl = cLat[i]!, sl = sLat[i]!;
      const z = s0 * sl + c0 * cl * cL;
      const x = CX + R * cl * Math.sin(l), y = CY - R * (c0 * sl - s0 * cl * cL);
      if (z > 0) {
        const g = dotGroup[i]!, r = dotR * (0.45 + 0.55 * Math.sqrt(z)) * (g >= 0 ? 1 + 0.35 * t : 1);
        const p = g >= 0 && t > 0 ? groups[g]! : front;
        p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
      } else { back.moveTo(x + dotR * 0.6, y); back.arc(x, y, dotR * 0.6, 0, TAU); }
    }
    ctx.fillStyle = BLUE;
    ctx.globalAlpha = 0.08; ctx.fill(back);
    ctx.globalAlpha = landA * (1 - 0.8 * t); ctx.fill(front);
    if (t > 0) origins.forEach((o, gi) => {
      const dim = activeCoffee != null && !o.coffees.includes(activeCoffee) ? 0.3 : 1;
      ctx.fillStyle = BLUE; ctx.globalAlpha = landA * (1 - t); ctx.fill(groups[gi]!);
      ctx.fillStyle = o.colour; ctx.globalAlpha = t * dim; ctx.fill(groups[gi]!);
    });
    ctx.globalAlpha = 1;

    // cities layer: swap ring and cup pins
    if (t < 1) {
      const a0 = 1 - t;
      ctx.lineWidth = Math.max(1.25, R0 / 220); ctx.lineCap = 'round';
      ctx.setLineDash([R0 * 0.03, R0 * 0.025]);
      ctx.lineDashOffset = rm.matches ? 0 : (-now * R) / 9000;
      ctx.strokeStyle = BLUE;
      for (const pts of arcs) {
        ctx.beginPath(); let pen = false;
        for (const [lo, la, h] of pts) {
          const [x, y, z] = project(lo, la, view), sx = CX + R * h * x, sy = CY - R * h * y;
          if (z > 0 || (x * x + y * y) * h * h > 1) { if (pen) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); pen = true; } else pen = false;
        }
        ctx.globalAlpha = 0.9 * a0; ctx.stroke();
      }
      ctx.setLineDash([]);
      const pr = Math.max(13, R0 * 0.055), off = pr * 1.9;
      const list = seats.map((s) => { const [x, y, z] = project(s.lon * RAD, s.lat * RAD, view); return { s, x: CX + R * x, y: CY - R * y, z }; })
        .filter((p) => p.z > -0.05).sort((a, b) => a.z - b.z);
      for (const p of list) {
        const a = Math.min(1, Math.max(0, (p.z + 0.05) / 0.3)) * a0, lay = labelLayout(p.s);
        const isActive = active === p.s.id, s = isActive ? 1.12 : 1;
        const px = p.x + lay.dx * pr, py = p.y - off * s * lay.dy;
        ctx.globalAlpha = a;
        ctx.fillStyle = BLUE; ctx.beginPath(); ctx.arc(p.x, p.y, dotR * 2.2, 0, TAU); ctx.fill();
        ctx.strokeStyle = BLUE; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(px, py + pr * s); ctx.stroke();
        // the cup on a paper disc, handle at the seat; the active seat is reversed
        ctx.beginPath(); ctx.arc(px, py, pr * s * (isActive ? 1.3 : 1.12), 0, TAU); ctx.fillStyle = isActive ? BLUE : PAPER; ctx.fill();
        drawCup(ctx, px, py, pr * s * 1.7, { color: isActive ? PAPER : BLUE, seat: p.s.angle });
        const fs = Math.max(12, Math.min(15, R0 / 22));
        ctx.font = `600 ${fs}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = lay.side > 0 ? 'left' : 'right';
        const tw = ctx.measureText(p.s.name).width + 6;
        let lx = px + lay.side * (pr * s * 1.45 + 8);
        lx = lay.side > 0 ? Math.min(lx, W - tw) : Math.max(lx, tw);
        halo(p.s.name, lx, py, INK);
        ctx.globalAlpha = 1;
        if (p.z > 0.1 && mode === 'cities') hits.push({ kind: 'city', id: p.s.id, x: px, y: py, r: pr * s + 4 });
      }
    }

    // coffees layer: numbers and country names at each origin
    if (t > 0) {
      const fs = Math.max(12, Math.min(15, R0 / 22)), nfs = fs * 1.35;
      const list = origins.map((o) => { const [x, y, z] = project(o.lon * RAD, o.lat * RAD, view); return { o, x: CX + R * x, y: CY - R * y, z }; })
        .filter((p) => p.z > 0).sort((a, b) => a.z - b.z);
      for (const p of list) {
        const a = Math.min(1, p.z / 0.25) * t;
        const dim = activeCoffee != null && !p.o.coffees.includes(activeCoffee) ? 0.35 : 1;
        ctx.globalAlpha = a * dim; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        ctx.font = `600 ${nfs}px ${FONT}`;
        const nums = p.o.coffees.map((ci) => coffees[ci]!);
        let w = 0;
        nums.forEach((c, i) => { w += ctx.measureText(c.number).width + (i ? 6 : 0); });
        let x = p.x - w / 2;
        nums.forEach((c) => { halo(c.number, x, p.y, tone(c.colour || BLUE)); x += ctx.measureText(c.number).width + 6; });
        ctx.font = `400 ${fs * 0.9}px ${FONT}`; ctx.textAlign = 'center';
        halo(p.o.name, p.x, p.y + fs * 1.25, INK2);
        ctx.globalAlpha = 1;
        if (mode === 'coffees' && p.z > 0.15) hits.push({ kind: 'origin', coffee: p.o.coffees[p.o.coffees.length - 1]!, x: p.x, y: p.y, r: Math.max(26, w) });
      }
    }
  }

  // ---- motion: one curve, 240 ms; reduced motion snaps ----
  let last = performance.now(), raf = 0;
  function tick(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (anim) {
      const k = Math.min(1, (now - anim.t0) / anim.dur), e = easeOut(k);
      view.lon = anim.lon0 + (anim.lon1 - anim.lon0) * e; view.lat = anim.lat0 + (anim.lat1 - anim.lat0) * e;
      if (k >= 1) { anim = null; resumeAt = now + 5000; }
    } else if (!dragging && !rm.matches && now > resumeAt && zoomTo <= 1.01) view.lon += SPEED * dt;
    if (modeAnim) {
      const k = Math.min(1, (now - modeAnim.t0) / modeAnim.dur);
      modeT = modeAnim.from + (modeAnim.to - modeAnim.from) * easeOut(k);
      if (k >= 1) modeAnim = null;
    }
    if (zoom !== zoomTo) {
      zoom += (zoomTo - zoom) * (rm.matches ? 1 : Math.min(1, dt / (DURATION / 1000) * 2));
      if (Math.abs(zoom - zoomTo) < 0.002) zoom = zoomTo;
    }
    view.lon = ((view.lon + 540) % 360) - 180;
    draw(now);
    raf = requestAnimationFrame(tick);
  }
  function flyTo(lon: number, lat: number, ms = DURATION): void {
    const d = ((lon - view.lon + 540) % 360) - 180;
    anim = { t0: performance.now(), dur: dur(ms), lon0: view.lon, lon1: view.lon + d, lat0: view.lat, lat1: lat };
  }
  function goToCity(id: string): void {
    const c = seats.find((s) => s.id === id); if (!c) return;
    active = id; renderList();
    flyTo(c.lon, Math.max(10, Math.min(45, c.lat - 8)));
  }
  function goToCoffee(ci: number): void {
    if (!coffees[ci]) return;
    activeCoffee = activeCoffee === ci ? null : ci; renderList();
    const pts = origins.filter((o) => o.coffees.includes(ci));
    if (activeCoffee != null && pts.length) { const m = meanLonLat(pts); flyTo(m.lon, Math.max(-35, Math.min(35, m.lat))); }
    if (activeCoffee === ci && parent !== window) { try { parent.postMessage({ cx: 'globe-coffee', number: coffees[ci]!.number }, '*'); } catch { /* ignore */ } }
  }
  function setMode(m: Mode, instant = false): void {
    mode = m; active = null; activeCoffee = null;
    segButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    const to = m === 'coffees' ? 1 : 0;
    if (instant || rm.matches) { modeT = to; modeAnim = null; } else modeAnim = { t0: performance.now(), dur: DURATION, from: modeT, to };
    if (m === 'coffees' && origins.length) { const c = meanLonLat(origins); flyTo(c.lon, Math.max(-20, Math.min(30, c.lat + 10)), instant ? 1 : DURATION); }
    else if (m === 'cities') flyTo(-40, 28, instant ? 1 : DURATION);
    if (!instant) { try { history.replaceState(null, '', m === 'coffees' ? '#coffees' : location.pathname + location.search); } catch { /* ignore */ } }
    renderList();
  }
  segButtons.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as Mode)));
  const coffeesHash = () => location.hash === '#coffees' || (location.hash === '#globe' && !!root.closest('#globe'));
  addEventListener('hashchange', () => {
    setMode(coffeesHash() ? 'coffees' : 'cities');
    if (location.hash === '#globe') root.closest('#globe')?.scrollIntoView({ behavior: rm.matches ? 'auto' : 'smooth', block: 'start' });
  });

  // ---- drag, keys, click ----
  let sx = 0, sy = 0, slon = 0, slat = 0, moved = 0;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch0 = 0, pinchZ = 1;
  const hit = (x: number, y: number) => [...hits].reverse().find((p) => (x - p.x) ** 2 + (y - p.y) ** 2 < p.r * p.r);
  stage.addEventListener('pointerdown', (e) => {
    if (touches.size > 1) { dragging = false; stage.classList.remove('dragging'); return; }
    dragging = true; moved = 0; anim = null; sx = e.clientX; sy = e.clientY; slon = view.lon; slat = view.lat;
    stage.setPointerCapture(e.pointerId); stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (dragging) {
      const k = 90 / R; moved = Math.max(moved, Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy));
      view.lon = slon - (e.clientX - sx) * k;
      view.lat = Math.max(-60, Math.min(70, slat + (e.clientY - sy) * k));
    } else stage.classList.toggle('hot', !!hit(mx, my));
  });
  const end = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false; stage.classList.remove('dragging'); resumeAt = performance.now() + 2500;
    if (moved < 5) {
      const r = stage.getBoundingClientRect(), h = hit(e.clientX - r.left, e.clientY - r.top);
      if (h?.kind === 'city' && h.id) goToCity(h.id);
      else if (h?.kind === 'origin' && h.coffee != null) {
        // On its own page a click on an origin opens that coffee; inside an embed it only reports it to the parent.
        if (parent === window && coffees[h.coffee]) location.assign(`/coffee/${coffees[h.coffee]!.number}/`); else goToCoffee(h.coffee);
      }
    }
  };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);

  stage.addEventListener('keydown', (e) => {
    const m = ({ ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] } as Record<string, [number, number]>)[e.key];
    if (m) {
      e.preventDefault();
      anim = { t0: performance.now(), dur: dur(DURATION), lon0: view.lon, lon1: view.lon + m[0], lat0: view.lat, lat1: Math.max(-60, Math.min(70, view.lat + m[1])) };
    } else if (e.key === '+' || e.key === '=') { e.preventDefault(); if (zoomTo <= 1.01) focusForZoom(); setZoom(zoomTo * 1.6); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setZoom(zoomTo / 1.6); }
    else if (e.key === '0') { e.preventDefault(); setZoom(1); }
  });

  // ---- zoom: buttons, keys, ctrl+wheel, two-finger pinch ----
  function setZoom(z: number): void {
    zoomTo = Math.max(ZMIN, Math.min(ZMAX, z));
    zbox.classList.toggle('on', zoomTo > 1.01);
    zbox.querySelector<HTMLButtonElement>('[data-z=in]')!.disabled = zoomTo >= ZMAX - 0.001;
    zbox.querySelector<HTMLButtonElement>('[data-z=out]')!.disabled = zoomTo <= ZMIN + 0.001;
    if (zoomTo <= 1.01) resumeAt = performance.now() + 2500;
  }
  function focusForZoom(): void {
    if (mode === 'cities' && active) { const c = seats.find((s) => s.id === active); if (c) return flyTo(c.lon, c.lat); }
    if (mode === 'coffees' && activeCoffee != null) {
      const pts = origins.filter((o) => o.coffees.includes(activeCoffee!));
      if (pts.length) { const m = meanLonLat(pts); return flyTo(m.lon, m.lat); }
    }
    const pts: { lon: number; lat: number }[] = mode === 'cities' ? seats : origins;
    if (pts.length < 2) return;
    let best: { d: number; a: { lon: number; lat: number }; b: { lon: number; lat: number } } | null = null;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i]!, b = pts[j]!, u = toVec(a.lon, a.lat), v = toVec(b.lon, b.lat), d = -(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]);
      if (!best || d < best.d) best = { d, a, b };
    }
    if (best) { const m = meanLonLat([best.a, best.b]); flyTo(m.lon, m.lat); }
  }
  zbox.addEventListener('pointerdown', (e) => e.stopPropagation());
  zbox.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-z]'); if (!b) return;
    const k = b.dataset.z;
    if (k === 'in' && zoomTo <= 1.01) focusForZoom();
    setZoom(k === 'in' ? zoomTo * 1.6 : k === 'out' ? zoomTo / 1.6 : 1);
  });
  stage.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(zoomTo * Math.exp(-e.deltaY * 0.01)); }, { passive: false });
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { pinch0 = spread(); pinchZ = zoomTo; dragging = false; moved = 99; }
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && pinch0) { e.stopImmediatePropagation(); setZoom((pinchZ * spread()) / pinch0); zoom = zoomTo; }
  }, true);
  const lift = (e: PointerEvent) => { touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0; };
  stage.addEventListener('pointerup', lift, true); stage.addEventListener('pointercancel', lift, true);

  // ---- list under the globe: seats with local times, or coffees by number ----
  function renderList(): void {
    box.classList.toggle('coffee-list', mode === 'coffees');
    if (mode === 'cities') {
      box.innerHTML = seats.map((s) => `<button type="button" data-id="${esc(s.id)}" aria-pressed="${active === s.id}">
        <span class="name">${esc(s.name)}</span><span class="time" data-tz="${esc(s.tz)}"></span></button>`).join('');
      box.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => goToCity(b.dataset.id!)));
      clock();
    } else if (!coffees.length) {
      box.innerHTML = '<p class="empty">No coffees on the record yet.</p>';
    } else {
      box.innerHTML = coffees.map((c, i) => `<button type="button" data-i="${i}" aria-pressed="${activeCoffee === i}" style="--c:${esc(tone(c.colour || BLUE))}">
        <span class="name"><span class="num" style="color:${esc(tone(c.colour || BLUE))}">${esc(c.number)}</span>${esc(c.name)}</span>
        <span class="time">${esc(c.roaster)}</span></button>`).join('');
      box.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => goToCoffee(+b.dataset.i!)));
    }
  }
  function clock(): void { box.querySelectorAll<HTMLElement>('.time[data-tz]').forEach((t) => { t.textContent = localTime(t.dataset.tz!); }); }
  const clockTimer = setInterval(clock, 15000);

  // ---- parent page messages and size ----
  addEventListener('message', (e) => {
    const d = e.data as { cx?: string; mode?: Mode; coffee?: string | number; city?: string } | null;
    if (!d || d.cx !== 'globe') return;
    if (d.mode && d.mode !== mode) setMode(d.mode);
    if (d.coffee != null) {
      if (mode !== 'coffees') setMode('coffees');
      const ci = coffees.findIndex((c) => c.number === String(d.coffee));
      if (ci >= 0) { activeCoffee = null; goToCoffee(ci); }
    }
    if (d.city) { if (mode !== 'cities') setMode('cities'); goToCity(d.city); }
  });
  if (parent !== window) {
    let lastH = 0;
    const send = () => { const h = Math.ceil(document.body.getBoundingClientRect().height); if (h && h !== lastH) { lastH = h; try { parent.postMessage({ cx: 'globe-size', h }, '*'); } catch { /* ignore */ } } };
    new ResizeObserver(send).observe(document.body); addEventListener('load', send);
  }

  // ---- theme and fonts ----
  new MutationObserver(() => { palette(); index(); renderList(); draw(performance.now()); }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
  if (document.fonts) Promise.all([document.fonts.load(`600 14px ${FONT}`), document.fonts.load(`400 14px ${FONT}`)]).then(() => draw(performance.now())).catch(() => {});
  new ResizeObserver(() => { resize(); draw(performance.now()); }).observe(stage);

  // ---- boot ----
  palette(); resize(); setZoom(1);
  setMode(opt.mode, true);
  raf = requestAnimationFrame(tick);
  root.dataset.ready = 'loading';
  const landUrl = cfg.landUrl ?? '/globe/land-dots.json', coffeesUrl = cfg.coffeesUrl ?? '/api/coffees.json';
  const getJson = <T>(u: string): Promise<T> => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json() as Promise<T>; });
  Promise.all([
    getJson<LandData>(landUrl),
    getJson<{ coffees: GlobeCoffee[] }>(coffeesUrl).then((d) => d.coffees, () => [] as GlobeCoffee[]),
  ]).then(([l, list]) => {
    coffees = publicCoffees(list); setLand(l);
    if (mode === 'coffees' && origins.length) { const c = meanLonLat(origins); flyTo(c.lon, Math.max(-20, Math.min(30, c.lat + 10)), 1); }
    renderList(); root.dataset.ready = 'true';
    // ?coffee=01 opens the coffees view with that coffee's origins lit
    const want = new URLSearchParams(location.search).get('coffee');
    const ci = want ? coffees.findIndex((c) => c.number === want.padStart(2, '0')) : -1;
    if (ci >= 0) { if (mode !== 'coffees') setMode('coffees', true); activeCoffee = null; goToCoffee(ci); }
  }).catch(() => { root.dataset.ready = 'error'; });
  root.addEventListener('globe:destroy', () => { cancelAnimationFrame(raf); clearInterval(clockTimer); }, { once: true });
}

/** Mount every globe on the page. Reads each root's JSON config (embed options are parsed on the server); #coffees opens the coffees view. */
export function mountAll(): void {
  document.querySelectorAll<HTMLElement>('[data-globe]').forEach((root) => {
    if (root.dataset.mounted) return;
    root.dataset.mounted = '1';
    const raw = root.querySelector<HTMLScriptElement>('script[type="application/json"]')?.textContent;
    if (!raw) return;
    const cfg = JSON.parse(raw) as GlobeConfig;
    if (location.hash === '#coffees' || (location.hash === '#globe' && root.closest('#globe'))) cfg.options.mode = 'coffees';
    mountGlobe(root, cfg);
    if (location.hash === '#globe') root.closest('#globe')?.scrollIntoView({ block: 'start' });
  });
}
