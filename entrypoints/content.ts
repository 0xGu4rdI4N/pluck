import { cloneRange, createConverter } from '@/utils/markdown';
import type { Capture, Msg, SnapRect } from '@/utils/types';

// Runs on sites the user has allowed. When capture mode is on, each finished mouse selection
// is converted to Markdown (keeps bold, lists, code, LaTeX, tables) and sent to the
// background. Charts and pictures inside the selection are saved as screenshots.

export default defineContentScript({
  // Not in the manifest: the background registers it only for sites the user has allowed.
  registration: 'runtime',
  matches: [],
  main() {
    // When Pluck is installed or updated it starts itself in already-open tabs. If a live copy
    // is already running here, stop. (A copy left over from before an update reports dead.)
    const w = window as unknown as { __pluckAlive?: () => boolean };
    if (w.__pluckAlive?.()) return;
    w.__pluckAlive = () => !!chrome.runtime?.id;

    const td = createConverter();
    let on = false;
    let lastSent = '';

    // After Pluck is reloaded or updated, this copy is cut off from the extension and any
    // message throws "Extension context invalidated". Detect that and switch this copy off;
    // the fresh copy Pluck starts in this tab takes over.
    const alive = () => !!chrome.runtime?.id;
    function shutdown() {
      on = false;
      document.removeEventListener('mouseup', onMouseUp);
    }
    function send(msg: Msg): Promise<unknown> {
      if (!alive()) {
        shutdown();
        return Promise.resolve(undefined);
      }
      try {
        return chrome.runtime.sendMessage(msg).catch(() => undefined);
      } catch {
        shutdown();
        return Promise.resolve(undefined);
      }
    }

    send({ type: 'get-capture-state' }).then((r) => {
      const m = r as Msg | undefined;
      if (m?.type === 'capture-state') on = m.on;
    });

    chrome.runtime.onMessage.addListener((msg: Msg, _sender, reply) => {
      if (msg.type === 'capture-state') {
        on = msg.on;
        if (window === window.top) toast(on ? 'Capturing this tab — select text to add it' : 'Capture off for this tab', false);
      }
      if (msg.type === 'toast' && window === window.top) toast(msg.text, msg.undoable);
      if (msg.type === 'ping' && window === window.top) reply(true);
      if (msg.type === 'read-selection') {
        readSelection().then((cap) => reply(cap ?? undefined));
        return true; // reply after any chart screenshots are taken
      }
    });

    document.addEventListener('mouseup', onMouseUp);
    function onMouseUp(e: MouseEvent) {
      if (!on || e.detail === 2) return; // ignore double-click word selections
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, [contenteditable="true"], #pluck-toast')) return;
      setTimeout(async () => {
        const cap = await readSelection((key) => {
          if (key === lastSent) return false; // same selection again: skip
          lastSent = key;
          return true;
        });
        if (cap) send({ type: 'capture', capture: cap });
      }, 10);
    }

    // Charts and pictures are drawn, not written, so their "text" is just axis labels.
    // Any large <svg>, <canvas>, <img> or <video> inside the selection is saved as a
    // screenshot of that area instead.
    const VISUALS = 'svg, canvas, img, video';
    const MARK = 'data-pluck-visual';
    const token = (i: number) => `PLUCKIMG${i}END`;

    function outermostSvg(el: Element): Element {
      let top = el;
      for (let p = el.parentElement?.closest('svg'); p; p = p.parentElement?.closest('svg')) top = p;
      return top;
    }

    function findVisuals(ranges: Range[]): Element[] {
      if (window !== window.top) return []; // screenshots use top-page coordinates
      const found = new Set<Element>();
      for (const range of ranges) {
        const anc = range.commonAncestorContainer;
        const el = (anc.nodeType === Node.ELEMENT_NODE ? anc : anc.parentElement) as Element | null;
        if (!el) continue;
        const inside = el.closest(VISUALS);
        if (inside) found.add(outermostSvg(inside));
        el.querySelectorAll(VISUALS).forEach((v) => {
          if (range.intersectsNode(v)) found.add(outermostSvg(v));
        });
      }
      return [...found].filter((v) => {
        const r = v.getBoundingClientRect();
        return r.width >= 80 && r.height >= 60; // skip icons
      });
    }

    async function readSelection(shouldSend: (key: string) => boolean = () => true): Promise<Capture | null> {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return null;
      const ranges = Array.from({ length: sel.rangeCount }, (_, i) => sel.getRangeAt(i));
      const visuals = findVisuals(ranges);
      if (!visuals.length && sel.toString().trim().length < 3) return null;

      // Mark the charts so their copies in the clone can be swapped for placeholders.
      visuals.forEach((v, i) => v.setAttribute(MARK, String(i)));
      const div = document.createElement('div');
      for (const r of ranges) div.appendChild(cloneRange(r));
      visuals.forEach((v) => v.toggleAttribute(MARK, false));

      const placed = new Set<number>();
      div.querySelectorAll(`[${MARK}]`).forEach((n) => {
        const i = Number(n.getAttribute(MARK));
        const p = document.createElement('p');
        p.textContent = placed.has(i) ? '' : token(i);
        placed.add(i);
        n.replaceWith(p);
      });
      // KaTeX renders each formula twice (visual + TeX source); keep only the TeX.
      div.querySelectorAll('annotation[encoding="application/x-tex"]').forEach((a) => {
        a.closest('.katex')?.replaceWith(document.createTextNode(` $${a.textContent}$ `));
      });
      div.querySelectorAll('.katex-html').forEach((n) => n.replaceWith());

      let markdown = '';
      try {
        markdown = td.turndown(div.innerHTML).trim();
      } catch {
        /* fall back to plain text below */
      }
      if (!markdown) markdown = sel.toString().trim();
      // Selection entirely inside a chart: its text is only labels, so keep just the picture.
      if (visuals.length && !placed.size) markdown = visuals.map((_, i) => token(i)).join('\n\n');

      if (!shouldSend(markdown + location.href)) return null;

      if (visuals.length) {
        const images = await snap(sel, ranges, visuals);
        markdown = markdown
          .replace(/PLUCKIMG(\d+)END/g, (_, i) => {
            const src = images[Number(i)];
            return src ? `![${altText(visuals[Number(i)])}](${src})` : '';
          })
          .trim();
        if (!markdown) return null;
      }
      return { markdown, url: location.href, title: document.title };
    }

    function altText(el: Element): string {
      const raw = el.getAttribute('aria-label') || el.getAttribute('alt') || el.querySelector('title')?.textContent || '';
      return raw.replace(/[[\]()]/g, '').trim().slice(0, 80) || 'chart';
    }

    /** Hide the selection highlight and Pluck's toast, screenshot the charts, then restore. */
    async function snap(sel: Selection, ranges: Range[], visuals: Element[]): Promise<(string | null)[]> {
      const toastEl = document.getElementById('pluck-toast');
      if (toastEl) toastEl.style.visibility = 'hidden';
      sel.empty();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const rects: SnapRect[] = visuals.map((v) => {
        const r = v.getBoundingClientRect();
        const x = Math.max(0, r.left);
        const y = Math.max(0, r.top);
        return { x, y, w: Math.min(innerWidth, r.right) - x, h: Math.min(innerHeight, r.bottom) - y };
      });
      const res = (await send({ type: 'snap', rects, viewportWidth: innerWidth })) as
        | { images?: (string | null)[] }
        | undefined;
      ranges.forEach((r) => sel.addRange(r));
      if (toastEl) toastEl.style.visibility = '';
      return res?.images ?? [];
    }

    let timer: number | undefined;
    function toast(text: string, undoable: boolean) {
      document.getElementById('pluck-toast')?.replaceWith();
      const el = document.createElement('div');
      el.id = 'pluck-toast';
      el.style.cssText =
        'position:fixed;z-index:2147483647;bottom:20px;right:20px;background:#111827;color:#fff;font:13px/1.4 system-ui,sans-serif;padding:10px 14px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);display:flex;gap:12px;align-items:center;max-width:360px';
      const span = document.createElement('span');
      span.textContent = text;
      el.appendChild(span);
      if (undoable) {
        const b = document.createElement('button');
        b.textContent = 'Undo';
        b.style.cssText = 'background:none;border:0;color:#93c5fd;font:inherit;font-weight:600;cursor:pointer;padding:0';
        b.onclick = () => {
          send({ type: 'undo' });
          el.style.display = 'none';
        };
        el.appendChild(b);
      }
      document.documentElement.appendChild(el);
      clearTimeout(timer);
      timer = window.setTimeout(() => el.replaceWith(), 4000);
    }
  },
});
