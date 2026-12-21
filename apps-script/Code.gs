/**
 * Content and booking backend for rajammulkar.github.io.
 *
 * Container-bound Apps Script: it lives inside Rajam's PRIVATE Google Sheet
 * (Extensions > Apps Script) and can touch only that one sheet. It returns only
 * public content: site text, class types, upcoming classes, and photo links.
 * It appends bookings to the private "Bookings" tab and emails the notification
 * address. It cannot read Drive or any other file. See SETUP.md and appsscript.json.
 */

const SITE_SHEET = 'Site';
const PRACTICES_SHEET = 'Practices';
const CLASSES_SHEET = 'Classes';
const BOOKINGS_SHEET = 'Bookings';

const MAX_SPOTS_PER_BOOKING = 4;
const MAX_CLASSES_PER_BOOKING = 10;
const CACHE_SECONDS = 300;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

// Only these Site settings are ever sent to the website.
// Anything else in the sheet (notification_email, notes) stays private.
const PUBLIC_TEXT_KEYS = [
  'headline', 'eyebrow', 'intro', 'banner_title', 'banner_subtitle',
  'podcast_text', 'kombucha_text', 'garfield_text'
];
const PUBLIC_URL_KEYS = [
  'podcast_url', 'youtube_url', 'instagram_url', 'kombucha_url', 'garfield_instagram_url'
];
const PHOTO_KEYS = ['rajam_photo', 'garfield_photo'];

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

// GET: site content, class types, and upcoming classes (public fields only).
function doGet() {
  try {
    const content = getContent_();
    return json_({ ok: true, site: content.site, practices: content.practices, classes: getClasses_() });
  } catch (err) {
    // The real error goes to the private Executions log, never to the website.
    console.error(String(err && err.stack || err));
    return json_({ ok: false, error: 'Content is unavailable.' });
  }
}

// Run this from the Apps Script editor to see the real error message in the log.
function testContent() {
  const content = getContent_();
  console.log(JSON.stringify(content));
  console.log(JSON.stringify(getClasses_()));
}

// POST: validate a booking, save it, email the notification address.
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
    const sheet = ss_().getSheetByName(BOOKINGS_SHEET);
    const newRows = chosen.map(function (cls) {
      return [now, cls.id, safeCell_(cls.name), cls.date, cls.time,
        safeCell_(name), safeCell_(email), spots, safeCell_(notes)];
    });
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, 9).setValues(newRows);

    // The booking is already saved above. The email is skipped if notification_email is not set.
    const to = notificationEmail_();
    if (to) MailApp.sendEmail({
      to: to,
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

// ---------- site content ----------

// Site text, links, photo URLs, and class types. Cached for a few minutes.
function getContent_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('content');
  if (hit) return JSON.parse(hit);

  const settings = readSettings_();
  const site = {};

  PUBLIC_TEXT_KEYS.forEach(function (k) {
    if (settings[k]) site[k] = settings[k];
  });
  PUBLIC_URL_KEYS.forEach(function (k) {
    if (isHttps_(settings[k])) site[k] = settings[k];
  });
  if (EMAIL_RE.test(settings.contact_email || '')) site.contact_email = settings.contact_email;

  PHOTO_KEYS.forEach(function (k) {
    const url = photoUrl_(settings[k]);
    if (url) site[k + '_url'] = url;
  });

  const content = { site: site, practices: readPractices_() };
  cache.put('content', JSON.stringify(content), CACHE_SECONDS);
  return content;
}

// Site tab: column A = Setting, column B = Value.
function readSettings_() {
  const settings = {};
  const sheet = ss_().getSheetByName(SITE_SHEET);
  if (!sheet) return settings;
  sheet.getDataRange().getValues().slice(1).forEach(function (r) {
    const key = String(r[0] || '').trim().toLowerCase();
    if (key) settings[key] = String(r[1] === undefined ? '' : r[1]).trim();
  });
  return settings;
}

// Practices tab: Title | Description | Order | Show
function readPractices_() {
  const sheet = ss_().getSheetByName(PRACTICES_SHEET);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };

  const items = [];
  rows.slice(1).forEach(function (r, i) {
    const title = String(r[col('title')] || '').trim();
    if (!title) return;
    if (String(r[col('show')] || '').trim().toLowerCase() === 'no') return;
    const order = parseFloat(r[col('order')]);
    items.push({
      title: title,
      description: String(r[col('description')] || '').trim(),
      order: isNaN(order) ? 1000 + i : order
    });
  });
  items.sort(function (a, b) { return a.order - b.order; });
  return items.map(function (p) { return { title: p.title, description: p.description }; });
}

// Rajam pastes a Drive share link (or file ID) for each photo. The file must be shared as
// "Anyone with the link can view". The script never reads Drive; it only builds a link.
function photoUrl_(value) {
  const m = String(value || '').match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})|^([A-Za-z0-9_-]{20,})$/);
  const id = m && (m[1] || m[2] || m[3]);
  return id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1200' : '';
}

function notificationEmail_() {
  const configured = readSettings_().notification_email;
  return EMAIL_RE.test(configured || '') ? configured : '';
}

function isHttps_(url) {
  return /^https:\/\/[^\s<>"']+$/i.test(url || '');
}

// ---------- classes ----------

// Read upcoming classes from the Classes sheet, minus spots already booked.
function getClasses_() {
  const ss = ss_();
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

// ---------- helpers ----------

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
