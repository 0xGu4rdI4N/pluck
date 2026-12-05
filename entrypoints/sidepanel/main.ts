import '@fontsource-variable/inter';
import '@fontsource-variable/source-serif-4';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './style.css';
import { marked } from 'marked';
import {
  createProject,
  deleteProject,
  ensureActiveProject,
  getBlocks,
  getProjects,
  getSettings,
  PROVIDERS,
  saveBlocks,
  saveSettings,
  setActiveProjectId,
  uid,
} from '@/utils/store';
import type { AccountInfo, AiMode, Block, Msg, Project, Provider, Settings } from '@/utils/types';
import { checkoutUrl, getAccount, getSession, pluckAiAvailable, PluckError, portalUrl, sendCode, signOut, verifyCode } from '@/utils/account';
import { placementProblem, testPlacement } from '@/utils/placement';

// Raw HTML inside captured text is shown as text, never rendered.
const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
marked.use({ renderer: { html: ({ text }) => escapeHtml(text) } });

const ICONS = {
  up: '<path d="M10 15V5M5.5 9.5 10 5l4.5 4.5"/>',
  down: '<path d="M10 5v10M5.5 10.5 10 15l4.5-4.5"/>',
  edit: '<path d="M4 16h3l8.5-8.5-3-3L4 13v3Z"/><path d="m11 6 3 3"/>',
  del: '<path d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 9.5h6.6L14 6"/>',
  link: '<path d="M8 12 12 8M7 9.5 5.5 11a2.5 2.5 0 0 0 3.5 3.5l1.5-1.5M13 10.5l1.5-1.5A2.5 2.5 0 0 0 11 5.5L9.5 7"/>',
};
const icon = (name: keyof typeof ICONS) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[name]}</svg>`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const noteEl = $('note');
const nameEl = $('project-name');
let project: Project;
let blocks: Block[] = [];
let busy = false; // an editor is open; don't re-render under the user
let knownIds = new Set<string>();

async function load() {
  project = await ensureActiveProject();
  blocks = await getBlocks(project.id);
  const projects = await getProjects();
  $<HTMLSelectElement>('project').replaceChildren(
    ...projects.map((p) => new Option(p.name, p.id, false, p.id === project.id)),
  );
  if (document.activeElement !== nameEl) nameEl.textContent = project.name;
  render();
}

function render() {
  if (busy) return;
  const fresh = knownIds.size ? blocks.filter((b) => !knownIds.has(b.id)).map((b) => b.id) : [];
  knownIds = new Set(blocks.map((b) => b.id));
  noteEl.replaceChildren(...blocks.map(blockEl));
  if (blocks.length <= 1) noteEl.append(emptyState());

  const snippets = blocks.filter((b) => b.kind === 'text').length;
  $('stats').textContent = `${snippets} snippet${snippets === 1 ? '' : 's'}`;

  if (fresh.length) {
    const first = noteEl.querySelector<HTMLElement>(`[data-id="${fresh[0]}"]`);
    first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    fresh.forEach((id) => noteEl.querySelector(`[data-id="${id}"]`)?.classList.add('fresh'));
  }
}

function emptyState(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'empty';
  el.innerHTML = `
    <ol>
      <li><span>Open a page you're learning from, like a ChatGPT answer.</span></li>
      <li><span>Click <b>Capture</b> at the top, or press <kbd>${shortcut || 'your shortcut'}</kbd>. It only applies to that tab.</span></li>
      <li><span>Select text. Each selection is <mark>added here</mark> with a link back to where it came from.</span></li>
    </ol>`;
  return el;
}

function blockEl(b: Block, i: number): HTMLElement {
  const el = document.createElement('div');
  el.className = `block ${i === 0 ? 'title' : b.kind}`;
  el.dataset.id = b.id;

  if (i === 0) {
    el.append(titleEl(b));
    return el; // the title has no move/delete tools; click it to rename
  } else if (b.kind === 'heading') {
    const h = document.createElement('h2');
    h.textContent = b.text;
    el.append(h);
  } else {
    const md = document.createElement('div');
    md.className = 'md';
    md.innerHTML = marked.parse(b.text, { async: false }) as string;
    el.append(md);
    if (b.sourceUrl) {
      const a = document.createElement('a');
      a.className = 'src';
      a.href = b.sourceUrl;
      a.target = '_blank';
      a.title = b.sourceTitle || b.sourceUrl;
      let host = b.sourceUrl;
      try { host = new URL(b.sourceUrl).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
      a.innerHTML = icon('link');
      a.append(` ${host} · ${new Date(b.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
      el.append(a);
    }
  }

  const tools = document.createElement('div');
  tools.className = 'tools';
  const tool = (name: keyof typeof ICONS, title: string, fn: () => void) => {
    const btn = document.createElement('button');
    btn.innerHTML = icon(name);
    btn.title = title;
    btn.setAttribute('aria-label', title);
    if (name === 'del') btn.className = 'del';
    btn.onclick = fn;
    tools.append(btn);
  };
  if (i > 1) tool('up', 'Move up', () => move(i, -1));
  if (i > 0 && i < blocks.length - 1) tool('down', 'Move down', () => move(i, 1));
  tool('edit', 'Edit', () => edit(el, b));
  if (i > 0) tool('del', 'Delete', () => commit(blocks.filter((x) => x.id !== b.id)));
  el.append(tools);
  return el;
}

