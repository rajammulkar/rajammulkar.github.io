// Product ordering. Products and stock come from Rajam's Google Sheet (the Products tab).
const API_URL = (window.SITE_CONFIG || {}).API_URL || 'PASTE_WEB_APP_URL_HERE';
const isConfigured = !API_URL.startsWith('PASTE_');
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const MAX_QTY = 12;

const $ = function (id) { return document.getElementById(id); };
const statusEl = $('status');
const productsEl = $('products');
const formSection = $('form-section');
const form = $('order-form');
const messageEl = $('form-message');
const submitBtn = $('submit');
const orderList = $('order-list');
const totalEl = $('order-total');
const tray = $('tray');
const trayText = $('tray-text');

let products = [];
let whatsapp = '';
let testimonials = [];
let formInView = false;
const qty = {};   // product name -> quantity chosen

// All sheet and visitor text is inserted with textContent, never innerHTML.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function maxFor(p) { return Math.min(p.stock, MAX_QTY); }

function render() {
  productsEl.replaceChildren();

  if (!products.length) {
    statusEl.textContent = isConfigured
      ? 'No products are available to order right now. Please check back soon.'
      : 'Online ordering opens soon. Please check back.';
    update();
    return;
  }
  statusEl.textContent = '';

  // Rows that share a product name become one card with a size dropdown.
  const groups = [];
  const byBase = {};
  products.forEach(function (p) {
    const base = p.base || p.name;
    if (!byBase[base]) { byBase[base] = { base: base, variants: [] }; groups.push(byBase[base]); }
    byBase[base].variants.push(p);
  });

  // Groups are placed under their Section heading, in the order the sections first appear.
  const sections = [];
  const bySection = {};
  groups.forEach(function (g) {
    const name = (g.variants[0].section || '').trim();
    if (!bySection[name]) {
      const wrap = el('section', 'product-section');
      if (name) wrap.appendChild(el('h2', 'product-section-title', name));
      const grid = el('div', 'products');
      wrap.appendChild(grid);
      const quotes = name ? testimonials.filter(function (t) {
        const a = String(t.section || '').trim().toLowerCase();
        const b = name.toLowerCase();
        // "yoga" and "home" are the home page's own testimonials, so they never appear under a product section.
        if (!a || a === 'yoga' || a === 'home') return false;
        return a === b || b.indexOf(a) >= 0 || a.indexOf(b) >= 0;
      }).slice(0, 6) : [];
      if (quotes.length) {
        const row = el('div', 'testimonials');
        quotes.forEach(function (t) {
          const fig = el('figure', 'testimonial');
          fig.appendChild(el('blockquote', '', t.quote));
          if (t.name) fig.appendChild(el('figcaption', '', t.name));
          row.appendChild(fig);
          if (window.SiteUI) window.SiteUI.readMore(fig, t.quote, t.name);
        });
        wrap.appendChild(row);
      }
      bySection[name] = { wrap: wrap, grid: grid };
      sections.push(bySection[name]);
    }
    g.grid = bySection[name].grid;
  });

  groups.forEach(function (g) {
    const card = el('article', 'card product');
    let current = g.variants.filter(function (v) { return v.stock > 0; })[0] || g.variants[0];

    function fill() {
      const p = current;
      const soldOut = p.stock <= 0;
      card.className = 'card product' + (soldOut ? ' is-sold-out' : '');
      card.replaceChildren();

      const photo = p.photo || (g.variants.filter(function (v) { return v.photo; })[0] || {}).photo || '';
      if (/^https:\/\//i.test(photo)) {
        const img = el('img', 'card-photo');
        img.src = photo;
        img.alt = g.base;
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        if (window.SiteUI) window.SiteUI.trackImage(img);
        card.appendChild(img);
      }

      card.appendChild(el('h3', '', g.base));

      if (g.variants.length > 1) {
        const pick = el('select', 'size-select');
        pick.setAttribute('aria-label', 'Size for ' + g.base);
        g.variants.forEach(function (v) {
          const opt = el('option', '', (v.size || v.name) + (v.stock <= 0 ? ' (sold out)' : ''));
          opt.value = v.name;
          if (v === current) opt.selected = true;
          pick.appendChild(opt);
        });
        pick.addEventListener('change', function () {
          current = g.variants.filter(function (v) { return v.name === pick.value; })[0] || current;
          fill();
        });
        card.appendChild(pick);
      } else if (p.size) {
        card.appendChild(el('p', 'size-label', p.size));
      }

      const description = p.description || (g.variants.filter(function (v) { return v.description; })[0] || {}).description;
      if (description) card.appendChild(el('p', '', description));
      if (p.price) card.appendChild(el('p', 'price', p.price));

      const low = !soldOut && p.stock <= 5;
      card.appendChild(el('p', 'stock' + (soldOut || low ? ' low' : ''),
        soldOut ? 'Sold out' : (low ? 'Only ' + p.stock + ' left' : p.stock + ' in stock')));

      const stepper = el('div', 'stepper');
      const minus = el('button', 'step', '\u2212');
      const count = el('span', 'count', String(qty[p.name] || 0));
      const plus = el('button', 'step', '+');
      minus.type = 'button';
      plus.type = 'button';
      minus.setAttribute('aria-label', 'Remove one ' + p.name);
      plus.setAttribute('aria-label', 'Add one ' + p.name);
      count.setAttribute('aria-live', 'polite');
      minus.disabled = !qty[p.name];
      plus.disabled = soldOut || (qty[p.name] || 0) >= maxFor(p);

      function change(delta) {
        const next = Math.max(0, Math.min(maxFor(p), (qty[p.name] || 0) + delta));
        if (next) qty[p.name] = next; else delete qty[p.name];
        count.textContent = String(next);
        minus.disabled = !next;
        plus.disabled = next >= maxFor(p);
        update();
      }
      minus.addEventListener('click', function () { change(-1); });
      plus.addEventListener('click', function () { change(1); });

      stepper.append(minus, count, plus);
      card.appendChild(stepper);
    }

    fill();
    g.grid.appendChild(card);
  });
  sections.forEach(function (s) {
    productsEl.appendChild(s.wrap);
    if (window.SiteUI) window.SiteUI.balance(s.grid, { minCard: 160, maxCols: 4, gap: 20, mode: 'cards' });
  });
  update();
}

