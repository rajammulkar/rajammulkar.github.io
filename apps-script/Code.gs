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
const CLASS_TYPES_SHEET = 'Class_types';
const GALLERY_SHEET = 'Gallery';
const EVENTS_SHEET = 'Events';
const MAX_EVENTS = 12;
const PRODUCTS_SHEET = 'Products';
const ORDERS_SHEET = 'Orders';
const MAX_QTY_PER_ITEM = 12;
const MAX_ITEMS_PER_ORDER = 10;
const MAX_GALLERY_PHOTOS = 60;
const CLASSES_SHEET = 'Classes';
const BOOKINGS_SHEET = 'Bookings';

const MAX_SPOTS_PER_BOOKING = 4;
const MAX_CLASSES_PER_BOOKING = 10;
const CACHE_SECONDS = 60;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const PHONE_RE = /^[0-9+()\-.\s]{7,30}$/;

// Only these Site settings are ever sent to the website.
// Anything else in the sheet (notification_email, notes) stays private.
const PUBLIC_TEXT_KEYS = [
  'headline', 'eyebrow', 'intro', 'banner_title', 'banner_subtitle',
  'podcast_text', 'kombucha_text', 'garfield_text',
  'practice_title', 'moments_title', 'podcast_title', 'fizzy_karma_title', 'garfield_title', 'connect_title',
  'about_title', 'about_text', 'testimonials_title', 'visit_title', 'visit_text', 'expect_text'
];
const PUBLIC_URL_KEYS = [
  'podcast_url', 'youtube_url', 'instagram_url', 'kombucha_url', 'garfield_instagram_url', 'map_url'
];
// WhatsApp invite links. Only links on WhatsApp's own addresses are accepted.
const WHATSAPP_URL_KEYS = ['whatsapp_group_url', 'whatsapp_community_url'];
const WHATSAPP_URL_RE = /^https:\/\/(chat\.whatsapp\.com|whatsapp\.com|www\.whatsapp\.com|wa\.me)\/[^\s<>"']+$/i;
const PHOTO_KEYS = ['rajam_photo', 'about_photo', 'garfield_photo', 'kombucha_photo', 'kombucha_photo_2', 'kombucha_photo_3', 'kombucha_photo_4', 'fizzy_karma_logo'];
// Picture width in pixels for each spot, about twice its size on screen so it stays sharp on phones.
const PHOTO_WIDTHS = { rajam_photo: 700, about_photo: 900, garfield_photo: 900, kombucha_photo: 900, kombucha_photo_2: 700, kombucha_photo_3: 700, kombucha_photo_4: 700, fizzy_karma_logo: 500 };

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

// GET: site content, class types, and upcoming classes (public fields only).
// Each page asks only for what it shows: ?part=content (homepage, gallery), ?part=classes (booking),
// ?part=products (products). With no part, everything is returned. Answers are kept for
// CACHE_SECONDS, and cleared as soon as a booking or order changes spots or stock.
function doGet(e) {
  try {
    const asked = e && e.parameter && e.parameter.part;
    const part = ['content', 'classes', 'products', 'events', 'flags'].indexOf(asked) >= 0 ? asked : 'all';
    const key = 'resp-' + part;
    const cache = CacheService.getScriptCache();

    const hit = cache.get(key);
    if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);

    const out = { ok: true };
    if (part === 'content' || part === 'all') {
      const content = getContent_();
      out.site = content.site;
      out.practices = content.practices;
      out.gallery = content.gallery;
      out.testimonials = content.testimonials;
      out.classTypes = content.classTypes;
    }
    if (part === 'classes' || part === 'all') out.classes = getClasses_();
    if (part === 'products' || part === 'all') out.products = getProducts_();
    if (part === 'events' || part === 'all') out.events = getEvents_();
    if (part === 'flags' || part === 'all') out.flags = getFlags_();

    const text = JSON.stringify(out);
    try { cache.put(key, text, CACHE_SECONDS); } catch (err) { /* too large to cache: serve it anyway */ }
    return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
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

    // Kombucha orders use the same endpoint; class bookings continue below.
    if (data.type === 'order') return handleOrder_(data);

    const name = clean_(data.name, 100);
    const email = clean_(data.email, 150);
    const phone = clean_(data.phone, 30);
    const notes = clean_(data.notes, 500);
    const spots = parseInt(data.spots, 10);

    // Unique class ids, capped in number.
    const rawIds = Array.isArray(data.classIds) ? data.classIds : [];
    const classIds = rawIds.map(function (id) { return clean_(id, 300); })
      .filter(function (id, i, arr) { return id && arr.indexOf(id) === i; });

    if (!name) return json_({ ok: false, error: 'Please enter your name.' });
    if (!EMAIL_RE.test(email)) return json_({ ok: false, error: 'Please enter a valid email address.' });
    if (!PHONE_RE.test(phone) || phone.replace(/\D/g, '').length < 7) {
      return json_({ ok: false, error: 'Please enter a valid phone number.' });
    }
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
        safeCell_(name), safeCell_(email), spots, safeCell_(notes), safeCell_(phone)];
    });
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, 10).setValues(newRows);

    // The booking is already saved above. The email is skipped if notification_email is not set.
    const to = notificationEmail_();
    if (to) MailApp.sendEmail({
      to: to,
      replyTo: email,
      subject: 'New booking: ' + chosen.length + ' class(es) for ' + name,
      body: [
        'Name: ' + name,
        'Email: ' + email,
        'Phone: ' + phone,
        'Spots per class: ' + spots,
        'Notes: ' + (notes || '(none)'),
        '',
        'Classes:'
      ].concat(chosen.map(classDetails_)).join('\n')
    });

    clearResponseCache_();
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
  const hit = cache.get('content-v2');
  if (hit) return JSON.parse(hit);

  const settings = readSettings_();
  const site = {};

  PUBLIC_TEXT_KEYS.forEach(function (k) {
    if (settings[k]) site[k] = settings[k];
  });
  PUBLIC_URL_KEYS.forEach(function (k) {
    if (isHttps_(settings[k])) site[k] = settings[k];
  });
  WHATSAPP_URL_KEYS.forEach(function (k) {
    if (WHATSAPP_URL_RE.test(settings[k] || '')) site[k] = settings[k];
  });
  if (EMAIL_RE.test(settings.contact_email || '')) site.contact_email = settings.contact_email;

  // WhatsApp number: digits only, with country code and no plus sign (for example 14155551234).
  const whatsapp = String(settings.whatsapp_number || '').replace(/\D/g, '');
  if (whatsapp.length >= 8 && whatsapp.length <= 15) site.whatsapp_number = whatsapp;

  PHOTO_KEYS.forEach(function (k) {
    const url = photoUrl_(settings[k], PHOTO_WIDTHS[k]);
    if (url) site[k + '_url'] = url;
  });

  site.show_products = isHidden_(settings.show_products) ? 'no' : 'yes';

  const content = { site: site, practices: readPractices_(), gallery: readGallery_(), testimonials: readTestimonials_(), classTypes: readClassTypes_() };
  cache.put('content-v2', JSON.stringify(content), CACHE_SECONDS);
  return content;
}