/** The note's title doubles as the project name. Click it, type, press Enter. */
function titleEl(b: Block): HTMLElement {
  const h = document.createElement('h1');
  h.setAttribute('aria-label', 'Note title');
  makeRenamable(h, () => b.text);
  return h;
}

/**
 * Click-to-rename for the project name (header) and the note title: both show
 * the same name. Enter saves, Escape cancels, an empty name is ignored.
 */
function makeRenamable(el: HTMLElement, current: () => string) {
  el.textContent = current();
  el.contentEditable = 'plaintext-only';
  el.spellcheck = false;
  el.title = 'Click to rename';
  let saving = ''; // Enter then blur must not rename twice
  const finish = (save: boolean) => {
    busy = false;
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!save || !text) el.textContent = current();
    else if (text !== current() && text !== saving) {
      saving = text;
      renameProject(text);
    }
    el.scrollLeft = 0;
  };
  el.onfocus = () => {
    busy = true;
    // select the whole name so typing replaces it
    const range = document.createRange();
    range.selectNodeContents(el);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  };
  el.onblur = () => finish(true);
  el.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); el.blur(); }
    if (e.key === 'Escape') { finish(false); el.blur(); }
  };
}

async function renameProject(name: string) {
  const projects = (await getProjects()).map((p) => (p.id === project.id ? { ...p, name } : p));
  await chrome.storage.local.set({ projects });
  project = { ...project, name };
  const opt = [...$<HTMLSelectElement>('project').options].find((o) => o.value === project.id);
  if (opt) opt.text = name;
  if (document.activeElement !== nameEl) nameEl.textContent = name;
  await commit(blocks.map((x, i) => (i === 0 ? { ...x, text: name } : x)));
}

function move(i: number, d: number) {
  const next = [...blocks];
  [next[i], next[i + d]] = [next[i + d], next[i]];
  commit(next);
}

function edit(el: HTMLElement, b: Block) {
  busy = true;
  const wrap = document.createElement('div');
  wrap.className = 'editor';
  const ta = document.createElement(b.kind === 'heading' ? 'input' : 'textarea') as HTMLInputElement | HTMLTextAreaElement;
  ta.value = b.text;
  const row = document.createElement('div');
  row.className = 'row';
  const cancel = Object.assign(document.createElement('button'), { className: 'btn ghost', textContent: 'Cancel' });
  const save = Object.assign(document.createElement('button'), { className: 'btn primary', textContent: 'Save' });
  cancel.onclick = () => { busy = false; render(); };
  save.onclick = () => {
    busy = false;
    commit(blocks.map((x) => (x.id === b.id ? { ...x, text: ta.value.trim() || x.text } : x)));
  };
  ta.onkeydown = (e) => {
    if (e.key === 'Escape') cancel.click();
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || b.kind === 'heading')) { e.preventDefault(); save.click(); }
  };
  row.append(cancel, save);
  wrap.append(ta, row);
  el.replaceChildren(wrap);
  ta.focus();
}

async function commit(next: Block[]) {
  blocks = next;
  await saveBlocks(project.id, blocks);
  render();
}

function toMarkdown(): string {
  return blocks.map((b, i) => (b.kind === 'heading' ? `${i === 0 ? '#' : '##'} ${b.text}` : b.text)).join('\n\n');
}

