/* Cardinal lead form: contact first, then service, coverage and best time.
   One screen, no steps. UTM capture, honeypot, no dependencies. */
(function () {
  var API = 'https://superagent-c4c9cb88.base44.app/functions/cardinalLead';
  var qs = new URLSearchParams(location.search);
  var utm = {
    utm_source: qs.get('utm_source') || '',
    utm_medium: qs.get('utm_medium') || '',
    utm_campaign: qs.get('utm_campaign') || '',
  };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function openModal() {
    var m = $('#leadModal');
    if (!m) return;
    m.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    var first = $('#leadForm input[name=name]', m);
    if (first) first.focus();
  }
  function closeModal() {
    var m = $('#leadModal');
    if (!m) return;
    m.classList.remove('on');
    document.documentElement.style.overflow = '';
  }

  function showErr(msg) {
    var e = $('#leadErr');
    if (!e) return;
    e.textContent = msg;
    e.classList.add('on');
  }
  function clearErr() {
    var e = $('#leadErr');
    if (e) e.classList.remove('on');
  }

  // "Covered right now" opens the carrier field only when it can matter.
  function syncCarrier() {
    var form = $('#leadForm');
    if (!form) return;
    var pick = form.querySelector('input[name=covered_now]:checked');
    var wrap = $('#carrierWrap');
    if (!wrap) return;
    var show = !!pick && (pick.value === 'Yes' || pick.value === 'Not sure');
    wrap.style.display = show ? '' : 'none';
    if (!show) {
      var inp = wrap.querySelector('input');
      if (inp) inp.value = '';
    }
  }

  function submit(form) {
    clearErr();
    var fd = new FormData(form);
    var payload = {
      name: fd.get('name') || '',
      phone: fd.get('phone') || '',
      insurance_type: fd.get('insurance_type') || '',
      covered_now: fd.get('covered_now') || '',
      current_carrier: fd.get('current_carrier') || '',
      best_time: fd.get('best_time') || '',
      email: fd.get('email') || '',
      notes: fd.get('notes') || '',
      company_url: fd.get('company_url') || '',
      source: form.getAttribute('data-source') || 'site',
      campaign: form.getAttribute('data-campaign') || '',
      landing: location.pathname.split('/').pop(),
      utm_source: utm.utm_source,
      utm_medium: utm.utm_medium,
      utm_campaign: utm.utm_campaign,
    };

    if (!payload.name || payload.name.trim().length < 2) { showErr('Please add your name.'); focusFirst(form, 'name'); return; }
    if ((payload.phone || '').replace(/\D/g, '').length < 10) { showErr('Please add a phone number we can reach.'); focusFirst(form, 'phone'); return; }
    if (!payload.insurance_type) { showErr('Please pick what you need covered.'); return; }

    var btn = $('button[type=submit]', form);
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }

    fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || 'Something went wrong.');
        var d = $('#leadDone');
        var body = $('#leadFormBody');
        if (d && body) { body.style.display = 'none'; d.style.display = 'block'; }
      })
      .catch(function (e) {
        showErr(e.message || 'Could not send that. Call 480-813-2233.');
        if (btn) { btn.disabled = false; btn.textContent = 'Get my free review'; }
      });
  }

  function focusFirst(form, name) {
    var el = form.querySelector('[name=' + name + ']');
    if (el && el.focus) el.focus();
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    var opener = t.closest('[data-open-lead]');
    if (opener) { e.preventDefault(); openModal(); return; }
    if (t.closest('[data-close-lead]')) { e.preventDefault(); closeModal(); return; }
    var m = $('#leadModal');
    if (m && t === m) closeModal();
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.name === 'covered_now') { clearErr(); syncCarrier(); }
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f && f.id === 'leadForm') { e.preventDefault(); submit(f); }
  });

  document.addEventListener('DOMContentLoaded', function () {
    if (!$('#leadForm')) return;
    syncCarrier();
    if (document.body.getAttribute('data-popup') === '1') {
      try {
        if (!sessionStorage.getItem('card_seen')) {
          setTimeout(function () {
            var m = $('#leadModal');
            if (m && !m.classList.contains('on')) { openModal(); sessionStorage.setItem('card_seen', '1'); }
          }, 12000);
        }
      } catch (err) {}
    }
  });
})();
  // phone lead bar: appears after the hero, hides while the popup is open
  (function () {
    var bar = document.getElementById('leadbar');
    if (!bar) return;
    var modal = document.getElementById('leadModal');
    function sync() {
      var open = modal && modal.classList.contains('on');
      var show = window.scrollY > 620 && !open;
      bar.classList.toggle('on', show);
      bar.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    document.addEventListener('click', function () { setTimeout(sync, 60); });
    sync();
  })();
