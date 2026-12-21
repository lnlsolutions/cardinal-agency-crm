import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal mail: Microsoft Graph for Outlook 365.
   Actions: status | connect | exchange | sync | send | read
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

async function credential(base44: any, email: string) {
  const raw = await base44.asServiceRole.entities.CardinalCredential.filter({ provider: 'outlook' });
  const rows: any[] = Array.isArray(raw) ? raw : (raw && raw.items) || [];
  const key = String(email || '').toLowerCase();
  const mine = rows.find((r) => String(r.saved_by || '').toLowerCase() === key) || rows[0];
  return { row: mine || null, fields: ((mine && mine.fields) || {}) as Fields };
}

async function saveRefresh(base44: any, row: any, email: string, refresh: string) {
  const fields = { ...((row && row.fields) || {}), refresh_token: refresh, mailbox: (row && row.fields && row.fields.mailbox) || email };
  if (row && row.id) {
    await base44.asServiceRole.entities.CardinalCredential.update(row.id, { fields, status: 'connected', last_tested_at: new Date().toISOString() });
  } else {
    await base44.asServiceRole.entities.CardinalCredential.create({
      provider: 'outlook', fields, status: 'connected', detail: 'Microsoft Graph, inbox only',
      saved_by: email, last_tested_at: new Date().toISOString()
    });
  }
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

const BULK = /no-?reply|do-?not-?reply|donotreply|newsletter|notifications?@|mailer|bounce/i;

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

    if (action === 'connect') {
      if (!fields.client_id) return j({ ok: false, error: 'Save the Azure client ID and secret in Connections first' });
      const redirect = String(b.redirect_uri || 'https://lnlsolutions.github.io/cardinal-agency-crm/oauth.html');
      const tenant = fields.tenant_id || 'organizations';
      const url = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize?`
        + `client_id=${encodeURIComponent(fields.client_id)}`
        + `&response_type=code&response_mode=query`
        + `&redirect_uri=${encodeURIComponent(redirect)}`
        + `&scope=${encodeURIComponent(SCOPE)}`
        + `&prompt=select_account&state=${encodeURIComponent(String(b.state || 'cardinal'))}`;
      return j({ ok: true, url });
    }

    if (action === 'exchange') {
      const code = String(b.code || '');
      if (!code) return j({ ok: false, error: 'No authorization code' });
      if (!fields.client_id || !fields.client_secret) return j({ ok: false, error: 'Azure client ID and secret are not saved yet' });
      const redirect = String(b.redirect_uri || 'https://lnlsolutions.github.io/cardinal-agency-crm/oauth.html');
      const tenant = fields.tenant_id || 'organizations';
      const body = new URLSearchParams({
        client_id: fields.client_id, client_secret: fields.client_secret,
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
      if (d.refresh_token) await saveRefresh(base44, row, email, d.refresh_token);
      return j({ ok: true, mailbox, name: who.displayName || '', has_refresh: !!d.refresh_token });
    }

    if (action === 'sync') {
      if (!fields.refresh_token) return j({ ok: false, error: 'Outlook is not connected yet', needs_connect: true });
      const t = await tokenFromRefresh(fields);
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
      return j({ ok: true, mailbox: fields.mailbox || email, messages, unread: unread.unreadItemCount || 0, folder: 'Inbox only' });
    }

    if (action === 'send') {
      if (!fields.refresh_token) return j({ ok: false, error: 'Outlook is not connected yet', needs_connect: true });
      const to = String(b.to || '').trim();
      const subject = String(b.subject || '').trim();
      const text = String(b.body || '');
      if (!to || !subject) return j({ ok: false, error: 'A recipient and a subject are required' });
      const t = await tokenFromRefresh(fields);
      const r = await fetch(`${GRAPH}/me/sendMail`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            subject,
            body: { contentType: 'Text', content: text },
            toRecipients: to.split(/[;,]/).map((a) => ({ emailAddress: { address: a.trim() } })).filter((x) => x.emailAddress.address)
          },
          saveToSentItems: true
        })
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        return j({ ok: false, error: (d && d.error && d.error.message) || 'Microsoft would not send it' });
      }
      return j({ ok: true, sent: true, to });
    }

    if (action === 'read') {
      if (!fields.refresh_token) return j({ ok: false, error: 'Outlook is not connected yet', needs_connect: true });
      const id = String(b.id || '');
      if (!id) return j({ ok: false, error: 'No message id' });
      const t = await tokenFromRefresh(fields);
      const r = await fetch(`${GRAPH}/me/messages/${encodeURIComponent(id)}?$select=id,subject,from,toRecipients,receivedDateTime,body,webLink`, {
        headers: { Authorization: `Bearer ${t.access_token}`, Prefer: 'outlook.body-content-type="text"' }
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return j({ ok: false, error: (d && d.error && d.error.message) || 'Microsoft would not open that message' });
      return j({
        ok: true, id: d.id, subject: d.subject || '',
        from: (d.from && d.from.emailAddress && d.from.emailAddress.name) || '',
        from_address: (d.from && d.from.emailAddress && d.from.emailAddress.address) || '',
        received: d.receivedDateTime, body: ((d.body && d.body.content) || '').slice(0, 12000), link: d.webLink || ''
      });
    }

    return j({ ok: false, error: 'Unknown action' }, 400);
  } catch (ex: any) {
    return j({ ok: false, error: String((ex && ex.message) || ex || 'Something went wrong') });
  }
});