// ---------- projects ----------
makeRenamable(nameEl, () => project?.name ?? '');
$<HTMLSelectElement>('project').onchange = async (e) => {
  await setActiveProjectId((e.target as HTMLSelectElement).value);
  knownIds.clear();
  load();
};
const newForm = $<HTMLFormElement>('new-project-form');
$('new-project').onclick = () => {
  newForm.hidden = !newForm.hidden;
  if (!newForm.hidden) $<HTMLInputElement>('new-project-name').focus();
};
$('new-project-cancel').onclick = () => (newForm.hidden = true);
newForm.onsubmit = async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('new-project-name');
  if (!input.value.trim()) return input.focus();
  await createProject(input.value.trim());
  input.value = '';
  newForm.hidden = true;
  knownIds.clear();
  load();
};

// ---------- capture (per tab) ----------
let activeTabId: number | undefined;
let shortcut = '';
const captureBtn = $('capture');

// `running`: Pluck's page script answers in this tab. When it doesn't, clicking Capture
// asks Chrome for access to the site first.
let captureRunning = true;
let blocked = false; // Chrome's own pages and the Web Store, where no extension may run
function showCapture(on: boolean, running = captureRunning) {
  captureRunning = running;
  captureBtn.setAttribute('aria-pressed', String(on && running));
  (captureBtn as HTMLButtonElement).disabled = blocked;
  $('capture-label').textContent = on && running ? 'Capturing' : 'Capture';
  const key = shortcut ? ` (${shortcut})` : '';
  captureBtn.title = blocked
    ? 'Chrome doesn’t allow extensions on this page'
    : on && running
      ? `Saving every selection in this tab. Click to stop${key}`
      : `Save every selection in this tab only${key}`;
}

const siteHint = $('site-hint');
function hint(text: string | null) {
  siteHint.hidden = text === null;
  if (text !== null) $('site-hint-text').textContent = text;
}

async function syncActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id;
  hint(null);
  // tab.url is only visible on sites Pluck may access; anything else that we can see
  // and that isn't a web page is a page where Chrome blocks extensions.
  blocked = !!tab?.url && !/^(https?|file):/.test(tab.url);
  const running =
    activeTabId != null &&
    (await chrome.tabs.sendMessage(activeTabId, { type: 'ping' } satisfies Msg).then((r) => r === true).catch(() => false));
  const r: Msg | undefined = await chrome.runtime
    .sendMessage({ type: 'get-capture-state', tabId: activeTabId } satisfies Msg)
    .catch(() => undefined);
  showCapture(r?.type === 'capture-state' && r.on, running);
}

async function enableHere(tabId: number) {
  const ok = await chrome.runtime.sendMessage({ type: 'enable', tabId } satisfies Msg).catch(() => false);
  if (ok) {
    hint(null);
    showCapture(true, true);
  } else hint('Chrome doesn’t let extensions run on this page. Try it on a normal website.');
}

captureBtn.onclick = async () => {
  const tabId = activeTabId;
  if (tabId == null) return;
  const on = captureBtn.getAttribute('aria-pressed') !== 'true';
  if (!on || captureRunning) {
    chrome.runtime.sendMessage({ type: 'capture-state', on, tabId } satisfies Msg);
    showCapture(on);
    return;
  }
  // Pluck isn't running in this tab yet. The first time, Chrome asks once whether Pluck may
  // work on all sites (it installs with no site access); after that this resolves at once.
  const granted = await chrome.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
  if (granted) enableHere(tabId);
  else hint('Pluck needs your OK to read the pages you capture from. Click Capture again to allow it.');
};

chrome.runtime.onMessage.addListener((msg: Msg) => {
  if (msg.type === 'capture-state' && msg.tabId === activeTabId) showCapture(msg.on);
});
chrome.tabs.onActivated.addListener(syncActiveTab);
chrome.tabs.onUpdated.addListener((id, info) => { if (id === activeTabId && info.status === 'complete') syncActiveTab(); });
chrome.windows?.onFocusChanged.addListener(syncActiveTab);

chrome.commands.getAll().then((cmds) => {
  shortcut = cmds.find((c) => c.name === 'toggle-capture')?.shortcut ?? '';
  showCapture(captureBtn.getAttribute('aria-pressed') === 'true'); // refresh tooltip with the key
  if (blocks.length <= 1) render();
});

// ---------- settings ----------
const sheet = $('settings');
const settingsBtn = $('settings-btn');
let draft: Settings; // edited in the sheet, saved on Save

const modeRadios = () => [...document.querySelectorAll<HTMLInputElement>('input[name="ai-mode"]')];
const providerSel = $<HTMLSelectElement>('provider');
providerSel.innerHTML = PROVIDERS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');

