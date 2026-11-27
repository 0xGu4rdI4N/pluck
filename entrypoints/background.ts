import { decidePlacement } from '@/utils/placement';
import { ensureActiveProject, getBlocks, getSettings, saveBlocks, uid } from '@/utils/store';
import type { Block, Capture, Msg, Placement } from '@/utils/types';

// The background worker is the single writer of notes: content scripts and the
// side panel send it messages, so two tabs can never overwrite each other.

// Capture is per tab: turning it on in one tab never affects other or new tabs.
// It stays on in that tab across page loads until you turn it off or close the tab.
let captureTabs = new Set<number>();
const ready = chrome.storage.session.get('captureTabs').then((r) => {
  captureTabs = new Set((r.captureTabs as number[] | undefined) ?? []);
});
let lastAdded: { projectId: string; ids: string[] } | null = null;
let queue = Promise.resolve();

export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  chrome.tabs.onRemoved.addListener((tabId) => setCapture(tabId, false));
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    // Chrome resets per-tab badges on navigation; put ON back.
    if (info.status === 'loading') ready.then(() => captureTabs.has(tabId) && badge(tabId, true));
  });

  chrome.runtime.onInstalled.addListener(async () => {
    chrome.contextMenus.create({ id: 'add', title: 'Pluck to notes', contexts: ['selection'] });
    // Chrome only adds content scripts to pages loaded after install/update.
    // Start Pluck in tabs that are already open so nobody has to refresh them.
    const files = chrome.runtime.getManifest().content_scripts?.[0]?.js ?? [];
    for (const tab of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*', 'file://*/*'] })) {
      if (tab.id && !tab.discarded) {
        chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files }).catch(() => {});
      }
    }
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'add' && tab?.id) addFromTab(tab.id);
  });

  chrome.commands.onCommand.addListener((cmd, tab) => {
    if (cmd === 'toggle-capture' && tab?.id) ready.then(() => setCapture(tab.id!, !captureTabs.has(tab.id!)));
    if (cmd === 'add-selection' && tab?.id) addFromTab(tab.id);
  });

  chrome.runtime.onMessage.addListener((msg: Msg, sender, reply) => {
    const tabId = msg.type === 'get-capture-state' || msg.type === 'capture-state' ? (msg.tabId ?? sender.tab?.id) : sender.tab?.id;
    if (msg.type === 'get-capture-state') {
      ready.then(() => reply({ type: 'capture-state', on: tabId != null && captureTabs.has(tabId), tabId }));
      return true; // reply asynchronously
    }
    if (msg.type === 'capture-state' && tabId != null) setCapture(tabId, msg.on);
    // Only accept captures from tabs where capture is on (or one-off adds, which come via addFromTab).
    // Wait for `ready`: Chrome stops this worker when idle, and the capture that wakes
    // it up arrives before the saved tab list has been read back from storage.
    if (msg.type === 'capture' && tabId != null) {
      const capture = msg.capture;
      ready.then(() => captureTabs.has(tabId) && enqueue(capture, tabId));
    }
    if (msg.type === 'undo') undo(tabId);
  });
});

async function setCapture(tabId: number, on: boolean) {
  await ready;
  if (on) captureTabs.add(tabId);
  else if (!captureTabs.delete(tabId)) return;
  await chrome.storage.session.set({ captureTabs: [...captureTabs] });
  badge(tabId, on);
  chrome.tabs.sendMessage(tabId, { type: 'capture-state', on, tabId } satisfies Msg).catch(() => {});
  chrome.runtime.sendMessage({ type: 'capture-state', on, tabId } satisfies Msg).catch(() => {}); // side panel
}

function badge(tabId: number, on: boolean) {
  chrome.action.setBadgeText({ tabId, text: on ? 'ON' : '' }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#E8C400' }).catch(() => {});
  chrome.action.setBadgeTextColor?.({ tabId, color: '#1A1A14' }).catch(() => {});
}

async function addFromTab(tabId: number) {
  const capture = await chrome.tabs.sendMessage(tabId, { type: 'read-selection' } satisfies Msg).catch(() => null);
  if (capture?.markdown) enqueue(capture, tabId);
}

// Captures are processed one at a time so fast selections keep their order.
function enqueue(capture: Capture, tabId?: number) {
  queue = queue.then(() => add(capture, tabId)).catch((e) => console.error('Pluck capture failed', e));
}

async function add(capture: Capture, tabId?: number) {
  const project = await ensureActiveProject();
  const blocks = await getBlocks(project.id);
  const settings = await getSettings();
  const block: Block = {
    id: uid(),
    kind: 'text',
    text: capture.markdown,
    sourceUrl: capture.url,
    sourceTitle: capture.title,
    createdAt: Date.now(),
  };

  let where = 'at the end';
  let placement: Placement = { action: 'append' };
  if (settings.aiPlacement && settings.apiKey) {
    if (tabId) toast(tabId, 'Finding the right spot…', false);
    try {
      placement = await decidePlacement(blocks, block.text, settings);
    } catch (e) {
      console.warn('AI placement failed, appending instead', e);
      where = 'at the end (AI unavailable)';
    }
  }

  const ids = [block.id];
  const indexAfter = (id: string | null) => (id ? blocks.findIndex((b) => b.id === id) + 1 : blocks.length);
  if (placement.action === 'insert_after') {
    blocks.splice(indexAfter(placement.afterId), 0, block);
    where = `under “${sectionOf(blocks, block.id)}”`;
  } else if (placement.action === 'new_section') {
    const heading: Block = { id: uid(), kind: 'heading', text: placement.title, createdAt: Date.now() };
    blocks.splice(indexAfter(placement.afterId), 0, heading, block);
    ids.push(heading.id);
    where = `in new section “${placement.title}”`;
  } else {
    blocks.push(block);
  }

  await saveBlocks(project.id, blocks);
  lastAdded = { projectId: project.id, ids };
  if (tabId) toast(tabId, `Added to ${project.name} ${where}`, true);
}

function sectionOf(blocks: Block[], id: string) {
  const i = blocks.findIndex((b) => b.id === id);
  for (let j = i; j >= 0; j--) if (blocks[j].kind === 'heading') return blocks[j].text;
  return 'top';
}

async function undo(tabId?: number) {
  if (!lastAdded) return;
  const { projectId, ids } = lastAdded;
  await saveBlocks(projectId, (await getBlocks(projectId)).filter((b) => !ids.includes(b.id)));
  lastAdded = null;
  if (tabId) toast(tabId, 'Removed', false);
}

function toast(tabId: number, text: string, undoable: boolean) {
  chrome.tabs.sendMessage(tabId, { type: 'toast', text, undoable } satisfies Msg).catch(() => {});
}
