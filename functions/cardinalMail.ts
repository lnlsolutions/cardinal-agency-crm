import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal mail: Microsoft Graph for Outlook 365.
   Actions: status | saveapp | connect | exchange | sync | send | reply | read
   Inbox only, so Junk, Spam and Deleted Items are never read. */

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
      const url = `${GRAPH}/me/mailFolders/inbox/messages?$top=${Math.min(Number(b.limit) || 25, 50)}`
        + `&$select=id,subject,from,receivedDateTime,bodyPreview,isRead,webLink,hasAttachments,flag`
        + `&$orderby=receivedDateTime desc`;
      const r = await fetch(url, { headers: { Authorization: `Bearer ${t.access_token}`, Prefer: 'outlook.body-content-type="text"' } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return j({ ok: false, error: (d && d.error && d.error.message) || 'Microsoft would not return the inbox' });
      const messages = (d.value || [])
        .filter((m: any) => !BULK.test(String((m.from && m.from.emailAddress && m.from.emailAddress.address) || '')))
        .map((m: any) => ({
          id: m.id, subject: m.subject || '(no subject)',
          from: (m.from && m.from.emailAddress && m.from.emailAddress.name) || '',
          from_address: (m.from && m.from.emailAddress && m.from.emailAddress.address) || '',
          received: m.receivedDateTime, preview: (m.bodyPreview || '').slice(0, 240),
          unread: !m.isRead, flagged: !!(m.flag && m.flag.flagStatus === 'flagged'), link: m.webLink || '',
          has_attachments: !!m.hasAttachments
        }));
      const unread = await fetch(`${GRAPH}/me/mailFolders/inbox?$select=unreadItemCount`, {
        headers: { Authorization: `Bearer ${t.access_token}` }
      }).then((x) => x.json()).catch(() => ({} as any));
      return j({ ok: true, messages, unread: unread.unreadItemCount || 0, mailbox: fields.mailbox || '' });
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
