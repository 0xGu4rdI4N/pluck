import type { Block, Project, Provider, Settings } from './types';

// Everything lives in chrome.storage.local: private, offline, survives restarts.
// Swapping this file for a cloud sync layer later doesn't touch the rest of the app.

export const PROVIDERS: { id: Provider; name: string; model: string; keyHint: string }[] = [
  { id: 'anthropic', name: 'Anthropic (Claude)', model: 'claude-haiku-5-5', keyHint: 'sk-ant-…' },
  { id: 'openai', name: 'OpenAI', model: 'gpt-5-mini', keyHint: 'sk-…' },
  { id: 'gemini', name: 'Google Gemini', model: 'gemini-flash-latest', keyHint: 'AIza…' },
  { id: 'openrouter', name: 'OpenRouter (any model)', model: '', keyHint: 'sk-or-…' },
  { id: 'custom', name: 'Other (OpenAI-compatible)', model: '', keyHint: 'optional' },
];

const DEFAULT_SETTINGS: Settings = { aiMode: 'off', provider: 'anthropic', keys: {}, models: {}, baseUrl: '' };

/** Settings saved by Pluck 0.2 and earlier: one Anthropic key and a checkbox. */
interface LegacySettings {
  aiPlacement?: boolean;
  apiKey?: string;
  model?: string;
}

export const uid = () => crypto.randomUUID();

async function get<T>(key: string, fallback: T): Promise<T> {
  const r = await chrome.storage.local.get(key);
  return (r[key] as T) ?? fallback;
}
const set = (key: string, value: unknown) => chrome.storage.local.set({ [key]: value });

export async function getSettings(): Promise<Settings> {
  const saved = await get<Partial<Settings> & LegacySettings>('settings', {});
  if (saved.aiMode === undefined && (saved.apiKey || saved.aiPlacement !== undefined)) {
    return {
      ...DEFAULT_SETTINGS,
      aiMode: saved.aiPlacement && saved.apiKey ? 'own' : 'off',
      keys: saved.apiKey ? { anthropic: saved.apiKey } : {},
      models: saved.model ? { anthropic: saved.model } : {},
    };
  }
  return { ...DEFAULT_SETTINGS, ...saved, keys: { ...saved.keys }, models: { ...saved.models } };
}

/** The model to use for a provider: what the user typed, else the provider's default. */
export const modelFor = (s: Settings, p: Provider = s.provider) =>
  s.models[p]?.trim() || PROVIDERS.find((x) => x.id === p)!.model;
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
