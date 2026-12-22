import { createClientFromRequest } from 'npm:@base44/sdk@0.8.68';

/* Cardinal Epic sync through ASNOA Constellations.
   Read only. Never writes back to Epic.
   Auth: a signed-in Ignite user token, or the setup_code for scheduled runs.
   Actions: status | sync | client | contacts | attachments | policies | probe */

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

async function userFromToken(token: string) {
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

const str = (v: any) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : '');

function deepGet(o: any, path: string) {
  return path.split('.').reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o);
}

/* Epic wraps empty values as { nil: true } */
const clean = (v: any) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'object') {
    if (v.nil === true) return '';
    for (const k of ['Value', 'value', 'Text', 'text', 'Name', 'name']) {
      if (typeof v[k] === 'string') return v[k].trim();
    }
  }
  return '';
};

function address(c: any) {
  const a = deepGet(c, 'AccountValue.Address') || {};
  return {
    address: str(a.Street1),
    address2: str(a.Street2),
    city: str(a.City),
    state: str(a.StateOrProvinceCode),
    zip: String(a.ZipOrPostalCode || '').replace(/[^0-9\-]/g, '').slice(0, 10),
    county: str(a.County)
  };
}

function servicing(c: any) {
  const items = deepGet(c, 'ServicingContacts.ServicingRoleItem');
  const list = Array.isArray(items) ? items : (items ? [items] : []);
  return list
    .map((s: any) => [clean(s.Role) || clean(s.Description), clean(s.EmployeeLookupCode)].filter(Boolean).join(' · '))
    .filter(Boolean)
    .join(' | ');
}

function flags(c: any) {
  const on: string[] = [];
  if (c.IsPersonal) on.push('Personal');
  if (c.IsCommercial) on.push('Commercial');
  if (c.IsLifeAndHealth) on.push('Life & Health');
  if (c.IsBenefits) on.push('Benefits');
  if (c.IsBonds) on.push('Bonds');
  if (c.IsFinancialServices) on.push('Financial');
  if (c.IsAgriculture) on.push('Agriculture');
  if (c.IsProspectFlag) on.push('Prospect');
  return on.join(', ');
}

function normEpicClient(c: any) {
  const id = String(c.ClientID || c.ClientGUID || '');
  const business = clean(c.BusinessName);
  const contact = [clean(c.PrimaryContactPrefix), clean(c.PrimaryContactFirst), clean(c.PrimaryContactMiddle), clean(c.PrimaryContactLast), clean(c.PrimaryContactSuffix)]
    .filter(Boolean).join(' ');
  const name = clean(c.AccountName) || business || contact || 'Unnamed account';
  const a = address(c);
  const phoneRaw = clean(c.PrimaryContactNumber) || clean(deepGet(c, 'AccountValue.Number'));
  const digits = String(phoneRaw || '').replace(/[^0-9]/g, '');
  const phone = digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : String(phoneRaw || '');
  const email = clean(c.PrimaryContactEmail) || clean(deepGet(c, 'AccountValue.AccountEmail'));
  const structure = deepGet(c, 'AccountValue.Structure.AgencyStructureItem') || {};
  const notes = clean(deepGet(c, 'AccountValue.Comments'));
  return {
    epic_id: id,
    client_key: `epic-${id}`,
    name,
    email,
    phone,
    address: a.address,
    city: a.city,
    state: a.state,
    zip: a.zip,
    branch: clean(structure.BranchCode),
    status: c.IsProspectFlag ? 'Prospect' : 'Client',
    source: 'Epic via Constellations',
    notes,
    contact_name: contact,
    servicing: servicing(c),
    flags: flags(c),
    lookup_code: clean(c.ClientLookupCode),
    epic_timestamp: clean(c.Timestamp),
    raw_json: JSON.stringify(c).slice(0, 8000)
  };
}

async function cfg(base44: any) {
  const rows = await base44.asServiceRole.entities.IgniteConfig.list('-updated_at', 1, 0);
  const r = (rows && rows[0]) || {};
  return {
    key: str(r.api_key),
    base: (str(r.base_url) || 'https://api.asnoa.com/constellation/v1').replace(/\/+$/, ''),
    code: str(r.setup_code),
    id: r.id
  };
}

