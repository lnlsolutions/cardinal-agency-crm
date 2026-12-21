/* Cardinal lead form: two steps, UTM capture, honeypot, no dependencies. */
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
    if (!m) { location.href = 'cardinal-quote.html'; return; }
    m.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    var first = $('.opt span', m);
    if (first) first.focus();
  }
  function closeModal() {
    var m = $('#leadModal');
    if (!m) return;
    m.classList.remove('on');
    document.documentElement.style.overflow = '';
  }

  function setStep(n) {
    $$('.step1').forEach(function (el) { el.style.display = n === 1 ? '' : 'none'; });
    $$('.step2').forEach(function (el) { el.style.display = n === 2 ? '' : 'none'; });
    $$('.steps-dots i').forEach(function (el, i) { el.classList.toggle('on', i < n); });
    var box = $('.sheet');
    if (box) box.scrollTop = 0;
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

  function submit(form) {
    clearErr();
    var fd = new FormData(form);
    var payload = {
      name: fd.get('name') || '',
      phone: fd.get('phone') || '',
      email: fd.get('email') || '',
      insurance_type: fd.get('insurance_type') || '',
      how_soon: fd.get('how_soon') || '',
      best_time: fd.get('best_time') || '',
      zip: fd.get('zip') || '',
      notes: fd.get('notes') || '',
      company_url: fd.get('company_url') || '',
      source: form.getAttribute('data-source') || 'site',
      campaign: form.getAttribute('data-campaign') || '',
      landing: location.pathname.split('/').pop(),
      utm_source: utm.utm_source,
      utm_medium: utm.utm_medium,
      utm_campaign: utm.utm_campaign,
    };
    if (!payload.name || payload.name.trim().length < 2) { setStep(2); showErr('Please add your name.'); return; }
    if ((payload.phone || '').replace(/\D/g, '').length < 10) { setStep(2); showErr('Please add a phone number we can reach.'); return; }
    if (!payload.insurance_type) { setStep(1); showErr('Please pick what you need covered.'); return; }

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
        else { form.innerHTML = '<div style="text-align:center;padding:20px 0"><b>Got it.</b><br>John will call you.</div>'; }
      })
      .catch(function (e) {
        showErr(e.message || 'Could not send that. Call 480-813-2233.');
        if (btn) { btn.disabled = false; btn.textContent = 'Request my review'; }
      });
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    var opener = t.closest('[data-open-lead]');
    if (opener) { e.preventDefault(); openModal(); return; }
    if (t.closest('[data-close-lead]')) { e.preventDefault(); closeModal(); return; }
    if (t.closest('#leadNext')) {
      e.preventDefault();
      var form = $('#leadForm');
      var type = form && form.querySelector('input[name=insurance_type]:checked');
      if (!type) { showErr('Pick what you need covered to continue.'); return; }
      clearErr();
      setStep(2);
      return;
    }
    if (t.closest('#leadBack')) { e.preventDefault(); clearErr(); setStep(1); return; }
    var m = $('#leadModal');
    if (m && t === m) closeModal();
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f && f.id === 'leadForm') { e.preventDefault(); submit(f); }
  });

  document.addEventListener('DOMContentLoaded', function () {
    if (!$('#leadForm')) return;
    setStep(1);
    // On the ad landing page the form is the page, so open it straight away.
    if (document.body.getAttribute('data-auto-open') === '1') setTimeout(openModal, 400);
    // On the main site, offer the consultation once per session.
    else if (document.body.getAttribute('data-popup') === '1') {
      try {
        if (!sessionStorage.getItem('card_seen')) {
          setTimeout(function () {
            if (!$('#leadModal.on')) { openModal(); sessionStorage.setItem('card_seen', '1'); }
          }, 12000);
        }
      } catch (err) {}
    }
  });
})();
