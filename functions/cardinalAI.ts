import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal Office Manager AI: one business-level agent for the agency.
   Actions: status | ask | triage | draft
   Uses the Groq (or other) key stored in Connections under the ai_model provider. */

const IGNITE = 'https://superagent-c4c9cb88.base44.app/functions/igniteApi';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPE = 'offline_access User.Read Mail.Read Mail.ReadWrite Mail.Send';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

function j(o: unknown, s = 200) {
  return new Response(JSON.stringify(o), { status: s, headers: CORS });
}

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

type Fields = Record<string, string>;

function parseFields(raw: any): Fields {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      return (p && typeof p === 'object') ? p as Fields : {};
    } catch (_) {
      return {};
    }
  }
  return raw as Fields;
}

async function rowsFor(base44: any, provider: string) {
  const raw = await base44.asServiceRole.entities.CardinalCredential.filter({ provider });
  return (Array.isArray(raw) ? raw : (raw && raw.items) || []) as any[];
}

const RULES = [
  'You are the Cardinal Office Manager, the back-office assistant for Cardinal Insurance Group, an independent insurance agency in Arizona with 30+ years in business.',
  'You serve the agency as one assistant, not one person. You are plain, brief and useful. Never invent a client, a policy number, a premium, a date or a carrier.',
  'If the answer is not in the context you were given, say what is missing and what you would need. Never guess a number.',
  'You never bind coverage, cancel a policy, promise a premium, or send a message on your own. You draft; a human sends.',
  'Cardinal business mail only. Junk, spam and deleted items are out of scope.',
  'Anything that touches money, a claim denial, a cancellation or a coverage dispute goes to John before a reply is sent.'
].join(' ');

async function groqKey(base44: any, email: string) {
  const rows = await rowsFor(base44, 'ai_model');
  const key = String(email || '').toLowerCase();
  const mine = rows.find((r) => String(r.saved_by || '').toLowerCase() === key) || rows[0];
  const f = parseFields(mine && mine.fields);
  return { vendor: (f.vendor || 'groq').toLowerCase(), api_key: f.api_key || '', model: f.model || '' };
}

const DEFAULTS: Record<string, string> = {
  groq: 'openai/gpt-oss-120b',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  google: 'gemini-2.0-flash',
  openrouter: 'openai/gpt-4o-mini'
};

