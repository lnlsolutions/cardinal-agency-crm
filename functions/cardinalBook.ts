import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* The book, read cheaply and honestly.
   Reading all 20,692 client rows on every request tripped the entity rate limit and returned
   half a list, so every read here is a database-side filter that only returns the rows needed.
   Book of record is InsuredMine: 333 active clients, 630 active policies, premium and commission.
   Actions: summary | clients | prospects | policies | payments | recount
   Nothing is estimated: a date, a payment or a claim with no source comes back empty. */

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

/* active clients are one filtered page: 333 rows, no scan */
async function activeClients(base44: any) {
  const page = await base44.asServiceRole.entities.IgniteClient
    .filter({ status: 'Active Client' }, 'name', 500, 0)
    .catch(() => []);
  return Array.isArray(page) ? page : [];
}

async function allPolicies(base44: any) {
  const out: any[] = [];
  for (let skip = 0; skip < 5000; skip += 500) {
    const page = await base44.asServiceRole.entities.IgnitePolicy.list('-effective_date', 500, skip).catch(() => []);
    if (!page || !page.length) break;
    for (const row of page) out.push(row);
    if (page.length < 500) break;
  }
  return out;
}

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

function stateListOf(rows: any[]) {
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const k = str(r.state) || 'Unknown';
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([state, n]) => ({ state, n }))
    .sort((a, b) => b.n - a.n);
}

async function poolStat(base44: any) {
  const rows = await base44.asServiceRole.entities.CardinalBookStat
    .filter({ key: 'prospect_pool' })
    .catch(() => []);
  const row = (Array.isArray(rows) ? rows : [])[0];
  if (!row) return null;
  try {
    return JSON.parse(str(row.value));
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

  const action = str(b.action || 'clients');

  try {
    /* one pass over the pool, only when the import changes */
    if (action === 'recount') {
      let total = 0;
      const states: Record<string, number> = {};
      for (let skip = 0; skip < 40000; skip += 500) {
        const page = await base44.asServiceRole.entities.IgniteClient
          .filter({ status: 'Prospect' }, 'name', 500, skip)
          .catch(() => []);
        if (!page || !page.length) break;
        for (const r of page) {
          total++;
          const k = str(r.state) || 'Unknown';
          states[k] = (states[k] || 0) + 1;
        }
        if (page.length < 500) break;
      }
      const value = JSON.stringify({
        total,
        states: Object.entries(states).map(([state, n]) => ({ state, n })).sort((a, b2) => b2.n - a.n)
      });
      const existing = await base44.asServiceRole.entities.CardinalBookStat.filter({ key: 'prospect_pool' }).catch(() => []);
      const row = (Array.isArray(existing) ? existing : [])[0];
      if (row && row.id) {
        await base44.asServiceRole.entities.CardinalBookStat.update(row.id, { value, at: new Date().toISOString() });
      } else {
        await base44.asServiceRole.entities.CardinalBookStat.create({ key: 'prospect_pool', value, at: new Date().toISOString() });
      }
      return j({ ok: true, total, states: JSON.parse(value).states });
    }

    const clients = (await activeClients(base44)).map(shapeClient);
    const premium = clients.reduce((s, c) => s + c.premium_total, 0);
    const commission = clients.reduce((s, c) => s + c.commission, 0);
    const policyCount = clients.reduce((s, c) => s + c.policy_count, 0);
    const stat = await poolStat(base44);
    const prospects = stat ? num(stat.total) : 0;

    if (action === 'summary') {
      return j({
        ok: true,
        totals: {
          clients: clients.length,
          policies: policyCount,
          premium: Math.round(premium * 100) / 100,
          commission: Math.round(commission * 100) / 100,
          prospects,
          avg_premium: clients.length ? Math.round(premium / clients.length) : 0
        },
        states: stateListOf(clients),
        prospect_states: stat ? stat.states : [],
        generated_at: new Date().toISOString()
      });
    }

    if (action === 'clients') {
      const policies = await allPolicies(base44);
      const byName: Record<string, any[]> = {};
      for (const p of policies) {
        const k = str(p.client_name).trim().toLowerCase();
        if (!k) continue;
        (byName[k] = byName[k] || []).push(p);
      }
      const rows = clients.map((c) => {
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
          prospects
        },
        states: stateListOf(clients),
        generated_at: new Date().toISOString()
      });
    }

    if (action === 'policies') {
      const accounts = clients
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

      const policies = await allPolicies(base44);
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
        accounts,
        detail,
        totals: {
          accounts: accounts.length,
          policies: policyCount,
          premium: Math.round(premium * 100) / 100,
          commission: Math.round(commission * 100) / 100,
          detail_rows: detail.length
        },
        generated_at: new Date().toISOString()
      });
    }

    if (action === 'payments') {
      const accounts = clients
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
        accounts,
        totals: {
          clients: clients.length,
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
      const limit = Math.min(200, Math.max(25, num(b.limit) || 100));

      /* the database does the filtering and the paging, so one request returns one page */
      const query: any = { status: 'Prospect' };
      if (state) query.state = state;

      let rows: any[] = [];
      let partial = false;
      if (letter || q) {
        /* a letter or a search has to look at the rows themselves, so this walks a bounded number of pages */
        const seen: any[] = [];
        let scanned = 0;
        for (let skip = 0; skip < 20000 && seen.length < offset + limit; skip += 500) {
          const page = await base44.asServiceRole.entities.IgniteClient
            .filter(query, 'name', 500, skip)
            .catch(() => []);
          if (!page || !page.length) break;
          scanned += page.length;
          for (const r of page) {
            const name = str(r.name) || 'Unnamed';
            if (letter && name.trim().toUpperCase().charAt(0) !== letter) continue;
            if (q) {
              const hay = (name + ' ' + str(r.city) + ' ' + str(r.state) + ' ' + str(r.phone) + ' ' + str(r.email) + ' ' + str(r.zip)).toLowerCase();
              if (!hay.includes(q)) continue;
            }
            seen.push(r);
            if (seen.length >= offset + limit) break;
          }
          if (page.length < 500) break;
        }
        partial = scanned < (stat ? num(stat.total) : 0);
        rows = seen.slice(offset, offset + limit);
      } else {
        rows = await base44.asServiceRole.entities.IgniteClient
          .filter(query, 'name', limit, offset)
          .catch(() => []);
        rows = Array.isArray(rows) ? rows : [];
      }

      return j({
        ok: true,
        rows: rows.map((r) => ({
          client_key: str(r.client_key),
          name: str(r.name) || 'Unnamed',
          city: str(r.city),
          state: str(r.state),
          zip: str(r.zip),
          phone: str(r.phone),
          email: str(r.email),
          source: str(r.source),
          lookup_code: str(r.lookup_code)
        })),
        offset,
        limit,
        returned: rows.length,
        total: stat ? num(stat.total) : 0,
        states: stat ? stat.states : [],
        pool_total: stat ? num(stat.total) : 0,
        filtered: !!(letter || q || state),
        partial,
        note: partial ? 'Searched the pool from the top until the page filled. Add a state or a letter to narrow it.' : '',
        generated_at: new Date().toISOString()
      });
    }

    return j({ ok: false, error: 'Unknown action: ' + action }, 400);
  } catch (e) {
    return j({ ok: false, error: String((e as Error).message || e).slice(0, 300) }, 500);
  }
});
