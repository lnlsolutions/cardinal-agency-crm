import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* The whole book, uncapped, straight from what is actually integrated.
   Book of record is InsuredMine: 333 active clients, 630 active policies, premium and commission.
   Prospects sit in their own pool and are never counted as clients.
   Actions:
     summary   totals plus the state list behind the filters
     clients   every active client with premium, policy count, commission and next renewal
     prospects paged and filtered prospect pool
     policies  the policy book by account, plus the policy-level rows that carry real dates
     payments  premium and commission by account, for the payments view
   Nothing here invents a date, a payment or a claim: a field with no source comes back empty. */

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
const DAY = 86400000;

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

/* commission is carried inside the notes the InsuredMine import wrote: "Commission $3,525.28 · created ..." */
function commissionOf(row: any) {
  const m = /commission\s*\$?\s*([\d,]+(?:\.\d+)?)/i.exec(str(row.notes));
  if (!m) return 0;
  const n = Number(m[1].replace(/,/g, ''));
  return isNaN(n) ? 0 : n;
}

function daysUntil(date: string) {
  const t = Date.parse(str(date));
  if (isNaN(t)) return null;
  const today = new Date();
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.round((t - midnight) / DAY);
}

function shapeClient(c: any) {
  return {
    client_key: str(c.client_key),
    name: str(c.name) || 'Unnamed',
    city: str(c.city),
    state: str(c.state),
    zip: str(c.zip),
    address: str(c.address),
    email: str(c.email),
    phone: str(c.phone),
    status: str(c.status),
    servicing: str(c.servicing),
    lookup_code: str(c.lookup_code),
    source: str(c.source),
    policy_count: num(c.policy_count),
    premium_total: num(c.premium_total),
    commission: commissionOf(c)
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const user = await authorised(str(b.token));
  if (!user) return j({ ok: false, error: 'Sign in again' }, 401);

  const action = str(b.action || 'clients');

  try {
    const raw = await all(base44.asServiceRole.entities.IgniteClient, 'name');
    const clients = raw.filter((c) => str(c.status) === 'Active Client');
    const prospectRows = raw.filter((c) => str(c.status) === 'Prospect');

    const shaped = clients.map(shapeClient);
    const premium = shaped.reduce((s, c) => s + c.premium_total, 0);
    const commission = shaped.reduce((s, c) => s + c.commission, 0);
    const policyCount = shaped.reduce((s, c) => s + c.policy_count, 0);

    const states: Record<string, number> = {};
    for (const c of shaped) {
      const k = c.state || 'Unknown';
      states[k] = (states[k] || 0) + 1;
    }
    const stateList = Object.entries(states)
      .map(([state, n]) => ({ state, n }))
      .sort((a, b2) => b2.n - a.n);

    if (action === 'summary') {
      return j({
        ok: true,
        totals: {
          clients: shaped.length,
          policies: policyCount,
          premium: Math.round(premium * 100) / 100,
          commission: Math.round(commission * 100) / 100,
          prospects: prospectRows.length,
          avg_premium: shaped.length ? Math.round(premium / shaped.length) : 0
        },
        states: stateList,
        generated_at: new Date().toISOString()
      });
    }

    if (action === 'clients') {
      /* next renewal and lapses come from the policy rows that carry real dates, matched by account name */
      const policies = await all(base44.asServiceRole.entities.IgnitePolicy, '-effective_date');
      const byName: Record<string, any[]> = {};
      for (const p of policies) {
        const k = str(p.client_name).trim().toLowerCase();
        if (!k) continue;
        (byName[k] = byName[k] || []).push(p);
      }
      const rows = shaped.map((c) => {
        const ps = byName[c.name.trim().toLowerCase()] || [];
        let renewalDays: number | null = null;
        let renewalDate = '';
        let lapsed = 0;
        for (const p of ps) {
          if (str(p.status) === 'Expired') { lapsed++; continue; }
          const d = daysUntil(str(p.expiration_date));
          if (d === null || d < 0) continue;
          if (renewalDays === null || d < renewalDays) { renewalDays = d; renewalDate = str(p.expiration_date); }
        }
        return { ...c, renewal_date: renewalDate, renewal_days: renewalDays, lapsed, dated_policies: ps.length };
      });
      return j({
        ok: true,
        clients: rows,
        totals: {
          clients: rows.length,
          policies: policyCount,
          premium: Math.round(premium * 100) / 100,
          commission: Math.round(commission * 100) / 100,
          prospects: prospectRows.length
        },
        states: stateList,
        generated_at: new Date().toISOString()
      });
    }

    if (action === 'policies') {
      const rows = shaped
        .filter((c) => c.policy_count > 0)
        .map((c) => ({
          client_key: c.client_key,
          client_name: c.name,
          state: c.state,
          city: c.city,
          policies: c.policy_count,
          premium: c.premium_total,
          commission: c.commission
        }))
        .sort((a, b2) => b2.premium - a.premium);

      const policies = await all(base44.asServiceRole.entities.IgnitePolicy, '-effective_date');
      const detail = policies.map((p) => ({
        policy_key: str(p.policy_key),
        client_name: str(p.client_name),
        carrier: str(p.carrier),
        policy_number: str(p.policy_number),
        line: str(p.line),
        effective_date: str(p.effective_date),
        expiration_date: str(p.expiration_date),
        premium: num(p.premium),
        status: str(p.status),
        days_out: daysUntil(str(p.expiration_date))
      }));

      return j({
        ok: true,
        accounts: rows,
        detail,
        totals: {
          accounts: rows.length,
          policies: policyCount,
          premium: Math.round(premium * 100) / 100,
          commission: Math.round(commission * 100) / 100,
          detail_rows: detail.length
        },
        generated_at: new Date().toISOString()
      });
    }

    if (action === 'payments') {
      const rows = shaped
        .map((c) => ({
          client_key: c.client_key,
          client_name: c.name,
          state: c.state,
          policies: c.policy_count,
          premium: c.premium_total,
          monthly: Math.round((c.premium_total / 12) * 100) / 100,
          commission: c.commission,
          commission_monthly: Math.round((c.commission / 12) * 100) / 100
        }))
        .sort((a, b2) => b2.commission - a.commission);

      return j({
        ok: true,
        accounts: rows,
        totals: {
          clients: shaped.length,
          policies: policyCount,
          premium: Math.round(premium * 100) / 100,
          monthly_premium: Math.round((premium / 12) * 100) / 100,
          commission: Math.round(commission * 100) / 100,
          commission_monthly: Math.round((commission / 12) * 100) / 100
        },
        billing_feed: false,
        note: 'Premium and commission are the InsuredMine book. Individual invoices, payment dates and balances need the InsuredMine billing export; nothing is estimated here.',
        generated_at: new Date().toISOString()
      });
    }

    if (action === 'prospects') {
      const q = str(b.q).trim().toLowerCase();
      const state = str(b.state).trim().toUpperCase();
      const letter = str(b.letter).trim().toUpperCase();
      const offset = Math.max(0, num(b.offset));
      const limit = Math.min(500, Math.max(25, num(b.limit) || 100));

      let pool = prospectRows.map((c) => ({
        client_key: str(c.client_key),
        name: str(c.name) || 'Unnamed',
        city: str(c.city),
        state: str(c.state),
        zip: str(c.zip),
        phone: str(c.phone),
        email: str(c.email),
        source: str(c.source),
        lookup_code: str(c.lookup_code),
        created: str(c.created_date)
      }));

      if (state) pool = pool.filter((p) => p.state.toUpperCase() === state);
      if (letter) pool = pool.filter((p) => p.name.trim().toUpperCase().charAt(0) === letter);
      if (q) {
        pool = pool.filter((p) =>
          (p.name + ' ' + p.city + ' ' + p.state + ' ' + p.phone + ' ' + p.email + ' ' + p.zip)
            .toLowerCase()
            .includes(q)
        );
      }

      const pstates: Record<string, number> = {};
      for (const p of prospectRows) {
        const k = str(p.state) || 'Unknown';
        pstates[k] = (pstates[k] || 0) + 1;
      }

      return j({
        ok: true,
        total: pool.length,
        offset,
        limit,
        rows: pool.slice(offset, offset + limit),
        pool_total: prospectRows.length,
        states: Object.entries(pstates).map(([state2, n]) => ({ state: state2, n })).sort((a, b2) => b2.n - a.n),
        generated_at: new Date().toISOString()
      });
    }

    return j({ ok: false, error: 'Unknown action: ' + action }, 400);
  } catch (e) {
    return j({ ok: false, error: String((e as Error).message || e).slice(0, 300) }, 500);
  }
});
