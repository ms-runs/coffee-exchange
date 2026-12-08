/* Round theme: follows the system until the toggle is clicked; choice kept in localStorage 'cx-theme'.
   Loaded blocking in <head> so there is no flash. Port of assets/theme.js (toggle, storage sync, coffee colour toning). */
(function () {
  'use strict';
  var KEY = 'cx-theme', mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null, current = null;
  function stored() { try { var v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch (e) { return null; } }
  function system() { return mq && mq.matches ? 'dark' : 'light'; }
  function apply() {
    var t = stored() || system();
    if (t === current) return;
    current = t;
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.style.colorScheme = t;
    sync();
  }
  function toggle() {
    var next = current === 'dark' ? 'light' : 'dark';
    try { next === system() ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, next); } catch (e) {}
    apply();
  }
  function sync() {
    var dark = current === 'dark', b = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < b.length; i++) {
      b[i].setAttribute('aria-pressed', String(dark));
      b[i].setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      b[i].title = dark ? 'Light mode' : 'Dark mode';
    }
    tint();
  }
  /* Coffee colours: as stored in light; lifted in OKLab to 4.5:1 on Midnight in dark. */
  var BG = [11, 17, 36], cache = {};
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function delin(v) { return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }
  function lum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function toLab(c) {
    var r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function fromLab(L) {
    var l = Math.pow(L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2], 3), m = Math.pow(L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2], 3), s = Math.pow(L[0] - 0.0894841775 * L[1] - 1.291485548 * L[2], 3);
    return [delin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), delin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), delin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
  }
  function tone(hex) {
    if (current !== 'dark') return hex;
    if (cache[hex]) return cache[hex];
    var n = parseInt(hex.replace('#', ''), 16) || 0, c = [n >> 16 & 255, n >> 8 & 255, n & 255], L = toLab(c), out = c;
    for (var i = 0; i < 120 && contrast(out, BG) < 4.5; i++) { L = [L[0] + 0.006, L[1], L[2]]; out = fromLab(L); }
    return (cache[hex] = '#' + out.map(function (v) { return Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0'); }).join('').toUpperCase());
  }
  function tint() {
    var els = document.querySelectorAll('[data-coffee]');
    for (var i = 0; i < els.length; i++) els[i].style.setProperty('--coffee', tone(els[i].getAttribute('data-coffee')));
  }
  apply();
  if (mq) mq.addEventListener('change', apply);
  addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-theme-toggle]'); if (b) { e.preventDefault(); toggle(); } });
  document.addEventListener('DOMContentLoaded', sync);
})();
