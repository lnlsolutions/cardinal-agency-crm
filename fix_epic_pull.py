# Make the Epic client sync resumable: run a page window per call, save as it goes,
# and report the total pages so the caller knows how many batches remain.
import io

p = 'functions/igniteEpic.ts'
s = io.open(p, encoding='utf-8').read()

def rep(old, new, label):
    global s
    assert old in s, 'MISS: ' + label
    s = s.replace(old, new, 1)

# 1. page window from the request
rep("      const maxPages = Math.min(Number(b.maxPages) || 400, 2000);",
    """      const maxPages = Math.min(Number(b.maxPages) || 40, 2000);
      const fromPage = Math.max(Number(b.fromPage) || 1, 1);
      const toPage = fromPage + maxPages - 1;""",
    'window')

# 2. loop over the window, remember total pages, and write each page as it arrives
rep("""      for (let page = 1; page <= maxPages; page++) {
        const r = await epicGet(c.base, c.key, `clients?page=${page}&pageSize=10`);
        if (!r.ok) { failed++; errors.push(`page ${page}: ${r.status} ${r.text}`.slice(0, 160)); break; }
        const rows = (r.data && (r.data.data || r.data)) || [];
        if (!Array.isArray(rows) || !rows.length) break;
        pages++;
        for (const raw of rows) {
          const row = normEpicClient(raw);
          if (!row.epic_id) continue;
          seen++;
          const had = existing.get(row.epic_id);
          if (!had) fresh.push(row);
          else if (String(had.epic_timestamp || '') !== String(row.epic_timestamp || '') || String(had.name || '') !== row.name) changed.push({ id: had.id, ...row });
        }
        const total = (r.data && r.data.meta && r.data.meta.totalPages) || 0;
        if (total && page >= total) break;
      }""",
    """      let totalPages = 0;
      let lastPage = fromPage - 1;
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
      }""",
    'window loop')

# 3. save this window immediately so a timeout cannot lose it, and report the window back
rep("""      const totalClients = (await base44.asServiceRole.entities.IgniteClient.list('epic_id', 1, 0).catch(() => [])).length;
      await base44.asServiceRole.entities.IgnitePull.update(log.id, {
        finished_at: new Date().toISOString(),
        status: errors.length ? 'partial' : 'ok',
        clients: seen, policies: 0, premium_total: 0,
        endpoint: `${c.base}/clients`,
        notes: `pages ${pages}, new ${created}, updated ${updated}, failed ${failed}`,
        errors: errors.slice(0, 5).join(' | ')
      });""",
    """      const mirror = await base44.asServiceRole.entities.IgniteClient.list('epic_id', 5000, 0).catch(() => []);
      const totalClients = (mirror || []).length;
      const done = totalPages ? lastPage >= totalPages : pages === 0;
      await base44.asServiceRole.entities.IgnitePull.update(log.id, {
        finished_at: new Date().toISOString(),
        status: errors.length ? 'partial' : (done ? 'ok' : 'running'),
        clients: seen, policies: 0, premium_total: 0,
        endpoint: `${c.base}/clients`,
        notes: `pages ${fromPage}-${lastPage} of ${totalPages || '?'}, new ${created}, updated ${updated}, failed ${failed}, mirror ${totalClients}`,
        errors: errors.slice(0, 5).join(' | ')
      });""",
    'save window')

io.open(p, 'w', encoding='utf-8').write(s)
print('igniteEpic.ts patched')
