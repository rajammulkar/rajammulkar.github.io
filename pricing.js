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
      if (!byType[p.type]) { byType[p.type] = { locs: [], by: {} }; types.push(p.type); }
      const t = byType[p.type];
      if (!t.by[p.location]) { t.by[p.location] = []; t.locs.push(p.location); }
      t.by[p.location].push(p);
    });

    types.forEach(function (type) {
      const sec = el('section', 'pkg-type');
      sec.appendChild(el('h2', 'pkg-type-title', type));
      const grid = el('div', 'pkg-locs');
      byType[type].locs.forEach(function (loc) {
        const card = el('div', 'pkg-loc');
        card.appendChild(el('h3', '', loc));
        const ul = el('ul', 'pkg-list');
        byType[type].by[loc].forEach(function (p) {
          const li = el('li', 'pkg-row');
          const left = el('div', 'pkg-main');
          const group = groupLabel(p.group);
          let title = p.classes + (p.classes === 1 ? ' class' : ' classes');
          if (group) title += ' \u00B7 ' + group;
          left.appendChild(el('span', 'pkg-name', title));
          const meta = [validity(p)].filter(Boolean).join(' \u00B7 ');
          if (meta) left.appendChild(el('span', 'pkg-meta', meta));
          const right = el('div', 'pkg-price');
          const per = p.group && p.group !== '-' ? ' per person' : '';
          right.appendChild(el('span', 'pkg-amount', money(p.price) + ' ' + p.currency + per));
          const save = pct(p.discount);
          if (save) right.appendChild(el('span', 'pkg-save', save));
          li.appendChild(left);
          li.appendChild(right);
          ul.appendChild(li);
        });
        card.appendChild(ul);
        grid.appendChild(card);
      });
      sec.appendChild(grid);
      box.appendChild(sec);
    });
    status.hidden = true;
    document.getElementById('pkg-how').hidden = false;
  }

  function showMessage(text) {
    status.hidden = false;
    status.textContent = text;
  }

  if (isLocal && location.search.includes('demo')) {
    render(SAMPLE);
    return;
  }
  if (API_URL.indexOf('PASTE_') === 0) {
    showMessage('Packages are not available right now. Please message Rajam for prices.');
    return;
  }
  fetch(API_URL + '?part=packages')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      const list = (data && data.ok && Array.isArray(data.packages)) ? data.packages : [];
      if (!list.length) { showMessage('Packages are not available right now. Please message Rajam for prices.'); return; }
      render(list);
    })
    .catch(function () {
      showMessage('Packages could not be loaded. Please try again in a moment.');
    });
})();
