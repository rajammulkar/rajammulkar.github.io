// About page: text and photo come from the Site tab of Rajam's sheet.
(function () {
  const API_URL = (window.SITE_CONFIG || {}).API_URL || 'PASTE_WEB_APP_URL_HERE';
  const body = document.getElementById('about-body');
  const empty = document.getElementById('about-empty');

  function showEmpty(message) {
    body.hidden = true;
    if (message) empty.querySelector('p').textContent = message;
    empty.hidden = false;
  }

  function render(site) {
    if (window.SiteUI) SiteUI.applyFlags({ products: site.show_products ? site.show_products !== 'no' : undefined, about: !!site.about_text });
    if (!site.about_text) { showEmpty(); return; }
    if (site.about_title) {
      document.querySelectorAll('[data-text="about_title"]').forEach(function (n) { n.textContent = site.about_title; });
    }
    document.querySelector('[data-text="about_text"]').textContent = site.about_text;
    if (site.locations_text) document.querySelector('[data-text="locations_text"]').textContent = site.locations_text;

    const photoUrl = site.about_photo_url || site.rajam_photo_url || '';
    const holder = document.querySelector('[data-photo="rajam_photo"]');
    if (/^https:\/\//i.test(photoUrl)) {
      const img = document.createElement('img');
      img.src = photoUrl;
      img.alt = 'Rajam Mulkar';
      img.referrerPolicy = 'no-referrer';
      img.className = 'about-photo';
      if (window.SiteUI) SiteUI.trackImage(img);
      holder.replaceWith(img);
      body.classList.remove('no-photo');
    } else {
      holder.remove();
    }
    body.hidden = false;
  }

  if (!API_URL || API_URL.indexOf('PASTE_') === 0) { showEmpty(); return; }
  fetch(API_URL + '?part=content')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (!data.ok) throw new Error('bad response');
      render(data.site || {});
    })
    .catch(function () { showEmpty('We could not load this page. Please refresh or try again later.'); });
})();
