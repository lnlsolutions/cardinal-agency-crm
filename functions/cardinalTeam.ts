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


/* ---------- channels: one team thread plus a private thread per pair of people ---------- */
const dmKey = (a: any, b: any) => 'dm:' + [String(a || '').toLowerCase(), String(b || '').toLowerCase()].sort().join('|');
const chanOf = (ref: any) => {
  const r = String(ref || '').trim();
  return r ? r : 'team';
};
const canSee = (ref: any, me: string) => {
  const r = chanOf(ref);
  if (r === 'team') return true;
  if (r.indexOf('dm:') === 0) return r.slice(3).split('|').includes(me);
  return true;
};
const dayMs = 86400000;
const daysTo = (iso: any) => {
  const t = Date.parse(String(iso || ''));
  if (isNaN(t)) return null;
  const a = new Date(t); a.setHours(0, 0, 0, 0);
  const b = new Date(); b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / dayMs);
};
/* birthday arrives as YYYY-MM-DD or MM-DD; work out how many days until the next one */
const daysToBirthday = (raw: any) => {
  const v = String(raw || '').trim();
  if (!v) return null;
  const m = v.match(/(?:\d{4}-)?(\d{2})-(\d{2})/);
  if (!m) return null;
  const mm = Number(m[1]), dd = Number(m[2]);
  if (!mm || !dd) return null;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  let next = new Date(now.getFullYear(), mm - 1, dd);
  if (next.getTime() < now.getTime()) next = new Date(now.getFullYear() + 1, mm - 1, dd);
  return Math.round((next.getTime() - now.getTime()) / dayMs);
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
  const Access = base44.asServiceRole.entities.IgniteAccess;
  const Policies = base44.asServiceRole.entities.IgnitePolicy;
  const Mail = base44.asServiceRole.entities.CardinalMail;
  const Leads = base44.asServiceRole.entities.CardinalLead;
  const Clients = base44.asServiceRole.entities.IgniteClient;

  try {
    if (action === 'inbox' || action === 'chat' || action === 'task_list') {
      const [rawChat, rawTasks, rawAccess, rawPolicies, rawMail, rawLeads, rawClients] = await Promise.all([
        Chat.list(), Tasks.list(), Access.list(), Policies.list(), Mail.list(), Leads.list(), Clients.list()
      ]);

      /* who is on the team: the real access records, never a made-up list */
      const roster = asArray(rawAccess)
        .filter((a: any) => a && a.email && a.active !== false)
        .map((a: any) => ({
          email: String(a.email || '').toLowerCase(),
          name: String(a.name || a.email || ''),
          role: String(a.role || '')
        }));
      if (!roster.some(r => r.email === meEmail)) roster.push({ email: meEmail, name: meName, role: String((user as any).role || '') });

      const rows = asArray(rawChat);
      const mine = (m: any) => String(m.sender_email || '').toLowerCase() === meEmail;
      const isRead = (m: any) => readList(m.read_by).includes(meEmail);

      const visible = rows.filter((m: any) => canSee(m.ref, meEmail));
      const chat = visible
        .sort((a, b2) => stamp(a.sent_at) - stamp(b2.sent_at))
        .slice(-300)
        .map((m: any) => ({
          id: m.id,
          body: String(m.body || ''),
          sender_email: String(m.sender_email || '').toLowerCase(),
          sender_name: String(m.sender_name || ''),
          sent_at: String(m.sent_at || ''),
          kind: String(m.kind || 'chat'),
          chan: chanOf(m.ref),
          to_email: String(m.to_email || '').toLowerCase()
        }));

      /* one entry per channel: the team room, then a private room with each teammate */
      const channels: any[] = [{
        ref: 'team', label: 'Team chat', kind: 'team', with_email: '', with_name: '',
        last: '', last_at: '', unread: 0
      }];
      for (const r of roster) {
        if (r.email === meEmail) continue;
        const ref = dmKey(meEmail, r.email);
        const inRoom = visible.filter((m: any) => chanOf(m.ref) === ref);
        const lastMsg = inRoom.sort((a: any, b2: any) => stamp(a.sent_at) - stamp(b2.sent_at)).slice(-1)[0];
        channels.push({
          ref, label: r.name, kind: 'dm', with_email: r.email, with_name: r.name,
          last: lastMsg ? String(lastMsg.body || '') : '',
          last_at: lastMsg ? String(lastMsg.sent_at || '') : '',
          unread: inRoom.filter((m: any) => !mine(m) && !isRead(m)).length
        });
      }
      for (const c of channels) {
        if (c.kind !== 'team') continue;
        const inRoom = visible.filter((m: any) => chanOf(m.ref) === 'team');
        const lastMsg = inRoom.sort((a: any, b2: any) => stamp(a.sent_at) - stamp(b2.sent_at)).slice(-1)[0];
        c.last = lastMsg ? String(lastMsg.body || '') : '';
        c.last_at = lastMsg ? String(lastMsg.sent_at || '') : '';
        c.unread = inRoom.filter((m: any) => !mine(m) && !isRead(m)).length;
      }

      const tasks = asArray(rawTasks)
        .sort((a, b2) => stamp(b2.created_date) - stamp(a.created_date))
        .slice(0, 300)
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

      const unread = channels.reduce((n, c) => n + c.unread, 0);
      const onMe = tasks.filter(t => t.assignee_email === meEmail && t.status !== 'Done');
      const awaitingMe = onMe.filter(t => t.kind === 'Approval');
      const openAll = tasks.filter(t => t.status !== 'Done');

      /* ---------- the alert feed behind the bell ---------- */
      const pols = asArray(rawPolicies);
      const renewing = pols
        .filter((p: any) => String(p.status || '') !== 'Expired')
        .map((p: any) => ({ p, d: daysTo(p.expiration_date) }))
        .filter((x: any) => x.d !== null && x.d >= 0 && x.d <= 30)
        .sort((a: any, b2: any) => a.d - b2.d);
      const lapsing = pols
        .filter((p: any) => String(p.status || '') === 'Expired')
        .map((p: any) => ({ p, d: daysTo(p.expiration_date) }))
        .filter((x: any) => x.d !== null && x.d >= -30 && x.d <= 0)
        .sort((a: any, b2: any) => b2.d - a.d);

      const newLeads = asArray(rawLeads).filter((l: any) => {
        const t = stamp(l.created_date);
        return t && Date.now() - t < 7 * dayMs && !['Contacted', 'Quoted', 'Bound', 'Lost', 'Closed'].includes(String(l.status || ''));
      });

      const mailMine = asArray(rawMail).filter((m: any) => String(m.owner_email || '').toLowerCase() === meEmail);
      const unreadMail = mailMine.filter((m: any) => m.unread === true || String(m.unread) === 'true');

      const birthdays = asArray(rawClients)
        .map((c: any) => ({ c, d: daysToBirthday(c.birthday) }))
        .filter((x: any) => x.d !== null && x.d >= 0 && x.d <= 30)
        .sort((a: any, b2: any) => a.d - b2.d);

      const list = (arr: any[], nameOf: (x: any) => string, when: (x: any) => string) =>
        arr.slice(0, 6).map((x: any) => ({ name: nameOf(x), when: when(x) }));

      const alerts = [
        { kind: 'dm', label: 'Private messages', count: channels.filter(c => c.kind === 'dm').reduce((n, c) => n + c.unread, 0), view: 'chat',
          items: list(visible.filter((m: any) => chanOf(m.ref) !== 'team' && !mine(m) && !isRead(m)), (m: any) => String(m.sender_name || m.sender_email || ''), (m: any) => String(m.sent_at || '')) },
        { kind: 'chat', label: 'Team messages', count: channels[0].unread, view: 'chat',
          items: list(visible.filter((m: any) => chanOf(m.ref) === 'team' && !mine(m) && !isRead(m)), (m: any) => String(m.sender_name || m.sender_email || ''), (m: any) => String(m.sent_at || '')) },
        { kind: 'task', label: 'Tasks waiting on me', count: onMe.length, view: 'tasks',
          items: list(onMe, (t: any) => String(t.title || ''), (t: any) => String(t.due_at || '')) },
        { kind: 'approval', label: 'Approvals waiting on me', count: awaitingMe.length, view: 'tasks',
          items: list(awaitingMe, (t: any) => String(t.title || ''), (t: any) => String(t.due_at || '')) },
        { kind: 'lead', label: 'New leads in the queue', count: newLeads.length, view: 'leads',
          items: list(newLeads, (l: any) => String(l.name || l.email || ''), (l: any) => String(l.city || l.zip || '')) },
        { kind: 'renewal', label: 'Renewals in the next 30 days', count: renewing.length, view: 'policies',
          items: list(renewing, (x: any) => String(x.p.client_name || ''), (x: any) => (x.d === 0 ? 'today' : 'in ' + x.d + ' days')) },
        { kind: 'lapse', label: 'Lapsed in the last 30 days', count: lapsing.length, view: 'policies',
          items: list(lapsing, (x: any) => String(x.p.client_name || ''), (x: any) => (x.d === 0 ? 'today' : Math.abs(x.d) + ' days ago')) },
        { kind: 'email', label: 'Unread client email', count: unreadMail.length, view: 'email',
          items: list(unreadMail, (m: any) => String(m.from_name || m.from_address || ''), (m: any) => String(m.subject || '')) },
        { kind: 'birthday', label: 'Client birthdays coming up', count: birthdays.length, view: 'clients',
          items: list(birthdays, (x: any) => String(x.c.name || ''), (x: any) => (x.d === 0 ? 'today' : 'in ' + x.d + ' days')) }
      ];

      return j({
        ok: true, me: { email: meEmail, name: meName },
        chat: action === 'task_list' ? [] : chat,
        channels, roster,
        tasks, alerts,
        unread, mine: onMe.length, approvals: awaitingMe.length, open: openAll.length,
        counts: { renewals: renewing.length, lapses: lapsing.length, leads: newLeads.length, email: unreadMail.length, birthdays: birthdays.length },
        ts: new Date().toISOString()
      });
    }

    if (action === 'chat_send') {
      const body = String(b.body || '').trim().slice(0, 4000);
      if (!body) return j({ ok: false, error: 'Nothing to send' });
      const to = String(b.to || '').trim().toLowerCase();
      const chan = to && to !== meEmail ? dmKey(meEmail, to) : 'team';
      const row = await Chat.create({
        body,
        sender_email: meEmail,
        sender_name: meName,
        sent_at: new Date().toISOString(),
        kind: to && to !== meEmail ? 'dm' : String(b.kind || 'chat'),
        ref: chan,
        read_by: JSON.stringify([meEmail])
      });
      return j({ ok: true, id: (row as any)?.id || '', sent_at: (row as any)?.sent_at || '', chan, to });
    }

    if (action === 'chat_read') {
      const only = String(b.ref || '').trim();
      const rows = asArray(await Chat.list());
      let marked = 0;
      for (const m of rows) {
        if (String(m.sender_email || '').toLowerCase() === meEmail) continue;
        if (!canSee(m.ref, meEmail)) continue;
        if (only && chanOf(m.ref) !== chanOf(only)) continue;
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