async function epicGet(base: string, key: string, path: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(`${base}/${path}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: ctrl.signal
    });
    const text = await r.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { data = null; }
    return { ok: r.ok, status: r.status, data, text: r.ok ? '' : text.slice(0, 200) };
  } catch (e) {
    return { ok: false, status: 0, data: null, text: String((e as any)?.message || e) };
  } finally {
    clearTimeout(t);
  }
}

const POLICY_ROUTES = ['policies', 'policy', 'clients/policies', 'account/policies', 'policy/list'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const base44 = createClientFromRequest(req);
  const b = await req.json().catch(() => ({} as any));
  const action = String(b.action || 'status');
  const c = await cfg(base44);

  const user = await userFromToken(str(b.token));
  const cron = !!c.code && str(b.secret) === c.code;
  if (!user && !cron) return j({ ok: false, error: 'Sign in again' }, 401);
  if (!c.key) return j({ ok: false, error: 'No Epic API key is saved. Open Users, Connections, Epic book.' });

  try {
    if (action === 'status') {
      const clients = await base44.asServiceRole.entities.IgniteClient.list('-updated_date', 1, 0).catch(() => []);
      const pulls = await base44.asServiceRole.entities.IgnitePull.list('-started_at', 1, 0).catch(() => []);
      const probe = await epicGet(c.base, c.key, 'clients?page=1&pageSize=1');
      return j({
        ok: true,
        base: c.base,
        key_present: true,
        key_live: probe.ok,
        key_status: probe.status,
        key_error: probe.text || '',
        last_client: (clients && clients[0] && clients[0].updated_date) || '',
        last_pull: (pulls && pulls[0]) || null
      });
    }

    if (action === 'client') {
      const id = str(b.clientId).replace(/[^0-9A-Za-z\-]/g, '');
      if (!id) return j({ ok: false, error: 'No client id' });
      const [one, contacts, docs] = await Promise.all([
        epicGet(c.base, c.key, `clients/${id}`),
        epicGet(c.base, c.key, `contacts?clientId=${id}`),
        epicGet(c.base, c.key, `clients/${id}/attachments`)
      ]);
      if (!one.ok) return j({ ok: false, error: one.text || 'Epic did not return that client' });
      const raw = (one.data && one.data.data) || one.data || {};
      const contactsOut = ((contacts.data && contacts.data.data) || []).map((x: any) => ({
        name: [clean(x.FirstName), clean(x.LastName)].filter(Boolean).join(' ') || clean(x.AccountName) || 'Contact',
        email: clean(x.Email) || clean(x.EmailAddress),
        phone: clean(x.Phone) || clean(x.PhoneNumber),
        role: clean(x.ContactType) || clean(x.Type) || clean(x.Description),
        raw_id: str(x.ContactID || x.id)
      }));
      const docsOut = ((docs.data && docs.data.data) || []).map((x: any) => ({
        id: str(x.id),
        name: clean(x.fileName) || clean(x.description) || 'Document',
        description: clean(x.description),
        date: clean(x.uploadedDate) || clean(x.createdDate)
      }));
      const row = normEpicClient(raw);
      return j({
        ok: true,
        client: row,
        contacts: contactsOut,
        documents: docsOut,
        contacts_error: contacts.ok ? '' : contacts.text,
        documents_error: docs.ok ? '' : docs.text
      });
    }

    if (action === 'policies') {
      const tried: any[] = [];
      for (const route of POLICY_ROUTES) {
        const r = await epicGet(c.base, c.key, `${route}?page=1&pageSize=1`);
        tried.push({ route, status: r.status });
        if (r.ok && r.data) {
          const rows = Array.isArray(r.data) ? r.data : (Array.isArray(r.data.data) ? r.data.data : []);
          if (rows.length) return j({ ok: true, route, sample: rows[0], tried });
        }
      }
      return j({
        ok: false,
        needs_route: true,
        tried,
        error: 'The Epic key reads clients, contacts and documents, but no policy route answers on this API yet. Policies already in the book are kept, never wiped. Ask ASNOA (Daniel) for the policy endpoint.'
      });
    }

    if (action === 'sync') {
      const started = new Date().toISOString();
      const maxPages = Math.min(Number(b.maxPages) || 40, 2000);
      const fromPage = Math.max(Number(b.fromPage) || 1, 1);
      const toPage = fromPage + maxPages - 1;
      const log = await base44.asServiceRole.entities.IgnitePull.create({
        started_at: started, status: 'running', mode: 'read-only',
        endpoint: c.base, clients: 0, policies: 0, premium_total: 0, notes: '', errors: ''
      });

      const existing = new Map<string, any>();
      for (let skip = 0; skip < 40000; skip += 500) {
        const page = await base44.asServiceRole.entities.IgniteClient.list('epic_id', 500, skip).catch(() => []);
        if (!page || !page.length) break;
        for (const row of page) existing.set(String(row.epic_id || ''), row);
        if (page.length < 500) break;
      }

      const fresh: any[] = [];
      const changed: any[] = [];
      let pages = 0, seen = 0, failed = 0;
      const errors: string[] = [];

      let totalPages = 0;
      let lastPage = fromPage - 1;
      let endReached = false;
      const firstSeen = new Set<string>();
      for (let page = fromPage; page <= toPage; page++) {
        const r = await epicGet(c.base, c.key, `clients?page=${page}&pageSize=10`);
        if (!r.ok) { failed++; errors.push(`page ${page}: ${r.status} ${r.text}`.slice(0, 160)); break; }
        const rows = (r.data && (r.data.data || r.data)) || [];
        if (!Array.isArray(rows) || !rows.length) break;
        pages++;
        lastPage = page;
        for (const raw of rows) {
          const row = normEpicClient(raw);
          if (!row.epic_id) continue;
          seen++;
          const had = existing.get(row.epic_id);
          if (!had) { fresh.push(row); existing.set(row.epic_id, row); }
          else if (String(had.epic_timestamp || '') !== String(row.epic_timestamp || '') || String(had.name || '') !== row.name) changed.push({ id: had.id, ...row });
        }
        const total = (r.data && r.data.meta && r.data.meta.totalPages) || 0;
        if (total) totalPages = total;
        if (total && page >= total) break;
      }

      let created = 0, updated = 0;
      for (let i = 0; i < fresh.length; i += 100) {
        const slice = fresh.slice(i, i + 100);
        try { await base44.asServiceRole.entities.IgniteClient.bulkCreate(slice); created += slice.length; }
        catch (e) { errors.push(String((e as Error).message).slice(0, 120)); }
      }
      for (const row of changed.slice(0, 800)) {
        const { id, ...data } = row;
        try { await base44.asServiceRole.entities.IgniteClient.update(id, data); updated++; }
        catch (e) { errors.push(String((e as Error).message).slice(0, 120)); }
      }

      const mirror = await base44.asServiceRole.entities.IgniteClient.list('epic_id', 5000, 0).catch(() => []);
      const totalClients = (mirror || []).length;
      const done = endReached || (totalPages ? lastPage >= totalPages : pages === 0);
      await base44.asServiceRole.entities.IgnitePull.update(log.id, {
        finished_at: new Date().toISOString(),
        status: errors.length ? 'partial' : (done ? 'ok' : 'running'),
        clients: seen, policies: 0, premium_total: 0,
        endpoint: `${c.base}/clients`,
        notes: `pages ${fromPage}-${lastPage} of ${totalPages || '?'}, new ${created}, updated ${updated}, failed ${failed}, mirror ${totalClients}`,
        errors: errors.slice(0, 5).join(' | ')
      });

      return j({
        ok: true, pages, seen, created, updated, failed,
        book_size: totalClients,
        last_page: lastPage,
        total_pages: totalPages,
        done,
        next_page: done ? 0 : lastPage + 1,
        errors: errors.slice(0, 5),
        note: 'Read-only pull. Epic was not written to. Policies are left untouched because this API does not expose a policy route yet.'
      });
    }

    if (action === 'probe') {
      const out: any[] = [];
      for (const p of ['clients?page=1&pageSize=1', 'contacts?clientId=657872', 'clients/657872', 'clients/657872/attachments', ...POLICY_ROUTES]) {
        const r = await epicGet(c.base, c.key, p);
        out.push({ path: p, status: r.status, ok: r.ok, error: r.text || '' });
      }
      return j({ ok: true, base: c.base, results: out });
    }

    return j({ ok: false, error: 'Unknown action' });
  } catch (e) {
    return j({ ok: false, error: String((e as Error).message || e) });
  }
});