// Switches Rajam controls in the Site tab. show_products set to no hides the Products page and its links.
function getFlags_() {
  const settings = readSettings_();
  return { products: !isHidden_(settings.show_products), about: !!String(settings.about_text || '').trim() };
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
  if (!sheet) return null;
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };

  const items = [];
  rows.slice(1).forEach(function (r, i) {
    const title = String(r[col('title')] || '').trim();
    if (!title) return;
    if (isHidden_(r[col('show')])) return;
    const order = parseFloat(r[col('order')]);
    items.push({
      title: title,
      description: String(r[col('description')] || '').trim(),
      photo: eventPhoto_(r[[col('photo'), col('image'), col('picture')].filter(function (i) { return i >= 0; })[0]]),
      order: isNaN(order) ? 1000 + i : order
    });
  });
  items.sort(function (a, b) { return a.order - b.order; });
  return items.map(function (p) { return { title: p.title, description: p.description, photo: p.photo }; });
}

// Class_types tab (the Classes page): Title | Description | Photo | Order | Show. Photo is a Drive share link.
// Returns null when the tab does not exist, so the page can fall back to the Practices tab.
function readClassTypes_() {
  const sheet = ss_().getSheetByName(CLASS_TYPES_SHEET);
  if (!sheet) return null;
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];
  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };
  const photoCol = [col('photo'), col('image'), col('picture')].filter(function (i) { return i >= 0; })[0];

  const items = [];
  rows.slice(1).forEach(function (r, i) {
    const title = col('title') >= 0 ? String(r[col('title')] || '').trim().slice(0, 120) : '';
    if (!title) return;
    if (col('show') >= 0 && isHidden_(r[col('show')])) return;
    const order = col('order') >= 0 ? parseFloat(r[col('order')]) : NaN;
    items.push({
      title: title,
      description: col('description') >= 0 ? String(r[col('description')] || '').trim().slice(0, 2000) : '',
      photo: photoCol === undefined ? '' : eventPhoto_(r[photoCol]),
      order: isNaN(order) ? 1000 + i : order
    });
  });
  items.sort(function (a, b) { return a.order - b.order; });
  return items.slice(0, 30).map(function (c) { return { title: c.title, description: c.description, photo: c.photo }; });
}

