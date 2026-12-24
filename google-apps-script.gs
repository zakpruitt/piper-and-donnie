/**
 * RSVP collector: every submission becomes a row in a Google Sheet.
 *
 * Setup (about 3 minutes):
 *  1. Make a new Google Sheet. Extensions > Apps Script.
 *  2. Replace the sample code with this whole file. Set PASSCODE below
 *     to match the one in js/config.js (or "" for none).
 *  3. Deploy > New deployment > type "Web app".
 *       Execute as: Me        Who has access: Anyone
 *  4. Copy the Web App URL into `endpoint` in js/config.js.
 */
const PASSCODE = 'lafayette';

const COLUMNS = [
  'submittedAt', 'fullName', 'email', 'phone',
  'street', 'apt', 'city', 'state', 'zip',
  'attending', 'partySize', 'guestNames', 'dietary', 'note',
];

function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  if (PASSCODE && String(data.passcode || '').trim().toLowerCase() !== PASSCODE.toLowerCase()) {
    return json({ ok: false, error: 'passcode' });
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (sheet.getLastRow() === 0) sheet.appendRow(COLUMNS);
    data.submittedAt = new Date();
    sheet.appendRow(COLUMNS.map(function (c) {
      const v = data[c] == null ? '' : data[c];
      // Keep text that starts with = + - @ from being read as a formula.
      return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
    }));
  } finally {
    lock.releaseLock();
  }
  return json({ ok: true });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
