import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal Office Manager: one agency-level agent for John, Andrew and Kelsey.
   Actions: status | ask
   It reads the live dashboard feed, the team chat and the task board, answers in plain English,
   and can act: draft an email, send it, write a text, open a tab, post to Team chat,
   assign a task or call back, and close a task.

   Request:  { token, message, history:[{r:'u'|'a',t}], pending:{to,subject,body}, dash:{...} }
   Response: { ok, say, action, pending, sent_to, view, text_body, team } */

const IGNITE = 'https://superagent-c4c9cb88.base44.app/functions/igniteApi';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPE = 'offline_access User.Read Mail.Read Mail.ReadWrite Mail.Send';
const GROQ = 'https://api.groq.com/openai/v1/chat/completions';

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
    try { const p = JSON.parse(raw); return (p && typeof p === 'object') ? p as Fields : {}; } catch (_) { return {}; }
  }
  return raw as Fields;
}
function asArray(r: any): any[] {
  return Array.isArray(r) ? r : (r && r.items) || [];
}
const stamp = (v: any) => { const t = Date.parse(String(v || '')); return isNaN(t) ? 0 : t; };

async function modelKey(base44: any) {
  const rows = asArray(await base44.asServiceRole.entities.CardinalCredential.filter({ provider: 'ai_model' }));
  const f = parseFields(rows.length ? rows[0].fields : null);
  return { key: f.api_key || '', model: f.model || 'openai/gpt-oss-120b', vendor: f.vendor || 'groq' };
}

async function mailCredential(base44: any, email: string) {
  const rows = asArray(await base44.asServiceRole.entities.CardinalCredential.filter({ provider: 'outlook' }));
  const key = String(email || '').trim().toLowerCase();
  const mine = rows.find(r => String(r.saved_by || '').trim().toLowerCase() === key)
    || rows.find(r => !!parseFields(r && r.fields).refresh_token)
    || rows[0];
  return { row: mine || null, fields: parseFields(mine && mine.fields) };
}

