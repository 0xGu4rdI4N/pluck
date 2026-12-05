import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import * as z from 'zod/v4';
import {
  DECISION_SCHEMA,
  JSON_RULES,
  SYSTEM,
  outline,
  parseDecision,
  userContent,
  type RawDecision,
} from '../supabase/functions/_shared/placement';
import { PluckError, placeWithPluck } from './account';
import { modelFor } from './store';
import type { Block, Placement, Provider, Settings } from './types';

// Smart placement: a model looks at the outline of your note and decides where a new
// snippet belongs. It only returns a position; your captured text is never rewritten.
// Runs on Pluck AI (our server) or straight from the browser to the user's own provider.

const Decision = z.object({
  action: z.enum(['append', 'insert_after', 'new_section']),
  after_block: z.string().describe('Block number from the outline (e.g. "7"), or "" when appending or starting a section at the end'),
  section_title: z.string().describe('Short heading when action is new_section, otherwise ""'),
});

/** A provider error, worded for the user (shown in the capture toast and the settings test). */
export class AiError extends Error {}

export async function decidePlacement(blocks: Block[], snippet: string, settings: Settings): Promise<Placement> {
  const outlineText = outline(blocks);
  const raw =
    settings.aiMode === 'pluck'
      ? await placeWithPluck(outlineText, snippet)
      : await askProvider(settings, userContent(outlineText, snippet));
  return toPlacement(blocks, raw);
}

function toPlacement(blocks: Block[], d: RawDecision | null): Placement {
  if (!d) return { action: 'append' };
  const after = blocks[parseInt(d.after_block, 10) - 1]?.id ?? null;
  if (d.action === 'insert_after' && after) return { action: 'insert_after', afterId: after };
  if (d.action === 'new_section' && d.section_title.trim())
    return { action: 'new_section', afterId: after, title: d.section_title.trim().slice(0, 80) };
  return { action: 'append' };
}

/** Short user-facing reason for a failed placement. */
export function placementProblem(e: unknown): string {
  if (e instanceof PluckError || e instanceof AiError) return e.message;
  return 'AI unavailable';
}

// ---------- own-key providers ----------

async function askProvider(s: Settings, content: string): Promise<RawDecision | null> {
  const key = s.keys[s.provider]?.trim() ?? '';
  const model = modelFor(s);
  if (!model) throw new AiError('Choose a model in settings.');
  if (!key && s.provider !== 'custom') throw new AiError('Add your API key in settings.');

  switch (s.provider) {
    case 'anthropic':
      return anthropic(key, model, content);
    case 'gemini':
      return gemini(key, model, content);
    case 'openai':
      return chatCompletions('https://api.openai.com/v1', s.provider, key, model, content, true);
    case 'openrouter':
      return chatCompletions('https://openrouter.ai/api/v1', s.provider, key, model, content, false);
    case 'custom':
      if (!/^https?:\/\//.test(s.baseUrl.trim())) throw new AiError('Add your server’s URL in settings.');
      return chatCompletions(s.baseUrl.trim().replace(/\/$/, ''), s.provider, key, model, content, false);
  }
}

async function anthropic(apiKey: string, model: string, content: string): Promise<RawDecision | null> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  try {
    const res = await client.messages.parse({
      model,
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: 'low', format: zodOutputFormat(Decision) },
      messages: [{ role: 'user', content }],
    });
    return res.stop_reason === 'refusal' ? null : res.parsed_output;
  } catch (e) {
    if (e instanceof Anthropic.APIError) throw httpProblem('anthropic', e.status ?? 0);
    throw new AiError('Couldn’t reach Anthropic.');
  }
}

/** OpenAI, OpenRouter and any OpenAI-compatible server (Ollama, LM Studio, Groq, Together, ...). */
async function chatCompletions(
  base: string,
  provider: Provider,
  key: string,
  model: string,
  content: string,
  strictSchema: boolean,
): Promise<RawDecision | null> {
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: `${SYSTEM}\n\n${JSON_RULES}` },
      { role: 'user', content },
    ],
  };
  // OpenAI enforces the shape; other servers vary in what they support, so they get the prompt rules only.
  if (strictSchema) body.response_format = { type: 'json_schema', json_schema: { name: 'placement', strict: true, schema: DECISION_SCHEMA } };
  const res = await post(`${base}/chat/completions`, provider, body, key ? { Authorization: `Bearer ${key}` } : {});
  const text = res?.choices?.[0]?.message?.content;
  return typeof text === 'string' ? parseDecision(text) : null;
}

async function gemini(key: string, model: string, content: string): Promise<RawDecision | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await post(
    url,
    'gemini',
    {
      systemInstruction: { parts: [{ text: `${SYSTEM}\n\n${JSON_RULES}` }] },
      contents: [{ role: 'user', parts: [{ text: content }] }],
      generationConfig: { responseMimeType: 'application/json' },
    },
    { 'x-goog-api-key': key },
  );
  const parts: { text?: string }[] = res?.candidates?.[0]?.content?.parts ?? [];
  return parseDecision(parts.map((p) => p.text ?? '').join(''));
}

async function post(url: string, provider: Provider, body: unknown, headers: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch {
    throw new AiError(`Couldn’t reach ${providerName(provider)}.`);
  }
  if (!res.ok) throw httpProblem(provider, res.status);
  return res.json().catch(() => null);
}

const providerName = (p: Provider) =>
  ({ anthropic: 'Anthropic', openai: 'OpenAI', gemini: 'Google Gemini', openrouter: 'OpenRouter', custom: 'your AI server' })[p];

function httpProblem(provider: Provider, status: number) {
  const who = providerName(provider);
  if (status === 401 || status === 403) return new AiError(`${who} rejected the API key.`);
  if (status === 404) return new AiError(`${who} doesn’t know that model name.`);
  if (status === 402 || status === 429) return new AiError(`${who} is rate-limited or out of credit.`);
  if (status === 400) return new AiError(`${who} refused the request. Check the model name.`);
  return new AiError(`${who} is unavailable right now.`);
}

/** Settings "Test" button: one tiny placement to prove the key and model work. */
export async function testPlacement(settings: Settings): Promise<string> {
  const now = Date.now();
  const sample: Block[] = [
    { id: 'a', kind: 'heading', text: 'Decision trees', createdAt: now },
    { id: 'b', kind: 'heading', text: 'Impurity measures', createdAt: now },
    { id: 'c', kind: 'text', text: 'Gini impurity measures how often a random sample would be mislabelled.', createdAt: now },
    { id: 'd', kind: 'heading', text: 'Pruning', createdAt: now },
    { id: 'e', kind: 'text', text: 'Pruning removes branches that add little predictive power.', createdAt: now },
  ];
  const p = await decidePlacement(sample, 'Entropy is another impurity measure, based on information theory.', settings);
  if (p.action === 'insert_after') return `Works. It placed a test snippet after “${sample.find((b) => b.id === p.afterId)?.text.slice(0, 40)}”.`;
  if (p.action === 'new_section') return `Works. It suggested a new section, “${p.title}”.`;
  return 'Works. (It put the test snippet at the end.)';
}
