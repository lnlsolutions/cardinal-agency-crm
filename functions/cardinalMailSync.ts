import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal mail mirror: pulls the whole Outlook 365 mailbox into CardinalMail once, so the
   dashboard reads saved mail instead of asking Microsoft every time.
   Actions:
     sync    pages through Inbox, Sent, Drafts and Spam with no row cap, saves every message,
             and resumes exactly where it stopped when the request budget runs out.
     stored  returns what is already saved, so the page paints instantly with no sync.
   Deleted Items stays out. Junk is pulled so a real client email that got filtered is still
   visible, and it is labelled Spam rather than mixed into the inbox. */

const IGNITE = 'https://superagent-c4c9cb88.base44.app/functions/igniteApi';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPE = 'offline_access User.Read Mail.Read Mail.ReadWrite Mail.Send';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
const str = (v: any) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : '');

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

async function rowsFor(base44: any) {
  const raw = await base44.asServiceRole.entities.CardinalCredential.filter({ provider: 'outlook' });
  return (Array.isArray(raw) ? raw : (raw && raw.items) || []) as any[];
}

async function credential(base44: any, email: string) {
  const rows = await rowsFor(base44);
  const key = str(email).trim().toLowerCase();
  /* only the signed-in person's own mailbox, never a colleague's */
  const mine = rows.find((r) => str(r.saved_by).trim().toLowerCase() === key) || null;
  return { row: mine, fields: parseFields(mine && mine.fields) };
}

async function tokenFromRefresh(f: Fields) {
  const tenant = f.tenant_id || 'organizations';
  const body = new URLSearchParams({
    client_id: f.client_id || '',
    client_secret: f.client_secret || '',
    grant_type: 'refresh_token',
    refresh_token: f.refresh_token || '',
    scope: SCOPE
  });
  const r = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(String(d.error_description || d.error || 'Microsoft did not return a token').split('\n')[0]);
  return d as { access_token: string; refresh_token?: string };
}

async function saveRefresh(base44: any, row: any, email: string, refresh: string) {
  const fields: Fields = {
    ...parseFields(row && row.fields),
    refresh_token: refresh,
    mailbox: parseFields(row && row.fields).mailbox || email
  };
  const attempts: any[] = [JSON.stringify(fields), fields];
  for (const f of attempts) {
    try {
      if (row && row.id) {
        await base44.asServiceRole.entities.CardinalCredential.update(row.id, {
          fields: f, status: 'connected', saved_by: email, last_tested_at: new Date().toISOString()
        });
      } else {
        await base44.asServiceRole.entities.CardinalCredential.create({
          provider: 'outlook', fields: f, status: 'connected', saved_by: email,
          detail: 'Microsoft Graph, full mailbox mirror', last_tested_at: new Date().toISOString()
        });
      }
      return true;
    } catch (_) {}
  }
  return false;
}

const FOLDERS: [string, string][] = [
  ['inbox', 'Inbox'],
  ['sentitems', 'Sent'],
  ['drafts', 'Drafts'],
  ['junkemail', 'Spam']
];

function mapStoredMsg(m: any, folder: string, mailbox: string, owner: string) {
  const fromAddr = str(m && m.from && m.from.emailAddress && m.from.emailAddress.address);
  const fromName = str(m && m.from && m.from.emailAddress && m.from.emailAddress.name);
  const toAddr = (m.toRecipients || []).map((x: any) => x && x.emailAddress && x.emailAddress.address).filter(Boolean).join(', ');
  const outgoing = folder === 'Sent' || folder === 'Drafts';
  return {
    owner_email: owner,
    mailbox: mailbox || owner,
    msg_id: str(m.id),
    folder,
    direction: outgoing ? 'out' : 'in',
    subject: str(m.subject || '(no subject)').slice(0, 300),
    from_address: fromAddr,
    from_name: fromName,
    to_address: str(toAddr).slice(0, 400),
    received: m.receivedDateTime || m.sentDateTime || new Date().toISOString(),
    unread: outgoing ? false : !m.isRead,
    preview: str(m.bodyPreview).slice(0, 400),
    has_attachments: !!m.hasAttachments,
    link: str(m.webLink),
    saved_at: new Date().toISOString()
  };
}

async function storedRows(base44: any, owner: string) {
  const out: any[] = [];
  for (let skip = 0; skip < 40000; skip += 500) {
    const page = await base44.asServiceRole.entities.CardinalMail.list('-received', 500, skip).catch(() => []);
    if (!page || !page.length) break;
    for (const r of page) if (str(r.owner_email) === owner) out.push(r);
    if (page.length < 500) break;
  }
  return out;
}

