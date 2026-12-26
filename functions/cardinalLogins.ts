import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* The sign-in record, read on its own so a fault in the sign-in writer cannot blank the tab.
   Action: logins
   Returns the real people from IgniteAccess and the real events from IgniteLogin. */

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const user = await authorised(str(b.token));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);

  try {
    const [access, events] = await Promise.all([
      base44.asServiceRole.entities.IgniteAccess.list('name', 100, 0).catch(() => []),
      base44.asServiceRole.entities.IgniteLogin.list('-at', 200, 0).catch(() => [])
    ]);

    const people = (Array.isArray(access) ? access : []).map((u) => ({
      email: str(u.email),
      name: str(u.name) || str(u.email),
      role: str(u.role),
      active: u.active !== false,
      last_login: str(u.last_login)
    }));

    const rows = (Array.isArray(events) ? events : []).map((e) => ({
      at: str(e.at),
      email: str(e.email),
      name: str(e.name) || str(e.email),
      role: str(e.role),
      device: str(e.device),
      method: str(e.method)
    }));

    return j({
      ok: true,
      people,
      events: rows,
      counts: {
        people: people.length,
        events: rows.length,
        last: rows.length ? rows[0].at : ''
      },
      generated_at: new Date().toISOString()
    });
  } catch (e) {
    return j({ ok: false, error: String((e as Error).message || e).slice(0, 200) }, 500);
  }
});
