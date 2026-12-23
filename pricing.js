// Class Packages page. Rows come from the Packages tab in the sheet (?part=packages).
// Sample rows are used only on localhost with ?demo, for previewing the layout.
(function () {
  const API_URL = (window.SITE_CONFIG || {}).API_URL || 'PASTE_WEB_APP_URL_HERE';
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  const SAMPLE = [
    ['Royal Academy, Muscat', 1, '-', 'Yoga', 8, 'rials', '0%', 7],
    ['Royal Academy, Muscat', 5, '-', 'Yoga', 38, 'rials', '5%', 30],
    ['Royal Academy, Muscat', 10, '-', 'Yoga', 72, 'rials', '10%', 45],
    ['Royal Academy, Muscat', 20, '-', 'Yoga', 128, 'rials', '20%', 60],
    ['Aello Yoga Studio, Muscat', 1, '-', 'Yoga', 8.5, 'rials', '0%', 7],
    ['Aello Yoga Studio, Muscat', 5, '-', 'Yoga', 40.375, 'rials', '5%', 30],
    ['Aello Yoga Studio, Muscat', 10, '-', 'Yoga', 76.5, 'rials', '10%', 45],
    ['Aello Yoga Studio, Muscat', 20, '-', 'Yoga', 136, 'rials', '20%', 60],
    ['Private Classes', 1, '-', 'Yoga', 30, 'rials', '0%', 7],
    ['Private Classes', 4, '-', 'Yoga', 110, 'rials', '8.33%', 20],
    ['Private Classes', 8, '-', 'Yoga', 200, 'rials', '16.67%', 30],
    ['British Osteopathy Center', 1, '1', 'Sound Healing', 38, 'rials', '', '-'],
    ['British Osteopathy Center', 1, '2', 'Sound Healing', 30, 'rials', '', '-'],
    ['British Osteopathy Center', 1, '5+', 'Sound Healing', 15, 'rials', '', '-'],
    ['Private Session', 1, '1', 'Reiki Healing', 35, 'rials', '0%', 7],
    ['Private Session', 2, '1', 'Reiki Healing', 65, 'rials', '7.14%', 14],
    ['Private Session', 4, '1', 'Reiki Healing', 120, 'rials', '14.29%', 30]
  ].map(function (r) {
    return { location: r[0], classes: r[1], group: r[2], type: r[3], price: r[4], currency: r[5], discount: r[6], days: r[7] };
  });

  const box = document.getElementById('packages');
  const status = document.getElementById('status');

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function money(n) { return String(Math.round(n * 1000) / 1000); }

  function pct(s) {
    const n = parseFloat(String(s || '').replace('%', ''));
    if (!(n > 0)) return '';
    return 'Save ' + (Math.round(n * 10) / 10) + '%';
  }

  function groupLabel(g) {
    if (!g || g === '-') return '';
    if (g === '1') return '1 person';
    return g + ' people';
  }

  function validity(p) {
    if (p.days === '-' || p.days === '' || p.days == null) return '';
    return 'Valid ' + p.days + ' days';
  }

  function render(list) {
    // Types in the order they first appear, then locations in the order they first appear.
    const types = [], byType = {};
    list.forEach(function (p) {
      if (!byType[p.type]) { byType[p.type] = { locs: [], by: {}, contacts: [] }; types.push(p.type); }
      const t = byType[p.type];
      if (p.contact) { t.contacts.push(p); return; }
      if (!t.by[p.location]) { t.by[p.location] = []; t.locs.push(p.location); }
      t.by[p.location].push(p);
    });

    types.forEach(function (type) {
      const sec = el('section', 'pkg-type');
      sec.appendChild(el('h2', 'pkg-type-title', type));
      const grid = el('div', 'pkg-locs');
      byType[type].locs.forEach(function (loc) {
        const items = byType[type].by[loc];
        const card = el('div', 'pkg-loc');
        card.appendChild(el('h3', '', loc));

        // The package with the biggest discount at a location, when there are choices, is the best value.
        let bestAt = -1, best = 0;
        items.forEach(function (p, i) {
          const d = parseFloat(String(p.discount || '').replace('%', '')) || 0;
          if (d > best) { best = d; bestAt = i; }
        });

        const tiles = el('div', 'pkg-tiles');
        items.forEach(function (p, i) {
          const tile = el('div', 'pkg-tile' + (i === bestAt && items.length > 1 ? ' best' : ''));
          const group = groupLabel(p.group);
          const head = el('div', 'pkg-tile-head');
          head.appendChild(el('span', 'pkg-count', p.classes + (p.classes === 1 ? ' class' : ' classes')));
          const save = pct(p.discount);
          if (save) head.appendChild(el('span', 'pkg-badge', i === bestAt && items.length > 1 ? 'Best value \u00B7 ' + save : save));
          tile.appendChild(head);

          const price = el('div', 'pkg-amount');
          price.appendChild(el('span', 'pkg-num', money(p.price)));
          price.appendChild(el('span', 'pkg-cur', ' ' + p.currency));
          tile.appendChild(price);

          if (group) tile.appendChild(el('div', 'pkg-sub', 'per person \u00B7 ' + (p.group === '1' ? 'individual' : 'group of ' + p.group)));
          else if (p.classes > 1) tile.appendChild(el('div', 'pkg-sub', money(Math.round(p.price / p.classes * 100) / 100) + ' ' + p.currency + ' per class'));
          const v = validity(p);
          if (v) tile.appendChild(el('div', 'pkg-valid', v));
          tiles.appendChild(tile);
        });
        card.appendChild(tiles);
        grid.appendChild(card);
      });
      byType[type].contacts.forEach(function (cp) {
        const card = el('div', 'pkg-contact');
        const text = el('div', 'pkg-contact-text');
        text.appendChild(el('p', '', cp.description || ('Contact Rajam to arrange ' + cp.type + '.')));
        card.appendChild(text);
        card.appendChild(contactLinks(cp.type));
        grid.appendChild(card);
      });
      sec.appendChild(grid);
      box.appendChild(sec);
    });
    status.hidden = true;
    document.getElementById('pkg-how').hidden = false;
  }

  // Contact details come from the Site tab: whatsapp_contact_url and contact_email.
  let contactInfo = {};

  function contactLinks(title) {
    const wrap = el('div', 'cta');
    const wa = contactInfo.whatsapp_contact_url || '';
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com|www\.whatsapp\.com|whatsapp\.com)\//i.test(wa)) {
      try {
        const u = new URL(wa);
        u.searchParams.set('text', 'Hi Rajam, I would like to know more about ' + title + '.');
        const a = el('a', 'btn primary', 'Message Rajam on WhatsApp');
        a.href = u.toString(); a.target = '_blank'; a.rel = 'noopener';
        wrap.appendChild(a);
      } catch (e) { /* ignore a bad link */ }
    }
    const mail = contactInfo.contact_email || '';
    if (/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(mail)) {
      const a = el('a', 'btn', 'Email Rajam');
      a.href = 'mailto:' + mail + '?subject=' + encodeURIComponent(title);
      wrap.appendChild(a);
    }
    return wrap;
  }

  function showMessage(text) {
    status.hidden = false;
    status.textContent = text;
  }

  if (isLocal && location.search.includes('demo')) {
    contactInfo = { whatsapp_contact_url: 'https://wa.me/96800000000', contact_email: 'hello@example.com' };
    render(SAMPLE.concat([
      { contact: true, type: 'Private Yoga Instruction', location: '', description: '' },
      { contact: true, type: 'Sound Healing', location: '', description: 'Sessions and masterclasses using sound and vibration.' }
    ]));
    return;
  }
  if (API_URL.indexOf('PASTE_') === 0) {
    showMessage('Packages are not available right now. Please message Rajam for prices.');
    return;
  }
  Promise.all([
    fetch(API_URL + '?part=content').then(function (r) { return r.json(); }).catch(function () { return {}; }),
    fetch(API_URL + '?part=packages').then(function (r) { return r.json(); })
  ])
    .then(function (res) {
      contactInfo = (res[0] && res[0].site) || {};
      const data = res[1];
      const list = (data && data.ok && Array.isArray(data.packages)) ? data.packages : [];
      if (!list.length) { showMessage('Packages are not available right now. Please message Rajam for prices.'); return; }
      render(list);
    })
    .catch(function () {
      showMessage('Packages could not be loaded. Please try again in a moment.');
    });
})();
