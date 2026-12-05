// Shared by the extension (own-key providers) and the Pluck AI server, so every model
// gets the same instructions and every answer is read the same way.
// Plain TypeScript only: no imports, so both Vite and Deno can load it.

export const SYSTEM = `You organise a student's study notes. The note is a list of numbered blocks: headings (H) and text (T).
A new snippet the student just highlighted must be placed where it fits best.
- insert_after: the snippet extends, explains or gives an example of an existing block. Use the number of the block it should follow (usually the last block of the matching section).
- new_section: the snippet starts a sub-topic that no heading covers yet. Give a short heading (2-6 words) and the block it should follow ("" for the end).
- append: it simply continues the most recent thread of thought.
Prefer append when unsure: the student reads in order, so the end is usually right.`;

/** For models without schema-enforced output: spell out the reply format. */
export const JSON_RULES = `Reply with only this JSON object and nothing else:
{"action": "append" | "insert_after" | "new_section", "after_block": "<block number, or empty string>", "section_title": "<short heading for new_section, otherwise empty string>"}`;

export const DECISION_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['append', 'insert_after', 'new_section'] },
    after_block: { type: 'string' },
    section_title: { type: 'string' },
  },
  required: ['action', 'after_block', 'section_title'],
  additionalProperties: false,
} as const;

export interface RawDecision {
  action: 'append' | 'insert_after' | 'new_section';
  after_block: string;
  section_title: string;
}

/** Screenshots are stored inline as huge data URLs; the model only needs to know one is there. */
export const forModel = (text: string) => text.replace(/!\[([^\]]*)\]\(data:[^)]*\)/g, '[image: $1]');

export function outline(blocks: { kind: 'heading' | 'text'; text: string }[]): string {
  return blocks
    .map((b, i) => `${i + 1}. [${b.kind === 'heading' ? 'H' : 'T'}] ${forModel(b.text).replace(/\s+/g, ' ').slice(0, 240)}`)
    .join('\n');
}

export const MAX_OUTLINE = 40_000;
export const MAX_SNIPPET = 4_000;

export function userContent(outlineText: string, snippet: string): string {
  return `<note_outline>\n${outlineText.slice(-MAX_OUTLINE)}\n</note_outline>\n\n<new_snippet>\n${forModel(snippet).slice(0, MAX_SNIPPET)}\n</new_snippet>`;
}

/** Read a decision from a model's text reply, tolerating code fences or extra words around the JSON. */
export function parseDecision(text: string): RawDecision | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let v: unknown;
  try {
    v = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  return asDecision(v);
}

export function asDecision(v: unknown): RawDecision | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (o.action !== 'append' && o.action !== 'insert_after' && o.action !== 'new_section') return null;
  return {
    action: o.action,
    after_block: o.after_block == null ? '' : String(o.after_block),
    section_title: typeof o.section_title === 'string' ? o.section_title : '',
  };
}
