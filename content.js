// Fills the homepage with content from Rajam's Google Sheet (through the Apps Script).
// The text already in index.html is the fallback, so the page never shows blank sections.
(function () {
  const API_URL = (window.SITE_CONFIG || {}).API_URL || '';
  if (!API_URL || API_URL.startsWith('PASTE_')) return;

  const CACHE_KEY = 'site-content-v1';
  const CACHE_MS = 5 * 60 * 1000;

  // Sheet text is inserted with textContent only, never innerHTML.
  function setText(key, value) {
    document.querySelectorAll('[data-text="' + key + '"]').forEach(function (n) { n.textContent = value; });
  }

  // Only https links are accepted. A link without a URL stays hidden.
  function setLinks(key, value) {
    document.querySelectorAll('[data-href="' + key + '"]').forEach(function (a) {
      if (/^https:\/\//i.test(value)) {
        a.href = value;
        a.hidden = false;
      }
    });
  }

  function setPhoto(key, url, altText) {
    if (!/^https:\/\//i.test(url)) return;
    document.querySelectorAll('[data-photo="' + key + '"]').forEach(function (holder) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = altText;
      img.referrerPolicy = 'no-referrer';
      img.className = holder.className;
      holder.replaceWith(img);
    });
  }

  function renderPractices(list) {
    const grid = document.getElementById('practice-grid');
    if (!grid || !list || !list.length) return;
    grid.replaceChildren();
    list.forEach(function (p) {
      const card = document.createElement('article');
      card.className = 'card';
      const h = document.createElement('h3');
      h.textContent = p.title;
      const d = document.createElement('p');
      d.textContent = p.description;
      card.append(h, d);
      grid.appendChild(card);
    });
  }

  function apply(data) {
    const site = data.site || {};
    ['headline', 'eyebrow', 'intro', 'banner_title', 'banner_subtitle',
      'podcast_text', 'kombucha_text', 'garfield_text'].forEach(function (k) {
      if (site[k]) setText(k, site[k]);
    });
    ['podcast_url', 'youtube_url', 'instagram_url', 'kombucha_url', 'garfield_instagram_url'].forEach(function (k) {
      if (site[k]) setLinks(k, site[k]);
    });
    document.querySelectorAll('[data-href="contact_email"]').forEach(function (a) {
      if (site.contact_email) { a.href = 'mailto:' + site.contact_email; a.hidden = false; }
    });
    setPhoto('rajam_photo', site.rajam_photo_url, 'Rajam Mulkar');
    setPhoto('garfield_photo', site.garfield_photo_url, 'Garfield the cat');
    renderPractices(data.practices);
  }

  // Show the last saved copy at once, then refresh it from the sheet.
  try {
    const saved = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (saved && Date.now() - saved.at < CACHE_MS) { apply(saved.data); return; }
  } catch (err) { /* ignore a bad cache */ }

  fetch(API_URL)
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (!data.ok) return;
      apply(data);
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (err) { /* storage full or blocked */ }
    })
    .catch(function () { /* keep the fallback text */ });
})();
