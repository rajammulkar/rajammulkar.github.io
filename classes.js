// Classes page: the Class_types tab of Rajam's sheet. Falls back to the Practices tab, then to built-in text.
(function () {
  const API_URL = (window.SITE_CONFIG || {}).API_URL || 'PASTE_WEB_APP_URL_HERE';
  const list = document.getElementById('class-list');

  const FALLBACK = [
    { title: 'Iyengar Yoga', description: 'Precise, mindful alignment in every pose, with props and careful attention to build strength, flexibility, and steadiness.' },
    { title: 'Sound Healing', description: 'Deep rest through sound and vibration. Let the body soften and the mind settle.' },
    { title: 'Reiki', description: 'Gentle, hands-on energy work to support relaxation and a sense of calm.' },
    { title: 'Pranayama', description: 'Breathing practices that steady the mind, build energy, and bring focus.' }
  ];

  // All sheet text goes in with textContent, never innerHTML.
  function render(items) {
    list.textContent = '';
    items.forEach(function (c, i) {
      const row = document.createElement('article');
      row.className = 'ctype' + (i % 2 ? ' reverse' : '');
      if (/^https:\/\//i.test(c.photo || '')) {
        const img = document.createElement('img');
        img.className = 'ctype-photo';
        img.alt = c.title;
        img.loading = i < 2 ? 'eager' : 'lazy';
        img.referrerPolicy = 'no-referrer';
        if (window.SiteUI) SiteUI.trackImage(img);
        img.src = c.photo;
        row.appendChild(img);
      } else {
        row.classList.add('no-photo');
      }
      const text = document.createElement('div');
      const h = document.createElement('h2');
      h.textContent = c.title;
      const p = document.createElement('p');
      p.className = 'rich';
      p.textContent = c.description;
      text.append(h, p);
      row.appendChild(text);
      list.appendChild(row);
    });
  }

  function pick(data) {
    if (Array.isArray(data.classTypes) && data.classTypes.length) return data.classTypes;
    if (data.classTypes === null || data.classTypes === undefined) {
      if (Array.isArray(data.practices) && data.practices.length) return data.practices;
      if (!Array.isArray(data.practices)) return FALLBACK;
    }
    return [];
  }

  render(FALLBACK);
  if (!API_URL || API_URL.indexOf('PASTE_') === 0) return;
  fetch(API_URL + '?part=content')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (!data.ok) return;
      const items = pick(data);
      if (items.length) render(items);
    })
    .catch(function () { /* keep the text already shown */ });
})();