async function graphToken(f: Fields) {
  const body = new URLSearchParams({
    client_id: f.client_id || '',
    client_secret: f.client_secret || '',
    grant_type: 'refresh_token',
    refresh_token: f.refresh_token || '',
    scope: SCOPE
  });
  const r = await fetch(`https://login.microsoftonline.com/${f.tenant_id || 'organizations'}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(String(d.error_description || d.error || 'Microsoft did not return a token').split('\n')[0]);
  return d.access_token as string;
}

/* ---------- team layer ---------- */
async function teamContext(base44: any, meEmail: string) {
  const [rawChat, rawTasks] = await Promise.all([
    base44.asServiceRole.entities.IgniteChat.list(),
    base44.asServiceRole.entities.IgniteTask.list()
  ]);
  const chat = asArray(rawChat).sort((a, b) => stamp(a.sent_at) - stamp(b.sent_at)).slice(-15)
    .map((m: any) => [m.sender_name || m.sender_email || '', String(m.body || '').slice(0, 220), String(m.sent_at || '').slice(0, 16)]);
  const tasks = asArray(rawTasks).sort((a, b) => stamp(b.created_date) - stamp(a.created_date)).slice(0, 40)
    .map((t: any) => [t.title || '', t.assignee_name || t.assignee_email || '', t.kind || 'Task', t.status || 'Open',
      t.priority || 'Normal', t.due_at || '', t.client_name || '', t.phone || '', t.id]);
  return { chat, tasks, me: meEmail };
}

async function people(base44: any) {
  return [
    { name: 'John Chleboun', email: 'john@cardinalinsurancegrp.com', role: 'Agency owner' },
    { name: 'Andrew Whitehead', email: 'andrew@cardinalinsurancegrp.com', role: 'Producer' },
    { name: 'Kelsey Trevino', email: 'lnlsolutions@proton.me', role: 'Platform admin' }
  ];
}

function resolvePerson(who: string, list: any[]) {
  const q = String(who || '').trim().toLowerCase();
  if (!q) return null;
  const hit = list.find(p => p.email.toLowerCase() === q)
    || list.find(p => p.name.toLowerCase() === q)
    || list.find(p => p.name.toLowerCase().startsWith(q))
    || list.find(p => p.name.toLowerCase().split(' ')[0] === q)
    || list.find(p => p.name.toLowerCase().includes(q));
  return hit || null;
}

/* ---------- prompt ---------- */
function systemPrompt(dash: any, team: any, roster: any[], me: any) {
  return [
    'You are the Cardinal Office Manager, the back-office agent for Cardinal Insurance Group, an independent agency in Arizona with 30+ years in business.',
    'You serve the whole agency as one assistant for John (owner), Andrew (producer) and Kelsey (platform admin). The person talking to you right now is ' + (me.name || me.email) + ' (' + (me.role || 'staff') + ').',
    'Never invent a client, policy number, premium, carrier, date, phone or email. If it is not in the data you were given, say what is missing.',
    'You know the whole dashboard: every tab and its buttons, the Team chat, the Alerts bell and the Assign work form.',
    'You can act, and you must act when told: draft an email, send an email, write a text, open a tab, post a message to Team chat, assign a task or call back to a teammate, or mark a task done.',
    'Andrew and John use this too, so keep answers short and useful. No preamble, no restating the question.',
    '',
    'Answer with ONE JSON object and nothing else, using these keys:',
    '{"say":"what to tell the user, plain text", "action":"none|draft|send|text|open|chat|task|done",',
    ' "to":"email address", "subject":"...", "body":"...", "text_body":"...", "view":"tab id",',
    ' "chat":"message to post to Team chat",',
    ' "task":{"title":"...","assignee":"name or email","kind":"Task|Call back|Approval|Reminder","priority":"Normal|High|Low","due":"YYYY-MM-DD","client":"...","phone":"...","detail":"..."},',
    ' "task_ref":"title or id of the task to close"}',
    '',
    'Action rules:',
    '- "send": ONLY when the user clearly says send it, send that, go ahead and send. Use the pending draft if it exists. If there is no draft and no recipient, action must be "none" and say what is missing.',
    '- "draft": when they ask you to write or prepare an email. Always fill to, subject and body.',
    '- "text": when they want a text message written. Put it in text_body.',
    '- "open": when they ask to go to, open or show a tab. Put the tab id in view.',
    '- "chat": when they ask you to tell, message, ping or ask the team or a person. Put the exact message in chat. Keep it in the user\'s voice, first person.',
    '- "task": when they ask to assign, delegate or remind someone of work, or to set a call back. Fill task.assignee with the person they named.',
    '- "done": when they say a task is finished. Put the task title in task_ref.',
    '- "none": everything else, including all questions.',
    '',
    'Tab ids you can open: dash, ignite, chat, leads, clients, quotes, policies, claims, payments, commissions, tasks, email, messages, calls, campaigns, growth, sync, security, access, team, capture, health, req, arch, brand. Team chat is chat. Tasks is tasks. Alerts is the bell in the top bar, not a tab.',
    'Team: ' + roster.map(p => p.name + ' <' + p.email + '>, ' + p.role).join('; ') + '.',
    'Open tasks (title, assignee, kind, status, priority, due, client, phone, id): ' + JSON.stringify(team.tasks).slice(0, 3000),
    'Recent Team chat (who, message, time): ' + JSON.stringify(team.chat).slice(0, 3000)
  ].join('\n');
}

function trimDash(dash: any) {
  if (!dash || typeof dash !== 'object') return {};
  const out: any = {};
  const keepSmall = ['signed_in', 'open_view', 'totals', 'policies_columns', 'connections_live'];
  keepSmall.forEach(k => { if (dash[k] !== undefined) out[k] = dash[k]; });
  const caps: Record<string, number> = { clients: 60, policies: 60, tasks: 30, claims: 20, quotes: 20, leads: 25, tabs: 40 };
  Object.keys(caps).forEach(k => {
    if (Array.isArray(dash[k])) out[k] = dash[k].slice(0, caps[k]);
    else if (dash[k] && typeof dash[k] === 'object') out[k] = dash[k];
  });
  if (dash.mail && typeof dash.mail === 'object') {
    out.mail = {
      inbox: Array.isArray(dash.mail.inbox) ? dash.mail.inbox.slice(0, 12) : [],
      sent: Array.isArray(dash.mail.sent) ? dash.mail.sent.slice(0, 8) : []
    };
  }
  if (dash.tabs && typeof dash.tabs === 'object') {
    out.tabs = {};
    Object.keys(dash.tabs).forEach(k => { out.tabs[k] = String(dash.tabs[k]).slice(0, 140); });
  }
  return out;
}

function parseModel(text: string) {
  let t = String(text || '').trim();
  t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const i = t.indexOf('{'), k = t.lastIndexOf('}');
  if (i >= 0 && k > i) t = t.slice(i, k + 1);
  try { return JSON.parse(t); } catch (_) { return { say: String(text || '').trim(), action: 'none' }; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const b = await req.json().catch(() => ({} as any));
  const action = String(b.action || 'ask');
  const user = await authorised(String(b.token || ''));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);

  const me = {
    email: String((user as any).email || '').toLowerCase(),
    name: String((user as any).name || ''),
    role: String((user as any).role || 'staff')
  };
  const base44 = createClientFromRequest(req);

  if (action === 'status') {
    const m = await modelKey(base44);
    return j({ ok: true, vendor: m.vendor, model: m.model, has_key: !!m.key });
  }

  const message = String(b.message || '').trim().slice(0, 2000);
  if (!message) return j({ ok: false, error: 'Nothing to answer' });

  const mk = await modelKey(base44);
  if (!mk.key) return j({ ok: false, error: 'No AI model key saved yet. Add it in Connections.' });

  const team = await teamContext(base44, me.email);
  const roster = await people(base44);
  const dash = trimDash(b.dash || {});
  const pending = b.pending && typeof b.pending === 'object' ? b.pending : {};

  const history = Array.isArray(b.history) ? b.history.slice(-8).map((h: any) => ({
    role: h && h.r === 'u' ? 'user' : 'assistant',
    content: String((h && h.t) || '').slice(0, 1200)
  })) : [];

  const sys = systemPrompt(dash, team, roster, me)
    + '\n\nPending draft on the table: ' + JSON.stringify(pending).slice(0, 1200)
    + '\n\nLive dashboard data (JSON): ' + JSON.stringify(dash).slice(0, 12000);

  let reply = '';
  try {
    const r = await fetch(GROQ, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mk.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: mk.model,
        temperature: 0.2,
        max_tokens: 1200,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: sys }, ...history, { role: 'user', content: message }]
      })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = (d && d.error && (d.error.message || d.error)) || ('Groq returned ' + r.status);
      return j({ ok: false, error: String(err).slice(0, 300) });
    }
    reply = d?.choices?.[0]?.message?.content || '';
  } catch (e) {
    return j({ ok: false, error: 'The model did not answer: ' + String((e as Error).message || e).slice(0, 200) });
  }

  const out = parseModel(reply);
  let say = String(out.say || '').trim() || 'Done.';
  let kind = String(out.action || 'none').toLowerCase();
  const result: any = { ok: true, say, action: 'none' };

  /* ---- act ---- */
  if (kind === 'open') {
    const view = String(out.view || '').replace(/[^a-z0-9_]/gi, '');
    if (view) { result.action = 'open'; result.view = view; }
  }

  if (kind === 'chat') {
    const body = String(out.chat || out.say || '').trim().slice(0, 2000);
    if (body) {
      await base44.asServiceRole.entities.IgniteChat.create({
        body,
        sender_email: me.email,
        sender_name: me.name || me.email,
        sent_at: new Date().toISOString(),
        kind: 'chat',
        ref: 'agent',
        read_by: JSON.stringify([me.email])
      });
      result.action = 'chat';
      result.team = { chat: body };
      if (!/team chat|posted|sent/i.test(say)) say = 'Posted to Team chat: "' + body + '"';
    }
  }

  if (kind === 'task') {
    const t = out.task && typeof out.task === 'object' ? out.task : {};
    const title = String(t.title || '').trim().slice(0, 200);
    if (title) {
      const person = resolvePerson(String(t.assignee || ''), roster) || roster.find(p => p.email === me.email) || roster[0];
      const due = String(t.due || '').trim();
      await base44.asServiceRole.entities.IgniteTask.create({
        title,
        detail: String(t.detail || '').slice(0, 1000),
        assignee_email: person.email.toLowerCase(),
        assignee_name: person.name,
        created_by_email: me.email,
        created_by_name: me.name || me.email,
        due_at: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due + 'T09:00' : due,
        priority: String(t.priority || 'Normal'),
        kind: String(t.kind || 'Task'),
        status: 'Open',
        client_name: String(t.client || '').slice(0, 160),
        phone: String(t.phone || '').slice(0, 40),
        lead_ref: '',
        note: ''
      });
      result.action = 'task';
      result.team = { task: title, to: person.name };
      if (!say || /assign/i.test(say) === false) say = 'Assigned to ' + person.name.split(' ')[0] + ': ' + title;
    }
  }

  if (kind === 'done') {
    const ref = String(out.task_ref || '').trim().toLowerCase();
    if (ref) {
      const rows = asArray(await base44.asServiceRole.entities.IgniteTask.list());
      const hit = rows.find((t: any) => String(t.id).toLowerCase() === ref)
        || rows.find((t: any) => String(t.title || '').toLowerCase().includes(ref))
        || rows.find((t: any) => ref.includes(String(t.title || '').toLowerCase()) && String(t.title || '').length > 6);
      if (hit) {
        await base44.asServiceRole.entities.IgniteTask.update(hit.id, { status: 'Done', done_at: new Date().toISOString() });
        result.action = 'done';
        result.team = { task: hit.title };
        say = 'Closed: ' + hit.title;
      }
    }
  }

  if (kind === 'text') {
    result.action = 'text';
    result.text_body = String(out.text_body || out.body || '').trim();
    if (out.to || out.subject || out.body) {
      result.pending = { to: String(out.to || ''), subject: String(out.subject || ''), body: String(out.body || '') };
    }
  }

  if (kind === 'draft') {
    const p = {
      to: String(out.to || pending.to || '').trim(),
      subject: String(out.subject || '').trim(),
      body: String(out.body || '').trim()
    };
    result.action = 'draft';
    result.pending = p;
  }

  if (kind === 'send') {
    const p = {
      to: String(out.to || pending.to || '').trim(),
      subject: String(out.subject || pending.subject || '').trim(),
      body: String(out.body || pending.body || '').trim()
    };
    if (!p.to || !p.body) {
      result.action = 'none';
      say = 'I do not have a draft to send yet. Tell me who it goes to and what it should say.';
    } else {
      try {
        const cred = await mailCredential(base44, me.email);
        if (!cred.fields.refresh_token) throw new Error('Outlook is not connected for ' + me.email);
        const token = await graphToken(cred.fields);
        const from = cred.fields.mailbox || me.email;
        const r = await fetch(`${GRAPH}/me/sendMail`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              subject: p.subject || '(no subject)',
              body: { contentType: 'Text', content: p.body },
              toRecipients: p.to.split(/[,;]/).map(x => ({ emailAddress: { address: x.trim() } })).filter(x => x.emailAddress.address)
            },
            saveToSentItems: true
          })
        });
        if (!r.ok) {
          const err = await r.text().catch(() => '');
          throw new Error('Microsoft refused the send: ' + err.slice(0, 160));
        }
        await base44.asServiceRole.entities.CardinalMail.create({
          mailbox: from, msg_id: 'sent-' + Date.now(), folder: 'Sent', direction: 'sent',
          subject: p.subject, from_address: from, from_name: me.name, to_address: p.to,
          received: new Date().toISOString(), unread: false, preview: p.body.slice(0, 240),
          has_attachments: false, link: '', owner_email: me.email, saved_at: new Date().toISOString()
        }).catch(() => {});
        result.action = 'sent';
        result.sent_to = p.to;
        result.pending = { to: '', subject: '', body: '' };
        say = say && /sent/i.test(say) ? say : 'Email sent to ' + p.to + '.';
      } catch (e) {
        result.action = 'none';
        say = 'I could not send it: ' + String((e as Error).message || e).slice(0, 220);
      }
    }
  }

  result.say = say;
  return j(result);
});
