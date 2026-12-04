import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import * as z from 'zod/v4';
import type { Block, Placement, Settings } from './types';

// The "smart" part (v2): a small, fast model looks at the outline of your note and
// decides where a new snippet belongs. It only returns a position; your captured
// text is never rewritten.

const Decision = z.object({
  action: z.enum(['append', 'insert_after', 'new_section']),
  after_block: z.string().describe('Block number from the outline (e.g. "7"), or "" when appending or starting a section at the end'),
  section_title: z.string().describe('Short heading when action is new_section, otherwise ""'),
});

const SYSTEM = `You organise a student's study notes. The note is a list of numbered blocks: headings (H) and text (T).
A new snippet the student just highlighted must be placed where it fits best.
- insert_after: the snippet extends, explains or gives an example of an existing block. Use the number of the block it should follow (usually the last block of the matching section).
- new_section: the snippet starts a sub-topic that no heading covers yet. Give a short heading (2-6 words) and the block it should follow ("" for the end).
- append: it simply continues the most recent thread of thought.
Prefer append when unsure: the student reads in order, so the end is usually right.`;

function outline(blocks: Block[]): string {
  return blocks
    .map((b, i) => `${i + 1}. [${b.kind === 'heading' ? 'H' : 'T'}] ${forModel(b.text).replace(/\s+/g, ' ').slice(0, 240)}`)
    .join('\n');
}

/** Screenshots are stored inline as huge data URLs; the model only needs to know one is there. */
const forModel = (text: string) => text.replace(/!\[([^\]]*)\]\(data:[^)]*\)/g, '[image: $1]');

export async function decidePlacement(blocks: Block[], snippet: string, settings: Settings): Promise<Placement> {
  const client = new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true });
  const res = await client.messages.parse({
    model: settings.model,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(Decision) },
    messages: [
      {
        role: 'user',
        content: `<note_outline>\n${outline(blocks)}\n</note_outline>\n\n<new_snippet>\n${forModel(snippet).slice(0, 4000)}\n</new_snippet>`,
      },
    ],
  });

  const d = res.stop_reason === 'refusal' ? null : res.parsed_output;
  if (!d) return { action: 'append' };
  const idx = parseInt(d.after_block, 10) - 1;
  const after = blocks[idx]?.id ?? null;
  if (d.action === 'insert_after' && after) return { action: 'insert_after', afterId: after };
  if (d.action === 'new_section' && d.section_title.trim())
    return { action: 'new_section', afterId: after, title: d.section_title.trim() };
  return { action: 'append' };
}
