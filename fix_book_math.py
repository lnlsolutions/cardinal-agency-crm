# Fix the Cardinal book numbers: current term only, real renewal window, honest carrier count,
# and replace the last hardcoded pipeline and money figures with live values.
import re

FILES = ['ignite.html', 'staff.html']
changes = 0

def rep(s, old, new, label, required=True):
    global changes
    if old in s:
        s = s.replace(old, new)
        changes += 1
        return s
    if required:
        print('  MISS:', label)
    return s

for f in FILES:
    s = open(f, encoding='utf-8').read()

    # 1. Book of business = policies still in term, not every prior term on file
    s = rep(s,
        "const totalPrem=()=>POLICIES.reduce((s,p)=>s+p.premium,0);",
        "const totalPrem=()=>POLICIES.filter(p=>(Number(p.daysOut)||0)>=0).reduce((s,p)=>s+(Number(p.premium)||0),0);\nconst inTerm=()=>POLICIES.filter(p=>(Number(p.daysOut)||0)>=0);\nconst carrierCount=()=>{const set=new Set(POLICIES.map(p=>String(p.carrier||'').trim()).filter(Boolean));return set.size;};",
        'totalPrem')

    # 2. Renewal window must not include expired terms
    s = rep(s,
        "const renew=POLICIES.filter(p=>p.daysOut<=30).sort((a,b)=>a.daysOut-b.daysOut);",
        "const renew=POLICIES.filter(p=>p.daysOut>=0&&p.daysOut<=30).sort((a,b)=>a.daysOut-b.daysOut);",
        'dash renew')

    # 3. Active = still in term (covers both Active and Renewing statuses)
    s = rep(s,
        "const active=POLICIES.filter(p=>String(p.status||'').toLowerCase().indexOf('active')===0);",
        "const active=POLICIES.filter(p=>(Number(p.daysOut)||0)>=0);",
        'dash active')

    # 4. Say what the book actually is
    s = rep(s,
        "['Book of business',money(totalPrem()),POLICIES.length+' policies · '+CLIENTS.length+' clients',''],",
        "['Book of business',money(totalPrem()),active.length+' in force · '+(POLICIES.length-active.length)+' expired on file',''],",
        'book card')

    # 5. Carrier count only counts named carriers
    s = rep(s,
        "['Carriers',new Set(POLICIES.map(p=>p.carrier)).size,'writing for this agency','']",
        "['Carriers',carrierCount()||'\\u2014',carrierCount()?'writing for this agency':'carrier names not in the Epic feed yet','']",
        'carrier card')

    # 6. Policies tab: no invented carrier count, no expired renewals
    s = rep(s,
        "['Total policies',POLICIES.length,'across 12 carriers','']",
        "['Total policies',inTerm().length,'in force today · '+POLICIES.length+' on file','']",
        'policies total')
    s = rep(s,
        "['Renewing in 30 days',POLICIES.filter(p=>p.daysOut<=30).length,'needs a call this week',''],",
        "['Renewing in 30 days',POLICIES.filter(p=>p.daysOut>=0&&p.daysOut<=30).length,'needs a call this week',''],",
        'policies renewing')

    # 7. Pipeline bars and money bars: live numbers or a dash, never invented ones
    s = rep(s,
        "const pipe=[['Quotes issued',69],['Contacted',111],['Bound',32],['Renewals saved',11]];",
        "const _q=(typeof QUOTES!=='undefined'?QUOTES:[]), _l=(typeof LEADS!=='undefined'?LEADS:[]);\n  const pipe=[['Quotes issued',_q.length],['Leads contacted',_l.filter(l=>l.stage&&l.stage!=='Lead').length],['Bound',_q.filter(q=>q.bound).length],['Renewals saved',_l.filter(l=>l.renewal).length]];\n  const _pipeMax=Math.max(1,...pipe.map(p=>p[1]));",
        'pipe bars')
    s = rep(s,
        "document.getElementById('pipeBars').innerHTML=pipe.map(p=>`<div class=\"bar\"><span>${p[0]}</span><div class=\"track\"><div class=\"fill\" style=\"width:${Math.round(p[1]/111*100)}%",
        "document.getElementById('pipeBars').innerHTML=pipe.map(p=>`<div class=\"bar\"><span>${p[0]}</span><div class=\"track\"><div class=\"fill\" style=\"width:${Math.round(p[1]/_pipeMax*100)}%",
        'pipe width')

    s = rep(s,
        "const m=[['Commission earned',money(4820)],['Renewal premium due',money(11920)],['Pending commission',money(2140)],['At risk of lapse',money(1180)]];",
        "const _cm=(typeof COMMISSIONS!=='undefined'?COMMISSIONS:[]);\n  const _earned=_cm.reduce((s,c)=>s+(Number(c.recv)||0),0), _pending=_cm.reduce((s,c)=>s+(Number(c.comm)||0)-(Number(c.recv)||0),0);\n  const _renewPrem=renew.reduce((s,p)=>s+(Number(p.premium)||0),0), _lapse=POLICIES.filter(p=>p.payDue).reduce((s,p)=>s+(Number(p.premium)||0)/12,0);\n  const m=[['Commission earned',_cm.length?money(_earned):'\\u2014'],['Renewal premium due',money(_renewPrem)],['Pending commission',_cm.length?money(_pending):'\\u2014'],['At risk of lapse',money(_lapse)]];",
        'money bars')

    open(f, 'w', encoding='utf-8').write(s)
    print(f, 'done')

print('total replacements', changes)
