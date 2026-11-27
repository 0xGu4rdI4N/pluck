import type { Block, Project, Settings } from './types';

// Everything lives in chrome.storage.local: private, offline, survives restarts.
// Swapping this file for a cloud sync layer later doesn't touch the rest of the app.

const DEFAULT_SETTINGS: Settings = { aiPlacement: false, apiKey: '', model: 'claude-haiku-5-5' };

export const uid = () => crypto.randomUUID();

async function get<T>(key: string, fallback: T): Promise<T> {
  const r = await chrome.storage.local.get(key);
  return (r[key] as T) ?? fallback;
}
const set = (key: string, value: unknown) => chrome.storage.local.set({ [key]: value });

export const getSettings = async () => ({ ...DEFAULT_SETTINGS, ...(await get<Partial<Settings>>('settings', {})) });
export const saveSettings = (s: Settings) => set('settings', s);

export const getProjects = () => get<Project[]>('projects', []);
export const getActiveProjectId = () => get<string | null>('activeProject', null);
export const setActiveProjectId = (id: string) => set('activeProject', id);

export async function createProject(name: string): Promise<Project> {
  const p: Project = { id: uid(), name, createdAt: Date.now() };
  await set('projects', [...(await getProjects()), p]);
  await set(`blocks:${p.id}`, [{ id: uid(), kind: 'heading', text: name, createdAt: Date.now() }]);
  await setActiveProjectId(p.id);
  return p;
}

export async function deleteProject(id: string) {
  await set('projects', (await getProjects()).filter((p) => p.id !== id));
  await chrome.storage.local.remove(`blocks:${id}`);
  const rest = await getProjects();
  if ((await getActiveProjectId()) === id) await set('activeProject', rest[0]?.id ?? null);
}

/** Returns the active project, creating a default one on first use. */
export async function ensureActiveProject(): Promise<Project> {
  const projects = await getProjects();
  const id = await getActiveProjectId();
  return projects.find((p) => p.id === id) ?? projects[0] ?? (await createProject('My first notes'));
}

export const getBlocks = (projectId: string) => get<Block[]>(`blocks:${projectId}`, []);
export const saveBlocks = (projectId: string, blocks: Block[]) => set(`blocks:${projectId}`, blocks);