// Gallery tab: Photo | Caption | Order | Show. Photo is a Drive share link.
// Testimonials tab: Quote | Name | Section | Order | Show. Section is blank or Yoga for the main page,
// or the name of a Products section to show the quote on the products page under that section.
function readTestimonials_() {
  const sheet = ss_().getSheetByName('Testimonials');
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];
  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };
  if (col('quote') < 0) return [];

  const items = [];
  rows.slice(1).forEach(function (r, i) {
    const quote = String(r[col('quote')] || '').trim().slice(0, 500);
    if (!quote) return;
    if (col('show') >= 0 && isHidden_(r[col('show')])) return;
    const order = col('order') >= 0 ? parseFloat(r[col('order')]) : NaN;
    items.push({
      quote: quote,
      name: col('name') >= 0 ? String(r[col('name')] || '').trim().slice(0, 80) : '',
      section: col('section') >= 0 ? String(r[col('section')] || '').trim().slice(0, 60) : '',
      order: isNaN(order) ? 1000 + i : order
    });
  });
  items.sort(function (a, b) { return a.order - b.order; });
  return items.slice(0, 40).map(function (t) { return { quote: t.quote, name: t.name, section: t.section }; });
}

function readGallery_() {
  const sheet = ss_().getSheetByName(GALLERY_SHEET);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };

  const items = [];
  rows.slice(1).forEach(function (r, i) {
    if (isHidden_(r[col('show')])) return;
    const thumb = photoUrl_(r[col('photo')], 600);
    const url = photoUrl_(r[col('photo')], 1600);
    if (!url) return;
    const order = parseFloat(r[col('order')]);
    items.push({
      thumb: thumb,
      url: url,
      caption: String(r[col('caption')] || '').trim().slice(0, 200),
      order: isNaN(order) ? 1000 + i : order
    });
  });
  items.sort(function (a, b) { return a.order - b.order; });
  return items.slice(0, MAX_GALLERY_PHOTOS).map(function (g) {
    return { thumb: g.thumb, url: g.url, caption: g.caption };
  });
}

// Rajam pastes a Drive share link (or file ID) for each photo. The file must be shared as
// "Anyone with the link can view". The script never reads Drive; it only builds a link.
function photoUrl_(value, width) {
  const m = String(value || '').match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})|^([A-Za-z0-9_-]{20,})$/);
  const id = m && (m[1] || m[2] || m[3]);
  // The direct link skips a redirect that Google never lets browsers keep, and it can be saved for a day.
  return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w' + (width || 1200) : '';
}

function notificationEmail_() {
  const configured = readSettings_().notification_email;
  return EMAIL_RE.test(configured || '') ? configured : '';
}

// The Show column hides a row for no, n, false, 0, hide, hidden, or off (any capitalization).
// A blank cell counts as yes. A checkbox that is unchecked reads as FALSE, so it hides the row too.
function isHidden_(value) {
  return ['no', 'n', 'false', '0', 'hide', 'hidden', 'off'].indexOf(String(value === undefined ? '' : value).trim().toLowerCase()) >= 0;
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

    const firstDate = toIso_(rawDate, tz);

    const rawTime = r[col('time')];
    const time = rawTime instanceof Date ? Utilities.formatDate(rawTime, tz, 'h:mm a') : String(rawTime || '').trim();
    const capacity = parseInt(r[col('spots')], 10);

    // One row is one class, or a weekly series when Repeats is set. Each week is its own class,
    // with its own spots and bookings.
    const dates = sessionDates_(firstDate, r[col('repeats')], r[col('until')], r[col('skip')], tz, today);
    dates.forEach(function (date) {
      if (date < today) return;
      const id = date + '|' + time + '|' + name;
      classes.push({
        id: id,
        name: name,
        date: date,
        time: time,
        duration: String(r[col('duration')] || '').trim(),
        location: String(r[col('location')] || '').trim(),
        price: String(r[col('price')] || '').trim(),
        description: String(r[col('description')] || '').trim(),
        type: col('type') >= 0 ? String(r[col('type')] || '').trim().slice(0, 40) : '',
        spotsLeft: isNaN(capacity) ? null : Math.max(0, capacity - (booked[id] || 0))
      });
    });
  });

  classes.sort(function (a, b) {
    return a.date.localeCompare(b.date) || startMinutes_(a.time) - startMinutes_(b.time);
  });
  return classes;
}

