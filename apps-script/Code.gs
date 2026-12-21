/**
 * Booking backend for rajammulkar.github.io.
 *
 * Lives inside Rajam's Google Sheet (Extensions > Apps Script). It reads the
 * private "Classes" sheet and returns ONLY the public class list. It appends
 * bookings to the private "Bookings" sheet and emails the sheet owner.
 * The sheets themselves are never shared. See SETUP.md.
 */

const CLASSES_SHEET = 'Classes';
const BOOKINGS_SHEET = 'Bookings';
const MAX_SPOTS_PER_BOOKING = 4;
const MAX_CLASSES_PER_BOOKING = 10;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

// GET: return the upcoming class list (public fields only).
function doGet() {
  return json_({ ok: true, classes: getClasses_() });
}

// POST: validate a booking, save it, email the owner.
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);

    let data;
    try {
      data = JSON.parse(e.postData.contents);
    } catch (err) {
      return json_({ ok: false, error: 'Invalid request.' });
    }

    // Honeypot: real visitors leave this hidden field empty.
    if (data.website) return json_({ ok: true });

    const name = clean_(data.name, 100);
    const email = clean_(data.email, 150);
    const notes = clean_(data.notes, 500);
    const spots = parseInt(data.spots, 10);

    // Unique class ids, capped in number.
    const rawIds = Array.isArray(data.classIds) ? data.classIds : [];
    const classIds = rawIds.map(function (id) { return clean_(id, 300); })
      .filter(function (id, i, arr) { return id && arr.indexOf(id) === i; });

    if (!name) return json_({ ok: false, error: 'Please enter your name.' });
    if (!EMAIL_RE.test(email)) return json_({ ok: false, error: 'Please enter a valid email address.' });
    if (!(spots >= 1 && spots <= MAX_SPOTS_PER_BOOKING)) {
      return json_({ ok: false, error: 'Please choose between 1 and ' + MAX_SPOTS_PER_BOOKING + ' spots.' });
    }
    if (!classIds.length) return json_({ ok: false, error: 'Please choose at least one class.' });
    if (classIds.length > MAX_CLASSES_PER_BOOKING) {
      return json_({ ok: false, error: 'Please choose no more than ' + MAX_CLASSES_PER_BOOKING + ' classes at a time.' });
    }

    // Every class must exist in the sheet with enough room. Never trust class details from the browser.
    // Check all of them before saving any, so a booking is saved completely or not at all.
    const available = getClasses_();
    const chosen = [];
    for (let i = 0; i < classIds.length; i++) {
      const cls = available.filter(function (c) { return c.id === classIds[i]; })[0];
      if (!cls) return json_({ ok: false, error: 'One of the classes is no longer available. Please refresh the page.' });
      if (cls.spotsLeft !== null && spots > cls.spotsLeft) {
        return json_({ ok: false, error: 'Only ' + cls.spotsLeft + ' spot(s) left for ' + cls.name + ' on ' + cls.date + '.' });
      }
      chosen.push(cls);
    }

    const now = new Date();
    const sheet = SpreadsheetApp.getActive().getSheetByName(BOOKINGS_SHEET);
    const newRows = chosen.map(function (cls) {
      return [now, cls.id, safeCell_(cls.name), cls.date, cls.time,
        safeCell_(name), safeCell_(email), spots, safeCell_(notes)];
    });
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, 9).setValues(newRows);

    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      replyTo: email,
      subject: 'New booking: ' + chosen.length + ' class(es) for ' + name,
      body: [
        'Name: ' + name,
        'Email: ' + email,
        'Spots per class: ' + spots,
        'Notes: ' + (notes || '(none)'),
        '',
        'Classes:'
      ].concat(chosen.map(function (c) { return '- ' + c.name + ', ' + c.date + ' ' + c.time; })).join('\n')
    });

    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: 'Something went wrong. Please try again.' });
  } finally {
    lock.releaseLock();
  }
}

// Read upcoming classes from the Classes sheet, minus spots already booked.
function getClasses_() {
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const rows = ss.getSheetByName(CLASSES_SHEET).getDataRange().getValues();
  if (rows.length < 2) return [];

  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const booked = bookedSpots_(ss);

  const classes = [];
  rows.slice(1).forEach(function (r) {
    const name = String(r[col('class')] || '').trim();
    const rawDate = r[col('date')];
    if (!name || !rawDate) return;

    const date = rawDate instanceof Date ? Utilities.formatDate(rawDate, tz, 'yyyy-MM-dd') : String(rawDate).trim();
    if (date < today) return;

    const rawTime = r[col('time')];
    const time = rawTime instanceof Date ? Utilities.formatDate(rawTime, tz, 'h:mm a') : String(rawTime || '').trim();
    const id = date + '|' + time + '|' + name;
    const capacity = parseInt(r[col('spots')], 10);

    classes.push({
      id: id,
      name: name,
      date: date,
      time: time,
      duration: String(r[col('duration')] || '').trim(),
      location: String(r[col('location')] || '').trim(),
      price: String(r[col('price')] || '').trim(),
      description: String(r[col('description')] || '').trim(),
      spotsLeft: isNaN(capacity) ? null : Math.max(0, capacity - (booked[id] || 0))
    });
  });

  classes.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  return classes;
}

// Total spots already booked per class id (Bookings columns B and H).
function bookedSpots_(ss) {
  const totals = {};
  const rows = ss.getSheetByName(BOOKINGS_SHEET).getDataRange().getValues();
  rows.slice(1).forEach(function (r) {
    totals[r[1]] = (totals[r[1]] || 0) + (parseInt(r[7], 10) || 0);
  });
  return totals;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Strip line breaks, trim, and cap length.
function clean_(value, max) {
  return String(value || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

// Stop a visitor's text from being run as a spreadsheet formula.
function safeCell_(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}
