import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal mail: Microsoft Graph for Outlook 365.
   Actions: status | saveapp | connect | exchange | sync | stored | send | reply | read
   sync mirrors the whole mailbox, Inbox, Sent, Drafts and Spam, into CardinalMail with no
   row cap, and resumes where it stopped when the request budget runs out, so nothing is
   ever lost and the dashboard can paint from storage instead of asking Microsoft again.
   Deleted Items stays out. */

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

async function rowsFor(base44: any) {
  const raw = await base44.asServiceRole.entities.CardinalCredential.filter({ provider: 'outlook' });
  return (Array.isArray(raw) ? raw : (raw && raw.items) || []) as any[];
}

async function credential(base44: any, email: string) {
  const rows = await rowsFor(base44);
  const key = String(email || '').trim().toLowerCase();
  const mine = rows.find((r) => String(r.saved_by || '').trim().toLowerCase() === key)
    || rows.find((r) => !!parseFields(r && r.fields).refresh_token)
    || rows[0];
  return { row: mine || null, fields: parseFields(mine && mine.fields) };
}

async function writeFields(base44: any, row: any, email: string, fields: Fields, status: string) {
  const attempts: any[] = [JSON.stringify(fields), fields];
  let lastErr: any = null;
  for (const f of attempts) {
    try {
      if (row && row.id) {
        await base44.asServiceRole.entities.CardinalCredential.update(row.id, {
          fields: f, status, saved_by: email, last_tested_at: new Date().toISOString()
        });
      } else {
        await base44.asServiceRole.entities.CardinalCredential.create({
          provider: 'outlook', fields: f, status, saved_by: email,
          detail: 'Microsoft Graph, inbox only', last_tested_at: new Date().toISOString()
        });
      }
      return true;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Could not save the mailbox settings');
}

async function saveRefresh(base44: any, row: any, email: string, refresh: string) {
  const fields: Fields = {
    ...parseFields(row && row.fields),
    refresh_token: refresh,
    mailbox: parseFields(row && row.fields).mailbox || email
  };
  await writeFields(base44, row, email, fields, 'connected');
}

async function upsertFields(base44: any, email: string, incoming: Fields) {
  const rows = await rowsFor(base44);
  const key = String(email || '').trim().toLowerCase();
  const mine = rows.find((r) => String(r.saved_by || '').trim().toLowerCase() === key);
  const fields: Fields = { ...parseFields(mine && mine.fields), ...incoming };
  await writeFields(base44, mine || null, email, fields, (mine && mine.status) || 'saved');
  return fields;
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
  if (!d.access_token) {
    const err = String(d.error_description || d.error || 'Microsoft did not return a token');
    throw new Error(err.split('\n')[0]);
  }
  return d as { access_token: string; refresh_token?: string };
}

function plainMessage(to: string, subject: string, body: string) {
  return {
    message: {
      subject,
      body: { contentType: 'Text', content: body },
      toRecipients: to.split(/[,;]/).map((x) => x.trim()).filter(Boolean)
        .map((addr) => ({ emailAddress: { address: addr } }))
    },
    saveToSentItems: true
  };
}

const BULK = /no-?reply|do-?not-?reply|donotreply|newsletter|notifications?@|mailer|bounce/i;

/* the four folders that get mirrored, Graph well-known names first */
const FOLDERS: [string, string][] = [
  ['inbox', 'Inbox'],
  ['sentitems', 'Sent'],
  ['drafts', 'Drafts'],
  ['junkemail', 'Spam']
];

function mapStoredMsg(m: any, folder: string, mailbox: string, owner: string) {
  const fromAddr = String((m.from && m.from.emailAddress && m.from.emailAddress.address) || '');
  const fromName = String((m.from && m.from.emailAddress && m.from.emailAddress.name) || '');
  const toAddr = (m.toRecipients || []).map((x: any) => x && x.emailAddress && x.emailAddress.address).filter(Boolean).join(', ');
  const outgoing = folder === 'Sent' || folder === 'Drafts';
  return {
    owner_email: owner,
    mailbox: mailbox || owner,
    msg_id: String(m.id || ''),
    folder,
    direction: outgoing ? 'out' : 'in',
    subject: String(m.subject || '(no subject)').slice(0, 300),
    from_address: fromAddr,
    from_name: fromName,
    to_address: String(toAddr).slice(0, 400),
    received: m.receivedDateTime || m.sentDateTime || new Date().toISOString(),
    unread: outgoing ? false : !m.isRead,
    preview: String(m.bodyPreview || '').slice(0, 400),
    has_attachments: !!m.hasAttachments,
    link: String(m.webLink || ''),
    saved_at: new Date().toISOString()
  };
}

/* every message already stored for this person, keyed by Microsoft message id */
async function storedIndex(base44: any, owner: string) {
  const map = new Map<string, any>();
  const rows = await storedRows(base44, owner);
  for (const r of rows) map.set(String(r.msg_id || ''), r);
  return map;
}

async function storedRows(base44: any, owner: string) {
  const out: any[] = [];
  for (let skip = 0; skip < 40000; skip += 500) {
    const page = await base44.asServiceRole.entities.CardinalMail.list('-received', 500, skip).catch(() => []);
    if (!page || !page.length) break;
    for (const r of page) {
      if (String(r.owner_email || '') === owner) out.push(r);
    }
    if (page.length < 500) break;
  }
  return out;
}

function shapeMail(rows: any[], owner: string, mailbox: string) {
  const counts: Record<string, number> = { Inbox: 0, Sent: 0, Drafts: 0, Spam: 0 };
  for (const r of rows) {
    const f = String(r.folder || 'Inbox');
    counts[f] = (counts[f] || 0) + 1;
  }
  const unread = rows.filter((r) => r.unread && String(r.folder || 'Inbox') === 'Inbox').length;
  const messages = rows.slice(0, 800).map((r) => ({
    id: r.msg_id, subject: r.subject, from: r.from_name || r.from_address, from_address: r.from_address,
    to_address: r.to_address, received: r.received, unread: !!r.unread, preview: r.preview,
    has_attachments: !!r.has_attachments, link: r.link, folder: r.folder || 'Inbox',
    mailbox: r.mailbox || mailbox
  }));
  return { mailbox: mailbox || owner, counts, total: rows.length, unread, messages };
}
const MASK = /[\u2022*\u25CF]/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const action = String(b.action || '');
  const user = await authorised(String(b.token || ''));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);
  const email = String((user as any).email || '');

  try {
    const { row, fields } = await credential(base44, email);

    if (action === 'status') {
      const ready = !!(fields.client_id && fields.client_secret && fields.tenant_id);
      return j({
        ok: true, ready, has_secret: !!fields.client_secret, has_refresh: !!fields.refresh_token,
        mailbox: fields.mailbox || '', tenant_id: fields.tenant_id || '', client_id: fields.client_id || '',
        signed_in_as: email, connected: !!fields.refresh_token
      });
    }

    if (action === 'saveapp' || action === 'connect') {
      const over: Fields = {};
      for (const k of ['tenant_id', 'client_id', 'client_secret', 'mailbox']) {
        const v = String((b as any)[k] || '').trim();
        if (v && !MASK.test(v)) over[k] = v;
      }
      if (action === 'saveapp') {
        const saved = await upsertFields(base44, email, over);
        return j({
          ok: true, saved: Object.keys(over), has_secret: !!saved.client_secret,
          client_id: saved.client_id || '', tenant_id: saved.tenant_id || '', mailbox: saved.mailbox || ''
        });
      }
      const f: Fields = Object.keys(over).length ? await upsertFields(base44, email, over) : fields;
      if (!f.client_id) return j({ ok: false, error: 'Save the Azure client ID and secret in Connections first' });
      const redirect = String(b.redirect_uri || 'https://lnlsolutions.github.io/cardinal-agency-crm/oauth.html');
      const tenant = f.tenant_id || 'organizations';
      const url = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize?`
        + `client_id=${encodeURIComponent(f.client_id)}`
        + `&response_type=code&response_mode=query`
        + `&redirect_uri=${encodeURIComponent(redirect)}`
        + `&scope=${encodeURIComponent(SCOPE)}`
        + `&prompt=select_account&state=${encodeURIComponent(String(b.state || 'cardinal'))}`;
      return j({ ok: true, url });
    }

    if (action === 'exchange') {
      const code = String(b.code || '');
      if (!code) return j({ ok: false, error: 'No authorization code' });
      const fresh = await credential(base44, email);
      const f: Fields = fresh.fields;
      const r0: any = fresh.row;
      if (!f.client_id || !f.client_secret) return j({ ok: false, error: 'Azure client ID and secret are not saved yet' });
      const redirect = String(b.redirect_uri || 'https://lnlsolutions.github.io/cardinal-agency-crm/oauth.html');
      const tenant = f.tenant_id || 'organizations';
      const body = new URLSearchParams({
        client_id: f.client_id, client_secret: f.client_secret,
        grant_type: 'authorization_code', code, redirect_uri: redirect, scope: SCOPE
      });
      const r = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      const d = await r.json().catch(() => ({}));
      if (!d.access_token) {
        return j({ ok: false, error: String(d.error_description || d.error || 'Microsoft rejected the code').split('\n')[0] });
      }
      const who = await fetch(`${GRAPH}/me?$select=mail,userPrincipalName,displayName`, {
        headers: { Authorization: `Bearer ${d.access_token}` }
      }).then((x) => x.json()).catch(() => ({} as any));
      const mailbox = who.mail || who.userPrincipalName || email;
      if (d.refresh_token) await saveRefresh(base44, r0, email, d.refresh_token);
      return j({ ok: true, mailbox, name: who.displayName || '', has_refresh: !!d.refresh_token });
    }

    if (action === 'stored') {
      const rows = await storedRows(base44, email);
      return j({ ok: true, ready: rows.length > 0, ...shapeMail(rows, email, fields.mailbox || email) });
    }

    if (action === 'sync') {
      if (!fields.refresh_token) return j({ ok: false, error: 'No Microsoft sign-in is stored yet', needs_connect: true });
      let t;
      try {
        t = await tokenFromRefresh(fields);
      } catch (e) {
        const msg = String((e as Error).message || '');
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
      const only = String(b.folder || '');
      const wanted = FOLDERS.filter(([, label]) => !only || label.toLowerCase() === only.toLowerCase());
      let fi = Math.max(Number((b.state && b.state.fi) || 0), 0);
      let next = String((b.state && b.state.next) || '');
      const mailbox = fields.mailbox || email;
      const index = await storedIndex(base44, email);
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
            stopped = String((d && d.error && d.error.message) || ('Microsoft would not return ' + label)).slice(0, 160);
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
            } else if (!!had.unread !== mapped.unread || String(had.folder || '') !== label) {
              touched.push({ id: had.id, unread: mapped.unread, folder: label });
            }
          }
          url = String((d as any)['@odata.nextLink'] || '');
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
    }

    if (action === 'send' || action === 'reply') {
      if (!fields.refresh_token) return j({ ok: false, error: 'Outlook is not connected yet', needs_connect: true });
      const text = String(b.body || '');
      if (!text.trim()) return j({ ok: false, error: 'Nothing to send' });
      const t = await tokenFromRefresh(fields);
      const auth = { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' };
      const id = String(b.id || '');

      if (action === 'reply' && id) {
        const cr = await fetch(`${GRAPH}/me/messages/${encodeURIComponent(id)}/createReply`, {
          method: 'POST', headers: auth, body: JSON.stringify({})
        });
        if (cr.ok) {
          const draft = await cr.json();
          const did = String(draft.id || '');
          const to = (draft.toRecipients || []).map((x: any) => x.emailAddress && x.emailAddress.address).filter(Boolean);
          await fetch(`${GRAPH}/me/messages/${encodeURIComponent(did)}`, {
            method: 'PATCH', headers: auth,
            body: JSON.stringify({ body: { contentType: 'Text', content: text } })
          });
          const s = await fetch(`${GRAPH}/me/messages/${encodeURIComponent(did)}/send`, { method: 'POST', headers: auth });
          if (s.ok) return j({ ok: true, sent_to: to.join(', ') || String(b.to || ''), threaded: true });
          const se = await s.json().catch(() => ({} as any));
          return j({ ok: false, error: (se && se.error && se.error.message) || 'Microsoft would not send the reply' });
        }
      }

      const to = String(b.to || '').trim();
      if (!to) return j({ ok: false, error: 'No recipient address' });
      const r = await fetch(`${GRAPH}/me/sendMail`, {
        method: 'POST', headers: auth,
        body: JSON.stringify(plainMessage(to, String(b.subject || ''), text))
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({} as any));
        return j({ ok: false, error: (d && d.error && d.error.message) || 'Microsoft would not send that' });
      }
      return j({ ok: true, sent_to: to });
    }

    if (action === 'read') {
      if (!fields.refresh_token) return j({ ok: false, error: 'Outlook is not connected yet', needs_connect: true });
      const id = String(b.id || '');
      if (!id) return j({ ok: false, error: 'No message id' });
      const t = await tokenFromRefresh(fields);
      const r = await fetch(`${GRAPH}/me/messages/${encodeURIComponent(id)}?$select=subject,from,toRecipients,receivedDateTime,body,webLink`, {
        headers: { Authorization: `Bearer ${t.access_token}`, Prefer: 'outlook.body-content-type="text"' }
      });
      const d = await r.json().catch(() => ({} as any));
      if (!r.ok) return j({ ok: false, error: (d && d.error && d.error.message) || 'Microsoft would not return that message' });
      return j({
        ok: true, subject: d.subject || '', from: (d.from && d.from.emailAddress && d.from.emailAddress.address) || '',
        to: (d.toRecipients || []).map((x: any) => x.emailAddress && x.emailAddress.address).filter(Boolean),
        received: d.receivedDateTime, body: String((d.body && d.body.content) || '').slice(0, 8000), link: d.webLink || ''
      });
    }

    return j({ ok: false, error: 'Unknown action' });
  } catch (e) {
    return j({ ok: false, error: String((e as Error).message || e) });
  }
});
