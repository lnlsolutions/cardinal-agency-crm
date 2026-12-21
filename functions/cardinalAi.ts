import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal office manager: one agency-level AI for the whole office.
   Actions: status | chat
   The model key lives in Connections (provider ai_model). No key, no answers. */

const IGNITE = 'https://superagent-c4c9cb88.base44.app/functions/igniteApi';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};
const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });

const DEFAULTS: Record<string, string> = {
  groq: 'llama-3.3-70b-versatile',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-20241022',
  gemini: 'gemini-2.0-flash',
  openrouter: 'meta-llama/llama-3.3-70b-instruct'
};

const RULES = `You are the Cardinal Insurance Group office manager, an AI that works inside the agency's admin dashboard for John Chleboun and his office staff.

Rules you never break:
- Only use the agency data given to you in AGENCY SNAPSHOT. If a number or record is not there, say you do not have it. Never guess a client, policy, premium, carrier or date.
- You are one agency-level assistant, not a personal assistant to any one employee. You never reveal one employee's private mailbox to another.
- Email is business only. Junk, spam and deleted items are out of reach and you do not ask for them.
- Nothing leaves the building without a human. You may draft an email or text, but you never send it: you say it is staged for approval.
- Insurance is regulated. Do not give legal or coverage advice as fact; describe what the record shows and suggest the licensed person confirm.
- Be short. Two or three sentences unless asked for a list. Plain English, no jargon, no emoji.`;

async function authorised(token: string) {
  if (!token) return null;
  try {
    const r = await fetch(IGNITE, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ action: 'me', token })
    });
    const d = await r.json().catch(() => ({}));
    return d && d.ok ? (d.user || {}) : null;
  } catch (_) {
    return null;
  }
}

async function modelKey(base44: any) {
  const raw = await base44.asServiceRole.entities.CardinalCredential.filter({ provider: 'ai_model' });
  const rows: any[] = Array.isArray(raw) ? raw : (raw && raw.items) || [];
  const row = rows[0];
  const f = (row && row.fields) || {};
  return { vendor: String(f.vendor || '').toLowerCase(), key: String(f.api_key || ''), model: String(f.model || '') };
}

async function ask(vendor: string, key: string, model: string, system: string, user: string) {
  const m = model || DEFAULTS[vendor] || '';
  if (vendor === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: m, max_tokens: 700, system, messages: [{ role: 'user', content: user }] })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((d && d.error && d.error.message) || 'Anthropic would not answer');
    return { text: (d.content || []).map((c: any) => c.text || '').join('').trim(), usage: d.usage || null };
  }
  if (vendor === 'gemini') {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: 700, temperature: 0.3 }
      })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((d && d.error && d.error.message) || 'Google would not answer');
    const text = ((d.candidates || [])[0]?.content?.parts || []).map((p: any) => p.text || '').join('').trim();
    return { text, usage: d.usageMetadata || null };
  }
  const base = vendor === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions'
    : vendor === 'openrouter' ? 'https://openrouter.ai/api/v1/chat/completions'
      : 'https://api.openai.com/v1/chat/completions';
  const r = await fetch(base, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: m,
      max_tokens: 700,
      temperature: 0.3,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
    })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d && d.error && d.error.message) || 'The model would not answer');
  return { text: String(((d.choices || [])[0]?.message?.content) || '').trim(), usage: d.usage || null };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const action = String(b.action || '');
  const user = await authorised(String(b.token || ''));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);

  try {
    const { vendor, key, model } = await modelKey(base44);

    if (action === 'status') {
      return j({
        ok: true, ready: !!key, vendor: vendor || '', model: model || DEFAULTS[vendor] || '',
        known_vendors: Object.keys(DEFAULTS), signed_in_as: (user as any).email || ''
      });
    }

    if (action === 'chat') {
      if (!key) return j({ ok: false, error: 'No model key yet. Add one in Connections, AI model card.', needs_key: true });
      const message = String(b.message || '').trim();
      if (!message) return j({ ok: false, error: 'Ask me something' });
      const snap = b.context ? JSON.stringify(b.context).slice(0, 6000) : '{}';
      const user2 = `AGENCY SNAPSHOT (the only data you may use):\n${snap}\n\nPERSON ASKING: ${(user as any).name || ''} (${(user as any).role || 'staff'})\n\nQUESTION: ${message}`;
      const out = await ask(vendor, key, model, RULES, user2);
      return j({ ok: true, reply: out.text, usage: out.usage, vendor, model: model || DEFAULTS[vendor] || '' });
    }

    return j({ ok: false, error: 'Unknown action' }, 400);
  } catch (ex: any) {
    return j({ ok: false, error: String((ex && ex.message) || ex || 'The model call failed') });
  }
});
