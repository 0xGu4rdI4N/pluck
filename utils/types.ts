export interface Project {
  id: string;
  name: string;
  createdAt: number;
}

/** One piece of a note. Headings organise; text blocks hold what you captured (Markdown). */
export interface Block {
  id: string;
  kind: 'heading' | 'text';
  text: string;
  sourceUrl?: string;
  sourceTitle?: string;
  createdAt: number;
}

/** Smart placement: off, Pluck's own AI (account + plan), or the user's own provider key. */
export type AiMode = 'off' | 'pluck' | 'own';
export type Provider = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'custom';

export interface Settings {
  aiMode: AiMode;
  provider: Provider;
  /** One key and model per provider, so switching back and forth keeps them. */
  keys: Partial<Record<Provider, string>>;
  models: Partial<Record<Provider, string>>;
  /** OpenAI-compatible server for "custom" (Ollama, LM Studio, Groq, Together, ...). */
  baseUrl: string;
}

/** Signed-in Pluck account (Supabase session). */
export interface Session {
  email: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms since epoch
}

export interface AccountInfo {
  email: string;
  plan: 'free' | 'plus';
  status: string | null;
  periodEnd: string | null;
  freeUsed: number;
  freeLimit: number;
  monthUsed: number;
  monthLimit: number;
  canManage: boolean;
}

export interface Capture {
  markdown: string;
  url: string;
  title: string;
}

export type Placement =
  | { action: 'append' }
  | { action: 'insert_after'; afterId: string }
  | { action: 'new_section'; afterId: string | null; title: string };

/** Messages sent between the content script, side panel and background worker. */
export type Msg =
  | { type: 'capture'; capture: Capture }
  | { type: 'undo' }
  /** tabId is set by the side panel; content scripts are identified by their sender tab. */
  | { type: 'get-capture-state'; tabId?: number }
  | { type: 'capture-state'; on: boolean; tabId?: number }
  | { type: 'toast'; text: string; undoable: boolean }
  | { type: 'read-selection' }
  | { type: 'ping' }
  | { type: 'enable'; tabId: number }
  /** Ask the background to screenshot these viewport rectangles (charts, images). */
  | { type: 'snap'; rects: SnapRect[]; viewportWidth: number };

export interface SnapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
