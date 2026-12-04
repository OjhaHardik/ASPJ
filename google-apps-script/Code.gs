/**
 * Allenhouse admissions: copies enquiry emails into this Google Sheet.
 *
 * The website (api/submit.js on Vercel) emails every enquiry to the admissions
 * Gmail account with a subject starting "[APSJ Enquiry]". New enquiry emails are
 * added as rows in the "Enquiries" tab in two ways:
 *   - by clicking APSJ Enquiries > Get new enquiries (menu bar, next to Help)
 *   - by themselves once an hour (switched on by the first click)
 * Each copied email gets the Gmail label "APSJ-saved" so it is never added twice.
 *
 * Setup (once), signed in as the admissions Gmail account:
 * 1. Create a Google Sheet, then Extensions > Apps Script.
 * 2. Replace everything in Code.gs with this file, click Save, then reload the Sheet.
 * 3. Click APSJ Enquiries > Get new enquiries. The first time, allow access to
 *    Gmail and Sheets, then click it again.
 *
 * Only enquiry emails still in Gmail can be copied: archived is fine, deleted is not.
 */

var SHEET_NAME = 'Enquiries';
var LABEL_NAME = 'APSJ-saved';
var SEARCH = 'from:me subject:"APSJ Enquiry" -label:' + LABEL_NAME;
var HOURLY_HANDLER = 'hourlyCheck';
var MAX_PER_RUN = 500; // keeps one run well inside Google's 6-minute limit
// The "Label: value" lines written by api/submit.js, in Sheet column order. Ref must stay last.
var FIELDS = ['Submitted at', 'First name', 'Last name', 'Class', 'WhatsApp', 'Email', 'Consent', 'Session', 'Source', 'Page URL', 'Ref'];
var HEADER = ['Submitted at (IST)', 'First name', 'Last name', 'Class', 'WhatsApp', 'Email', 'Consent', 'Session', 'Source', 'Page URL', 'Ref'];

// Adds the menu next to Help every time the Sheet is opened.
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('APSJ Enquiries')
    .addItem('Get new enquiries', 'getNewEnquiries')
    .addToUi();
}

// Runs when someone clicks APSJ Enquiries > Get new enquiries.
function getNewEnquiries() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // The enquiry emails are in the owner's Gmail; anyone else would search their own inbox.
  var owner = ss.getOwner();
  if (owner && owner.getEmail() !== Session.getEffectiveUser().getEmail()) {
    ui.alert('Please open this Sheet as ' + owner.getEmail() + ' to get new enquiries. The enquiry emails are in that Gmail account.');
    return;
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    ui.alert('New enquiries are being added right now. Try again in a moment.');
    return;
  }
  try {
    var hourlyJustOn = ensureHourlyCheck();
    var result = copyNewEnquiries();
    ss.setActiveSheet(getSheet());
    var msg = result.added === 0 ? 'No new enquiries.'
      : result.added === 1 ? '1 new enquiry added.'
      : result.added + ' new enquiries added.';
    if (result.more) msg += '\n\nMore enquiry emails are waiting. Click Get new enquiries again.';
    if (hourlyJustOn) msg += '\n\nThe hourly automatic check is now on as well.';
    ui.alert(msg);
  } finally {
    lock.releaseLock();
  }
}

// Runs by itself once an hour.
function hourlyCheck() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return; // someone is clicking the button right now
  try {
    copyNewEnquiries();
  } finally {
    lock.releaseLock();
  }
}

// Keeps exactly one hourly trigger (and removes any older timers). True if it was just created.
function ensureHourlyCheck() {
  var found = false;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === HOURLY_HANDLER && !found) found = true;
    else ScriptApp.deleteTrigger(t);
  });
  if (!found) ScriptApp.newTrigger(HOURLY_HANDLER).timeBased().everyHours(1).create();
  return !found;
}

// Copies every new enquiry email into the Sheet, oldest first.
function copyNewEnquiries() {
  var sheet = getSheet();

  var saved = {};
  var last = sheet.getLastRow();
  if (last > 1) {
    sheet.getRange(2, FIELDS.length, last - 1, 1).getValues().forEach(function (r) { saved[r[0]] = true; });
  }

  // Gmail lists newest first: collect the whole list, then take the oldest ones.
  var threads = [];
  var page;
  do {
    page = GmailApp.search(SEARCH, threads.length, 100);
    threads = threads.concat(page);
  } while (page.length === 100);
  threads.reverse();
  var more = threads.length > MAX_PER_RUN;
  threads = threads.slice(0, MAX_PER_RUN);

  var rows = [];
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (msg) {
      var row = parse(msg.getPlainBody());
      var ref = row && row[row.length - 1];
      if (!ref || saved[ref]) return;
      rows.push(row.map(safe));
      saved[ref] = true;
    });
  });
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HEADER.length).setValues(rows);

  // Label only after the rows are written, so a failed run is simply retried next time.
  if (threads.length) {
    var label = GmailApp.getUserLabelByName(LABEL_NAME) || GmailApp.createLabel(LABEL_NAME);
    for (var i = 0; i < threads.length; i += 100) label.addToThreads(threads.slice(i, i + 100));
  }
  return { added: rows.length, more: more };
}

// Turns the email text into one Sheet row, or null if it is not an enquiry email.
function parse(body) {
  var values = {};
  String(body).split(/\r?\n/).forEach(function (line) {
    var m = line.match(/^([A-Za-z ]+):\s*(.*)$/);
    if (m && FIELDS.indexOf(m[1]) !== -1 && !(m[1] in values)) values[m[1]] = m[2].trim();
  });
  if (!values['Ref'] || !values['WhatsApp']) return null;
  values['Submitted at'] = (values['Submitted at'] || '').replace(/\s*IST$/, '');
  return FIELDS.map(function (f) { return values[f] || ''; });
}

function getSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADER);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADER.length).setFontWeight('bold');
  }
  return sh;
}

// Stops text such as "=HYPERLINK(...)" running as a formula, and keeps "+91 ..." as text.
function safe(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}
