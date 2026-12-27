// Small shared helpers for pictures: a loading animation, and rows that never end with one lone picture.
window.SiteUI = (function () {
  // Show a soft shimmer until a picture has loaded, then fade it in. A broken link shows the logo mark instead.
  function trackImage(img) {
    img.classList.remove('is-loaded', 'is-broken');
    img.classList.add('is-loading');
    img.addEventListener('load', function () {
      img.classList.remove('is-loading');
      img.classList.add('is-loaded');
    }, { once: true });
    img.addEventListener('error', function () {
      img.classList.remove('is-loading');
      img.classList.add('is-broken');
    }, { once: true });
    if (img.complete && img.naturalWidth) {            // already saved in the browser
      img.classList.remove('is-loading');
      img.classList.add('is-loaded');
    }
  }

  // How many pictures go in each row so the last row is never a lone picture.
  // Example with up to 4 per row: 5 becomes 3 + 2, 7 becomes 4 + 3, 9 becomes 3 + 3 + 3.
  function pickColumns(n, maxCols) {
    if (n <= maxCols) return Math.max(1, n);
    let best = maxCols;
    let bestLast = n % maxCols || maxCols;
    for (let c = maxCols - 1; c >= 2; c--) {
      const last = n % c || c;
      if (last > bestLast) { best = c; bestLast = last; }
    }
    return best;
  }

  // Lay out a container's children in balanced rows, and keep it balanced when the window changes size.
  // mode "cards": short rows are centered. mode "tiles": a grid; if a lone picture is unavoidable
  // (for example 5 pictures on a 2 column phone), it spans the whole row as a wide featured picture.
  function balance(container, options) {
    const o = options || {};
    const gap = o.gap || 16;
    container.classList.add('balanced');
    container.dataset.mode = o.mode || 'cards';

    function layout() {
      const width = container.clientWidth;
      if (!width) return;
      const items = Array.prototype.filter.call(container.children, function (c) { return !c.hidden; });
      const maxCols = Math.max(1, Math.min(o.maxCols || 4, Math.floor((width + gap) / ((o.minCard || 200) + gap))));
      const cols = pickColumns(items.length, maxCols);
      container.style.setProperty('--cols', String(cols));
      items.forEach(function (c) { c.classList.remove('span-row'); });
      if (o.mode === 'tiles' && cols > 1 && items.length > 1 && items.length % cols === 1) {
        items[items.length - 1].classList.add('span-row');
      }
    }

    layout();
    if (!container._balanceWatcher && 'ResizeObserver' in window) {
      container._balanceWatcher = new ResizeObserver(layout);
      container._balanceWatcher.observe(container);
    }
    container._relayout = layout;
  }

  // Switches from the Site tab. Saved in the browser so the next page already knows.
  const FLAGS_KEY = 'site-flags-v1';

  function savedFlags() {
    try { return JSON.parse(localStorage.getItem(FLAGS_KEY) || '{}') || {}; } catch (err) { return {}; }
  }

  function applyFlags(flags) {
    if (!flags) return;
    const all = savedFlags();
    ['products', 'about'].forEach(function (k) { if (typeof flags[k] === 'boolean') all[k] = flags[k]; });
    try { localStorage.setItem(FLAGS_KEY, JSON.stringify(all)); } catch (err) { /* storage blocked */ }
    document.documentElement.classList.toggle('products-off', all.products === false);
    ['products', 'about'].forEach(function (k) {
      if (typeof all[k] !== 'boolean') return;
      Array.prototype.forEach.call(document.querySelectorAll('[data-feature="' + k + '"]'), function (n) { n.hidden = !all[k]; });
    });
  }

  function productsEnabled() {
    return savedFlags().products !== false;
  }

  function loadFlags(apiUrl) {
    if (!apiUrl || apiUrl.indexOf('PASTE_') === 0) return Promise.resolve();
    return fetch(apiUrl + '?part=flags').then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.ok) applyFlags(d.flags); })
      .catch(function () { /* keep what was saved */ });
  }

  applyFlags(savedFlags());

  // Phone menu: the Menu button shows or hides the links.
  (function () {
    const toggle = document.querySelector('.nav-toggle');
    const header = document.querySelector('.nav');
    if (!toggle || !header) return;
    toggle.addEventListener('click', function () {
      const open = header.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    Array.prototype.forEach.call(header.querySelectorAll('.nav-links a'), function (a) {
      a.addEventListener('click', function () { header.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); });
    });
  })();

  // Social and WhatsApp links in the footer of every page. They come from the Site tab and show only when set.
  (function () {
    const box = document.getElementById('footer-social');
    if (!box) return;
    const KEY = 'site-social-v1';
    const LINKS = [
      ['whatsapp_group_url', 'WhatsApp Group'],
      ['whatsapp_community_url', 'Sound Medicine WhatsApp Community'],
      ['instagram_url', 'Instagram'],
      ['youtube_url', 'YouTube'],
      ['podcast_url', 'Podcast'],
      ['kombucha_url', 'Fizzy Karma']
    ];

    function draw(site) {
      box.textContent = '';
      LINKS.forEach(function (pair) {
        const url = site[pair[0]] || (pair[0] === 'kombucha_url' ? 'https://www.fizzykarmakombucha.com/' : '');
        if (!/^https:\/\//i.test(url || '')) return;
        const a = document.createElement('a');
        a.href = url;
        a.textContent = pair[1];
        a.target = '_blank';
        a.rel = 'noopener';
        box.appendChild(a);
      });
      if (site.contact_email && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(site.contact_email)) {
        const a = document.createElement('a');
        a.href = 'mailto:' + site.contact_email;
        a.textContent = 'Email';
        box.appendChild(a);
      }
      box.hidden = !box.children.length;
    }

    try { draw(JSON.parse(localStorage.getItem(KEY) || '{}') || {}); } catch (err) { /* ignore */ }

    const api = (window.SITE_CONFIG || {}).API_URL || '';
    if (!api || api.indexOf('PASTE_') === 0) return;
    fetch(api + '?part=content').then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok || !d.site) return;
      const keep = {};
      LINKS.forEach(function (p) { if (d.site[p[0]]) keep[p[0]] = d.site[p[0]]; });
      if (d.site.contact_email) keep.contact_email = d.site.contact_email;
      try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch (err) { /* storage blocked */ }
      draw(keep);
    }).catch(function () { /* keep what was saved */ });
  })();

  // Long testimonials: the card shows a few lines, and a "Read more" button opens the whole quote.
  // Text is always inserted with textContent. The button appears only when the text is actually cut off.
  let quoteDialog = null;
  function openQuote(text, name) {
    if (!quoteDialog) {
      quoteDialog = document.createElement('dialog');
      quoteDialog.className = 'quote-dialog';
      quoteDialog.setAttribute('aria-label', 'Testimonial');
      const body = document.createElement('blockquote');
      const who = document.createElement('p');
      who.className = 'quote-dialog-name';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'quote-dialog-close';
      close.textContent = 'Close';
      close.addEventListener('click', function () { quoteDialog.close(); });
      quoteDialog.addEventListener('click', function (e) { if (e.target === quoteDialog) quoteDialog.close(); });
      quoteDialog.appendChild(body); quoteDialog.appendChild(who); quoteDialog.appendChild(close);
      document.body.appendChild(quoteDialog);
    }
    quoteDialog.querySelector('blockquote').textContent = text;
    quoteDialog.querySelector('.quote-dialog-name').textContent = name ? '\u2014 ' + name : '';
    if (typeof quoteDialog.showModal === 'function') quoteDialog.showModal();
  }
  function readMore(figure, text, name) {
    const check = function () {
      const q = figure.querySelector('blockquote');
      if (!q || figure.querySelector('.read-more')) return;
      if (q.scrollHeight <= q.clientHeight + 1) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'read-more';
      b.textContent = 'Read more';
      b.addEventListener('click', function () { openQuote(text, name); });
      q.insertAdjacentElement('afterend', b);
    };
    requestAnimationFrame(check);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(check);
    window.addEventListener('load', check);
  }

  return { readMore: readMore, trackImage: trackImage, balance: balance, applyFlags: applyFlags, loadFlags: loadFlags, productsEnabled: productsEnabled };
})();
