// Fills the homepage with content from Rajam's Google Sheet (through the Apps Script).
// The text already in index.html is the fallback, so the page never shows blank sections.
(function () {
  const API_URL = (window.SITE_CONFIG || {}).API_URL || '';
  if (!API_URL || API_URL.startsWith('PASTE_')) { document.documentElement.classList.remove('content-loading'); return; }

  const CACHE_KEY = 'site-content-v3';

  // The page hides its "coming soon" text while content loads, so visitors never see it flash.
  const root = document.documentElement;
  function doneLoading() { root.classList.remove('content-loading'); }
  setTimeout(doneLoading, 6000);

  // Pictures show a loading shimmer until they arrive (helpers are in site-ui.js).
  function track(img) { if (window.SiteUI) window.SiteUI.trackImage(img); }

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
      // Already a picture (from the saved copy): just update it if the link changed.
      if (holder.tagName === 'IMG') {
        if (holder.src !== url) { holder.src = url; track(holder); }
        return;
      }
      const img = document.createElement('img');
      img.dataset.photo = key;
      img.src = url;
      img.alt = altText;
      img.referrerPolicy = 'no-referrer';
      img.className = holder.className.replace('placeholder', '').replace('brand', '').trim();
      track(img);
      img.decoding = 'async';
      if (key === 'rajam_photo') img.setAttribute('fetchpriority', 'high');
      holder.replaceWith(img);
    });
  }

  // Class-type cards go in balanced rows, so the last row is never a lone card.
  function layoutPractices() {
    const grid = document.getElementById('practice-grid');
    if (grid && window.SiteUI) window.SiteUI.balance(grid, { minCard: 230, maxCols: 4, gap: 20, mode: 'cards' });
  }
  layoutPractices();

  // The Fizzy Karma logo fills the left pane of its section. Until it is set, the pane shows the brand name.
  function setLogo(url) {
    if (!/^https:\/\//i.test(url || '')) return;
    document.querySelectorAll('[data-logo-frame="fizzy_karma_logo"]').forEach(function (frame) {
      const existing = frame.querySelector('img');
      if (existing) {
        if (existing.src !== url) { existing.src = url; track(existing); }
        return;
      }
      const logo = document.createElement('img');
      logo.className = 'brand-logo';
      logo.alt = 'Fizzy Karma';
      logo.referrerPolicy = 'no-referrer';
      logo.src = url;
      track(logo);
      frame.replaceChildren(logo);
      frame.classList.add('has-logo');
    });
  }

  function renderPractices(list) {
    const grid = document.getElementById('practice-grid');
    // No Practices tab at all: keep the built-in cards. A tab with nothing set to show hides the section.
    if (!grid || !Array.isArray(list)) return;
    const section = document.getElementById('practice');
    if (section) section.hidden = list.length === 0;
    grid.replaceChildren();
    list.forEach(function (p) {
      const card = document.createElement('article');
      card.className = 'card';
      if (/^https:\/\//i.test(p.photo || '')) {
        const pic = document.createElement('img');
        pic.className = 'card-photo';
        pic.src = p.photo;
        pic.alt = '';
        pic.loading = 'lazy';
        pic.referrerPolicy = 'no-referrer';
        track(pic);
        card.appendChild(pic);
      }
      const h = document.createElement('h3');
      h.textContent = p.title;
      const d = document.createElement('p');
      d.textContent = p.description;
      card.append(h, d);
      grid.appendChild(card);
    });
    layoutPractices();
  }

  // The first four gallery photos replace the placeholder tiles on the homepage.
  function renderPreview(list) {
    const strip = document.getElementById('gallery-preview');
    const section = document.getElementById('moments');
    if (!strip || !section) return;

    // Show the section only when there are at least 3 photos, and never more than 4.
    const photos = (Array.isArray(list) ? list : []).filter(function (g) { return /^https:\/\//i.test(g.thumb || ''); }).slice(0, 4);
    section.hidden = photos.length < 3;
    if (section.hidden) { strip.replaceChildren(); return; }
    strip.style.setProperty('--n', String(photos.length));
    strip.dataset.n = String(photos.length);
    strip.replaceChildren();
    photos.forEach(function (g) {
      const a = document.createElement('a');
      a.className = 'tile';
      a.href = 'gallery.html';
      a.setAttribute('aria-label', 'Open the gallery' + (g.caption ? ': ' + g.caption : ''));
      const img = document.createElement('img');
      img.src = g.thumb;
      img.alt = g.caption || 'Photo';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      track(img);
      a.appendChild(img);
      strip.appendChild(a);
    });
  }

  // About, testimonials, and visit details appear only when Rajam has filled them in.
  function renderInfo(site, testimonials) {
    const show = function (id, on) { const n = document.getElementById(id); if (n) n.hidden = !on; };
    show('about', !!site.about_text);

    const list = document.getElementById('testimonial-list');
    const quotes = (Array.isArray(testimonials) ? testimonials : []).filter(function (t) {
      const s = String((t && t.section) || '').trim().toLowerCase();
      return !s || s === 'yoga' || s === 'home';
    }).slice(0, 12);
    if (list) {
      list.textContent = '';
      quotes.forEach(function (t) {
        if (!t || !t.quote) return;
        const fig = document.createElement('figure');
        fig.className = 'testimonial';
        const q = document.createElement('blockquote');
        q.textContent = t.quote;
        fig.appendChild(q);
        if (t.name) {
          const c = document.createElement('figcaption');
          c.textContent = t.name;
          fig.appendChild(c);
        }
        list.appendChild(fig);
      });
      if (window.SiteUI) window.SiteUI.balance(list, { minCard: 260, maxCols: 3, gap: 20, mode: 'cards' });
    }
    show('testimonials', !!(list && list.children.length));

    const where = !!(site.visit_text || site.map_url);
    show('visit-where', where);
    show('visit-expect', !!site.expect_text);
    show('visit', where || !!site.expect_text);
  }

  function apply(data) {
    const site = data.site || {};
    if (window.SiteUI) window.SiteUI.applyFlags({ products: site.show_products ? site.show_products !== 'no' : undefined, about: !!site.about_text });
    ['headline', 'eyebrow', 'intro', 'banner_title', 'banner_subtitle',
      'podcast_text', 'kombucha_text', 'garfield_text',
      'practice_title', 'moments_title', 'podcast_title', 'fizzy_karma_title', 'garfield_title', 'connect_title',
      'about_title', 'about_text', 'testimonials_title', 'visit_title', 'visit_text', 'expect_text'].forEach(function (k) {
      if (site[k]) setText(k, site[k]);
    });
    ['podcast_url', 'youtube_url', 'instagram_url', 'kombucha_url', 'garfield_instagram_url',
      'whatsapp_group_url', 'whatsapp_community_url', 'map_url'].forEach(function (k) {
      if (site[k]) setLinks(k, site[k]);
    });
    document.querySelectorAll('[data-href="contact_email"]').forEach(function (a) {
      if (site.contact_email) { a.href = 'mailto:' + site.contact_email; a.hidden = false; }
    });
    setPhoto('rajam_photo', site.rajam_photo_url, 'Rajam Mulkar');
    setPhoto('garfield_photo', site.garfield_photo_url, 'Garfield the cat');
    setLogo(site.fizzy_karma_logo_url);
    renderInfo(site, data.testimonials);
    renderPractices(data.practices);
    renderPreview(data.gallery);
  }

  // Once the sheet has answered, hide photo spots that have no photo, so visitors never see an empty frame.
  // Rajam's round portrait stays and shows the logo mark.
  function finalizePlaceholders() {
    document.querySelectorAll('[data-photo]').forEach(function (n) {
      var key = n.getAttribute('data-photo');
      if (n.tagName === 'IMG' || key === 'rajam_photo') return;
      n.hidden = true;
      const split = n.closest('.split');
      if (split) split.classList.add('no-photo');
    });
  }

  // Show the copy saved on the last visit at once, however old it is, then refresh it from the sheet.
  // Returning visitors see Rajam's photo immediately, while the sheet answers in the background.
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (saved && saved.data) { apply(saved.data); doneLoading(); }
  } catch (err) { /* ignore a bad cache */ }

  fetch(API_URL + '?part=content')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (!data.ok) return false;
      apply(data);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (err) { /* storage full or blocked */ }
      return true;
    })
    .catch(function () { return false; /* keep the fallback text */ })
    .then(function (ok) { doneLoading(); if (ok) finalizePlaceholders(); });
})();