async function openSettings(open: boolean) {
  sheet.hidden = !open;
  settingsBtn.setAttribute('aria-expanded', String(open));
  if (!open) return;
  draft = await getSettings();
  modeRadios().forEach((r) => (r.checked = r.value === draft.aiMode));
  providerSel.value = draft.provider;
  showProvider();
  showMode();
  $<HTMLInputElement>('rename').value = project.name;
  disarmDelete();
}
settingsBtn.onclick = () => openSettings(sheet.hidden);

/** Copy what's typed for the current provider into the draft. */
function readProviderFields() {
  draft.keys[draft.provider] = $<HTMLInputElement>('apikey').value.trim();
  draft.models[draft.provider] = $<HTMLInputElement>('model').value.trim();
  draft.baseUrl = $<HTMLInputElement>('baseurl').value.trim();
}
function showProvider() {
  const p = PROVIDERS.find((x) => x.id === draft.provider)!;
  $<HTMLInputElement>('apikey').value = draft.keys[p.id] ?? '';
  $<HTMLInputElement>('apikey').placeholder = p.keyHint;
  $<HTMLInputElement>('model').value = draft.models[p.id] ?? '';
  $<HTMLInputElement>('model').placeholder = p.model || (p.id === 'openrouter' ? 'e.g. openai/gpt-5-mini' : 'e.g. llama3.2');
  $<HTMLInputElement>('baseurl').value = draft.baseUrl;
  $('baseurl-field').hidden = p.id !== 'custom';
  setMsg('test-msg', '');
}
providerSel.onchange = () => {
  readProviderFields();
  draft.provider = providerSel.value as Provider;
  showProvider();
};

function showMode() {
  draft.aiMode = (modeRadios().find((r) => r.checked)?.value as AiMode) ?? 'off';
  $('mode-pluck').hidden = draft.aiMode !== 'pluck';
  $('mode-own').hidden = draft.aiMode !== 'own';
  if (draft.aiMode === 'pluck') refreshAccount();
}
modeRadios().forEach((r) => (r.onchange = showMode));

function setMsg(id: string, text: string, error = false) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('error', error);
}
const problem = (e: unknown) => (e instanceof PluckError ? e.message : 'Something went wrong. Try again.');

$('test-ai').onclick = async () => {
  readProviderFields();
  const btn = $<HTMLButtonElement>('test-ai');
  btn.disabled = true;
  setMsg('test-msg', 'Testing…');
  try {
    setMsg('test-msg', await testPlacement({ ...draft, aiMode: 'own' }));
  } catch (e) {
    setMsg('test-msg', placementProblem(e), true);
  } finally {
    btn.disabled = false;
  }
};

$('close-settings').onclick = async () => {
  readProviderFields();
  await saveSettings(draft);
  const name = $<HTMLInputElement>('rename').value.trim();
  if (name && name !== project.name) await renameProject(name);
  openSettings(false);
};

// ---------- Pluck AI account ----------
let codeEmail = '';

async function refreshAccount() {
  const available = pluckAiAvailable;
  $('pluck-unavailable').hidden = available;
  const session = available ? await getSession() : null;
  $('signed-out').hidden = !available || !!session;
  $('signed-in').hidden = !session;
  if (!session) return;
  $('acct-email').textContent = session.email;
  try {
    showAccount(await getAccount());
  } catch (e) {
    if (e instanceof PluckError && e.code === 'signin') return refreshAccount();
    setMsg('auth-msg', problem(e), true);
  }
}

function showAccount(a: AccountInfo) {
  const plus = a.plan === 'plus';
  const used = plus ? a.monthUsed : a.freeUsed;
  const limit = plus ? a.monthLimit : a.freeLimit;
  const badge = $('acct-plan');
  badge.textContent = plus ? 'PLUS' : 'FREE';
  badge.classList.toggle('plus', plus);
  $('meter-fill').style.width = `${Math.min(100, (used / Math.max(limit, 1)) * 100)}%`;
  $('meter-fill').parentElement!.classList.toggle('full', used >= limit);
  const renew = a.periodEnd ? new Date(a.periodEnd).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  $('acct-usage').textContent = plus
    ? a.status === 'cancelled'
      ? `Plus until ${renew}, then back to free. ${used} of ${limit} placements used this month.`
      : `${used} of ${limit} placements this month (fair use).${renew ? ` Renews ${renew}.` : ''}`
    : used >= limit
      ? `All ${limit} free placements used. Upgrade to keep Pluck AI, or switch to your own key.`
      : `${limit - used} of ${limit} free placements left.`;
  $('buy-month').hidden = plus;
  $('buy-year').hidden = plus;
  $('manage').hidden = !a.canManage;
  setMsg('auth-msg', '');
}