// ---------- special events ----------

// A Drive share link becomes a fast direct link. Any other https link is used as is.
function eventPhoto_(value) {
  const v = String(value === undefined ? '' : value).trim();
  const drive = photoUrl_(v, 800);
  if (drive) return drive;
  return isHttps_(v) && v.length <= 600 ? v : '';
}

// Events tab: Title | Date | End Date | Time | Location | Price | Description | Photo | Link | Show
// Past events are dropped. An event is past once its last day (End Date, or Date) is before today.
function getEvents_() {
  const ss = ss_();
  const sheet = ss.getSheetByName(EVENTS_SHEET);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  const tz = ss.getSpreadsheetTimeZone();
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };
  const text = function (r, n, max) { return col(n) >= 0 ? String(r[col(n)] === undefined ? '' : r[col(n)]).trim().slice(0, max) : ''; };

  const events = [];
  rows.slice(1).forEach(function (r) {
    const title = text(r, 'title', 120);
    if (!title) return;
    if (col('show') >= 0 && isHidden_(r[col('show')])) return;

    const date = col('date') >= 0 ? toIso_(r[col('date')], tz) : '';
    if (!isIso_(date)) return;                       // an event needs a real date
    let endDate = col('end date') >= 0 ? toIso_(r[col('end date')], tz) : '';
    if (!isIso_(endDate) || endDate < date) endDate = '';
    if ((endDate || date) < today) return;

    const timeRaw = col('time') >= 0 ? r[col('time')] : '';
    const link = text(r, 'link', 400);
    events.push({
      title: title,
      date: date,
      endDate: endDate,
      time: timeRaw instanceof Date ? Utilities.formatDate(timeRaw, tz, 'h:mm a') : String(timeRaw || '').replace(/;/g, '\n').split(/\r?\n/).map(function (t) { return t.trim(); }).filter(Boolean).join('\n').slice(0, 300),
      location: text(r, 'location', 150),
      price: text(r, 'price', 60),
      description: text(r, 'description', 600),
      photo: col('photo') >= 0 ? photoUrl_(r[col('photo')], 800) : '',
      link: isHttps_(link) ? link : ''
    });
  });

  events.sort(function (a, b) { return a.date.localeCompare(b.date) || startMinutes_(a.time) - startMinutes_(b.time); });
  return events.slice(0, MAX_EVENTS);
}

// ---------- weekly repeats ----------

const REPEAT_WORDS = ['weekly', 'week', 'every week', 'yes', 'y', 'true'];
const DEFAULT_REPEAT_WEEKS = 12;     // used when Repeats is set but Until is blank
const MAX_WEEKS_AHEAD = 26;          // never list classes more than about 6 months out
const MAX_SESSIONS_PER_ROW = 60;

// Dates (yyyy-MM-dd) for one Classes row. A plain row gives one date; a weekly row gives one per week.
function sessionDates_(first, repeatsRaw, untilRaw, skipRaw, tz, today) {
  const repeats = REPEAT_WORDS.indexOf(String(repeatsRaw === undefined ? '' : repeatsRaw).trim().toLowerCase()) >= 0;
  if (!repeats || !isIso_(first)) return [first];

  let until = toIso_(untilRaw, tz);
  if (!isIso_(until)) until = addDaysIso_(first, 7 * DEFAULT_REPEAT_WEEKS);
  if (until < first) until = first;
  const horizon = addDaysIso_(today, 7 * MAX_WEEKS_AHEAD);
  if (until > horizon) until = horizon;

  // Skip is a list of dates in yyyy-MM-dd form, separated by commas or spaces.
  const skips = (skipRaw instanceof Date ? [toIso_(skipRaw, tz)] : String(skipRaw || '').split(/[\s,;]+/)).filter(isIso_);

  const dates = [];
  for (let d = first, n = 0; d <= until && n < MAX_SESSIONS_PER_ROW; d = addDaysIso_(d, 7), n++) {
    if (skips.indexOf(d) < 0) dates.push(d);
  }
  return dates;
}