function shapeMail(rows: any[], owner: string, mailbox: string) {
  const counts: Record<string, number> = { Inbox: 0, Sent: 0, Drafts: 0, Spam: 0 };
  for (const r of rows) {
    const f = str(r.folder || 'Inbox');
    counts[f] = (counts[f] || 0) + 1;
  }
  const unread = rows.filter((r) => r.unread && str(r.folder || 'Inbox') === 'Inbox').length;
  const messages = rows.slice(0, 800).map((r) => ({
    id: r.msg_id, subject: r.subject, from: r.from_name || r.from_address, from_address: r.from_address,
    to_address: r.to_address, received: r.received, unread: !!r.unread, preview: r.preview,
    has_attachments: !!r.has_attachments, link: r.link, folder: str(r.folder || 'Inbox'),
    mailbox: r.mailbox || mailbox
  }));
  return { mailbox: mailbox || owner, counts, total: rows.length, unread, messages };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const action = str(b.action || 'sync');

  const user = await authorised(str(b.token));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);
  const email = str((user as any).email);

  try {
    const { row, fields } = await credential(base44, email);

    if (action === 'stored') {
      const rows = await storedRows(base44, email);
      return j({ ok: true, ready: rows.length > 0, ...shapeMail(rows, email, fields.mailbox || email) });
    }

    if (action === 'status') {
      return j({
        ok: true, connected: !!fields.refresh_token, mailbox: fields.mailbox || '',
        signed_in_as: email
      });
    }

    /* opening a message in the dashboard marks it read in Outlook too, so the next pull
       cannot flip it back to unread */
    if (action === 'read') {
      const id = str(b.id);
      if (!id) return j({ ok: false, error: 'No message id' });
      if (fields.refresh_token) {
        try {
          const t = await tokenFromRefresh(fields);
          await fetch(`${GRAPH}/me/messages/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ isRead: true })
          });
        } catch (_) {}
      }
      const rows = await base44.asServiceRole.entities.CardinalMail.filter({ owner_email: email, msg_id: id }).catch(() => []);
      for (const r of (Array.isArray(rows) ? rows : [])) {
        try { await base44.asServiceRole.entities.CardinalMail.update(r.id, { unread: false }); } catch (_) {}
      }
      return j({ ok: true, id });
    }

    /* saving a draft writes a real Outlook draft, so it is still there tomorrow */
    if (action === 'draft') {
      if (!fields.refresh_token) return j({ ok: false, error: 'Outlook is not connected yet', needs_connect: true });
      const to = str(b.to).trim();
      const subject = str(b.subject).slice(0, 300) || '(no subject)';
      const body = str(b.body);
      if (!body.trim()) return j({ ok: false, error: 'Nothing to save' });
      const t = await tokenFromRefresh(fields);
      const msg: any = {
        subject,
        body: { contentType: 'Text', content: body },
        toRecipients: to.split(/[,;]/).map((x) => x.trim()).filter(Boolean).map((a) => ({ emailAddress: { address: a } }))
      };
      const r = await fetch(`${GRAPH}/me/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(msg)
      });
      const d = await r.json().catch(() => ({} as any));
      if (!r.ok) return j({ ok: false, error: str((d && d.error && d.error.message) || 'Microsoft would not save the draft') });
      const saved = mapStoredMsg({ ...d, subject, bodyPreview: body.slice(0, 400), receivedDateTime: new Date().toISOString(), isRead: true }, 'Drafts', fields.mailbox || email, email);
      try { await base44.asServiceRole.entities.CardinalMail.bulkCreate([saved]); } catch (_) {}
      return j({ ok: true, draft_id: str(d.id), to, subject });
    }

    /* throw away a draft that should never be sent */
    if (action === 'discard') {
      const id = str(b.id);
      if (!id) return j({ ok: false, error: 'No message id' });
      if (fields.refresh_token) {
        try {
          const t = await tokenFromRefresh(fields);
          await fetch(`${GRAPH}/me/messages/${encodeURIComponent(id)}`, {
            method: 'DELETE', headers: { Authorization: `Bearer ${t.access_token}` }
          });
        } catch (_) {}
      }
      const rows = await base44.asServiceRole.entities.CardinalMail.filter({ owner_email: email, msg_id: id }).catch(() => []);
      for (const r of (Array.isArray(rows) ? rows : [])) {
        try { await base44.asServiceRole.entities.CardinalMail.delete(r.id); } catch (_) {}
      }
      return j({ ok: true, discarded: id });
    }

    if (action !== 'sync') return j({ ok: false, error: 'Unknown action' });
    if (!fields.refresh_token) return j({ ok: false, error: 'Outlook is not connected yet', needs_connect: true });

    let t;
    try {
      t = await tokenFromRefresh(fields);
    } catch (e) {
      const msg = str((e as Error).message);
      if (/(tenant|AADSTS50020|AADSTS9002313|AADSTS50059)/i.test(msg) && (fields.tenant_id || '') !== 'common') {
        t = await tokenFromRefresh({ ...fields, tenant_id: 'common' });
      } else if (/invalid_grant|AADSTS50173|AADSTS70008|expired|revoked/i.test(msg)) {
        return j({ ok: false, error: 'The Microsoft sign-in expired. Press Connect Outlook once to renew it.', needs_connect: true });
      } else if (/invalid_client|AADSTS7000215|AADSTS7000218/i.test(msg)) {
        return j({ ok: false, error: 'Microsoft rejected the client secret. Re-paste the secret Value in Users, Connections.' });
      } else {
        return j({ ok: false, error: msg || 'Microsoft would not renew the sign-in', needs_connect: true });
      }
    }
    if (t.refresh_token && t.refresh_token !== fields.refresh_token) await saveRefresh(base44, row, email, t.refresh_token);

    const started = Date.now();
    const BUDGET = 20000;
    const only = str(b.folder);
    const wanted = FOLDERS.filter(([, label]) => !only || label.toLowerCase() === only.toLowerCase());
    const mailbox = fields.mailbox || email;

    const index = new Map<string, any>();
    for (const r of await storedRows(base44, email)) index.set(str(r.msg_id), r);

    let fi = Math.max(Number((b.state && b.state.fi) || 0), 0);
    let next = str(b.state && b.state.next);
    const fresh: any[] = [];
    const touched: any[] = [];
    let seen = 0, more = false, stopped = '';

    while (fi < wanted.length) {
      const [well, label] = wanted[fi];
      let url = next || `${GRAPH}/me/mailFolders/${well}/messages?$top=100`
        + `&$select=id,subject,from,toRecipients,receivedDateTime,sentDateTime,bodyPreview,isRead,isDraft,webLink,hasAttachments`
        + `&$orderby=receivedDateTime desc`;
      while (url) {
        const r = await fetch(url, {
          headers: { Authorization: `Bearer ${t.access_token}`, Prefer: 'outlook.body-content-type="text"' }
        });
        const d = await r.json().catch(() => ({} as any));
        if (!r.ok) {
          stopped = str((d && d.error && d.error.message) || ('Microsoft would not return ' + label)).slice(0, 160);
          url = '';
          break;
        }
        for (const m of (d.value || [])) {
          const mapped = mapStoredMsg(m, label, mailbox, email);
          if (!mapped.msg_id) continue;
          seen++;
          const had = index.get(mapped.msg_id);
          if (!had) {
            fresh.push(mapped);
            index.set(mapped.msg_id, mapped);
          } else if (!!had.unread !== mapped.unread || str(had.folder || '') !== label) {
            touched.push({ id: had.id, unread: mapped.unread, folder: label });
          }
        }
        url = str((d as any)['@odata.nextLink']);
        if (url && Date.now() - started > BUDGET) { more = true; next = url; break; }
      }
      if (more || stopped) break;
      fi++;
      next = '';
    }
    if (fi >= wanted.length) { more = false; next = ''; }

    let created = 0, updated = 0;
    for (let i = 0; i < fresh.length; i += 100) {
      const slice = fresh.slice(i, i + 100);
      try { await base44.asServiceRole.entities.CardinalMail.bulkCreate(slice); created += slice.length; } catch (_) {}
    }
    for (const u of touched.slice(0, 600)) {
      try { await base44.asServiceRole.entities.CardinalMail.update(u.id, { unread: u.unread, folder: u.folder }); updated++; } catch (_) {}
    }

    const rows = await storedRows(base44, email);
    return j({
      ok: true, seen, created, updated, more,
      state: more ? { fi, next } : null,
      error_note: stopped,
      ...shapeMail(rows, email, mailbox)
    });
  } catch (e) {
    return j({ ok: false, error: String(e).slice(0, 300) });
  }
});