$('signin-form').onsubmit = async (e) => {
  e.preventDefault();
  codeEmail = $<HTMLInputElement>('email').value.trim();
  setMsg('auth-msg', 'Sending…');
  try {
    await sendCode(codeEmail);
    $('code-form').hidden = false;
    $<HTMLInputElement>('code').focus();
    setMsg('auth-msg', `We emailed a code to ${codeEmail}. It can take a minute to arrive.`);
  } catch (err) {
    setMsg('auth-msg', problem(err), true);
  }
};

$('code-form').onsubmit = async (e) => {
  e.preventDefault();
  setMsg('auth-msg', 'Signing in…');
  try {
    await verifyCode(codeEmail, $<HTMLInputElement>('code').value.replace(/\s/g, ''));
    $<HTMLInputElement>('code').value = '';
    $('code-form').hidden = true;
    setMsg('auth-msg', '');
    refreshAccount();
  } catch (err) {
    setMsg('auth-msg', problem(err), true);
  }
};

$('sign-out').onclick = async () => {
  await signOut();
  refreshAccount();
};

async function openBilling(get: () => Promise<string>) {
  setMsg('auth-msg', 'Opening…');
  try {
    await chrome.tabs.create({ url: await get() });
    setMsg('auth-msg', 'Finish in the new tab. Your plan updates here when you come back.');
  } catch (err) {
    setMsg('auth-msg', problem(err), true);
  }
}
$('buy-month').onclick = () => openBilling(() => checkoutUrl('month'));
$('buy-year').onclick = () => openBilling(() => checkoutUrl('year'));
$('manage').onclick = () => openBilling(portalUrl);

// After paying in another tab, show the new plan as soon as the panel is looked at again.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !sheet.hidden && draft?.aiMode === 'pluck') refreshAccount();
});
window.addEventListener('focus', () => {
  if (!sheet.hidden && draft?.aiMode === 'pluck') refreshAccount();
});

const delBtn = $('delete-project');
function disarmDelete() {
  delBtn.classList.remove('armed');
  delBtn.textContent = 'Delete project…';
}
delBtn.onclick = async () => {
  if (!delBtn.classList.contains('armed')) {
    delBtn.classList.add('armed');
    delBtn.textContent = `Delete “${project.name}” and its notes`;
    return;
  }
  await deleteProject(project.id);
  openSettings(false);
  knownIds.clear();
  load();
};

// ---------- footer ----------
$('add-heading').onclick = () => {
  busy = true;
  const input = Object.assign(document.createElement('input'), { className: 'heading-input', placeholder: 'Section heading, then Enter' });
  noteEl.append(input);
  input.scrollIntoView({ block: 'center' });
  input.focus();
  let finished = false;
  const done = (save: boolean) => {
    if (finished) return; // Enter followed by blur must not add twice
    finished = true;
    busy = false;
    const text = input.value.trim();
    if (save && text) commit([...blocks, { id: uid(), kind: 'heading', text, createdAt: Date.now() }]);
    else render();
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') done(true);
    if (e.key === 'Escape') done(false);
  };
  input.onblur = () => done(!!input.value.trim());
};
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([toMarkdown()], { type: 'text/markdown' }));
  Object.assign(document.createElement('a'), { href: url, download: `${project.name}.md` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('copy').onclick = async () => {
  const md = toMarkdown();
  const html = marked.parse(md, { async: false }) as string;
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([md], { type: 'text/plain' }),
    }),
  ]);
  $('copy-label').textContent = 'Copied';
  setTimeout(() => ($('copy-label').textContent = 'Copy'), 1500);
};

// ---------- jump to bottom ----------
const toBottom = $('to-bottom');
function updateToBottom() {
  const gap = noteEl.scrollHeight - noteEl.scrollTop - noteEl.clientHeight;
  toBottom.classList.toggle('show', gap > 120);
}
noteEl.addEventListener('scroll', updateToBottom, { passive: true });
new ResizeObserver(updateToBottom).observe(noteEl);
new MutationObserver(updateToBottom).observe(noteEl, { childList: true, subtree: true });
toBottom.onclick = () => noteEl.scrollTo({ top: noteEl.scrollHeight });

// Live-update whenever the background worker adds a snippet.
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes[`blocks:${project?.id}`] || changes.projects || changes.activeProject) load();
});

syncActiveTab();
load();
