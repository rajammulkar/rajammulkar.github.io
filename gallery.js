// Loads the photo gallery from Rajam's Google Sheet (the Gallery tab).
// The placeholder tiles in gallery.html stay if there are no photos yet.
(function () {
  const API_URL = (window.SITE_CONFIG || {}).API_URL || '';
  if (!API_URL || API_URL.startsWith('PASTE_')) return;

  const grid = document.getElementById('gallery');
  const box = document.getElementById('lightbox');
  const boxImg = document.getElementById('lightbox-img');
  const boxCaption = document.getElementById('lightbox-caption');
  let photos = [];
  let current = 0;

  function show(i) {
    current = (i + photos.length) % photos.length;
    boxImg.src = photos[current].url;
    boxImg.alt = photos[current].caption || 'Photo';
    boxCaption.textContent = photos[current].caption || '';
  }

  function open(i) {
    show(i);
    if (!box.open) box.showModal();
  }

  function render(list) {
    photos = list.filter(function (p) { return /^https:\/\//i.test(p.url) && /^https:\/\//i.test(p.thumb); });
    if (!photos.length) return;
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
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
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
    .then(function (data) { if (data.ok && data.gallery) render(data.gallery); })
    .catch(function () { /* keep the placeholders */ });
})();
