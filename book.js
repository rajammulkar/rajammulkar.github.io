// The Apps Script web app URL is set in config.js.
const API_URL = (window.SITE_CONFIG || {}).API_URL || 'PASTE_WEB_APP_URL_HERE';

const isConfigured = !API_URL.startsWith('PASTE_');
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

const $ = function (id) { return document.getElementById(id); };
const statusEl = $('status');
const scheduleEl = $('schedule');
const weekLabel = $('week-label');
const prevBtn = $('prev-week');
const nextBtn = $('next-week');
const formSection = $('form-section');
const form = $('booking-form');
const messageEl = $('form-message');
const submitBtn = $('submit');
const selectedList = $('selected-list');
const selectedCount = $('selected-count');
const tray = $('tray');
const trayText = $('tray-text');

let allClasses = [];
let activeType = '';   // '' means all class types

// One color per class type, assigned in alphabetical order so a type keeps its color all year.
// Every color keeps white text readable.
const TYPE_COLORS = ['#D62828', '#1f7a6d', '#3b4cca', '#9a6412', '#7a2e6e', '#111111', '#2f6f2f', '#b0306a'];
let typeColors = {};

// After the hand-picked colors run out, generate more with spread-out hues, so no two types ever share a color.
function nthColor(i) {
  if (i < TYPE_COLORS.length) return TYPE_COLORS[i];
  const hue = Math.round(((i - TYPE_COLORS.length) * 137.5 + 20) % 360);
  return 'hsl(' + hue + ', 60%, 32%)';
}
function colorFor(type) { return typeColors[type] || ''; }
let formInView = false;
const selected = new Set();            // class ids; kept when changing weeks
let weekStart = startOfWeek(new Date());
const currentWeekStart = new Date(weekStart);

// ---------- helpers ----------

// All visitor and spreadsheet text is inserted with textContent, never innerHTML.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function parseDay(iso) { return new Date(iso + 'T00:00:00'); }

function toIso(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

// Weeks run Monday to Sunday.
function startOfWeek(d) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function fmt(d, opts) { return d.toLocaleDateString('en-US', opts); }

function classById(id) { return allClasses.find(function (c) { return c.id === id; }); }

// ---------- schedule ----------

function renderWeek() {
  const weekEnd = addDays(weekStart, 6);
  const startIso = toIso(weekStart);
  const endIso = toIso(weekEnd);

  weekLabel.textContent = fmt(weekStart, { month: 'long', day: 'numeric' }) + ' to ' +
    fmt(weekEnd, { month: 'long', day: 'numeric', year: 'numeric' });

  const lastClass = allClasses.length ? parseDay(allClasses[allClasses.length - 1].date) : weekStart;
  prevBtn.disabled = weekStart <= currentWeekStart;
  nextBtn.disabled = startOfWeek(lastClass) <= weekStart;

  const weekClasses = allClasses.filter(function (c) {
    return c.date >= startIso && c.date <= endIso && (!activeType || c.type === activeType);
  });
  scheduleEl.replaceChildren();

  if (!weekClasses.length) {
    statusEl.textContent = allClasses.length
      ? 'No ' + (activeType ? activeType.toLowerCase() + ' ' : '') + 'classes this week. Use the arrows to see other weeks.'
      : 'No classes are scheduled right now. Please check back soon.';
    return;
  }
  statusEl.textContent = '';

  const byDay = {};
  weekClasses.forEach(function (c) { (byDay[c.date] = byDay[c.date] || []).push(c); });

  Object.keys(byDay).sort().forEach(function (day) {
    const group = el('div', 'day');
    group.appendChild(el('h3', 'day-title', fmt(parseDay(day), { weekday: 'long', month: 'long', day: 'numeric' })));

    byDay[day].forEach(function (c) {
      const full = c.spotsLeft === 0;
      const row = el('label', 'class-row' + (full ? ' is-full' : '') + (c.type ? ' has-type' : ''));
      if (c.type) row.style.setProperty('--type-color', colorFor(c.type));

      const box = el('input');
      box.type = 'checkbox';
      box.checked = selected.has(c.id);
      box.disabled = full;
      box.addEventListener('change', function () {
        if (box.checked) selected.add(c.id); else selected.delete(c.id);
        row.classList.toggle('is-selected', box.checked);
        updateSelection();
      });
      row.classList.toggle('is-selected', box.checked);
      row.appendChild(box);

      const info = el('span', 'class-info');
      const title = el('span', 'class-name', c.name);
      if (c.type) title.appendChild(el('span', 'class-type', c.type));
      info.appendChild(title);
      info.appendChild(el('span', 'class-time', c.time + (c.duration ? ' \u00B7 ' + c.duration : '')));
      const meta = [c.location, c.price].filter(Boolean).join(' \u00B7 ');
      if (meta) info.appendChild(el('span', 'class-meta', meta));
      if (c.description) info.appendChild(el('span', 'class-meta', c.description));
      row.appendChild(info);

      let spotsText = 'Spots available';
      if (c.spotsLeft !== null) spotsText = full ? 'Full' : c.spotsLeft + ' left';
      row.appendChild(el('span', 'class-spots' + (full || (c.spotsLeft !== null && c.spotsLeft <= 3) ? ' low' : ''), spotsText));

      group.appendChild(row);
    });
    scheduleEl.appendChild(group);
  });
}

// Filter chips: one per class type that Rajam has entered in the sheet.
function renderFilters() {
  const filterEl = $('type-filter');
  const types = Array.from(new Set(allClasses.map(function (c) { return c.type; }).filter(Boolean)));
  typeColors = {};
  types.slice().sort().forEach(function (t, i) { typeColors[t] = nthColor(i); });
  filterEl.replaceChildren();
  if (!types.length) { filterEl.hidden = true; activeType = ''; return; }
  if (activeType && types.indexOf(activeType) < 0) activeType = '';
  filterEl.hidden = false;
  ['All'].concat(types).forEach(function (label) {
    const value = label === 'All' ? '' : label;
    const chip = el('button', 'chip' + (value === activeType ? ' is-active' : ''), label);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(value === activeType));
    if (value) chip.style.setProperty('--type-color', colorFor(value));
    chip.addEventListener('click', function () {
      activeType = value;
      renderFilters();
      renderWeek();
    });
    filterEl.appendChild(chip);
  });
}

