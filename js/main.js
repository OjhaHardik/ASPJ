/* Allenhouse Admissions 2027-28 — page behaviour (no dependencies) */
(function () {
  'use strict';

  /*
   * FORM DESTINATION
   * api/submit.js (a Vercel function) emails the enquiry to the admissions Gmail
   * inbox; google-apps-script/Code.gs copies those emails into the Google Sheet.
   */
  var FORM_ENDPOINT = '/api/submit';

  /* ---------- Enquiry form ---------- */
  var form = document.getElementById('enquiry-form');
  if (!form) return;

  var formView = document.getElementById('form-view');
  var thanksView = document.getElementById('thanks-view');
  var sendError = document.getElementById('send-error');
  var submitBtn = form.querySelector('.submit-btn');
  var phone = document.getElementById('whatsapp');

  var gradeSelect = document.getElementById('grade');
  var streamGroup = document.getElementById('stream-group');
  var streamSelect = document.getElementById('stream');

  // Class 11 and 12 also ask for a stream. Keep in sync with submit.php and dev-server.js.
  function needsStream(grade) {
    return grade === 'Class 11' || grade === 'Class 12';
  }

  function toggleStream() {
    var show = needsStream(gradeSelect.value);
    streamGroup.hidden = !show;
    if (!show) streamSelect.value = '';
  }
  gradeSelect.addEventListener('change', toggleStream);

  // Text for the thank-you message, e.g. "Class 11 (PCM)".
  function describe(v) {
    return v.stream ? v.grade + ' (' + v.stream + ')' : v.grade;
  }

  var FIELDS = ['firstName', 'lastName', 'grade', 'stream', 'whatsapp', 'email', 'consent'];

  // Keep the WhatsApp field digits-only while typing or pasting.
  phone.addEventListener('input', function () {
    var digits = phone.value.replace(/\D/g, '');
    // Accept "+91 98765 43210" or "091..." typed or pasted: drop the country/trunk prefix.
    if (digits.length > 10 && digits.indexOf('91') === 0) digits = digits.slice(2);
    else if (digits.length > 10 && digits.charAt(0) === '0') digits = digits.slice(1);
    digits = digits.slice(0, 10);
    if (phone.value !== digits) phone.value = digits;
  });

  function readValues() {
    var fd = new FormData(form);
    return {
      firstName: String(fd.get('firstName') || '').trim(),
      lastName: String(fd.get('lastName') || '').trim(),
      grade: gradeSelect.value,
      stream: streamSelect.value,
      whatsapp: String(fd.get('whatsapp') || '').replace(/\D/g, ''),
      email: String(fd.get('email') || '').trim(),
      consent: fd.get('consent') === 'yes',
      website: String(fd.get('website') || '').trim()
    };
  }

  function validate(v) {
    var err = {};
    if (!v.firstName) err.firstName = 'Please enter the first name.';
    if (!v.lastName) err.lastName = 'Please enter the last name.';
    if (!v.grade) err.grade = 'Please select a class.';
    if (needsStream(v.grade) && !v.stream) err.stream = 'Please select a stream.';
    if (!/^[6-9]\d{9}$/.test(v.whatsapp)) err.whatsapp = 'Please enter a valid 10-digit WhatsApp number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) err.email = 'Please enter a valid email address.';
    if (!v.consent) err.consent = 'Please tick the box to agree before submitting.';
    return err;
  }

  function showErrors(err) {
    FIELDS.forEach(function (k) {
      var input = document.getElementById(k);
      var msg = document.getElementById(k + '-error');
      if (msg) msg.textContent = err[k] || '';
      if (input) {
        if (err[k]) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
    });
    var first = FIELDS.filter(function (k) { return err[k]; })[0];
    if (first) document.getElementById(first).focus();
  }

  // Clear a field's error as soon as the visitor fixes it.
  FIELDS.forEach(function (k) {
    var input = document.getElementById(k);
    if (!input) return;
    input.addEventListener(input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input', function () {
      if (input.getAttribute('aria-invalid') !== 'true') return;
      var err = validate(readValues());
      if (!err[k]) {
        input.removeAttribute('aria-invalid');
        document.getElementById(k + '-error').textContent = '';
      }
    });
  });

  function setSending(on) {
    submitBtn.disabled = on;
    submitBtn.textContent = on ? 'Sending...' : 'Submit';
  }

  function showThanks(v) {
    document.getElementById('thanks-name').textContent = v.firstName;
    document.getElementById('thanks-grade').textContent = describe(v);
    formView.hidden = true;
    thanksView.hidden = false;
    thanksView.focus({ preventScroll: true });
    var card = thanksView.closest('.form-card');
    var top = card.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (submitBtn.disabled) return;

    var v = readValues();
    sendError.hidden = true;

    // Honeypot: bots fill the hidden field. Pretend it worked and send nothing.
    if (v.website) { showThanks(v); return; }

    var err = validate(v);
    showErrors(err);
    if (Object.keys(err).length) return;

    var payload = {
      first_name: v.firstName,
      last_name: v.lastName,
      class: v.grade,
      stream: v.stream,
      whatsapp: '+91' + v.whatsapp,
      email: v.email,
      consent: true,
      session: '2027-28',
      source: 'admissions-landing-page',
      page_url: window.location.href,
      website: v.website
    };

    setSending(true);
    fetch(FORM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (res) {
        return res.text().then(function (t) {
          var data = {};
          try { data = t ? JSON.parse(t) : {}; } catch (e) { data = {}; }
          if (!res.ok || data.success !== true) throw new Error(data.message || ('Request failed (' + res.status + ')'));
          return data;
        });
      })
      .then(function () {
        setSending(false);
        showThanks(v);
        // Count the lead in Google Ads (defined in index.html). Only accepted enquiries reach this line.
        if (typeof window.gtag_report_conversion === 'function') window.gtag_report_conversion();
      })
      .catch(function (e) {
        if (window.console) console.error('[Allenhouse enquiry] submit failed:', e);
        setSending(false);
        sendError.hidden = false;
      });
  });

  document.getElementById('reset-btn').addEventListener('click', function () {
    form.reset();
    toggleStream();
    showErrors({});
    sendError.hidden = true;
    thanksView.hidden = true;
    formView.hidden = false;
    document.getElementById('firstName').focus();
  });
})();