// Keep the order summary and floating bar in step with the quantities.
function update() {
  // Drop anything that is no longer sold or has less stock than chosen.
  Object.keys(qty).forEach(function (name) {
    const p = products.find(function (x) { return x.name === name; });
    if (!p || p.stock <= 0) delete qty[name];
    else if (qty[name] > maxFor(p)) qty[name] = maxFor(p);
  });

  const chosen = products.filter(function (p) { return qty[p.name]; });
  const items = chosen.reduce(function (n, p) { return n + qty[p.name]; }, 0);

  orderList.replaceChildren();
  chosen.forEach(function (p) {
    const li = el('li', '');
    li.appendChild(el('span', '', qty[p.name] + ' \u00D7 ' + p.name + (p.price ? ' (' + p.price + ')' : '')));
    orderList.appendChild(li);
  });

  // Estimated total only when every chosen price is a plain number such as "$6" or "6.50".
  const prices = chosen.map(function (p) { const m = p.price.match(/(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : NaN; });
  if (chosen.length && prices.every(function (x) { return !isNaN(x); })) {
    const sum = chosen.reduce(function (t, p, i) { return t + prices[i] * qty[p.name]; }, 0);
    const symbol = (chosen[0].price.match(/^[^\d]*/) || [''])[0].trim();
    totalEl.textContent = 'Estimated total: ' + symbol + sum.toFixed(2) + '. Rajam will confirm the final amount.';
  } else {
    totalEl.textContent = chosen.length ? 'Rajam will confirm the final amount.' : '';
  }

  const label = items + ' item' + (items === 1 ? '' : 's') + ' in your order';
  trayText.textContent = label;
  formSection.hidden = items === 0;
  tray.hidden = items === 0 || formInView;
}

if ('IntersectionObserver' in window) {
  new IntersectionObserver(function (entries) {
    formInView = entries[0].isIntersecting;
    tray.hidden = formSection.hidden || formInView;
  }, { threshold: 0.15 }).observe(formSection);
}

$('tray-go').addEventListener('click', function () {
  formSection.scrollIntoView({ behavior: 'smooth' });
  $('name').focus({ preventScroll: true });
});

// After an order is saved, offer a WhatsApp message with the same details already typed in.
// Only a number made of digits is accepted, so the link always points to wa.me.
function showWhatsApp(ref, name, lines) {
  const wrap = $('wa-wrap');
  if (!/^\d{8,15}$/.test(whatsapp)) { wrap.hidden = true; return; }
  const text = ['Hi Rajam, I just placed an order' + (ref ? ' (' + ref + ')' : '') + ' on your website.']
    .concat(lines, ['Name: ' + name]).join('\n');
  $('wa-link').href = 'https://wa.me/' + whatsapp + '?text=' + encodeURIComponent(text);
  wrap.hidden = false;
}

// Sample products so the page can be previewed on this computer with ?demo.
function demoProducts() {
  return [
    { name: 'Ginger Lemon', section: 'Kombucha', description: 'Sample product for previewing the page.', price: '$6', stock: 12, photo: '' },
    { name: 'Hibiscus Rose', section: 'Kombucha', description: 'Sample product for previewing the page.', price: '$6', stock: 3, photo: '' },
    { name: 'Mango Turmeric 330 ml', section: 'Kombucha', base: 'Mango Turmeric', size: '330 ml', description: 'Sample with sizes.', price: '$5', stock: 8, photo: '' },
    { name: 'Mango Turmeric 500 ml', section: 'Kombucha', base: 'Mango Turmeric', size: '500 ml', description: 'Sample with sizes.', price: '$7', stock: 0, photo: '' },
    { name: 'Sound Bowl Cleanse Spray', section: 'Wellness', description: 'Sample in a second section.', price: '$12', stock: 5, photo: '' }
  ];
}

// Rajam can switch the Products page off with show_products in the Site tab.
function closed() {
  productsEl.replaceChildren();
  formSection.hidden = true;
  tray.hidden = true;
  statusEl.textContent = 'Products are not available to order right now. Please check back soon.';
}

async function load() {
  if (window.SiteUI && !window.SiteUI.productsEnabled()) closed();
  if (isLocal && location.search.includes('demo')) {
    products = demoProducts();
    render();
    statusEl.textContent = 'Preview mode: these are sample products.';
    return;
  }
  if (!isConfigured) { render(); return; }
  try {
    // Products and the shop settings (such as the WhatsApp number) come from two light requests, in parallel.
    const answers = await Promise.all([
      fetch(API_URL + '?part=products').then(function (r) { return r.json(); }),
      fetch(API_URL + '?part=content').then(function (r) { return r.json(); }).catch(function () { return {}; })
    ]);
    const data = answers[0];
    if (!data.ok) throw new Error('bad response');
    const site = answers[1].site || {};
    window.SiteUI.applyFlags({ products: site.show_products ? site.show_products !== 'no' : undefined, about: !!site.about_text });
    if (site.show_products === 'no') { closed(); return; }
    products = data.products || [];
    whatsapp = (answers[1].site && answers[1].site.whatsapp_number) || '';
    testimonials = Array.isArray(answers[1].testimonials) ? answers[1].testimonials : [];
    render();
  } catch (err) {
    statusEl.textContent = 'We could not load the products. Please refresh the page or try again later.';
  }
}

form.addEventListener('submit', async function (e) {
  e.preventDefault();
  messageEl.className = 'form-message';

  const items = Object.keys(qty).map(function (name) { return { product: name, qty: qty[name] }; });
  const summary = items.map(function (i) { return i.qty + ' x ' + i.product; });
  const payload = {
    type: 'order',
    items: items,
    name: form.name.value.trim(),
    email: form.email.value.trim(),
    phone: form.phone.value.trim(),
    notes: form.notes.value.trim(),
    website: form.website.value
  };

  if (!items.length) {
    messageEl.textContent = 'Please choose at least one item.';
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
    Object.keys(qty).forEach(function (k) { delete qty[k]; });
    render();
    showWhatsApp(data.ref, payload.name, summary);
    const done = $('done');
    done.textContent = 'Thank you. Your order' + (data.ref ? ' (' + data.ref + ')' : '') + ' is in, and Rajam will confirm by email.';
    done.hidden = false;
    done.scrollIntoView({ behavior: 'smooth', block: 'center' });
    load();
  } catch (err) {
    messageEl.textContent = (err && err.message && err.message !== 'failed' && err.message !== 'Failed to fetch')
      ? err.message
      : 'We could not send your order. Please try again.';
    messageEl.classList.add('error');
  } finally {
    submitBtn.disabled = false;
  }
});

load();