function toIso_(value, tz) {
  return value instanceof Date ? Utilities.formatDate(value, tz, 'yyyy-MM-dd') : String(value === undefined ? '' : value).trim();
}

function isIso_(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text);
}

// Add days to a yyyy-MM-dd date without time zone or daylight saving surprises.
function addDaysIso_(iso, days) {
  const p = iso.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + days));
  const two = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getUTCFullYear() + '-' + two(d.getUTCMonth() + 1) + '-' + two(d.getUTCDate());
}

// Minutes after midnight for the start of a time like "6 pm", "4:30 - 5:30 pm", or "18:00".
function startMinutes_(time) {
  const text = String(time || '').toLowerCase();
  const m = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (!m) return 0;
  let hour = parseInt(m[1], 10);
  const minute = parseInt(m[2] || '0', 10);
  const suffix = m[3] || (text.match(/\b(am|pm)\b/) || [])[1];
  if (suffix === 'pm' && hour < 12) hour += 12;
  if (suffix === 'am' && hour === 12) hour = 0;
  return hour * 60 + minute;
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

// Full details of one class for the notification email.
function classDetails_(c) {
  return [
    '',
    c.name + (c.type ? ' (' + c.type + ')' : ''),
    '  When: ' + c.date + ' at ' + c.time,
    '  Duration: ' + (c.duration || '(not listed)'),
    '  Location: ' + (c.location || '(not listed)'),
    '  Price: ' + (c.price || '(not listed)'),
    '  Description: ' + (c.description || '(none)')
  ].join('\n');
}

// ---------- products and orders ----------

// Products tab: Product | Description | Price | Stock | Order | Show | Photo
// Stock is the number available right now. Rajam can overwrite it at any time.
function readProducts_() {
  const sheet = ss_().getSheetByName(PRODUCTS_SHEET);
  if (!sheet) return { sheet: null, stockCol: -1, items: [] };
  const rows = sheet.getDataRange().getDisplayValues();
  if (rows.length < 2) return { sheet: sheet, stockCol: -1, items: [] };

  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };

  const items = [];
  rows.slice(1).forEach(function (r, i) {
    const name = String(r[col('product')] || '').trim();
    if (!name) return;
    if (isHidden_(r[col('show')])) return;
    const stock = parseInt(r[col('stock')], 10);
    const order = parseFloat(r[col('order')]);
    const size = col('size') >= 0 ? String(r[col('size')] || '').trim().slice(0, 40) : '';
    items.push({
      row: i + 2,
      base: name,
      size: size,
      section: col('section') >= 0 ? String(r[col('section')] || '').trim().slice(0, 60) : '',
      name: size ? name + ' ' + size : name,
      description: String(r[col('description')] || '').trim(),
      price: String(r[col('price')] || '').trim(),
      stock: isNaN(stock) ? 0 : Math.max(0, stock),
      photo: col('photo') >= 0 ? photoUrl_(r[col('photo')], 800) : '',
      order: isNaN(order) ? 1000 + i : order
    });
  });
  items.sort(function (a, b) { return a.order - b.order; });
  return { sheet: sheet, stockCol: col('stock'), items: items };
}

// Public fields only. Never changes between page loads without Rajam editing the sheet or an order.
function getProducts_() {
  return readProducts_().items.map(function (p) {
    return { name: p.name, base: p.base, size: p.size, section: p.section, description: p.description, price: p.price, stock: p.stock, photo: p.photo };
  });
}

