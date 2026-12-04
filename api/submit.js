/*
 * POST /api/submit  (Vercel serverless function)
 * Validates an admission enquiry and emails it to the admissions Gmail inbox.
 * google-apps-script/Code.gs, running in that Gmail account, then copies each
 * enquiry email into the Google Sheet.
 *
 * Set these in Vercel > Project > Settings > Environment Variables:
 *   GMAIL_USER          the admissions Gmail address (sends the email to itself)
 *   GMAIL_APP_PASSWORD  a Google App Password for that account, not its normal password
 */
const crypto = require('crypto');
const nodemailer = require('nodemailer');

// Keep in sync with the Class and Stream options in index.html.
const CLASSES = ['PG 1', 'PG 2', 'Nursery', 'Prep 1', 'Prep 2'].concat(Array.from({ length: 12 }, (_, i) => 'Class ' + (i + 1)));
const STREAMS = ['Commerce', 'Humanities', 'PCB', 'PCM'];
const STREAM_CLASSES = ['Class 11', 'Class 12'];

// One line of text: no line breaks (they would let a visitor fake extra fields in the email).
const text = (v, max) => String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);

function nowIST() {
  const p = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  let d = req.body;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } }
  if (!d || typeof d !== 'object') return res.status(400).json({ success: false, message: 'Bad request' });

  // Honeypot: real visitors never fill this. Report success, send nothing.
  if (d.website) return res.status(200).json({ success: true });

  const first = text(d.first_name, 60);
  const last = text(d.last_name, 60);
  const cls = text(d.class, 20);
  const stream = text(d.stream, 20);
  const needsStream = STREAM_CLASSES.includes(cls);
  let phone = String(d.whatsapp || '').replace(/\D/g, '');
  if (phone.length === 12 && phone.startsWith('91')) phone = phone.slice(2);
  const email = text(d.email, 120);

  const errors = {};
  if (!first) errors.firstName = 'Please enter the first name.';
  if (!last) errors.lastName = 'Please enter the last name.';
  if (!CLASSES.includes(cls)) errors.grade = 'Please select a class.';
  if (needsStream && !STREAMS.includes(stream)) errors.stream = 'Please select a stream.';
  if (!/^[6-9]\d{9}$/.test(phone)) errors.whatsapp = 'Please enter a valid 10-digit WhatsApp number.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Please enter a valid email address.';
  if (d.consent !== true) errors.consent = 'Consent is required.';
  if (Object.keys(errors).length) return res.status(422).json({ success: false, message: 'Validation failed', errors });

  const user = process.env.GMAIL_USER;
  const pass = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
  if (!user || !pass) {
    console.error('Set GMAIL_USER and GMAIL_APP_PASSWORD in the Vercel environment variables.');
    return res.status(500).json({ success: false, message: 'Email is not configured' });
  }

  // Unique per enquiry: keeps every email in its own Gmail thread and stops the
  // Sheet script from adding the same enquiry twice. Starts with a letter so the
  // Sheet keeps it as text.
  const ref = 'R' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const classLabel = needsStream ? `${cls} (${stream})` : cls;

  // The "Label: value" lines are read by google-apps-script/Code.gs. Keep the labels in step with FIELDS there.
  const body = [
    'New admission enquiry from the website.',
    '',
    `Submitted at: ${nowIST()} IST`,
    `First name: ${first}`,
    `Last name: ${last}`,
    `Class: ${classLabel}`,
    `WhatsApp: +91 ${phone}`,
    `Email: ${email}`,
    'Consent: yes',
    `Session: ${text(d.session, 20) || '2027-28'}`,
    `Source: ${text(d.source, 60) || 'admissions-landing-page'}`,
    `Page URL: ${text(d.page_url, 300)}`,
    `Ref: ${ref}`,
    '',
    `Chat on WhatsApp: https://wa.me/91${phone}`,
    'Reply to this email to write to the parent.'
  ].join('\n');

  try {
    await nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } }).sendMail({
      from: { name: 'Allenhouse Jhansi Admissions Website', address: user },
      to: user,
      replyTo: email,
      subject: `[APSJ Enquiry] ${first} ${last} - ${classLabel} (${ref})`,
      text: body
    });
  } catch (e) {
    console.error('Sending the enquiry email failed:', e.message);
    return res.status(500).json({ success: false, message: 'Could not send enquiry' });
  }

  return res.status(200).json({ success: true });
};
