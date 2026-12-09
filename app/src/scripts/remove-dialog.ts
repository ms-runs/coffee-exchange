/* "Remove from the site": a small <dialog> that confirms, calls POST /api/coffees/NN/remove, and on a 409 asks
   whether to take the ratings too. Shared by /cards/ and /manage/. */

const CSS = `
.rm-dialog{max-width:min(420px,calc(100vw - 32px));width:100%;padding:24px;border:1px solid var(--line,#C5CEE2);border-radius:var(--radius-control,8px);background:var(--bg,#fff);color:var(--text,#10162A);font:400 var(--fs-small,15px)/1.45 var(--font,Outfit,Arial,sans-serif)}
.rm-dialog::backdrop{background:rgba(16,22,42,.55)}
.rm-dialog h2{margin:0 0 8px;font-size:var(--fs-heading,22px);line-height:1.2;font-weight:600}
.rm-dialog p{margin:0 0 20px;color:var(--text-2,#46506A)}
.rm-dialog p.rm-err{color:var(--error,#B3261E);margin:-8px 0 16px}
.rm-dialog .rm-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.rm-dialog button{min-height:var(--target,44px);padding:0 16px;border-radius:var(--radius-control,8px);font:600 var(--fs-small,15px) var(--font,Outfit,Arial,sans-serif);cursor:pointer;border:1px solid var(--line,#C5CEE2);background:var(--bg,#fff);color:var(--text,#10162A)}
.rm-dialog button:hover{border-color:var(--text-3,#6B7590)}
.rm-dialog button.rm-go{background:var(--error,#B3261E);border-color:var(--error,#B3261E);color:#fff}
.rm-dialog button:focus-visible{outline:2px solid var(--accent,#1A3FA0);outline-offset:2px}
.rm-dialog button:disabled{opacity:.6;cursor:wait}
`;

export interface RemoveResult { removed: boolean; removedReviews: number; alreadyGone?: boolean }

const plural = (n: number) => `${n} ${n === 1 ? 'rating' : 'ratings'}`;

/** Ask, then remove. Resolves with removed:false when the person cancels. */
export function removeFromSite(number: string, name: string, opener?: HTMLElement | null): Promise<RemoveResult> {
  if (!document.getElementById('rm-style')) {
    const s = document.createElement('style'); s.id = 'rm-style'; s.textContent = CSS; document.head.appendChild(s);
  }
  const dlg = document.createElement('dialog');
  dlg.className = 'rm-dialog'; dlg.setAttribute('aria-labelledby', 'rm-title');
  document.body.appendChild(dlg);

  return new Promise((resolve) => {
    let result: RemoveResult = { removed: false, removedReviews: 0 };
    const view = (title: string, text: string, go: string, err = '') => {
      dlg.innerHTML = '';
      const h = Object.assign(document.createElement('h2'), { id: 'rm-title', textContent: title });
      const p = Object.assign(document.createElement('p'), { textContent: text });
      dlg.appendChild(h); dlg.appendChild(p);
      if (err) dlg.insertBefore(Object.assign(document.createElement('p'), { className: 'rm-err', textContent: err, role: 'alert' }), p.nextSibling);
      const row = Object.assign(document.createElement('div'), { className: 'rm-actions' });
      const cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel' });
      const ok = Object.assign(document.createElement('button'), { type: 'button', className: 'rm-go', textContent: go });
      cancel.addEventListener('click', () => dlg.close());
      row.appendChild(cancel); row.appendChild(ok); dlg.appendChild(row);
      cancel.focus();
      return ok;
    };
    const run = async (withReviews: boolean, ok: HTMLButtonElement) => {
      ok.disabled = true; ok.textContent = 'Removing';
      try {
        const res = await fetch(`/api/coffees/${encodeURIComponent(number)}/remove`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ withReviews }),
        });
        const out = (await res.json().catch(() => ({}))) as { error?: string; reviews?: number; removedReviews?: number };
        if (res.status === 401) { location.href = `/login/?next=${encodeURIComponent(location.pathname)}`; return; }
        if (res.status === 409 && out.reviews) {
          const again = view(`Coffee ${number} has ratings`, `This coffee has ${plural(out.reviews)}. Remove them too?`, 'Remove coffee and ratings');
          again.addEventListener('click', () => void run(true, again));
          return;
        }
        if (res.status === 404) { result = { removed: true, removedReviews: 0, alreadyGone: true }; dlg.close(); return; }
        if (!res.ok) { ok.disabled = false; ok.textContent = 'Try again'; dlg.querySelector('.rm-err')?.remove(); dlg.insertBefore(Object.assign(document.createElement('p'), { className: 'rm-err', textContent: out.error || 'That did not work. Try again.', role: 'alert' }), dlg.querySelector('.rm-actions')); return; }
        result = { removed: true, removedReviews: out.removedReviews ?? 0 };
        dlg.close();
      } catch {
        ok.disabled = false; ok.textContent = 'Try again';
        dlg.querySelector('.rm-err')?.remove(); dlg.insertBefore(Object.assign(document.createElement('p'), { className: 'rm-err', textContent: 'Could not reach the site. Check your connection and try again.', role: 'alert' }), dlg.querySelector('.rm-actions'));
      }
    };
    dlg.addEventListener('close', () => { dlg.remove(); opener?.focus(); resolve(result); });
    const first = view(`Remove coffee ${number} from the site`, `${name ? `${name} comes` : 'It comes'} off the record and the globe. Photos stored for it are deleted too.`, 'Remove it');
    first.addEventListener('click', () => void run(false, first));
    dlg.showModal();
  });
}
