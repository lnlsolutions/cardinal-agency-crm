/* Cardinal team layer: team chat, task assignment, call-backs and the notification bell.
   Shared by ignite.html (admin) and staff.html (employee). It injects its own tab, view,
   bell and toasts, so nothing in either page has to be restructured. */
(function () {
  'use strict';

  var FN = 'https://superagent-c4c9cb88.base44.app/functions/cardinalTeam';
  var PEOPLE = [
    { n: 'John Chleboun', e: 'john@cardinalinsurancegrp.com', r: 'Agency owner' },
    { n: 'Andrew Whitehead', e: 'andrew@cardinalinsurancegrp.com', r: 'Producer' },
    { n: 'Amanda Bodenhamer', e: 'office@cardinalinsurancegrp.com', r: 'Associate producer' },
    { n: 'Kelsey (IT)', e: 'lnlsolutions@proton.me', r: 'Platform admin' }
  ];

  var S = {
    chat: [], tasks: [], unread: 0, mine: 0, approvals: 0,
    channels: [], alerts: [], roster: [],
    chan: 'team',
    lastChatId: '', lastTaskTs: '', booted: false, timer: null,
    open: false, busy: false
  };

  /* ---------- small helpers ---------- */
  function tok() { try { return localStorage.getItem('ig_token') || ''; } catch (e) { return ''; } }
  function me() { try { return JSON.parse(localStorage.getItem('ig_user') || '{}') || {}; } catch (e) { return {}; } }
  function myEmail() { return String(me().email || '').toLowerCase(); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function el(id) { return document.getElementById(id); }
  function initials(name) {
    return String(name || '?').trim().split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?';
  }
  function when(iso) {
    var t = Date.parse(String(iso || ''));
    if (!t) return '';
    var d = new Date(t), now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    var hm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (sameDay) return hm;
    var days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000);
    if (days === 1) return 'Yesterday ' + hm;
    if (days > 1 && days < 7) return d.toLocaleDateString([], { weekday: 'short' }) + ' ' + hm;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + hm;
  }
  function api(action, extra, cb) {
    var body = Object.assign({ action: action, token: tok() }, extra || {});
    fetch(FN, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (cb) cb(d || {}); })
      .catch(function () { if (cb) cb({ ok: false }); });
  }
  function teamList() {
    var out = PEOPLE.slice();
    try {
      if (typeof USERS !== 'undefined' && Array.isArray(USERS)) {
        USERS.forEach(function (u) {
          if (!u || !u.email) return;
          var e = String(u.email).toLowerCase();
          if (!out.some(function (p) { return p.e.toLowerCase() === e; })) out.push({ n: u.n || u.email, e: u.email, r: u.role || '' });
        });
      }
    } catch (e) { /* page may not expose USERS */ }
    /* Kelsey is IT and always sits last in the list of names */
    out.sort(function (a, b) {
      var rk = function (p) {
        var e = String(p.e || '').toLowerCase();
        if (e === 'lnlsolutions@proton.me') return 9;
        if (e === 'john@cardinalinsurancegrp.com') return 0;
        if (e === 'andrew@cardinalinsurancegrp.com') return 1;
        if (e === 'office@cardinalinsurancegrp.com') return 2;
        return 5;
      };
      return rk(a) - rk(b);
    });
    return out;
  }
  function nameFor(email) {
    var e = String(email || '').toLowerCase();
    var p = teamList().filter(function (x) { return x.e.toLowerCase() === e; })[0];
    return p ? p.n : (email || 'Unassigned');
  }

  /* ---------- styles ---------- */
  function injectCSS() {
    if (el('tmStyle')) return;
    var css = ''
      + '.tm-wrap{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,.95fr);gap:14px;align-items:start}'
      + '.tm-wrap>div{min-width:0}'
      + '@media(max-width:1000px){.tm-wrap{grid-template-columns:1fr}}'
      + '.tm-msgs{height:min(50vh,480px);overflow:auto;padding:14px 15px;display:flex;flex-direction:column;gap:11px;background:#fff}'
      + '.tm-msg{display:flex;gap:9px;align-items:flex-start}'
      + '.tm-msg.me{flex-direction:row-reverse}'
      + '.tm-av{width:28px;height:28px;border-radius:50%;background:#E8F0FF;color:#1E63F5;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;flex:0 0 auto}'
      + '.tm-msg.me .tm-av{background:#1E63F5;color:#fff}'
      + '.tm-body{background:#F4F6FA;border:1px solid #E2E8F1;border-radius:11px;padding:8px 11px;max-width:78%;font-size:13px;line-height:1.45;color:#101826;white-space:pre-wrap;word-break:break-word}'
      + '.tm-msg.me .tm-body{background:#E8F0FF;border-color:#D3E1FF}'
      + '.tm-meta{font-size:10.5px;color:#6B7A90;font-weight:700;margin-bottom:3px;letter-spacing:.02em}'
      + '.tm-compose{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #E2E8F1;background:#fff;align-items:flex-end}'
      + '.tm-compose textarea{flex:1 1 auto;min-width:0;width:100%;min-height:44px;max-height:150px;resize:vertical;border:1px solid #E2E8F1;border-radius:10px;padding:10px 12px;font:inherit;color:#101826;background:#fff}'
      + '@media(max-width:560px){.tm-compose{flex-wrap:wrap}.tm-compose textarea{flex:1 1 100%}.tm-compose .btn{flex:1 1 100%;justify-content:center}.tm-msgs{height:min(46vh,380px)}}'
      + '.tm-quick{display:flex;gap:6px;flex-wrap:wrap;padding:0 12px 12px;background:#fff}'
      + '.tm-quick button{font-size:11.5px;font-weight:700;border:1px solid #E2E8F1;border-radius:99px;padding:5px 10px;color:#3B4A61;background:#fff}'
      + '.tm-quick button:hover{border-color:#1E63F5;color:#1E63F5}'
      + '.tm-row{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid #EEF2F8}'
      + '.tm-row:last-child{border-bottom:0}'
      + '.tm-tag{font-size:10px;font-weight:800;letter-spacing:.04em;border-radius:99px;padding:3px 7px;background:#E8F0FF;color:#1E63F5;white-space:nowrap;display:inline-block}'
      + '.tm-tag.hi{background:#FDECEA;color:#C0392B}.tm-tag.ok{background:#E7F7F0;color:#1E8A63}'
      + '.tm-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}'
      + '.tm-grid label{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:#3B4A61}'
      + '.tm-grid input,.tm-grid select,.tm-grid textarea{border:1px solid #E2E8F1;border-radius:8px;padding:8px 10px;font:inherit;font-weight:500;color:#101826;background:#fff}'
      + '.tm-grid .wide{grid-column:1/-1}'
      + '@media(max-width:820px){.tm-grid{grid-template-columns:1fr 1fr}}'
      + '#tmBell{position:relative;display:inline-flex;align-items:center;gap:6px}'
      + '.tm-chan{display:flex;gap:6px;overflow-x:auto;padding:8px 10px;border-bottom:1px solid #E4E9F1;background:#F8FAFD}'
      + '.tm-chan button{flex:0 0 auto;border:1px solid #DCE3EE;background:#fff;border-radius:999px;padding:5px 11px;font-size:12px;font-weight:600;color:#3B4A61;cursor:pointer;white-space:nowrap}'
      + '.tm-chan button.on{background:#0F2B46;border-color:#0F2B46;color:#fff}'
      + '.tm-chan button .u{display:inline-block;margin-left:5px;background:#F0685F;color:#fff;border-radius:9px;padding:0 5px;font-size:10px;font-weight:800}'
      + '.tm-al{padding:9px 12px;border-bottom:1px solid #EEF1F6;cursor:pointer}'
      + '.tm-al:hover{background:#F7F9FC}'
      + '.tm-al .t{display:flex;gap:7px;align-items:center;font-size:12.5px;font-weight:700;color:#0F2B46}'
      + '.tm-al .t .n{margin-left:auto;background:#F0685F;color:#fff;border-radius:9px;padding:0 6px;font-size:10.5px;font-weight:800}'
      + '.tm-al .i{font-size:11.5px;color:#6B7A90;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      + '#tmBellBadge{position:absolute;top:-6px;right:-7px;background:#F0685F;color:#fff;font-size:10px;font-weight:800;border-radius:9px;padding:1px 5px;min-width:16px;text-align:center}'
      + '#tmPanel{position:fixed;top:62px;right:16px;width:340px;max-width:92vw;background:#fff;border:1px solid #E2E8F1;border-radius:12px;box-shadow:0 18px 40px rgba(16,24,38,.18);z-index:120;display:none;overflow:hidden}'
      + '#tmPanel.on{display:block}'
      + '#tmPanel .ph{padding:11px 13px;border-bottom:1px solid #E2E8F1;font-size:12px;font-weight:800;display:flex;align-items:center;gap:8px}'
      + '#tmPanel .pr{padding:11px 13px;border-bottom:1px solid #EEF2F8;display:flex;gap:9px;align-items:center;cursor:pointer;font-size:12.5px;color:#101826}'
      + '#tmPanel .pr:hover{background:#F4F6FA}'
      + '#tmPanel .pr .n{margin-left:auto;background:#E8F0FF;color:#1E63F5;font-size:11px;font-weight:800;border-radius:99px;padding:2px 7px}'
      + '#tmToasts{position:fixed;top:14px;right:14px;z-index:200;display:flex;flex-direction:column;gap:8px;max-width:340px}'
      + '.tm-toast{background:#101826;color:#fff;border-radius:11px;padding:11px 13px;font-size:12.5px;line-height:1.4;box-shadow:0 14px 30px rgba(16,24,38,.28);cursor:pointer}'
      + '.tm-toast b{color:#9FC0FF}'
      + '.tm-toast .x{float:right;color:#8FA3BF;font-weight:800;margin-left:10px}';
    var st = document.createElement('style');
    st.id = 'tmStyle'; st.textContent = css;
    document.head.appendChild(st);
  }

  /* ---------- nav tab + view ---------- */
  function injectNav() {
    var nav = el('nav');
    if (!nav || el('navTeam')) return;
    var b = document.createElement('button');
    b.id = 'navTeam';
    b.setAttribute('data-v', 'chat');
    b.innerHTML = '<span class="ic">\u25C9</span><span>Team chat</span>'
      + '<span id="teamBadge" style="display:none;margin-left:auto;background:#F0685F;color:#fff;font-size:10px;font-weight:800;border-radius:9px;padding:1px 6px">0</span>';
    b.addEventListener('click', function (e) { e.preventDefault(); goChat(); });
    var anchor = nav.querySelector('button[data-v="tasks"]');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor.nextSibling);
    else nav.insertBefore(b, nav.firstChild);

    var tb = nav.querySelector('button[data-v="tasks"]');
    if (tb && !tb._tmHooked) {
      tb._tmHooked = true;
      tb.addEventListener('click', function () { setTimeout(renderTaskBoard, 260); });
    }
  }

  function injectView() {
    if (el('v-chat')) return;
    var main = document.querySelector('main.main') || document.querySelector('main');
    if (!main) return;
    var who = teamList().map(function (p) { return p.n.split(' ')[0]; }).join(' \u00b7 ');
    var sec = document.createElement('section');
    sec.className = 'view';
    sec.id = 'v-chat';
    sec.innerHTML = ''
      + '<div class="tm-wrap">'
      + '  <div class="panel" style="margin-top:0">'
      + '    <div class="head"><h2>Team chat</h2><div class="spacer"></div><span class="chip n">' + esc(who) + '</span>'
      + '      <button class="btn sm ghost" type="button" id="tmRefresh">Refresh</button></div>'
      + '    <div class="body" style="padding:0">'
      + '      <div class="tm-chan" id="tmChans"></div>'
      + '      <div class="tm-msgs" id="tmMsgs"></div>'
      + '      <div class="tm-compose">'
      + '        <textarea id="tmInput" placeholder="Message the team. Enter sends, Shift+Enter starts a new line." rows="2"></textarea>'
      + '        <button class="btn blue" type="button" id="tmSend">Send</button>'
      + '      </div>'
      + '      <div class="tm-quick">'
      + '        <button type="button" data-q="Call back needed">Call back needed</button>'
      + '        <button type="button" data-q="Needs your approval">Needs your approval</button>'
      + '        <button type="button" data-q="Quote is ready to review">Quote ready to review</button>'
      + '        <button type="button" data-q="Can you take this one?">Can you take this one?</button>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div>'
      + '    <div class="panel" style="margin-top:0">'
      + '      <div class="head"><h2>Assigned to me</h2><div class="spacer"></div><span class="chip n" id="tmMineCount">0</span></div>'
      + '      <div class="body" id="tmMine" style="max-height:300px;overflow:auto"></div>'
      + '    </div>'
      + '    <div class="panel">'
      + '      <div class="head"><h2>Assign work</h2><div class="spacer"></div><span class="chip n">Task or call back</span></div>'
      + '      <div class="body" id="tmFormChat"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';
    main.appendChild(sec);
    el('tmSend').addEventListener('click', sendChat);
    el('tmRefresh').addEventListener('click', function () { poll(true); markRead(); });
    el('tmInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
    });
    sec.querySelectorAll('.tm-quick button').forEach(function (b) {
      b.addEventListener('click', function () {
        var box = el('tmInput'); box.value = (box.value ? box.value + ' ' : '') + b.getAttribute('data-q'); box.focus();
      });
    });
    el('tmFormChat').innerHTML = taskFormHTML('cf');
    bindTaskForm('cf');
  }

  /* ---------- bell ---------- */
  function injectBell() {
    var top = document.querySelector('.top');
    if (!top || el('tmBell')) return;
    var b = document.createElement('button');
    b.className = 'btn sm ghost';
    b.id = 'tmBell';
    b.type = 'button';
    b.title = 'Notifications';
    b.innerHTML = '\u25C9 <span style="font-weight:700">Alerts</span><span id="tmBellBadge" style="display:none">0</span>';
    b.addEventListener('click', function (e) { e.stopPropagation(); togglePanel(); });
    var av = el('avatarBtn');
    if (av && av.parentNode) av.parentNode.insertBefore(b, av);
    else top.appendChild(b);

    var p = document.createElement('div');
    p.id = 'tmPanel';
    p.innerHTML = '<div class="ph">Notifications <span style="margin-left:auto;font-weight:700;color:#6B7A90;font-size:11px" id="tmPanelTs"></span></div>'
      + '<div id="tmAlerts"></div>';
    document.body.appendChild(p);
    p.addEventListener('click', function (e) {
      var r = e.target && e.target.closest ? e.target.closest('[data-view]') : null;
      if (!r) return;
      var v = r.getAttribute('data-view');
      p.classList.remove('on');
      if (v === 'chat') goChat(); else try { window.go(v); } catch (e) { }
    });
    document.addEventListener('click', function (e) {
      if (!p.contains(e.target) && e.target !== b && !b.contains(e.target)) p.classList.remove('on');
    });

    if (!el('tmToasts')) {
      var t = document.createElement('div'); t.id = 'tmToasts'; document.body.appendChild(t);
    }
  }
  function togglePanel() {
    var p = el('tmPanel'); if (!p) return;
    p.classList.toggle('on');
    if (p.classList.contains('on')) { poll(true); }
  }

  /* ---------- task form ---------- */
  function taskFormHTML(prefix) {
    var opts = teamList().map(function (p) {
      return '<option value="' + esc(p.e) + '">' + esc(p.n) + ' \u00b7 ' + esc(p.r) + '</option>';
    }).join('');
    var p = prefix;
    return ''
      + '<div class="tm-grid">'
      + '  <label class="wide">What needs doing<input id="' + p + 'Title" placeholder="Call back Maria about her renewal"></label>'
      + '  <label>Assign to<select id="' + p + 'Who">' + opts + '</select></label>'
      + '  <label>Type<select id="' + p + 'Kind"><option>Task</option><option>Call back</option><option>Approval</option><option>Reminder</option></select></label>'
      + '  <label>Priority<select id="' + p + 'Pri"><option>Normal</option><option>High</option><option>Low</option></select></label>'
      + '  <label>Client or lead<input id="' + p + 'Client" list="tmClients" placeholder="Start typing a name"></label>'
      + '  <label>Phone<input id="' + p + 'Phone" placeholder="(480) 555-0000"></label>'
      + '  <label>Due<input id="' + p + 'Date" type="date"></label>'
      + '  <label class="wide">Details<textarea id="' + p + 'Detail" rows="2" placeholder="Anything they need to know"></textarea></label>'
      + '</div>'
      + '<div style="margin-top:10px;display:flex;gap:9px;align-items:center;flex-wrap:wrap">'
      + '  <button class="btn blue" type="button" id="' + p + 'Save">Assign it</button>'
      + '  <span id="' + p + 'Msg" style="font-size:11.5px;color:#6B7A90"></span>'
      + '</div>'
      + '<datalist id="tmClients"></datalist>';
  }

  function fillClients() {
    var dl = el('tmClients'); if (!dl) return;
    var names = [];
    try { if (typeof LEADS !== 'undefined' && Array.isArray(LEADS)) names = names.concat(LEADS.map(function (l) { return l.name; })); } catch (e) { }
    try { if (typeof CLIENTS !== 'undefined' && Array.isArray(CLIENTS)) names = names.concat(CLIENTS.map(function (c) { return c.name; })); } catch (e) { }
    names = names.filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 400);
    dl.innerHTML = names.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
  }

  function bindTaskForm(prefix) {
    var p = prefix;
    var save = el(p + 'Save'); if (!save || save._tmBound) return;
    save._tmBound = true;
    save.addEventListener('click', function () {
      var title = (el(p + 'Title').value || '').trim();
      var msg = el(p + 'Msg');
      if (!title) { msg.textContent = 'Give it a title first'; return; }
      var who = el(p + 'Who').value;
      var date = (el(p + 'Date').value || '').trim();
      var due = date ? date + 'T09:00' : '';
      msg.textContent = 'Sending...';
      api('task_create', {
        title: title,
        detail: (el(p + 'Detail').value || '').trim(),
        assignee_email: who,
        assignee_name: nameFor(who),
        kind: el(p + 'Kind').value,
        priority: el(p + 'Pri').value,
        client_name: (el(p + 'Client').value || '').trim(),
        phone: (el(p + 'Phone').value || '').trim(),
        due_at: due
      }, function (d) {
        if (!d.ok) { msg.textContent = d.error || 'Could not save that'; return; }
        msg.textContent = 'Assigned to ' + nameFor(who).split(' ')[0];
        el(p + 'Title').value = ''; el(p + 'Client').value = ''; el(p + 'Phone').value = ''; el(p + 'Detail').value = '';
        el(p + 'Date').value = '';
        poll(true);
        setTimeout(function () { msg.textContent = ''; }, 3500);
      });
    });
  }

  /* ---------- chat ---------- */
  function goChat() {
    try { if (typeof NAV === 'object' && NAV && !NAV.chat) NAV.chat = ['Team chat', 'Internal messages between John, Andrew and Kelsey']; } catch (e) { }
    var ok = false;
    try { if (typeof window.go === 'function') { window.go('chat'); ok = el('v-chat') && el('v-chat').classList.contains('on'); } } catch (e) { }
    if (!ok) {
      document.querySelectorAll('.view').forEach(function (s) { s.classList.remove('on'); });
      document.querySelectorAll('#nav button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === 'chat'); });
      var v = el('v-chat'); if (v) v.classList.add('on');
      var t = el('ttl'), s = el('sub');
      if (t) t.textContent = 'Team chat';
      if (s) s.textContent = 'Internal messages between John, Andrew and Kelsey';
      try { var dr = el('drawer'); if (dr) dr.classList.remove('open'); } catch (e) { }
    }
    S.open = true;
    renderChans(); renderChat(); renderAlerts(); markRead(); fillClients();
    var box = el('tmInput');
    if (box) {
      box.placeholder = S.chan === 'team'
        ? 'Message the team. Enter sends, Shift+Enter starts a new line.'
        : 'Private message to ' + chanLabel(S.chan) + '. Only the two of you can see it.';
      box.focus();
    }
  }

  function chanLabel(ref) {
    var c = (S.channels || []).filter(function (x) { return x.ref === ref; })[0];
    return c ? (c.kind === 'team' ? 'Team chat' : c.label) : 'Team chat';
  }

  function renderChans() {
    var rail = el('tmChans'); if (!rail) return;
    var list = (S.channels && S.channels.length) ? S.channels : [{ ref: 'team', label: 'Team chat', kind: 'team', unread: 0 }];
    rail.innerHTML = list.map(function (c) {
      var on = c.ref === S.chan ? ' on' : '';
      var badge = c.unread ? '<span class="u">' + c.unread + '</span>' : '';
      var icon = c.kind === 'team' ? '\u25C9 ' : '\u2709 ';
      return '<button type="button" class="' + on.trim() + '" data-chan="' + esc(c.ref) + '">' + icon + esc(c.label) + badge + '</button>';
    }).join('');
    rail.querySelectorAll('[data-chan]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.chan = b.getAttribute('data-chan');
        renderChans(); renderChat(); markRead();
        var box = el('tmInput');
        if (box) {
          box.placeholder = S.chan === 'team'
            ? 'Message the team. Enter sends, Shift+Enter starts a new line.'
            : 'Private message to ' + chanLabel(S.chan) + '. Only the two of you can see it.';
          box.focus();
        }
      });
    });
  }

  function renderAlerts() {
    var host = el('tmAlerts'); if (!host) return;
    var list = (S.alerts || []).filter(function (a) { return a && (a.count > 0); });
    if (!list.length) {
      host.innerHTML = '<div style="padding:14px 12px;font-size:12.5px;color:#6B7A90">Nothing needs you right now.</div>';
      return;
    }
    var icon = { dm: '\u2709', chat: '\u25C9', task: '\u2713', approval: '\u2691', lead: '\u25C8', renewal: '\u21BB', lapse: '\u26A0', email: '\u2709', birthday: '\u2605' };
    host.innerHTML = list.map(function (a) {
      var first = (a.items && a.items[0]) ? (a.items[0].name + (a.items[0].when ? ' \u00b7 ' + a.items[0].when : '')) : '';
      var more = a.count > 1 ? ' (+' + (a.count - 1) + ' more)' : '';
      return '<div class="tm-al" data-view="' + esc(a.view || 'dash') + '">'
        + '<div class="t"><span>' + (icon[a.kind] || '\u25C9') + '</span><span>' + esc(a.label) + '</span><span class="n">' + a.count + '</span></div>'
        + (first ? '<div class="i">' + esc(first + more) + '</div>' : '')
        + '</div>';
    }).join('');
  }

  function renderChat() {
    var box = el('tmMsgs'); if (!box) return;
    var inRoom = S.chat.filter(function (m) { return String(m.chan || 'team') === S.chan; });
    if (!inRoom.length) {
      box.innerHTML = '<div style="color:#6B7A90;font-size:12.5px;padding:8px 2px">'
        + (S.chan === 'team'
          ? 'No messages yet. Say something and John and Andrew get a pop-up.'
          : 'No private messages with ' + esc(chanLabel(S.chan)) + ' yet. Anything here stays between the two of you.')
        + '</div>';
      return;
    }
    var mine = myEmail();
    var atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.innerHTML = inRoom.map(function (m) {
      var isMe = String(m.sender_email || '') === mine;
      return '<div class="tm-msg' + (isMe ? ' me' : '') + '">'
        + '<div class="tm-av">' + esc(initials(m.sender_name || m.sender_email)) + '</div>'
        + '<div><div class="tm-meta">' + esc(isMe ? 'You' : (m.sender_name || m.sender_email)) + ' \u00b7 ' + esc(when(m.sent_at)) + '</div>'
        + '<div class="tm-body">' + esc(m.body) + '</div></div></div>';
    }).join('');
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  function sendChat() {
    var box = el('tmInput'); if (!box) return;
    var text = (box.value || '').trim();
    if (!text || S.busy) return;
    S.busy = true;
    var chan = (S.channels || []).filter(function (c) { return c.ref === S.chan; })[0];
    var to = (chan && chan.kind === 'dm') ? chan.with_email : '';
    api('chat_send', to ? { body: text, to: to } : { body: text }, function (d) {
      S.busy = false;
      if (!d.ok) { toast('<b>Team chat</b><br>' + esc(d.error || 'Could not send that')); return; }
      box.value = '';
      poll(true);
    });
  }

  function markRead() {
    if (!tok()) return;
    api('chat_read', { ref: S.chan }, function () { poll(true); });
  }

  /* ---------- tasks ---------- */
  function renderMine() {
    var box = el('tmMine'); if (!box) return;
    var mine = myEmail();
    var list = S.tasks.filter(function (t) { return t.assignee_email === mine && t.status !== 'Done'; });
    var c = el('tmMineCount'); if (c) c.textContent = String(list.length);
    if (!list.length) { box.innerHTML = '<div style="color:#6B7A90;font-size:12.5px">Nothing assigned to you right now.</div>'; return; }
    box.innerHTML = list.map(function (t) {
      return '<div class="tm-row">'
        + '<div style="flex:1;min-width:0">'
        + '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span class="tm-tag' + (t.priority === 'High' ? ' hi' : '') + '">' + esc(t.kind) + '</span>'
        + '<b style="font-size:12.5px">' + esc(t.title) + '</b></div>'
        + '<div style="font-size:11.5px;color:#6B7A90;margin-top:3px">' + esc([t.client_name, t.phone, t.due_at ? 'due ' + esc(when(t.due_at)) : '', 'from ' + (t.created_by_name || '')].filter(Boolean).join(' \u00b7 ')) + '</div>'
        + (t.detail ? '<div style="font-size:12px;color:#3B4A61;margin-top:4px">' + esc(t.detail) + '</div>' : '')
        + '</div>'
        + '<button class="btn sm" type="button" data-done="' + esc(t.id) + '">Done</button>'
        + '</div>';
    }).join('');
    box.querySelectorAll('[data-done]').forEach(function (b) {
      b.addEventListener('click', function () {
        api('task_update', { id: b.getAttribute('data-done'), status: 'Done' }, function () { poll(true); });
      });
    });
  }

  function ensureBoard() {
    var v = el('v-tasks'); if (!v) return null;
    var host = el('tmBoard');
    if (host) return host;
    host = document.createElement('div');
    host.id = 'tmBoard';
    host.innerHTML = ''
      + '<div class="panel" style="margin-top:0">'
      + '  <div class="head"><h2>Assign work</h2><div class="spacer"></div><span class="chip n">John \u00b7 Andrew \u00b7 Kelsey</span></div>'
      + '  <div class="body" id="tmFormTasks"></div>'
      + '</div>'
      + '<div class="panel">'
      + '  <div class="head"><h2>Team work</h2><div class="spacer"></div><span class="chip n" id="tmOpenCount">0 open</span></div>'
      + '  <div class="body" id="tmBoardList"></div>'
      + '</div>'
      + '<div class="panel" id="tmDonePanel" style="display:none">'
      + '  <div class="head"><h2>Recently done</h2></div>'
      + '  <div class="body" id="tmDoneList"></div>'
      + '</div>';
    v.insertBefore(host, v.firstChild);
    el('tmFormTasks').innerHTML = taskFormHTML('tf');
    bindTaskForm('tf');
    return host;
  }

  function paintBoardList() {
    var host = el('tmBoard'); if (!host) return;
    var mine = myEmail();
    var open = S.tasks.filter(function (t) { return t.status !== 'Done'; });
    var done = S.tasks.filter(function (t) { return t.status === 'Done'; }).slice(0, 6);
    var cnt = el('tmOpenCount'); if (cnt) cnt.textContent = open.length + ' open';
    function row(t) {
      var forMe = t.assignee_email === mine;
      var cls = t.priority === 'High' ? ' hi' : (t.status === 'Done' ? ' ok' : '');
      return '<div class="tm-row">'
        + '<div style="flex:1;min-width:0">'
        + '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">'
        + '<span class="tm-tag' + cls + '">' + esc(t.status === 'Done' ? 'Done' : t.kind) + '</span>'
        + '<b style="font-size:12.5px' + (t.status === 'Done' ? ';text-decoration:line-through;color:#6B7A90' : '') + '">' + esc(t.title) + '</b>'
        + (forMe && t.status !== 'Done' ? '<span class="tm-tag">for you</span>' : '')
        + '</div>'
        + '<div style="font-size:11.5px;color:#6B7A90;margin-top:3px">'
        + esc([nameFor(t.assignee_email), t.client_name, t.phone, t.due_at ? 'due ' + when(t.due_at) : '', 'from ' + (t.created_by_name || '')].filter(Boolean).join(' \u00b7 '))
        + '</div>'
        + (t.detail ? '<div style="font-size:12px;color:#3B4A61;margin-top:4px">' + esc(t.detail) + '</div>' : '')
        + (t.note ? '<div style="font-size:11.5px;color:#3B4A61;margin-top:4px;white-space:pre-wrap">' + esc(t.note) + '</div>' : '')
        + '</div>'
        + '<div style="display:flex;gap:6px;flex-shrink:0">'
        + (t.status === 'Done'
          ? '<button class="btn sm ghost" type="button" data-reopen="' + esc(t.id) + '">Reopen</button>'
          : '<button class="btn sm ghost" type="button" data-note="' + esc(t.id) + '">Note</button>'
          + '<button class="btn sm" type="button" data-done="' + esc(t.id) + '">Done</button>')
        + '</div></div>';
    }
    var lb = el('tmBoardList');
    if (lb) lb.innerHTML = open.length ? open.map(row).join('')
      : '<div style="color:#6B7A90;font-size:12.5px">Nothing open. Assign something above and it lands in their Alerts.</div>';
    var dp = el('tmDonePanel'), dl = el('tmDoneList');
    if (dp && dl) {
      dp.style.display = done.length ? '' : 'none';
      dl.innerHTML = done.map(row).join('');
    }
    host.querySelectorAll('[data-done]').forEach(function (b) {
      if (b._tmBound) return; b._tmBound = true;
      b.addEventListener('click', function () {
        api('task_update', { id: b.getAttribute('data-done'), status: 'Done' }, function () { poll(true); });
      });
    });
    host.querySelectorAll('[data-reopen]').forEach(function (b) {
      if (b._tmBound) return; b._tmBound = true;
      b.addEventListener('click', function () {
        api('task_update', { id: b.getAttribute('data-reopen'), status: 'Open' }, function () { poll(true); });
      });
    });
    host.querySelectorAll('[data-note]').forEach(function (b) {
      if (b._tmBound) return; b._tmBound = true;
      b.addEventListener('click', function () {
        var n = window.prompt('Add a note to this task');
        if (!n) return;
        api('task_update', { id: b.getAttribute('data-note'), note: n }, function () { poll(true); });
      });
    });
  }

  function renderTaskBoard() {
    if (!ensureBoard()) return;
    paintBoardList();
  }

  /* ---------- badges, panel, toasts ---------- */
  function newLeadCount() {
    try {
      if (typeof LEADS !== 'undefined' && Array.isArray(LEADS)) {
        return LEADS.filter(function (l) { return String(l.stage || 'Lead') === 'Lead'; }).length;
      }
    } catch (e) { }
    return 0;
  }

  function alertTotal() {
    if (!S.alerts || !S.alerts.length) return S.unread + S.mine + S.approvals;
    return S.alerts.reduce(function (n, a) { return n + (a.count || 0); }, 0);
  }

  function paint() {
    var total = alertTotal();
    var nb = el('teamBadge');
    if (nb) { nb.textContent = String(S.unread); nb.style.display = S.unread ? 'inline-block' : 'none'; }
    var bb = el('tmBellBadge');
    if (bb) { bb.textContent = String(total); bb.style.display = total ? 'inline-block' : 'none'; }
    renderAlerts();
    if (S.open) renderChans();
    var ts = el('tmPanelTs'); if (ts) ts.textContent = S.unread + S.mine + S.approvals ? 'live' : '';
    renderChat(); renderMine();
    var tv = el('v-tasks');
    if (tv && tv.classList.contains('on')) renderTaskBoard();
    else if (el('tmBoard')) paintBoardList();
    if (S.open && S.unread) { /* reading happens in markRead */ }
  }

  function toast(html, onclick) {
    var host = el('tmToasts');
    if (!host) { host = document.createElement('div'); host.id = 'tmToasts'; document.body.appendChild(host); }
    var d = document.createElement('div');
    d.className = 'tm-toast';
    d.innerHTML = html + '<span class="x">\u00d7</span>';
    d.addEventListener('click', function (e) {
      if (e.target && e.target.className === 'x') { d.remove(); return; }
      if (onclick) onclick();
      d.remove();
    });
    host.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.remove(); }, 9000);
    while (host.children.length > 3) host.removeChild(host.firstChild);
  }

  /* ---------- polling ---------- */
  function poll(first) {
    if (!tok()) return;
    api('inbox', {}, function (d) {
      if (!d || !d.ok) return;
      var prevChatId = S.lastChatId;
      var prevTaskTs = S.lastTaskTs;
      S.chat = d.chat || [];
      S.tasks = d.tasks || [];
      S.unread = d.unread || 0;
      S.mine = d.mine || 0;
      S.approvals = d.approvals || 0;
      S.channels = d.channels || [];
      S.alerts = d.alerts || [];
      S.roster = d.roster || [];
      if (!S.channels.some(function (c) { return c.ref === S.chan; })) S.chan = 'team';

      var last = S.chat[S.chat.length - 1];
      var lastTask = S.tasks[0];

      if (first || !prevChatId) {
        S.lastChatId = last ? last.id : '';
        S.lastTaskTs = lastTask ? (lastTask.created_date || '') : '';
      } else {
        var idx = -1;
        for (var i = 0; i < S.chat.length; i++) { if (S.chat[i].id === prevChatId) { idx = i; break; } }
        var fresh = idx >= 0 ? S.chat.slice(idx + 1) : (S.chat.length ? S.chat.slice(-2) : []);
        var mineNow = myEmail();
        fresh.forEach(function (m) {
          if (String(m.sender_email || '') === mineNow) return;
          if (S.open) return;
          var priv = String(m.chan || 'team') !== 'team';
          toast('<b>' + esc(m.sender_name || 'Team') + '</b> ' + (priv ? 'sent you a private message' : 'in Team chat') + '<br>' + esc(String(m.body || '').slice(0, 120)),
            function () { if (priv) { S.chan = m.chan; } goChat(); });
        });
        if (last) S.lastChatId = last.id;

        var mineNew = S.tasks.filter(function (t) {
          return t.assignee_email === mineNow && t.status !== 'Done' && String(t.created_date || '') > String(prevTaskTs || '');
        });
        mineNew.slice(0, 3).forEach(function (t) {
          toast('<b>' + esc(t.created_by_name || 'Someone') + '</b> assigned you<br>' + esc(t.title),
            function () { try { window.go('tasks'); } catch (e) { } });
        });
        if (lastTask) S.lastTaskTs = lastTask.created_date || prevTaskTs;
      }

      paint();
      if (S.open && S.unread) {
        api('chat_read', {}, function (r) { if (r && r.ok) { S.unread = 0; paint(); } });
      }
    });
  }

  function boot() {
    if (S.booted) return;
    S.booted = true;
    injectCSS(); injectNav(); injectView(); injectBell();
    fillClients();
    poll(true);
    S.timer = setInterval(function () { if (tok()) poll(false); }, 15000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && tok()) poll(false); });
    // the pages build their nav on load; make sure our tab survives a rebuild
    setTimeout(function () { injectNav(); }, 2500);
    setTimeout(function () { injectNav(); injectBell(); fillClients(); }, 6000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* expose for the rest of the app */
  window.igTeam = {
    open: goChat,
    assign: function (pre) {
      goChat();
      setTimeout(function () {
        var p = el('cfTitle'); if (!p) return;
        if (pre && pre.title) el('cfTitle').value = pre.title;
        if (pre && pre.client) el('cfClient').value = pre.client;
        if (pre && pre.phone) el('cfPhone').value = pre.phone;
        if (pre && pre.who) el('cfWho').value = pre.who;
        if (pre && pre.kind) el('cfKind').value = pre.kind;
        el('cfTitle').focus();
      }, 250);
    },
    refresh: function () { poll(true); },
    post: function (text, cb) {
      var body = String(text || '').trim(); if (!body) { if (cb) cb({ ok: false }); return; }
      api('chat_send', { body: body }, function (d) { poll(true); if (cb) cb(d || {}); });
    },
    assignNow: function (pre, cb) {
      var who = pre && pre.who ? pre.who : '';
      var person = teamList().filter(function (p) {
        return p.e.toLowerCase() === String(who).toLowerCase()
          || p.n.toLowerCase() === String(who).toLowerCase()
          || p.n.toLowerCase().split(' ')[0] === String(who).toLowerCase();
      })[0];
      api('task_create', {
        title: (pre && pre.title) || '',
        detail: (pre && pre.detail) || '',
        assignee_email: person ? person.e : (pre && pre.assignee_email) || myEmail(),
        assignee_name: person ? person.n : (pre && pre.assignee_name) || '',
        kind: (pre && pre.kind) || 'Task',
        priority: (pre && pre.priority) || 'Normal',
        client_name: (pre && pre.client) || '',
        phone: (pre && pre.phone) || '',
        due_at: (pre && pre.due) || ''
      }, function (d) { poll(true); if (cb) cb(d || {}); });
    },
    done: function (id, cb) {
      if (!id) { if (cb) cb({ ok: false }); return; }
      api('task_update', { id: id, status: 'Done' }, function (d) { poll(true); if (cb) cb(d || {}); });
    },
    snapshot: function () {
      return {
        me: { email: myEmail(), name: (me().name || '') },
        unread: S.unread,
        chat: S.chat.slice(-15).map(function (m) { return [m.sender_name || m.sender_email, String(m.body || '').slice(0, 200), String(m.sent_at || '').slice(0, 16)]; }),
        tasks: S.tasks.slice(0, 40).map(function (t) { return [t.title, t.assignee_name || t.assignee_email, t.kind, t.status, t.priority, t.due_at, t.client_name, t.phone, t.id]; })
      };
    }
  };
})();
