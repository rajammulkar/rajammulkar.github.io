// Loads the photo gallery from Rajam's Google Sheet (the Gallery tab).
// While it loads, blank shimmering tiles show. With no photos, a friendly message points to Instagram.
(function () {
  const API_URL = (window.SITE_CONFIG || {}).API_URL || '';

  const grid = document.getElementById('gallery');
  if (!API_URL || API_URL.startsWith('PASTE_')) { grid.className = 'empty-state'; grid.replaceChildren(); return; }
  const box = document.getElementById('lightbox');
  const boxImg = document.getElementById('lightbox-img');
  const boxCaption = document.getElementById('lightbox-caption');
  let photos = [];
  let current = 0;

  function track(img) { if (window.SiteUI) window.SiteUI.trackImage(img); }

  function show(i) {
    current = (i + photos.length) % photos.length;
    boxImg.removeAttribute('src');
    boxImg.src = photos[current].url;
    track(boxImg);
    boxImg.alt = photos[current].caption || 'Photo';
    boxCaption.textContent = photos[current].caption || '';
  }

  function open(i) {
    show(i);
    if (!box.open) box.showModal();
  }

  // Shown when there are no photos, or the photos could not load. Never says "coming soon".
  function showEmpty(message, instagramUrl) {
    grid.removeAttribute('aria-busy');
    grid.className = 'empty-state';
    grid.replaceChildren();
    const p = document.createElement('p');
    p.textContent = message;
    grid.appendChild(p);
    const a = document.createElement('a');
    a.className = 'btn primary';
    if (/^https:\/\//i.test(instagramUrl || '')) {
      a.href = instagramUrl;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Follow on Instagram';
    } else {
      a.href = 'index.html';
      a.textContent = 'Back to home';
    }
    grid.appendChild(a);
  }

  function render(list, instagramUrl) {
    photos = list.filter(function (p) { return /^https:\/\//i.test(p.url) && /^https:\/\//i.test(p.thumb); });
    if (!photos.length) {
      showEmpty('Follow along for our latest photos and updates.', instagramUrl);
      return;
    }
    grid.removeAttribute('aria-busy');
    grid.replaceChildren();
    photos.forEach(function (p, i) {
      const fig = document.createElement('figure');
      fig.className = 'gallery-item';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'View photo' + (p.caption ? ': ' + p.caption : ''));
      const img = document.createElement('img');
      img.src = p.thumb;
      img.alt = p.caption || 'Photo';
      img.loading = i < 8 ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      track(img);
      btn.appendChild(img);
      btn.addEventListener('click', function () { open(i); });
      fig.appendChild(btn);
      if (p.caption) {
        const cap = document.createElement('figcaption');
        cap.textContent = p.caption;
        fig.appendChild(cap);
      }
      grid.appendChild(fig);
    });
    // Balanced rows: no lone picture at the end. Up to 6 across on wide screens.
    if (window.SiteUI) window.SiteUI.balance(grid, { minCard: 150, maxCols: 6, gap: 16, mode: 'tiles' });
  }

  document.getElementById('lightbox-close').addEventListener('click', function () { box.close(); });
  document.getElementById('lightbox-prev').addEventListener('click', function () { show(current - 1); });
  document.getElementById('lightbox-next').addEventListener('click', function () { show(current + 1); });
  box.addEventListener('click', function (e) { if (e.target === box) box.close(); });
  box.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') show(current - 1);
    if (e.key === 'ArrowRight') show(current + 1);
  });

  fetch(API_URL + '?part=content')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (!data.ok) throw new Error('bad response');
      if (data.site) SiteUI.applyFlags({ products: data.site.show_products ? data.site.show_products !== 'no' : undefined, about: !!data.site.about_text });
      render(data.gallery || [], data.site && data.site.instagram_url);
    })
    .catch(function () { showEmpty('We could not load the photos. Please refresh the page.', ''); });
})();
