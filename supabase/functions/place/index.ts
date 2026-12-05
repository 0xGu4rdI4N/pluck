import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk@1.14.0/helpers/zod';
import * as z from 'npm:zod@3.25.76/v4';
import { MAX_OUTLINE, MAX_SNIPPET, SYSTEM, userContent } from '../_shared/placement.ts';
import { db, env, FREE_PLACEMENTS, json, MONTHLY_PLACEMENTS, currentUser, preflight } from '../_shared/server.ts';

// Pluck AI: smart placement on Pluck's own Anthropic key, for signed-in users.
// Free accounts get FREE_PLACEMENTS in total; Plus gets MONTHLY_PLACEMENTS a month.
// The request carries only the note outline and the snippet; nothing is stored.

const Decision = z.object({
  action: z.enum(['append', 'insert_after', 'new_section']),
  after_block: z.string().describe('Block number from the outline (e.g. "7"), or "" when appending or starting a section at the end'),
  section_title: z.string().describe('Short heading when action is new_section, otherwise ""'),
});

const client = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') });

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const user = await currentUser(req);
  if (!user) return json({ error: 'signin', message: 'Please sign in to Pluck again.' }, 401);

  const body = await req.json().catch(() => null);
  const outlineText = typeof body?.outline === 'string' ? body.outline : null;
  const snippet = typeof body?.snippet === 'string' ? body.snippet : null;
  if (outlineText === null || !snippet) return json({ error: 'bad_request' }, 400);
  if (outlineText.length > MAX_OUTLINE * 2 || snippet.length > MAX_SNIPPET * 4) return json({ error: 'too_large' }, 413);

  const { data: quota, error } = await db().rpc('reserve_placement', {
    p_user: user.id,
    p_email: user.email ?? null,
    p_free: FREE_PLACEMENTS,
    p_monthly: MONTHLY_PLACEMENTS,
  });
  if (error) {
    console.error('reserve_placement', error);
    return json({ error: 'server' }, 500);
  }
  if (!quota.allowed) return json({ error: 'limit', ...quota }, 402);

  try {
    const res = await client.messages.parse({
      model: env('PLACEMENT_MODEL', 'claude-haiku-5-5'),
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: 'low', format: zodOutputFormat(Decision) },
      messages: [{ role: 'user', content: userContent(outlineText, snippet) }],
    });
    const decision = res.stop_reason === 'refusal' ? null : res.parsed_output;
    return json({ decision: decision ?? { action: 'append', after_block: '', section_title: '' }, usage: quota });
  } catch (e) {
    console.error('placement failed', e);
    await db().rpc('refund_placement', { p_user: user.id, p_plan: quota.plan });
    return json({ error: 'ai_unavailable' }, 502);
  }
});