async function chat(cfg: { vendor: string; api_key: string; model: string }, system: string, user: string, json: boolean) {
  const model = cfg.model || DEFAULTS[cfg.vendor] || DEFAULTS.groq;
  if (cfg.vendor === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': cfg.api_key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1200, system, messages: [{ role: 'user', content: user }] })
    });
    const d = await r.json().catch(() => ({} as any));
    if (!r.ok) throw new Error((d && d.error && d.error.message) || 'The model refused that request');
    const parts = (d.content || []).filter((x: any) => x.type === 'text').map((x: any) => x.text);
    return parts.join('\n').trim();
  }
  if (cfg.vendor === 'google') {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.api_key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] })
    });
    const d = await r.json().catch(() => ({} as any));
    if (!r.ok) throw new Error((d && d.error && d.error.message) || 'The model refused that request');
    const parts = (((d.candidates || [])[0] || {}).content || {}).parts || [];
    return parts.map((x: any) => x.text || '').join('').trim();
  }
  const base = cfg.vendor === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.groq.com/openai/v1';
  const host = cfg.vendor === 'openai' ? 'https://api.openai.com/v1' : base;
  const body: any = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.2 };
  if (json) body.response_format = { type: 'json_object' };
  const r = await fetch(`${host}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.api_key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const d = await r.json().catch(() => ({} as any));
  if (!r.ok) throw new Error((d && d.error && d.error.message) || 'The model refused that request');
  return String((((d.choices || [])[0] || {}).message || {}).content || '').trim();
}

async function graphToken(f: Fields) {
  const tenant = f.tenant_id || 'common';
  const body = new URLSearchParams({
    client_id: f.client_id || '', client_secret: f.client_secret || '',
    grant_type: 'refresh_token', refresh_token: f.refresh_token || '', scope: SCOPE
  });
  const r = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
  });
  const d = await r.json().catch(() => ({} as any));
  if (!d.access_token) throw new Error(String(d.error_description || d.error || 'Microsoft would not renew the sign-in').split('\n')[0]);
  return String(d.access_token);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const action = String(b.action || 'status');
  const user = await authorised(String(b.token || ''));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);
  const email = String((user as any).email || '');

  try {
    const cfg = await groqKey(base44, email);

    if (action === 'status') {
      return j({ ok: true, ready: !!cfg.api_key, vendor: cfg.vendor, model: cfg.model || DEFAULTS[cfg.vendor] || '', has_key: !!cfg.api_key });
    }

    if (!cfg.api_key) return j({ ok: false, error: 'No AI model key is saved. Open Users, then Connections, and paste the key.' });

    if (action === 'ask') {
      const q = String(b.question || '').slice(0, 2000);
      if (!q.trim()) return j({ ok: false, error: 'Ask me something' });
      const context = String(b.context || '').slice(0, 6000);
      const answer = await chat(cfg, RULES, `What you know about the agency right now:\n${context || 'No book context was supplied.'}\n\nQuestion from the agency: ${q}`, false);
      return j({ ok: true, answer, vendor: cfg.vendor, model: cfg.model || DEFAULTS[cfg.vendor] || '' });
    }

    if (action === 'draft') {
      const instruction = String(b.instruction || '').slice(0, 2000);
      const context = String(b.context || '').slice(0, 4000);
      if (!instruction.trim()) return j({ ok: false, error: 'Say what the message should say' });
      const text = await chat(cfg, RULES, `Write the message body only, no subject line, no placeholders left in. Keep it short and in the agency's voice. Sign it as the sender if a name is given in the context.\n\nContext: ${context || 'none'}\n\nWhat the person wants to say: ${instruction}`, false);
      return j({ ok: true, draft: text });
    }

    if (action === 'triage') {
      const rows = await rowsFor(base44, 'outlook');
      const key = email.toLowerCase();
      const row = rows.find((r) => String(r.saved_by || '').toLowerCase() === key) || rows.find((r) => !!parseFields(r && r.fields).refresh_token) || rows[0];
      const f = parseFields(row && row.fields);
      if (!f.refresh_token) return j({ ok: false, error: 'No Microsoft mailbox is connected yet', needs_connect: true });
      const t = await graphToken(f);
      const r = await fetch(`${GRAPH}/me/mailFolders/inbox/messages?$top=${Math.min(Number(b.limit) || 12, 20)}&$select=id,subject,from,receivedDateTime,bodyPreview,isRead&$orderby=receivedDateTime desc`, {
        headers: { Authorization: `Bearer ${t}`, Prefer: 'outlook.body-content-type="text"' }
      });
      const d = await r.json().catch(() => ({} as any));
      if (!r.ok) return j({ ok: false, error: (d && d.error && d.error.message) || 'Microsoft would not return the inbox' });
      const msgs = (d.value || []).map((m: any, i: number) => ({
        i, id: m.id, subject: m.subject || '(no subject)',
        from: (m.from && m.from.emailAddress && m.from.emailAddress.name) || '',
        address: (m.from && m.from.emailAddress && m.from.emailAddress.address) || '',
        received: m.receivedDateTime, unread: !m.isRead, preview: String(m.bodyPreview || '').slice(0, 400)
      }));
      if (!msgs.length) return j({ ok: true, items: [], note: 'The inbox is empty.' });
      const list = msgs.map((m: any) => `#${m.i} from ${m.from} <${m.address}> subject: ${m.subject} :: ${m.preview}`).join('\n');
      const raw = await chat(cfg, RULES, `Here are the newest inbox messages. For each one decide what the agency should do. Reply with JSON only: {"items":[{"i":0,"priority":"high|medium|low","category":"renewal|quote|billing|claim|certificate|service|spam|other","action":"one short instruction","draft":"a short reply the agent could send, or empty string"}]}\n\n${list}`, true);
      let items: any[] = [];
      try {
        const parsed = JSON.parse(raw);
        items = Array.isArray(parsed) ? parsed : (parsed.items || []);
      } catch (_) {
        return j({ ok: false, error: 'The model answered in a shape I could not read. Try again.' });
      }
      const out = msgs.map((m: any) => {
        const hit = items.find((x: any) => Number(x.i) === m.i) || {};
        return { ...m, priority: String(hit.priority || 'low').toLowerCase(), category: String(hit.category || 'other'), action: String(hit.action || ''), draft: String(hit.draft || '') };
      });
      const rank: any = { high: 0, medium: 1, low: 2 };
      out.sort((a: any, z: any) => (rank[a.priority] ?? 2) - (rank[z.priority] ?? 2));
      return j({ ok: true, items: out, vendor: cfg.vendor, model: cfg.model || DEFAULTS[cfg.vendor] || '' });
    }

    return j({ ok: false, error: 'Unknown action' });
  } catch (e) {
    return j({ ok: false, error: String((e as Error).message || e) });
  }
});
