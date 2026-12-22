import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* The whole book, uncapped. The snapshot action stops at 200 rows, which is fine for a
   small agency but wrong now that the Epic mirror holds hundreds of accounts and tens of
   thousands of prospect records: prospects must never be counted as clients.
   Actions: book
   Returns real clients only (status Client), every policy, and the counts behind them. */

const IGNITE = 'https://superagent-c4c9cb88.base44.app/functions/igniteApi';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
const str = (v: any) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : '');
const num = (v: any) => {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
};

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

async function all(ent: any, sort: string) {
  const out: any[] = [];
  for (let skip = 0; skip < 40000; skip += 500) {
    const page = await ent.list(sort, 500, skip).catch(() => []);
    if (!page || !page.length) break;
    for (const row of page) out.push(row);
    if (page.length < 500) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const user = await authorised(str(b.token));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);

  try {
    const [clients, policies] = await Promise.all([
      all(base44.asServiceRole.entities.IgniteClient, 'name'),
      all(base44.asServiceRole.entities.IgnitePolicy, '-effective_date')
    ]);

    const real = clients.filter((c) => str(c.status) === 'Client');
    const prospects = clients.length - real.length;

    const shapedClients = real.map((c) => ({
      client_key: str(c.client_key) || ('epic-' + str(c.epic_id)),
      epic_id: str(c.epic_id),
      name: str(c.name) || 'Unnamed',
      city: str(c.city),
      state: str(c.state),
      zip: str(c.zip),
      address: str(c.address),
      email: str(c.email),
      phone: str(c.phone),
      status: str(c.status),
      branch: str(c.branch),
      contact_name: str(c.contact_name),
      servicing: str(c.servicing),
      flags: str(c.flags),
      notes: str(c.notes),
      policy_count: num(c.policy_count),
      premium_total: num(c.premium_total)
    }));

    const shapedPolicies = policies.map((p) => ({
      policy_key: str(p.policy_key),
      client_key: str(p.client_key),
      client_name: str(p.client_name),
      carrier: str(p.carrier),
      policy_number: str(p.policy_number),
      line: str(p.line),
      effective_date: str(p.effective_date),
      expiration_date: str(p.expiration_date),
      premium: num(p.premium),
      status: str(p.status),
      branch: str(p.branch)
    }));

    const active = shapedPolicies.filter((p) => p.status !== 'Expired');

    return j({
      ok: true,
      clients: shapedClients,
      policies: shapedPolicies,
      counts: {
        clients: shapedClients.length,
        prospects,
        mirror_total: clients.length,
        policies: shapedPolicies.length,
        policies_active: active.length,
        policies_expired: shapedPolicies.length - active.length,
        premium_active: active.reduce((s, p) => s + p.premium, 0),
        premium_all: shapedPolicies.reduce((s, p) => s + p.premium, 0),
        carriers: new Set(active.map((p) => p.carrier).filter(Boolean)).size
      },
      generated_at: new Date().toISOString()
    });
  } catch (e) {
    return j({ ok: false, error: String(e).slice(0, 300) });
  }
});
