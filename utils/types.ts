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

export interface Settings {
  aiPlacement: boolean;
  apiKey: string;
  model: string;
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