// ---------- selection and form ----------

function updateSelection() {
  // Drop any selected class that is no longer in the schedule.
  Array.from(selected).forEach(function (id) { if (!classById(id)) selected.delete(id); });

  const chosen = allClasses.filter(function (c) { return selected.has(c.id); });
  selectedList.replaceChildren();

  chosen.forEach(function (c) {
    const li = el('li', '');
    li.appendChild(el('span', '', c.name + ', ' + fmt(parseDay(c.date), { weekday: 'short', month: 'short', day: 'numeric' }) + ' at ' + c.time));
    const remove = el('button', 'link-btn', 'Remove');
    remove.type = 'button';
    remove.addEventListener('click', function () {
      selected.delete(c.id);
      renderWeek();
      updateSelection();
    });
    li.appendChild(remove);
    selectedList.appendChild(li);
  });

  const n = chosen.length;
  const label = n + ' class' + (n === 1 ? '' : 'es') + ' selected';
  selectedCount.textContent = label;
  trayText.textContent = label;
  formSection.hidden = n === 0;
  syncTray();
}

// The floating bar is only useful while the form is out of view.
function syncTray() {
  tray.hidden = selected.size === 0 || formInView;
}

if ('IntersectionObserver' in window) {
  new IntersectionObserver(function (entries) {
    formInView = entries[0].isIntersecting;
    syncTray();
  }, { threshold: 0.15 }).observe(formSection);
}

$('tray-go').addEventListener('click', function () {
  formSection.scrollIntoView({ behavior: 'smooth' });
  $('name').focus({ preventScroll: true });
});

prevBtn.addEventListener('click', function () { weekStart = addDays(weekStart, -7); renderWeek(); });
nextBtn.addEventListener('click', function () { weekStart = addDays(weekStart, 7); renderWeek(); });

// ---------- loading ----------

// Sample classes so the page can be previewed on this computer before the backend exists.
function demoClasses() {
  const mon = startOfWeek(new Date());
  const mk = function (offset, time, name, dur, spots) {
    return { id: 'demo' + offset + time + name, name: name, date: toIso(addDays(mon, offset)), time: time, duration: dur,
      location: 'TK', price: 'TK', description: 'Sample class for previewing the page.', spotsLeft: spots,
      type: /Sound|Reiki/.test(name) ? 'Workshop' : 'Weekly Class' };
  };
  return [
    mk(0, '6:00 PM', 'Iyengar Yoga: Foundations', '75 min', 8),
    mk(2, '7:30 AM', 'Pranayama and Meditation', '45 min', 5),
    mk(2, '6:00 PM', 'Iyengar Yoga: Foundations', '75 min', 0),
    mk(4, '7:30 PM', 'Sound Healing Journey', '60 min', 2),
    mk(5, '9:00 AM', 'Reiki Circle', '60 min', null),
    mk(8, '6:00 PM', 'Iyengar Yoga: Foundations', '75 min', 8)
  ];
}

function show(classes) {
  allClasses = classes;
  // Open on the first week that has classes if the current week is empty.
  const hasThisWeek = classes.some(function (c) { return c.date >= toIso(weekStart) && c.date <= toIso(addDays(weekStart, 6)); });
  if (!hasThisWeek && classes.length) weekStart = startOfWeek(parseDay(classes[0].date));
  renderFilters();
  renderWeek();
  updateSelection();
}

// ---------- special events ----------

function eventDates(ev) {
  const o = { weekday: 'short', month: 'short', day: 'numeric' };
  const start = fmt(parseDay(ev.date), o);
  if (!ev.endDate || ev.endDate === ev.date) return start;
  return start + ' to ' + fmt(parseDay(ev.endDate), o);
}

