import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal client activity: one saved feed per client, so logging an email, a call or a note
   from the dashboard is still on the client record tomorrow.
   Actions: add | list
   Rows live in IgniteActivity and are never touched by the Epic pull, which rewrites
   IgniteClient.notes from Epic's own comment field. */

const IGNITE = 'https://superagent-c4c9cb88.base44.app/functions/igniteApi';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
const str = (v: any) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : '');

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

function asArray(r: any): any[] {
  return Array.isArray(r) ? r : (r && r.items) || [];
}

const stamp = (v: any) => {
  const t = Date.parse(str(v));
  return isNaN(t) ? 0 : t;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const action = str(b.action || 'list');

  const user = await authorised(str(b.token));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);

  const meEmail = str((user as any).email).trim().toLowerCase();
  const meName = str((user as any).name || (user as any).email).trim();
  const Rows = base44.asServiceRole.entities.IgniteActivity;

  try {
    if (action === 'add') {
      const body = str(b.body).trim().slice(0, 2000);
      if (!body) return j({ ok: false, error: 'Nothing to log' });
      const row = await Rows.create({
        client_key: str(b.client_key).slice(0, 120),
        client_name: str(b.client_name).slice(0, 200),
        kind: str(b.kind || 'note').slice(0, 40),
        body,
        author_email: meEmail,
        author_name: meName,
        at: str(b.at) || new Date().toISOString(),
        ref: str(b.ref).slice(0, 200)
      });
      return j({ ok: true, id: (row as any)?.id || '' });
    }

    if (action === 'list') {
      const rows = asArray(await Rows.list('-at', 400, 0))
        .sort((a, c) => stamp(c.at) - stamp(a.at));
      const wantKey = str(b.client_key).trim().toLowerCase();
      const wantName = str(b.client_name).trim().toLowerCase();
      const filtered = rows.filter((r) => {
        if (!wantKey && !wantName) return true;
        if (wantKey && str(r.client_key).trim().toLowerCase() === wantKey) return true;
        if (wantName && str(r.client_name).trim().toLowerCase() === wantName) return true;
        return false;
      });
      return j({
        ok: true,
        activity: filtered.slice(0, Number(b.limit) || 300).map((r) => ({
          id: r.id,
          client_key: str(r.client_key),
          client_name: str(r.client_name),
          kind: str(r.kind),
          body: str(r.body),
          author_name: str(r.author_name),
          author_email: str(r.author_email),
          at: str(r.at)
        }))
      });
    }

    return j({ ok: false, error: 'Unknown action' });
  } catch (e) {
    return j({ ok: false, error: String(e).slice(0, 300) });
  }
});