// Validate an order, lower the stock, save it, and email the notification address.
// Called from doPost while the script lock is held.
function handleOrder_(data) {
  if (!getFlags_().products) return json_({ ok: false, error: 'Ordering is not open right now.' });
  const name = clean_(data.name, 100);
  const email = clean_(data.email, 150);
  const phone = clean_(data.phone, 30);
  const notes = clean_(data.notes, 500);

  if (!name) return json_({ ok: false, error: 'Please enter your name.' });
  if (!EMAIL_RE.test(email)) return json_({ ok: false, error: 'Please enter a valid email address.' });
  if (!PHONE_RE.test(phone) || phone.replace(/\D/g, '').length < 7) {
    return json_({ ok: false, error: 'Please enter a valid phone number.' });
  }

  // Merge duplicate products and drop empty lines.
  const wanted = {};
  const names = [];
  (Array.isArray(data.items) ? data.items : []).forEach(function (it) {
    const p = clean_(it && it.product, 150);
    const q = parseInt(it && it.qty, 10);
    if (!p || !(q >= 1)) return;
    if (!(p in wanted)) { wanted[p] = 0; names.push(p); }
    wanted[p] += q;
  });
  if (!names.length) return json_({ ok: false, error: 'Please choose at least one item.' });
  if (names.length > MAX_ITEMS_PER_ORDER) {
    return json_({ ok: false, error: 'Please choose no more than ' + MAX_ITEMS_PER_ORDER + ' different items.' });
  }

  const ordersSheet = ss_().getSheetByName(ORDERS_SHEET);
  const products = readProducts_();
  if (!ordersSheet || !products.sheet || products.stockCol < 0) {
    return json_({ ok: false, error: 'Orders are not available right now.' });
  }

  // Check every item against the sheet before saving any. Never trust prices or stock from the browser.
  const lines = [];
  for (let i = 0; i < names.length; i++) {
    const prod = products.items.filter(function (p) { return p.name === names[i]; })[0];
    const qty = wanted[names[i]];
    if (!prod) return json_({ ok: false, error: 'One of the items is no longer available. Please refresh the page.' });
    if (qty > MAX_QTY_PER_ITEM) {
      return json_({ ok: false, error: 'Please order no more than ' + MAX_QTY_PER_ITEM + ' of ' + prod.name + '.' });
    }
    if (qty > prod.stock) {
      return json_({ ok: false, error: prod.stock > 0 ? 'Only ' + prod.stock + ' left of ' + prod.name + '.' : prod.name + ' is sold out.' });
    }
    lines.push({ prod: prod, qty: qty });
  }

  const now = new Date();
  const ref = 'P' + Utilities.formatDate(now, ss_().getSpreadsheetTimeZone(), 'yyMMdd-HHmmss');

  lines.forEach(function (l) {
    products.sheet.getRange(l.prod.row, products.stockCol + 1).setValue(l.prod.stock - l.qty);
  });

  const newRows = lines.map(function (l) {
    return [now, ref, safeCell_(l.prod.name), l.qty, safeCell_(name), safeCell_(email), safeCell_(phone), safeCell_(notes), 'New'];
  });
  ordersSheet.getRange(ordersSheet.getLastRow() + 1, 1, newRows.length, 9).setValues(newRows);

  // The order is already saved. The email is skipped if notification_email is not set.
  const to = notificationEmail_();
  if (to) MailApp.sendEmail({
    to: to,
    replyTo: email,
    subject: 'New product order ' + ref + ' from ' + name,
    body: [
      'Order: ' + ref,
      'Name: ' + name,
      'Email: ' + email,
      'Phone: ' + phone,
      'Notes: ' + (notes || '(none)'),
      '',
      'Items:'
    ].concat(lines.map(function (l) {
      return '- ' + l.qty + ' x ' + l.prod.name + (l.prod.price ? ' (' + l.prod.price + ' each)' : '');
    })).join('\n')
  });

  clearResponseCache_();
  return json_({ ok: true, ref: ref });
}

// ---------- helpers ----------

// Spots and stock changed, so the next page load must read the sheet again.
function clearResponseCache_() {
  CacheService.getScriptCache().removeAll(['resp-all', 'resp-classes', 'resp-products']);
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

// ---------- class passes (for Rajam, from the Passes menu in the sheet) ----------

// Passes tab. You type: Name | Email | Start Date | Classes | Send Renewal (a checkbox)
// The script fills in:  Used | Left | Weeks Under 2 | Expires | Status | Renewal Sent
// A pass expires 30 days after its start date. Classes used do not change when it expires.
// Emails go only to rows Rajam ticks, and they are sent from the account of whoever chooses the menu item.
const PASSES_SHEET = 'Passes';
const DEFAULT_PASS_CLASSES = 8;
const PASS_DAYS = 30;
const MIN_CLASSES_PER_WEEK = 2;
const SITE_BOOK_URL = 'https://www.rajammulkar.com/book.html';
const MAX_RENEWALS_PER_RUN = 50;
const EXPIRY_NOTICE_DAYS = 3;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Passes')
    .addItem('Update pass status', 'menuUpdatePasses')
    .addItem('Email ticked renewals', 'menuSendRenewals')
    .addToUi();
  try { updatePasses_(); } catch (err) { /* the menu still works */ }
}

