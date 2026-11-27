import { cloneRange, createConverter } from '@/utils/markdown';
import type { Capture, Msg } from '@/utils/types';

// Runs on every page. When capture mode is on, each finished mouse selection
// is converted to Markdown (keeps bold, lists, code, LaTeX) and sent to the background.

export default defineContentScript({
  matches: ['<all_urls>'],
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
        const cap = readSelection();
        if (cap) reply(cap);
      }
    });

    document.addEventListener('mouseup', onMouseUp);
    function onMouseUp(e: MouseEvent) {
      if (!on || e.detail === 2) return; // ignore double-click word selections
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, [contenteditable="true"], #pluck-toast')) return;
      setTimeout(() => {
        const cap = readSelection();
        if (!cap || cap.markdown === lastSent) return;
        lastSent = cap.markdown;
        send({ type: 'capture', capture: cap });
      }, 10);
    }

    function readSelection(): Capture | null {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.toString().trim().length < 3) return null;
      const div = document.createElement('div');
      for (let i = 0; i < sel.rangeCount; i++) div.appendChild(cloneRange(sel.getRangeAt(i)));
      // KaTeX renders each formula twice (visual + TeX source); keep only the TeX.
      div.querySelectorAll('annotation[encoding="application/x-tex"]').forEach((a) => {
        a.closest('.katex')?.replaceWith(document.createTextNode(` $${a.textContent}$ `));
      });
      div.querySelectorAll('.katex-html').forEach((n) => n.parentNode?.removeChild(n));
      let markdown = '';
      try {
        markdown = td.turndown(div.innerHTML).trim();
      } catch {
        /* fall back to plain text below */
      }
      if (!markdown) markdown = sel.toString().trim();
      return { markdown, url: location.href, title: document.title };
    }

    let timer: number | undefined;
    function toast(text: string, undoable: boolean) {
      const old = document.getElementById('pluck-toast');
      old?.parentNode?.removeChild(old);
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
      timer = window.setTimeout(() => el.parentNode?.removeChild(el), 4000);
    }
  },
});