function renderEvents(events) {
  const section = $('events-section');
  const list = $('events');
  if (!section || !list || !events || !events.length) return;
  list.textContent = '';
  events.forEach(function (ev) {
    const card = el('article', 'event-card');
    if (ev.photo) {
      const img = document.createElement('img');
      img.alt = ev.title;
      img.loading = 'lazy';
      if (window.SiteUI) SiteUI.trackImage(img);
      img.src = ev.photo;
      card.appendChild(img);
    }
    const body = el('div', 'event-body');
    body.appendChild(el('h3', '', ev.title));
    body.appendChild(el('p', 'event-when', eventDates(ev)));
    String(ev.time || '').split('\n').filter(Boolean).forEach(function (t) { body.appendChild(el('p', 'event-when event-time', t)); });
    if (ev.location) body.appendChild(el('p', 'event-where', ev.location));
    if (ev.description) {
      const more = el('details', 'event-more');
      more.appendChild(el('summary', '', 'Details'));
      more.appendChild(el('p', 'event-desc', ev.description));
      body.appendChild(more);
    }
    if (ev.price) body.appendChild(el('p', 'event-price', ev.price));
    if (ev.link && /^https:\/\//i.test(ev.link)) {
      const a = el('a', 'btn', 'Learn more');
      a.href = ev.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      body.appendChild(a);
    }
    card.appendChild(body);
    list.appendChild(card);
  });
  section.hidden = false;
}

async function loadEvents() {
  if (isLocal && location.search.includes('demo')) {
    const mon = startOfWeek(new Date());
    renderEvents([
      { title: 'Sound Bath Under the Stars', date: toIso(addDays(mon, 12)), endDate: '', time: '7:00 PM', location: 'Community Hall', price: '$30', description: 'An evening of gongs, bowls and deep rest.', photo: '', link: 'https://example.com' },
      { title: 'Weekend Iyengar Intensive', date: toIso(addDays(mon, 19)), endDate: toIso(addDays(mon, 20)), time: '9:00 AM', location: 'Studio', price: '$120', description: 'Two days of alignment and breath work.', photo: '', link: '' }
    ]);
    return;
  }
  if (!isConfigured) return;
  try {
    const res = await fetch(API_URL + '?part=events');
    const data = await res.json();
    if (data.ok) renderEvents(data.events);
  } catch (err) { /* section stays hidden */ }
}

async function loadClasses() {
  loadEvents();
  if (isLocal && location.search.includes('demo')) {
    show(demoClasses());
    statusEl.textContent = 'Preview mode: these are sample classes.';
    return;
  }
  if (!isConfigured) {
    if (isLocal) {
      show(demoClasses());
      statusEl.textContent = 'Preview mode: these are sample classes.';
    } else {
      statusEl.textContent = 'Online booking opens soon. Please check back.';
      prevBtn.disabled = true;
      nextBtn.disabled = true;
    }
    return;
  }
  try {
    const res = await fetch(API_URL + '?part=classes');
    const data = await res.json();
    if (!data.ok) throw new Error('bad response');
    show(data.classes);
  } catch (err) {
    statusEl.textContent = 'We could not load the classes. Please refresh the page or try again later.';
  }
}

// ---------- submit ----------

form.addEventListener('submit', async function (e) {
  e.preventDefault();
  messageEl.className = 'form-message';

  const payload = {
    classIds: Array.from(selected),
    name: form.name.value.trim(),
    email: form.email.value.trim(),
    phone: form.phone.value.trim(),
    spots: form.spots.value,
    notes: form.notes.value.trim(),
    website: form.website.value
  };

  if (!payload.classIds.length) {
    messageEl.textContent = 'Please choose at least one class.';
    messageEl.classList.add('error');
    return;
  }
  if (!payload.name || !payload.email || !payload.phone || !form.email.checkValidity() || !form.phone.checkValidity()) {
    messageEl.textContent = 'Please enter your name, a valid email address, and a valid phone number.';
    messageEl.classList.add('error');
    return;
  }
  if (!isConfigured || (isLocal && location.search.includes('demo'))) {
    messageEl.textContent = 'Preview mode: nothing was sent.';
    return;
  }

  submitBtn.disabled = true;
  messageEl.textContent = 'Sending...';
  try {
    // text/plain avoids a browser preflight request, which Apps Script does not answer.
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'failed');
    form.reset();
    selected.clear();
    updateSelection();
    renderWeek();
    const done = $('done');
    done.textContent = 'Thank you. Your booking request is in, and Rajam will confirm by email.';
    done.hidden = false;
    done.scrollIntoView({ behavior: 'smooth', block: 'center' });
    loadClasses();
  } catch (err) {
    messageEl.textContent = (err && err.message && err.message !== 'failed' && err.message !== 'Failed to fetch')
      ? err.message
      : 'We could not send your request. Please try again.';
    messageEl.classList.add('error');
  } finally {
    submitBtn.disabled = false;
  }
});

loadClasses();