function menuUpdatePasses() {
  const n = updatePasses_();
  SpreadsheetApp.getUi().alert(n === null ? 'There is no Passes tab yet.' : 'Updated ' + n + ' pass' + (n === 1 ? '' : 'es') + '.');
}

// The days a pass covers (yyyy-MM-dd). It expires PASS_DAYS days after the start date.
function passPeriod_(value, tz) {
  let iso = toIso_(value, tz);
  if (!isIso_(iso)) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return null;
    iso = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  }
  const end = addDaysIso_(iso, PASS_DAYS);
  const show = function (x) {
    const p = x.split('-').map(Number);
    return MONTH_NAMES[p[1] - 1] + ' ' + p[2];
  };
  return { start: iso, end: end, label: show(iso) + ' to ' + show(end) };
}

// Work out Used, Left, Weeks Under 2, Expires and Status for every pass. Returns the number of passes, or null with no tab.
function updatePasses_() {
  const ss = ss_();
  const sheet = ss.getSheetByName(PASSES_SHEET);
  if (!sheet) return null;
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return 0;

  const tz = ss.getSpreadsheetTimeZone();
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };
  if (col('email') < 0 || col('start date') < 0) return 0;

  // Each class a customer booked, counted once, by email.
  const booked = {};
  ss.getSheetByName(BOOKINGS_SHEET).getDataRange().getValues().slice(1).forEach(function (b) {
    const email = String(b[6] || '').trim().toLowerCase();
    const date = toIso_(b[3], tz);
    if (!email || !isIso_(date)) return;
    (booked[email] = booked[email] || {})[b[1] + '|' + date] = date;
  });

  const out = { used: [], left: [], under: [], expires: [], status: [] };
  rows.slice(1).forEach(function (r) {
    const email = String(r[col('email')] || '').trim().toLowerCase();
    const month = email ? passPeriod_(r[col('start date')], tz) : null;
    if (!month) { Object.keys(out).forEach(function (k) { out[k].push(['']); }); return; }

    const total = (col('classes') >= 0 && parseInt(r[col('classes')], 10) > 0) ? parseInt(r[col('classes')], 10) : DEFAULT_PASS_CLASSES;
    const dates = Object.keys(booked[email] || {}).map(function (k) { return booked[email][k]; })
      .filter(function (d) { return d >= month.start && d <= month.end; });
    const used = dates.length;

    // The first four 7 day blocks from the start date. Count the finished blocks with fewer than 2 classes.
    let under = 0;
    for (let k = 0; k < 4; k++) {
      const bs = addDaysIso_(month.start, 7 * k);
      const be = addDaysIso_(bs, 6);
      if (be >= today) continue;
      const inBlock = dates.filter(function (d) { return d >= bs && d <= be; }).length;
      if (inBlock < MIN_CLASSES_PER_WEEK) under++;
    }

    out.used.push([used]);
    out.left.push([Math.max(0, total - used)]);
    out.under.push([under]);
    out.expires.push([month.end]);
    out.status.push([today > month.end ? 'Expired' : (daysBetween_(today, month.end) <= EXPIRY_NOTICE_DAYS ? 'Ending soon' : 'Active')]);
  });

  const put = function (name, key) {
    if (col(name) < 0) return;
    sheet.getRange(2, col(name) + 1, out[key].length, 1).setValues(out[key]);
  };
  put('used', 'used'); put('left', 'left'); put('weeks under 2', 'under'); put('expires', 'expires'); put('status', 'status');

  if (col('status') >= 0) {
    const range = sheet.getRange(2, col('status') + 1, out.status.length, 1);
    range.setBackgrounds(out.status.map(function (s) {
      return [s[0] === 'Active' ? '#dff3e0' : (s[0] === 'Ending soon' ? '#fff3cd' : (s[0] ? '#f8d7d7' : '#ffffff'))];
    }));
  }
  return out.status.filter(function (s) { return s[0]; }).length;
}

