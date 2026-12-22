import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal internal team layer: team chat, task assignment, call-backs and the notification inbox.
   Actions: inbox | chat | chat_send | chat_read | task_list | task_create | task_update | task_bulk
   Everyone signed into a Cardinal dashboard shares one store, so John, Andrew and Kelsey see the same
   chat thread and the same task board, while each person only counts their own unread and own work. */

const IGNITE = 'https://superagent-c4c9cb88.base44.app/functions/igniteApi';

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

function readList(raw: any): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x: any) => String(x).toLowerCase());
  try {
    const p = JSON.parse(String(raw));
    return Array.isArray(p) ? p.map((x: any) => String(x).toLowerCase()) : [];
  } catch (_) {
    return String(raw).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  }
}

function asArray(r: any): any[] {
  return Array.isArray(r) ? r : (r && r.items) || [];
}

const stamp = (v: any) => {
  const t = Date.parse(String(v || ''));
  return isNaN(t) ? 0 : t;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const b = await req.json().catch(() => ({} as any));
  const action = String(b.action || '');
  const user = await authorised(String(b.token || ''));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);

  const meEmail = String((user as any).email || '').trim().toLowerCase();
  const meName = String((user as any).name || (user as any).email || '').trim();

  const base44 = createClientFromRequest(req);
  const Chat = base44.asServiceRole.entities.IgniteChat;
  const Tasks = base44.asServiceRole.entities.IgniteTask;

  try {
    if (action === 'inbox' || action === 'chat' || action === 'task_list') {
      const [rawChat, rawTasks] = await Promise.all([Chat.list(), Tasks.list()]);

      const chat = asArray(rawChat)
        .sort((a, b2) => stamp(a.sent_at) - stamp(b2.sent_at))
        .slice(-120)
        .map((m: any) => ({
          id: m.id,
          body: String(m.body || ''),
          sender_email: String(m.sender_email || '').toLowerCase(),
          sender_name: String(m.sender_name || ''),
          sent_at: String(m.sent_at || ''),
          kind: String(m.kind || 'chat')
        }));

      const tasks = asArray(rawTasks)
        .sort((a, b2) => stamp(b2.created_date) - stamp(a.created_date))
        .slice(0, 200)
        .map((t: any) => ({
          id: t.id,
          title: String(t.title || ''),
          detail: String(t.detail || ''),
          assignee_email: String(t.assignee_email || '').toLowerCase(),
          assignee_name: String(t.assignee_name || ''),
          created_by_name: String(t.created_by_name || ''),
          created_by_email: String(t.created_by_email || '').toLowerCase(),
          due_at: String(t.due_at || ''),
          priority: String(t.priority || 'Normal'),
          kind: String(t.kind || 'Task'),
          status: String(t.status || 'Open'),
          client_name: String(t.client_name || ''),
          phone: String(t.phone || ''),
          lead_ref: String(t.lead_ref || ''),
          note: String(t.note || ''),
          created_date: String(t.created_date || '')
        }));

      let unread = 0;
      for (const m of asArray(rawChat)) {
        if (String(m.sender_email || '').toLowerCase() === meEmail) continue;
        if (readList(m.read_by).includes(meEmail)) continue;
        unread += 1;
      }

      const mine = tasks.filter(t => t.assignee_email === meEmail && t.status !== 'Done');
      const awaitingMe = tasks.filter(t => t.kind === 'Approval' && t.assignee_email === meEmail && t.status !== 'Done');
      const openAll = tasks.filter(t => t.status !== 'Done');

      return j({
        ok: true, me: { email: meEmail, name: meName },
        chat: action === 'task_list' ? [] : chat,
        tasks,
        unread, mine: mine.length, approvals: awaitingMe.length, open: openAll.length,
        ts: new Date().toISOString()
      });
    }

    if (action === 'chat_send') {
      const body = String(b.body || '').trim().slice(0, 4000);
      if (!body) return j({ ok: false, error: 'Nothing to send' });
      const row = await Chat.create({
        body,
        sender_email: meEmail,
        sender_name: meName,
        sent_at: new Date().toISOString(),
        kind: String(b.kind || 'chat'),
        ref: String(b.ref || ''),
        read_by: JSON.stringify([meEmail])
      });
      return j({ ok: true, id: (row as any)?.id || '', sent_at: (row as any)?.sent_at || '' });
    }

    if (action === 'chat_read') {
      const rows = asArray(await Chat.list());
      let marked = 0;
      for (const m of rows) {
        if (String(m.sender_email || '').toLowerCase() === meEmail) continue;
        const rb = readList(m.read_by);
        if (rb.includes(meEmail)) continue;
        rb.push(meEmail);
        try {
          await Chat.update(m.id, { read_by: JSON.stringify(rb) });
          marked += 1;
        } catch (_) { /* keep going */ }
      }
      return j({ ok: true, marked });
    }

    /* the dashboard keeps its own task list on screen; this saves it for real, so a task
       made from an email, a call, a quote follow-up or a manual follow-up survives reload.
       Each saved task carries lead_ref 'ign:<key>' so the same row is updated, never duplicated. */
    if (action === 'task_bulk') {
      const incoming = Array.isArray(b.tasks) ? b.tasks.slice(0, 400) : [];
      const rows = asArray(await Tasks.list()).filter((t: any) => String(t.lead_ref || '').startsWith('ign:'));
      const byKey = new Map<string, any>();
      for (const t of rows) byKey.set(String(t.lead_ref), t);
      let created = 0, updated = 0;
      const out: any[] = [];
      for (const t of incoming) {
        const key = String(t && t.key || '').slice(0, 60);
        if (!key) continue;
        const ref = 'ign:' + key;
        const status = String(t.status || 'Open');
        const data: any = {
          title: String(t.title || '').slice(0, 200),
          detail: String(t.detail || '').slice(0, 2000),
          assignee_name: String(t.assignee_name || '').slice(0, 120),
          assignee_email: String(t.assignee_email || '').trim().toLowerCase(),
          priority: String(t.priority || 'Normal'),
          kind: String(t.kind || 'Task'),
          status,
          done_at: status === 'Done' ? new Date().toISOString() : '',
          client_name: String(t.client_name || '').slice(0, 160),
          phone: String(t.phone || '').slice(0, 40),
          due_at: String(t.due_at || ''),
          lead_ref: ref
        };
        const had = byKey.get(ref);
        try {
          if (had) {
            await Tasks.update(had.id, data);
            updated++;
            out.push({ ...had, ...data, id: had.id });
          } else {
            const row = await Tasks.create({
              ...data,
              created_by_email: meEmail,
              created_by_name: meName,
              note: ''
            });
            created++;
            out.push({ ...data, id: (row as any)?.id || '' });
            byKey.set(ref, { ...data, id: (row as any)?.id || '' });
          }
        } catch (_) {}
      }
      return j({ ok: true, created, updated, tasks: out });
    }

    if (action === 'task_create') {
      const title = String(b.title || '').trim().slice(0, 200);
      if (!title) return j({ ok: false, error: 'Give the task a title' });
      const row = await Tasks.create({
        title,
        detail: String(b.detail || '').slice(0, 2000),
        assignee_email: String(b.assignee_email || '').trim().toLowerCase(),
        assignee_name: String(b.assignee_name || '').trim(),
        created_by_email: meEmail,
        created_by_name: meName,
        due_at: String(b.due_at || ''),
        priority: String(b.priority || 'Normal'),
        kind: String(b.kind || 'Task'),
        status: 'Open',
        client_name: String(b.client_name || '').slice(0, 160),
        phone: String(b.phone || '').slice(0, 40),
        lead_ref: String(b.lead_ref || '').slice(0, 80),
        note: ''
      });
      return j({ ok: true, id: (row as any)?.id || '' });
    }

    if (action === 'task_update') {
      const id = String(b.id || '');
      if (!id) return j({ ok: false, error: 'No task' });
      const rows = asArray(await Tasks.list());
      const t = rows.find((x: any) => x.id === id);
      if (!t) return j({ ok: false, error: 'That task is gone' });
      const patch: any = {};
      const status = String(b.status || '').trim();
      if (status) {
        patch.status = status;
        patch.done_at = status === 'Done' ? new Date().toISOString() : '';
      }
      const note = String(b.note || '').trim();
      if (note) {
        const prev = String(t.note || '');
        patch.note = (prev ? prev + '\n' : '') + meName + ': ' + note;
      }
      const assignee = String(b.assignee_email || '').trim().toLowerCase();
      if (assignee) {
        patch.assignee_email = assignee;
        patch.assignee_name = String(b.assignee_name || '').trim();
      }
      if (String(b.due_at || '').trim()) patch.due_at = String(b.due_at).trim();
      if (!Object.keys(patch).length) return j({ ok: false, error: 'Nothing to change' });
      await Tasks.update(id, patch);
      return j({ ok: true });
    }

    return j({ ok: false, error: 'Unknown action' });
  } catch (e) {
    return j({ ok: false, error: String((e as Error)?.message || e) }, 500);
  }
});
