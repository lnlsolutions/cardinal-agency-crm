import json, pathlib, sys, time
from playwright.sync_api import sync_playwright

CARD = pathlib.Path('/app/conversations/6a2d8230efffeedb38c97588/card')
report = {'pages': {}, 'quote': {}, 'errors': []}


def audit_page(pw, name, code, tabs_expected):
    b = pw.chromium.launch(executable_path='/root/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome')
    ctx = b.new_context(viewport={'width': 1440, 'height': 1000})
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:200]))
    page.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text[:200]) if m.type == 'error' else None)
    page.goto((CARD / name).as_uri())
    page.wait_for_timeout(700)
    # unlock
    inp = page.query_selector('#gateCode') or page.query_selector('input')
    if inp:
        inp.fill(code)
        page.keyboard.press('Enter')
        page.wait_for_timeout(900)
    out = {'tabs': {}, 'errors': errs}
    nav = page.query_selector_all('#nav button')
    out['nav_count'] = len(nav)
    for i in range(len(nav)):
        try:
            nav = page.query_selector_all('#nav button')
            label = nav[i].inner_text().strip()
            nav[i].click()
            page.wait_for_timeout(320)
            view = page.evaluate("""() => {
              const v=[...document.querySelectorAll('main > section, main > div[id^=v-]')].filter(x=>x.offsetParent!==null);
              const on=v.find(x=>getComputedStyle(x).display!=='none');
              const el=on||document.body;
              return {id: on?on.id:'?', text: (el.innerText||'').length, buttons: [...el.querySelectorAll('button')].length};
            }""")
            out['tabs'][label] = view
        except Exception as e:
            out['tabs']['tab' + str(i)] = {'error': str(e)[:160]}
    # click every button on the dashboard tab once, catching errors
    nav = page.query_selector_all('#nav button')
    if nav:
        nav[0].click(); page.wait_for_timeout(300)
    clicked = 0
    broken = []
    btns = page.query_selector_all('main button')
    for b_ in btns[:60]:
        try:
            if not b_.is_visible():
                continue
            label = (b_.inner_text() or '')[:40]
            b_.click(timeout=1200)
            clicked += 1
            page.wait_for_timeout(90)
            if page.query_selector('#modal.open, #drawer.open'):
                page.keyboard.press('Escape')
                page.wait_for_timeout(120)
        except Exception as e:
            broken.append(label + ' :: ' + str(e)[:90])
    out['clicked'] = clicked
    out['broken'] = broken
    out['errors'] = errs
    b.close()
    return out


def audit_quote(pw):
    b = pw.chromium.launch(executable_path='/root/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome')
    ctx = b.new_context(viewport={'width': 1280, 'height': 1000})
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:200]))
    page.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text[:200]) if m.type == 'error' else None)
    page.goto((CARD / 'quote.html').as_uri() + '?by=John%20Chleboun&line=Auto')
    page.wait_for_timeout(600)
    page.fill('#f_name', 'Marcus Whitfield')
    page.fill('#f_phone', '(480) 555-0142')
    page.fill('#f_email', 'marcus@example.com')
    page.fill('#f_zip', '85234')
    for k, v in {'year': '2019', 'make': 'Toyota', 'model': 'Camry SE', 'vin': '4T1B11HK5KU123456',
                 'miles': '12000'}.items():
        page.fill('#f_' + k, v)
    page.select_option('#f_prior', 'Yes, continuous')
    page.select_option('#f_viol', 'None')
    page.select_option('#f_sr22', 'No')
    page.select_option('#f_cov', '100/300/100')
    page.wait_for_timeout(300)
    ready = page.eval_on_selector_all('#markets .car', 'els=>els.length')
    # submit to the first two open markets
    sent = 0
    for label in ('Send to API', 'Open portal and submit', 'Request download'):
        btns = page.query_selector_all('#markets button')
        for bt in btns:
            if bt.is_visible() and bt.is_enabled() and label in (bt.inner_text() or ''):
                bt.click()
                sent += 1
                page.wait_for_timeout(150)
                break
    page.wait_for_timeout(9000)
    returned = page.eval_on_selector_all('#markets .ret', 'els=>els.map(e=>e.innerText.split("\\n")[0])')
    compare = page.eval_on_selector('#cmpBox', 'e=>e.innerText.slice(0,200)')
    factors = page.eval_on_selector('#factorPanel', 'e=>e.innerText.replace(/\\n/g," | ").slice(0,300)')
    # choose the first returned quote
    chosen = None
    for bt in page.query_selector_all('#markets button'):
        if bt.is_visible() and (bt.inner_text() or '').strip() == 'Use this quote':
            bt.click(); chosen = True; break
    page.wait_for_timeout(300)
    page.check('#lic')
    page.wait_for_timeout(200)
    btn_state = page.eval_on_selector('#sendBtn', 'e=>({disabled:e.disabled, text:e.innerText})')
    bar = page.eval_on_selector('#barStat', 'e=>e.innerText')
    markets_text = page.eval_on_selector('#markets', 'e=>e.innerText.slice(0,900)')
    try:
        page.click('#sendBtn', timeout=3000)
    except Exception as ex:
        errs.append('send click: ' + str(ex)[:120])
    page.wait_for_timeout(700)
    body = page.eval_on_selector('body', 'e=>e.innerText.slice(0,300)')
    saved = page.evaluate("() => { try { return localStorage.getItem('ignite_quote') ? JSON.parse(localStorage.getItem('ignite_quote')) : null } catch(e){ return 'ERR' } }")
    out = {'markets_rendered': ready, 'sent': sent, 'returned': returned, 'compare': compare,
           'factors': factors, 'chosen': bool(chosen), 'sendBtn': btn_state, 'bar': bar,
           'after_send': body, 'saved_keys': list(saved.keys()) if isinstance(saved, dict) else saved,
           'saved_quotes': len(saved['quotes']) if isinstance(saved, dict) and 'quotes' in saved else None,
           'markets_text': markets_text, 'errors': errs}
    b.close()
    return out


with sync_playwright() as pw:
    try:
        report['pages']['demo'] = audit_page(pw, 'demo.html', 'cardinal2026', 17)
    except Exception as e:
        report['pages']['demo'] = {'error': str(e)[:200]}
    try:
        report['pages']['staff'] = audit_page(pw, 'staff.html', 'andrew2026', 12)
    except Exception as e:
        report['pages']['staff'] = {'error': str(e)[:200]}
    try:
        report['quote'] = audit_quote(pw)
    except Exception as e:
        report['quote'] = {'error': str(e)[:300]}

pathlib.Path('/tmp/audit_report.json').write_text(json.dumps(report, indent=1))
print(json.dumps(report, indent=1)[:6000])