function daysBetween_(fromIso, toIsoDate) {
  const a = fromIso.split('-').map(Number);
  const b = toIsoDate.split('-').map(Number);
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
}

function daysBetween_(fromIso, toIsoDate) {
  const a = fromIso.split('-').map(Number);
  const b = toIsoDate.split('-').map(Number);
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
}

// Rajam ticks Send Renewal on the passes she approves, then chooses Passes > Email ticked renewals.
// She sees who will be emailed and must say Yes. The emails come from her own Google account.
function menuSendRenewals() {
  const ui = SpreadsheetApp.getUi();
  const ss = ss_();
  const sheet = ss.getSheetByName(PASSES_SHEET);
  if (!sheet) { ui.alert('There is no Passes tab yet.'); return; }
  updatePasses_();

  const tz = ss.getSpreadsheetTimeZone();
  const rows = sheet.getDataRange().getValues();
  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const col = function (n) { return header.indexOf(n); };
  if (col('send renewal') < 0 || col('status') < 0 || col('email') < 0) {
    ui.alert('The Passes tab needs "Email", "Status" and "Send Renewal" columns.');
    return;
  }

  const send = [];
  const skipped = [];
  rows.slice(1).forEach(function (r, i) {
    const flag = r[col('send renewal')];
    const ticked = flag === true || ['yes', 'y', 'true'].indexOf(String(flag).trim().toLowerCase()) >= 0;
    if (!ticked) return;
    const email = String(r[col('email')] || '').trim();
    const status = String(r[col('status')] || '');
    const name = String(r[col('name')] || '').trim() || email;
    const period = passPeriod_(r[col('start date')], tz);
    if (!EMAIL_RE.test(email) || !period || ['Ending soon', 'Expired'].indexOf(status) < 0) {
      skipped.push(name + ' (' + (status || 'no status') + ')');
      return;
    }
    const total = (col('classes') >= 0 && parseInt(r[col('classes')], 10) > 0) ? parseInt(r[col('classes')], 10) : DEFAULT_PASS_CLASSES;
    send.push({ rowIndex: i + 2, name: name, email: email, status: status, period: period, total: total, used: parseInt(r[col('used')], 10) || 0 });
  });

  const skippedNote = skipped.length ? '\n\nTicked but skipped (the pass is still Active, or the email is not valid):\n' + skipped.join('\n') : '';
  if (!send.length) {
    ui.alert('Nobody to email.' + (skippedNote || '\n\nTick Send Renewal on the passes you approve. Only passes that are Ending soon or Expired are emailed.'));
    return;
  }
  if (send.length > MAX_RENEWALS_PER_RUN) { ui.alert('Please tick no more than ' + MAX_RENEWALS_PER_RUN + ' at a time.'); return; }

  const answer = ui.alert('Email ' + send.length + ' renewal notice' + (send.length === 1 ? '' : 's') + '?',
    send.map(function (s) { return s.name + ' <' + s.email + '> (' + s.status + ')'; }).join('\n') + skippedNote, ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;

  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const sentCol = col('renewal sent');
  send.forEach(function (s) {
    const reason = s.status === 'Expired' ? 'your class pass (' + s.period.label + ') has ended'
      : 'your class pass (' + s.period.label + ') ends on ' + s.period.end;
    MailApp.sendEmail({
      to: s.email,
      subject: s.status === 'Ending soon' ? 'Your class pass is ending soon' : 'Time to renew your class pass',
      body: ['Hi ' + s.name + ',', '',
        'Thank you for practicing with me. I noticed that ' + reason + '.',
        'You booked ' + s.used + ' of ' + s.total + ' classes on this pass.', '',
        'To keep going, reply to this email to renew your pass, and book your next classes here:', SITE_BOOK_URL, '',
        'Rajam'].join('\n'),
      name: 'Rajam Mulkar'
    });
    if (sentCol >= 0) sheet.getRange(s.rowIndex, sentCol + 1).setValue(today);
    sheet.getRange(s.rowIndex, col('send renewal') + 1).setValue(false);
  });
  ui.alert('Sent ' + send.length + ' renewal email' + (send.length === 1 ? '' : 's') + '.');
}
