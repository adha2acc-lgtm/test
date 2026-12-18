/* SYMPHONY Self-Checkout — DEMO APPLICATION
 * All payments are simulated. Money is stored as integer sen. Data lives in LocalStorage
 * (local prototype only: not secure, not for real balances or transactions). */
(() => {
'use strict';

/* ---------- helpers ---------- */
const KEY = 'symphony.v1', VERSION = 1, PROCESS_MS = 1600;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n, w) => String(n).padStart(w, '0');
const nowISO = () => new Date().toISOString();
const fmtDate = iso => { try { return new Date(iso).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'medium' }); } catch (e) { return iso; } };
const norm = s => String(s || '').replace(/[\s-]/g, '').toUpperCase();

const METHODS = [
  { id: 'qr', label: 'QR PAYMENT', icon: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v7h-3"/></svg>' },
  { id: 'debit', label: 'DEBIT CARD', icon: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>' },
  { id: 'credit', label: 'CREDIT CARD', icon: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>' },
  { id: 'ewallet', label: 'E-WALLET', icon: '<svg viewBox="0 0 24 24"><path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 7l2-3h12"/><circle cx="16.5" cy="13.5" r="1"/></svg>' },
  { id: 'prepaid', label: 'SYMPHONY PREPAID CARD', icon: '<svg viewBox="0 0 24 24"><path d="M4 10v4M8 6v12M12 3v18M16 8v8M20 11v2"/></svg>' }
];
const methodLabel = id => (METHODS.find(m => m.id === id) || { label: id }).label;
const SCENARIOS = {
  approved: 'Approved',
  declined: 'Declined by issuer',
  network: 'Network error',
  timeout: 'Payment timed out'
};
const SCENARIO_MSG = {
  declined: 'The payment was declined (test scenario: declined by issuer).',
  network: 'A network error occurred (test scenario: network error). Please try again.',
  timeout: 'The payment timed out (test scenario: timeout). Please try again.'
};

/* ---------- money (integer sen) ---------- */
function money(sen) {
  const neg = sen < 0, v = Math.abs(sen), cur = state.settings.currency || 'MYR';
  const sym = cur === 'MYR' ? 'RM' : cur + ' ';
  return (neg ? '-' : '') + sym + Math.floor(v / 100).toLocaleString('en-US') + '.' + pad(v % 100, 2);
}
function parseMoney(str) {
  const s = String(str).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [a, b = ''] = s.split('.');
  return parseInt(a, 10) * 100 + parseInt((b + '00').slice(0, 2), 10);
}
function parseSigned(str) {
  const s = String(str).trim();
  if (s[0] === '-') { const m = parseMoney(s.slice(1)); return m === null ? null : -m; }
  return parseMoney(s[0] === '+' ? s.slice(1) : s);
}

/* ---------- storage ---------- */
function seed() {
  const t = nowISO();
  const P = (i, name, code, price, stock, active, category) => ({ id: 'p_' + i, name, code, price, stock, active, archived: false, category, description: 'SAMPLE ITEM — demo data', created: t });
  const C = (id, num, name, bal, status) => ({ id, number: num, name, balance: bal, status, created: t });
  const H = (id, cardId, bal) => ({ id: 'h_' + id, cardId, type: 'initial', prev: 0, amount: bal, balance: bal, reason: 'Sample card initial balance', ts: t, action: 'Admin: initial balance', txRef: null });
  return {
    version: VERSION,
    products: [
      P(1, 'Classic Tee', 'SP001', 3900, 50, true, 'Tops'),
      P(2, 'Wide Pants', 'SP002', 6900, 30, true, 'Bottoms'),
      P(3, 'Linen Shirt', 'SP003', 8900, 20, true, 'Tops'),
      P(4, 'Canvas Belt', 'SP004', 2900, 40, true, 'Accessories'),
      P(5, 'Wool Scarf', 'SP005', 5900, 3, true, 'Accessories'),
      P(6, 'Archive Jacket', 'SP006', 19900, 5, false, 'Outerwear'),
      P(7, 'Sold-Out Cap', 'SP007', 3500, 0, true, 'Accessories')
    ],
    cards: [
      C('SYM-0001', '9100 0000 0000 0001', 'Demo Card — Funded', 20000, 'active'),
      C('SYM-0002', '9100 0000 0000 0002', 'Demo Card — Low Balance', 2000, 'active'),
      C('SYM-0003', '9100 0000 0000 0003', 'Demo Card — Blocked', 10000, 'blocked')
    ],
    cardHistory: [H(1, 'SYM-0001', 20000), H(2, 'SYM-0002', 2000), H(3, 'SYM-0003', 10000)],
    transactions: [],
    attempts: [],
    counters: { tx: 0, receipt: 0, id: 100 },
    settings: {
      storeName: 'SYMPHONY Fashion Outlet', currency: 'MYR', subtitle: 'SELF-CHECKOUT',
      footer: 'Thank you for shopping at SYMPHONY. This is a demo receipt.',
      timeoutMin: 3, pin: '1234',
      methods: { qr: true, debit: true, credit: true, ewallet: true, prepaid: true },
      defaultMethod: 'qr', outcome: 'succeed', scenario: 'approved'
    }
  };
}
function validShape(d) {
  return d && typeof d === 'object' && d.version === VERSION && Array.isArray(d.products) && Array.isArray(d.cards) &&
    Array.isArray(d.cardHistory) && Array.isArray(d.transactions) && Array.isArray(d.attempts) &&
    d.counters && d.settings && d.settings.methods;
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  let data = null;
  if (raw) {
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!validShape(data)) {
      try { localStorage.setItem(KEY + '.corrupt', raw); } catch (e) { /* ignore */ }
      data = null;
      setTimeout(() => toast('Stored data was unreadable. Sample data restored (old data kept under a backup key).'), 300);
    }
  }
  if (!data) { data = seed(); persist(data); }
  // anything left "processing" by an interrupted session can never complete
  data.transactions.forEach(t => { if (t.status === 'processing') { t.status = 'failed'; t.failReason = 'Interrupted before completion.'; } });
  return data;
}
function persist(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch (e) { return false; } }
function save() { if (!persist(state)) toast('Could not save: browser storage is full or blocked.'); }

let state = load();
let sess = newSession();
let current = 'welcome';
let lastActivity = Date.now();
let adminTab = 'products';
let procTimer = null;
let lastScan = { code: '', t: 0 };
let pQuery = '', pShowArch = false;
let tf = { q: '', code: '', method: '', status: '', from: '', to: '' };

const uid = () => 'x' + (state.counters.id++);
function newSession() { return { basket: [], method: null, cardInput: '', paidTx: null, busy: false, lastTx: null, card: null }; }

/* ---------- UI primitives ---------- */
function show(name) {
  current = name;
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === 's-' + name));
  window.scrollTo(0, 0);
  lastActivity = Date.now();
  if (name === 'scan') setTimeout(() => $('#codeInput').focus(), 60);
}
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200);
}
function openModal(html) { $('#modalBox').innerHTML = html; $('#modal').hidden = false; const f = $('#modalBox input:not([type=checkbox]),#modalBox select,#modalBox textarea'); if (f) f.focus(); }
function closeModal() { stopCamera(); $('#modal').hidden = true; $('#modalBox').innerHTML = ''; }
function confirmDialog(msg, ok = 'Confirm', danger = false) {
  return new Promise(res => {
    $('#confirmMsg').textContent = msg;
    const b = $('#confirmOk'); b.textContent = ok; b.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
    $('#confirm').hidden = false;
    const done = v => { $('#confirm').hidden = true; b.onclick = null; $('#confirmNo').onclick = null; res(v); };
    b.onclick = () => done(true); $('#confirmNo').onclick = () => done(false); b.focus();
  });
}
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden && $('#confirm').hidden) closeModal(); });
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { lastActivity = Date.now(); }, true));

/* ---------- basket ---------- */
const product = id => state.products.find(p => p.id === id);
const findProduct = code => { const c = norm(code); return state.products.find(p => !p.archived && norm(p.code) === c); };
const qtyInBasket = id => { const b = sess.basket.find(x => x.id === id); return b ? b.qty : 0; };
function lines() { return sess.basket.map(b => { const p = product(b.id); return p ? { p, qty: b.qty, line: p.price * b.qty } : null; }).filter(Boolean); }
const totalSen = () => lines().reduce((s, l) => s + l.line, 0);
const totalQty = () => lines().reduce((s, l) => s + l.qty, 0);
function lineProblem(l) {
  if (l.p.archived || !l.p.active) return 'NOT AVAILABLE';
  if (l.p.stock <= 0) return 'OUT OF STOCK';
  if (l.qty > l.p.stock) return 'ONLY ' + l.p.stock + ' LEFT';
  return '';
}
function validateBasket() {
  const L = lines();
  if (!L.length) return 'Your basket is empty.';
  for (const l of L) { const pr = lineProblem(l); if (pr) return l.p.name + ': ' + pr.toLowerCase() + '. Please adjust your basket.'; }
  return null;
}
function productStatus(p) {
  if (p.archived || !p.active) return { ok: false, label: 'NOT AVAILABLE', cls: 'bad' };
  if (p.stock <= 0) return { ok: false, label: 'OUT OF STOCK', cls: 'bad' };
  if (qtyInBasket(p.id) >= p.stock) return { ok: false, label: 'MAX AVAILABLE ALREADY IN BASKET', cls: 'warn' };
  return { ok: true, label: p.stock <= 5 ? 'LOW STOCK (' + p.stock + ' left)' : 'IN STOCK', cls: p.stock <= 5 ? 'warn' : 'ok' };
}
function addProduct(p) {
  const st = productStatus(p);
  if (!st.ok) { toast(st.label); return false; }
  const b = sess.basket.find(x => x.id === p.id);
  if (b) b.qty++; else sess.basket.push({ id: p.id, qty: 1 });
  renderBasket(p.id);
  return true;
}
function renderBasket(newId) {
  const L = lines();
  $('#basketBody').innerHTML = L.length ? `<table class="basket"><thead><tr><th>PRODUCT</th><th class="col-code">CODE</th><th>QTY</th><th class="num col-unit">UNIT</th><th class="num">TOTAL</th><th></th></tr></thead><tbody>` +
    L.map(l => { const pr = lineProblem(l); return `<tr data-id="${esc(l.p.id)}" class="${l.p.id === newId ? 'row-in' : ''} ${pr ? 'bad' : ''}">
      <td>${esc(l.p.name)}<span class="sub">${esc(l.p.code)} · ${money(l.p.price)}</span>${pr ? `<div class="prob">${pr}</div>` : ''}</td>
      <td class="col-code">${esc(l.p.code)}</td>
      <td><div class="qty"><button data-act="dec" aria-label="Decrease quantity">−</button><span>${l.qty}</span><button data-act="inc" aria-label="Increase quantity">+</button></div></td>
      <td class="num col-unit">${money(l.p.price)}</td><td class="num"><strong>${money(l.line)}</strong></td>
      <td><button class="rm" data-act="rm">REMOVE</button></td></tr>`; }).join('') + '</tbody></table>'
    : '<div class="empty">No items yet. Scan a product or type its code.</div>';
  $('#totQty').textContent = totalQty();
  const tp = $('#totPrice'); tp.textContent = money(totalSen());
  tp.classList.remove('bump'); void tp.offsetWidth; tp.classList.add('bump');
  $('#btnPay').disabled = !L.length;
}
$('#basketBody').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.closest('tr').dataset.id, item = sess.basket.find(x => x.id === id), p = product(id);
  if (!item) return;
  if (b.dataset.act === 'inc') { if (p && item.qty < p.stock) item.qty++; else toast('No more stock available.'); }
  if (b.dataset.act === 'dec') { item.qty--; if (item.qty <= 0) sess.basket = sess.basket.filter(x => x.id !== id); }
  if (b.dataset.act === 'rm') sess.basket = sess.basket.filter(x => x.id !== id);
  renderBasket(); $('#codeInput').focus();
});

/* ---------- lookup ---------- */
function showLookup(html) { $('#lookupResult').innerHTML = html; }
function lookupCard(p) {
  const st = productStatus(p);
  return `<div class="lk ${st.ok ? 'lk-ok' : 'lk-err'}"><strong>${esc(p.name)}</strong>
    <div class="meta"><span>${esc(p.code)}</span><span>${money(p.price)}</span></div>
    <div class="tag ${st.cls}">${st.label}</div>
    <div class="row end"><button class="btn btn-primary" data-add="${esc(p.id)}" ${st.ok ? '' : 'disabled'}>Add Item</button></div></div>`;
}
function notFound(code) {
  showLookup(`<div class="lk lk-err"><strong>ITEM NOT FOUND</strong><span>Code “${esc(code)}” is not in the catalogue. Check the code and try again.</span></div>`);
  const i = $('#codeInput'); i.focus(); i.select();
}
function searchCode() {
  const code = $('#codeInput').value.trim();
  if (!code) { showLookup(''); $('#codeInput').focus(); return; }
  const p = findProduct(code);
  if (!p) return notFound(code);
  showLookup(lookupCard(p));
}
function scanSubmit() { // Enter key / scanner: search, then add straight away when valid
  const code = $('#codeInput').value.trim();
  if (!code) return;
  const now = Date.now();
  if (norm(code) === lastScan.code && now - lastScan.t < 600) { $('#codeInput').value = ''; return; } // scanner double submit
  const p = findProduct(code);
  if (!p) return notFound(code);
  const st = productStatus(p);
  if (!st.ok) { showLookup(lookupCard(p)); return; }
  lastScan = { code: norm(code), t: now };
  if (addProduct(p)) {
    $('#codeInput').value = '';
    showLookup(`<div class="lk lk-ok"><strong>${esc(p.name)} added</strong><span class="muted">${esc(p.code)} · ${money(p.price)}</span></div>`);
  }
  $('#codeInput').focus();
}
$('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); scanSubmit(); } });
$('#btnSearch').addEventListener('click', searchCode);
$('#lookupResult').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if (!b) return;
  const p = product(b.dataset.add);
  if (p && addProduct(p)) {
    $('#codeInput').value = '';
    showLookup(`<div class="lk lk-ok"><strong>${esc(p.name)} added</strong><span class="muted">${esc(p.code)} · ${money(p.price)}</span></div>`);
  }
  $('#codeInput').focus();
});

/* ---------- camera (optional) ---------- */
let camStream = null, camTimer = null;
function stopCamera() { clearInterval(camTimer); camTimer = null; if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; } }
async function openCamera() {
  const ok = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && 'BarcodeDetector' in window;
  if (!ok) {
    openModal(`<h3>Camera not available</h3><p>Camera scanning needs a browser with camera access and barcode detection, usually on a secure (https or localhost) page. Please use a barcode scanner or type the code instead.</p><div class="row end"><button class="btn btn-primary" data-close>OK</button></div>`);
    return;
  }
  openModal(`<h3>Scan with camera</h3><video id="camVideo" playsinline muted></video><p id="camMsg" class="muted small">Requesting camera…</p><div class="row end"><button class="btn btn-ghost" data-close>Close</button></div>`);
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('#camVideo'); if (!v) { stopCamera(); return; }
    v.srcObject = camStream; await v.play();
    $('#camMsg').textContent = 'Point the camera at a barcode.';
    const det = new BarcodeDetector();
    camTimer = setInterval(async () => {
      try {
        const r = await det.detect(v);
        if (r.length) { const val = r[0].rawValue; closeModal(); $('#codeInput').value = val; scanSubmit(); }
      } catch (e) { /* keep trying */ }
    }, 350);
  } catch (e) {
    stopCamera();
    const m = $('#camMsg'); if (m) m.textContent = 'Camera unavailable or permission denied. Please type the code or use a scanner.';
  }
}
$('#btnCamera').addEventListener('click', openCamera);

/* ---------- navigation: welcome / pin / sessions ---------- */
function applyWelcome() { $('#welcomeSub').textContent = state.settings.subtitle || 'SELF-CHECKOUT'; }
function resetToWelcome() { clearTimeout(procTimer); sess = newSession(); $('#codeInput').value = ''; showLookup(''); applyWelcome(); show('welcome'); }
$('#btnCheckout').addEventListener('click', () => { sess = newSession(); $('#codeInput').value = ''; showLookup(''); renderBasket(); show('scan'); });
$('#btnManage').addEventListener('click', () => { $('#pinInput').value = ''; $('#pinError').textContent = ''; show('pin'); setTimeout(() => $('#pinInput').focus(), 60); });
$('#pinCancel').addEventListener('click', () => show('welcome'));
$('#pinForm').addEventListener('submit', e => {
  e.preventDefault();
  if ($('#pinInput').value === String(state.settings.pin)) { $('#pinInput').value = ''; adminTab = 'products'; renderManage(); show('manage'); }
  else {
    $('#pinError').textContent = 'Incorrect PIN.'; $('#pinInput').value = '';
    const f = $('#pinForm'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
  }
});
$('#btnLogout').addEventListener('click', () => { applyWelcome(); show('welcome'); });

function recordCancelled(note) {
  const L = lines();
  if (!L.length || sess.paidTx) return;
  const t = newTx('cancelled', 'none'); t.failReason = note; t.items = snapshotItems(L); t.total = totalSen();
  state.transactions.push(t); save();
}
$('#scanCancel').addEventListener('click', async () => {
  if (sess.basket.length) {
    if (!(await confirmDialog('Cancel checkout and discard your basket?', 'Discard basket', true))) return;
    recordCancelled('Checkout cancelled by customer.');
  }
  resetToWelcome();
});

/* ---------- transactions ---------- */
function newTx(status, method) {
  const n = ++state.counters.tx;
  return { ref: 'SYM-' + Date.now().toString(36).toUpperCase() + '-' + pad(n, 4), receipt: null, ts: nowISO(), items: [], total: 0, method, status, cardId: null, failReason: '', remaining: null, store: state.settings.storeName, footer: state.settings.footer, currency: state.settings.currency };
}
const snapshotItems = L => L.map(l => ({ productId: l.p.id, name: l.p.name, code: l.p.code, unit: l.p.price, qty: l.qty, line: l.line }));
function nextReceipt() { const d = new Date(); return 'RC-' + d.getFullYear() + pad(d.getMonth() + 1, 2) + pad(d.getDate(), 2) + '-' + pad(++state.counters.receipt, 4); }

/* ---------- payment selection ---------- */
const enabledMethods = () => METHODS.filter(m => state.settings.methods[m.id]);
$('#btnPay').addEventListener('click', () => {
  if (!sess.basket.length) return;
  const err = validateBasket();
  if (err) { toast(err); renderBasket(); return; }
  if (!sess.method || !state.settings.methods[sess.method]) sess.method = state.settings.methods[state.settings.defaultMethod] ? state.settings.defaultMethod : null;
  renderPay(); show('pay');
});
$('#payBack').addEventListener('click', () => { renderBasket(); show('scan'); });
function renderPay() {
  $('#payTotal').textContent = money(totalSen());
  const en = enabledMethods();
  $('#methodGrid').innerHTML = en.length ? en.map(m => `<button class="method ${sess.method === m.id ? 'sel' : ''}" data-m="${m.id}" aria-pressed="${sess.method === m.id}">${m.icon}<span>${m.label}</span></button>`).join('')
    : '<p class="error">No payment methods are available. Please ask staff for help.</p>';
  renderPanel();
  $('#btnConfirmPay').textContent = 'PAY ' + money(totalSen());
  $('#btnConfirmPay').disabled = !sess.method;
}
function renderPanel() {
  const p = $('#methodPanel'), m = sess.method;
  const demo = '<span class="demo-badge">DEMO MODE</span>';
  if (!m) { p.innerHTML = '<p class="muted">Select a payment method above.</p>'; return; }
  if (m === 'qr') p.innerHTML = `${demo}<p>Simulated QR payment</p><div class="qrbox">SIMULATED<br>NOT A REAL<br>PAYMENT CODE</div><p class="muted small">In this demo, press PAY to simulate scanning with a banking app. No money moves.</p>`;
  else if (m === 'debit' || m === 'credit') p.innerHTML = `${demo}<p>Simulated ${m === 'debit' ? 'debit' : 'credit'} card terminal</p><p class="muted">Tap or insert a card on the terminal. In this demo nothing is read and <strong>no card details are requested or stored</strong>. Press PAY to simulate.</p>`;
  else if (m === 'ewallet') p.innerHTML = `${demo}<p>Simulated e-wallet</p><p class="muted">No real wallet is connected. Press PAY to simulate approving the payment in your wallet app.</p>`;
  else p.innerHTML = `${demo}<label for="cardInput">SYMPHONY prepaid card ID or number</label><div class="input-row"><input id="cardInput" autocomplete="off" placeholder="e.g. SYM-0001" value="${esc(sess.cardInput)}"><button type="button" id="btnCheckCard" class="btn btn-ghost">Check Card</button></div><div id="cardResult" class="res"></div>`;
}
function checkCard() {
  const q = norm(sess.cardInput), need = totalSen();
  if (!q) return { ok: false, msg: 'Please enter your prepaid card ID.' };
  const c = state.cards.find(c => norm(c.id) === q || norm(c.number) === q);
  if (!c) return { ok: false, msg: 'CARD NOT FOUND. Check the ID and try again.' };
  if (c.status !== 'active') return { ok: false, msg: 'CARD BLOCKED. Please see staff.', card: c };
  if (c.balance < need) return { ok: false, msg: 'INSUFFICIENT BALANCE. Available ' + money(c.balance) + ', required ' + money(need) + '.', card: c };
  return { ok: true, msg: 'Card OK. Available balance: ' + money(c.balance), card: c };
}
function showCardResult(r) { const el = $('#cardResult'); if (el) { el.textContent = r.msg; el.className = 'res ' + (r.ok ? 'ok' : 'bad'); } }
$('#methodGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  sess.method = b.dataset.m; renderPay();
});
$('#methodPanel').addEventListener('input', e => { if (e.target.id === 'cardInput') { sess.cardInput = e.target.value; const r = $('#cardResult'); if (r) { r.textContent = ''; } } });
$('#methodPanel').addEventListener('click', e => { if (e.target.id === 'btnCheckCard') { sess.cardInput = $('#cardInput').value; showCardResult(checkCard()); } });
$('#methodPanel').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cardInput') { e.preventDefault(); sess.cardInput = e.target.value; showCardResult(checkCard()); } });
$('#btnConfirmPay').addEventListener('click', () => {
  if (sess.method === 'prepaid') {
    sess.cardInput = ($('#cardInput') || { value: sess.cardInput }).value;
    const r = checkCard(); showCardResult(r); if (!r.ok) return;
  }
  startPayment();
});

/* ---------- payment processing ---------- */
function startPayment() {
  if (sess.busy || sess.paidTx) return;          // double-click / already paid guard
  const err = validateBasket();
  if (err) { toast(err); renderBasket(); show('scan'); return; }
  if (!sess.method || !state.settings.methods[sess.method]) { toast('Please choose a payment method.'); return; }
  sess.busy = true;
  const L = lines(), t = newTx('processing', sess.method);
  t.items = snapshotItems(L); t.total = totalSen();
  if (t.method === 'prepaid') { const c = state.cards.find(c => norm(c.id) === norm(sess.cardInput) || norm(c.number) === norm(sess.cardInput)); t.cardId = c ? c.id : null; }
  state.transactions.push(t);
  state.attempts.push({ id: uid(), ref: t.ref, method: t.method, total: t.total, ts: t.ts });
  save(); sess.lastTx = t.ref;
  $('#procMethod').textContent = methodLabel(t.method);
  $('#procTotal').textContent = money(t.total);
  show('processing');
  procTimer = setTimeout(() => finishPayment(t.ref), PROCESS_MS);
}
function finishPayment(ref) {
  const t = state.transactions.find(x => x.ref === ref);
  if (!t || t.status !== 'processing') { sess.busy = false; return; } // each transaction can complete only once
  let fail = validateBasket();
  let card = null;
  if (!fail && t.method === 'prepaid') {
    card = state.cards.find(c => c.id === t.cardId);
    if (!card) fail = 'Prepaid card not found.';
    else if (card.status !== 'active') fail = 'Prepaid card is blocked.';
    else if (card.balance < t.total) fail = 'INSUFFICIENT BALANCE. Available ' + money(card.balance) + ', required ' + money(t.total) + '.';
  }
  if (!fail) {
    const o = state.settings.outcome;
    if (o === 'fail') fail = 'The payment was declined (test mode: always fail).';
    else if (o === 'scenario' && state.settings.scenario !== 'approved') fail = SCENARIO_MSG[state.settings.scenario] || 'The payment failed.';
  }
  sess.busy = false;
  if (fail) {
    t.status = 'failed'; t.failReason = fail; save();
    $('#failReason').textContent = fail;
    $('#failMethod').textContent = methodLabel(t.method);
    $('#failTotal').textContent = money(t.total);
    show('failed'); return;
  }
  // success: stock, prepaid balance and receipt are all applied once, here
  t.status = 'successful'; t.receipt = nextReceipt(); t.ts = nowISO();
  t.items.forEach(i => { const p = product(i.productId); if (p) p.stock = Math.max(0, p.stock - i.qty); });
  if (card) {
    const prev = card.balance; card.balance = prev - t.total;
    state.cardHistory.push({ id: uid(), cardId: card.id, type: 'purchase', prev, amount: -t.total, balance: card.balance, reason: 'Purchase ' + t.receipt, ts: t.ts, action: 'Customer payment', txRef: t.ref });
    t.remaining = card.balance;
  }
  save();
  sess.paidTx = t.ref;
  $('#successReceipt').innerHTML = receiptHTML(t);
  show('success');
}
$('#btnPayAgain').addEventListener('click', () => {
  if (sess.paidTx) return;
  if (sess.method === 'prepaid') { const r = checkCard(); if (!r.ok) { renderPay(); show('pay'); showCardResult(r); return; } }
  startPayment();
});
$('#btnFailCancel').addEventListener('click', () => { renderBasket(); show('scan'); });
$('#btnSuccessBack').addEventListener('click', resetToWelcome);
$('#btnPrintSuccess').addEventListener('click', () => { const t = state.transactions.find(x => x.ref === sess.paidTx); if (t) printReceipt(t); });

/* ---------- receipts ---------- */
function receiptHTML(t) {
  const paid = t.status === 'successful';
  const cur = state.settings.currency;
  const m = n => { const o = state.settings.currency; state.settings.currency = t.currency || o; const s = money(n); state.settings.currency = o; return s; };
  return `<div class="receipt">
    <div class="r-brand">SYMPHONY</div><div class="r-store">${esc(t.store || '')}</div>
    <div class="r-demo">DEMO TRANSACTION — NOT A REAL PAYMENT</div>
    ${t.receipt ? `<div class="r-row"><span>Receipt No.</span><span>${esc(t.receipt)}</span></div>` : ''}
    <div class="r-row"><span>Transaction Ref.</span><span>${esc(t.ref)}</span></div>
    <div class="r-row"><span>Date &amp; Time</span><span>${esc(fmtDate(t.ts))}</span></div>
    <div class="r-row"><span>Payment Method</span><span>${esc(methodLabel(t.method))}</span></div>
    ${t.cardId ? `<div class="r-row"><span>Prepaid Card</span><span>${esc(t.cardId)}</span></div>` : ''}
    <table><thead><tr><th>ITEM</th><th class="n">QTY</th><th class="n">UNIT</th><th class="n">TOTAL</th></tr></thead><tbody>
    ${t.items.map(i => `<tr><td>${esc(i.name)}<br><span class="muted small">${esc(i.code)}</span></td><td class="n">${i.qty}</td><td class="n">${m(i.unit)}</td><td class="n">${m(i.line)}</td></tr>`).join('')}
    </tbody></table>
    <div class="r-total"><span>${paid ? 'TOTAL PAID' : 'TOTAL'}</span><span>${m(t.total)}</span></div>
    ${paid && t.remaining !== null ? `<div class="r-row"><span>Remaining Balance</span><span>${m(t.remaining)}</span></div>` : ''}
    <div class="r-status">${paid ? 'DEMO PAYMENT — SUCCESSFUL' : 'NOT PAID — ' + esc(t.status.toUpperCase())}</div>
    ${!paid && t.failReason ? `<div class="r-foot">${esc(t.failReason)}</div>` : ''}
    ${paid ? `<div class="r-foot">${esc(t.footer || '')}</div>` : ''}
  </div>`;
}
function printReceipt(t) {
  if (t.status !== 'successful') return;
  $('#printArea').innerHTML = receiptHTML(t);
  document.body.classList.add('printing');
  const clean = () => { document.body.classList.remove('printing'); $('#printArea').innerHTML = ''; window.removeEventListener('afterprint', clean); };
  window.addEventListener('afterprint', clean);
  window.print();
  setTimeout(() => { if (document.body.classList.contains('printing')) clean(); }, 1500);
}

/* ---------- idle timeout ---------- */
setInterval(() => {
  const mins = Number(state.settings.timeoutMin) || 0;
  if (!mins || !['scan', 'pay', 'failed', 'success'].includes(current) || sess.busy) return;
  if (Date.now() - lastActivity > mins * 60000) {
    if (current !== 'success') recordCancelled('Session timed out.');
    resetToWelcome(); toast('Session timed out.');
  }
}, 5000);

/* ---------- MANAGE ---------- */
$('#manageTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { adminTab = b.dataset.tab; renderManage(); } });
function renderManage() {
  $$('#manageTabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === adminTab));
  ({ products: renderProducts, cards: renderCards, transactions: renderTx, payment: renderPaymentSettings, general: renderGeneral })[adminTab]();
}
const body = () => $('#manageBody');

/* products */
function renderProducts() {
  body().innerHTML = `<div class="toolbar"><input id="pSearch" type="search" placeholder="Search name, code or category" value="${esc(pQuery)}"><label class="chk"><input type="checkbox" id="pArch" ${pShowArch ? 'checked' : ''}> Show archived</label><button class="btn btn-primary" data-act="p-add">Add Product</button></div><div id="pTable"></div>
  <p class="muted small">Sample items are labelled “SAMPLE ITEM” in their description. Edits apply to future lookups; past receipts keep their original snapshot.</p>`;
  $('#pSearch').oninput = e => { pQuery = e.target.value; drawProducts(); };
  $('#pArch').onchange = e => { pShowArch = e.target.checked; drawProducts(); };
  drawProducts();
}
function drawProducts() {
  const q = pQuery.toLowerCase();
  const rows = state.products.filter(p => (pShowArch || !p.archived) && (!q || [p.name, p.code, p.category || ''].some(s => s.toLowerCase().includes(q))));
  $('#pTable').innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>NAME</th><th>CODE</th><th>CATEGORY</th><th class="num">PRICE</th><th class="num">STOCK</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>` +
    (rows.length ? rows.map(p => `<tr data-id="${esc(p.id)}"><td>${esc(p.name)}</td><td>${esc(p.code)}</td><td>${esc(p.category || '—')}</td><td class="num">${money(p.price)}</td><td class="num">${p.stock}</td>
      <td>${p.archived ? '<span class="badge">ARCHIVED</span>' : p.active ? '<span class="badge ok">ACTIVE</span>' : '<span class="badge warn">INACTIVE</span>'}</td>
      <td class="acts"><button class="btn btn-ghost btn-sm" data-act="p-edit">Edit</button>
      ${p.archived ? '' : `<button class="btn btn-ghost btn-sm" data-act="p-toggle">${p.active ? 'Deactivate' : 'Activate'}</button>`}
      <button class="btn btn-ghost btn-sm" data-act="p-arch">${p.archived ? 'Restore' : 'Archive'}</button>
      ${p.archived ? '<button class="btn btn-ghost btn-sm" data-act="p-del">Delete</button>' : ''}</td></tr>`).join('') : '<tr><td colspan="7" class="muted">No products found.</td></tr>') + '</tbody></table></div>';
}
function productForm(p) {
  const e = p || { name: '', code: '', price: 0, stock: 0, active: true, category: '', description: '' };
  openModal(`<h3>${p ? 'Edit product' : 'Add product'}</h3><form id="pForm" novalidate>
    <label for="f_name">Name *</label><input id="f_name" value="${esc(e.name)}" required>
    <div class="grid2"><div><label for="f_code">Product code * (unique)</label><input id="f_code" value="${esc(e.code)}" required></div>
    <div><label for="f_cat">Category</label><input id="f_cat" value="${esc(e.category)}"></div>
    <div><label for="f_price">Price (${esc(state.settings.currency)}) *</label><input id="f_price" inputmode="decimal" value="${(e.price / 100).toFixed(2)}" required></div>
    <div><label for="f_stock">Stock quantity *</label><input id="f_stock" inputmode="numeric" value="${e.stock}" required></div></div>
    <label for="f_desc">Description</label><input id="f_desc" value="${esc(e.description)}">
    <label class="chk"><input type="checkbox" id="f_active" ${e.active ? 'checked' : ''}> Active (available for sale)</label>
    <p id="f_err" class="error" role="alert"></p>
    <div class="row end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
  $('#pForm').onsubmit = ev => {
    ev.preventDefault();
    const name = $('#f_name').value.trim(), code = $('#f_code').value.trim(), price = parseMoney($('#f_price').value), stockS = $('#f_stock').value.trim();
    const err = m => { $('#f_err').textContent = m; };
    if (!name) return err('Name is required.');
    if (!code || /\s/.test(code)) return err('Product code is required and cannot contain spaces.');
    if (state.products.some(x => (!p || x.id !== p.id) && norm(x.code) === norm(code))) return err('That product code is already used.');
    if (price === null) return err('Enter a valid price (0 or more, up to 2 decimals).');
    if (!/^\d+$/.test(stockS)) return err('Stock must be a whole number, 0 or more.');
    const vals = { name, code, price, stock: parseInt(stockS, 10), category: $('#f_cat').value.trim(), description: $('#f_desc').value.trim(), active: $('#f_active').checked };
    if (p) Object.assign(p, vals); else state.products.push(Object.assign({ id: uid(), archived: false, created: nowISO() }, vals));
    save(); closeModal(); drawProducts(); toast('Product saved.');
  };
}

/* cards */
function renderCards() {
  body().innerHTML = `<div class="toolbar"><button class="btn btn-primary" data-act="c-new">Create Demo Card</button></div><p class="muted small">SYMPHONY prepaid cards are internal demo store credit, not bank cards. Customers cannot change balances at checkout.</p>
  <div class="tbl-wrap"><table class="tbl"><thead><tr><th>CARD ID</th><th>DEMO NUMBER</th><th>NAME</th><th class="num">BALANCE</th><th>STATUS</th><th>CREATED</th><th>ACTIONS</th></tr></thead><tbody>` +
    (state.cards.length ? state.cards.map(c => `<tr data-id="${esc(c.id)}"><td>${esc(c.id)}</td><td>${esc(c.number)}</td><td>${esc(c.name || '—')}</td><td class="num">${money(c.balance)}</td>
      <td><span class="badge ${c.status === 'active' ? 'ok' : 'bad'}">${c.status.toUpperCase()}</span></td><td>${esc(fmtDate(c.created))}</td>
      <td class="acts"><button class="btn btn-ghost btn-sm" data-act="c-add">Add Funds</button><button class="btn btn-ghost btn-sm" data-act="c-adj">Adjust</button>
      <button class="btn btn-ghost btn-sm" data-act="c-block">${c.status === 'active' ? 'Block' : 'Reactivate'}</button><button class="btn btn-ghost btn-sm" data-act="c-hist">History</button></td></tr>`).join('') : '<tr><td colspan="7" class="muted">No cards.</td></tr>') + '</tbody></table></div>';
}
function logCard(c, type, prev, amount, reason, action, txRef = null) {
  state.cardHistory.push({ id: uid(), cardId: c.id, type, prev, amount, balance: c.balance, reason, ts: nowISO(), action, txRef });
}
function cardCreateForm() {
  openModal(`<h3>Create demo card</h3><form id="cForm" novalidate><label for="cf_name">Display name (optional)</label><input id="cf_name">
    <label for="cf_bal">Initial balance (${esc(state.settings.currency)})</label><input id="cf_bal" inputmode="decimal" value="0.00">
    <p id="cf_err" class="error" role="alert"></p><div class="row end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Create</button></div></form>`);
  $('#cForm').onsubmit = ev => {
    ev.preventDefault();
    const bal = parseMoney($('#cf_bal').value);
    if (bal === null) { $('#cf_err').textContent = 'Enter a valid balance (0 or more).'; return; }
    let n = state.cards.length + 1; while (state.cards.some(c => c.id === 'SYM-' + pad(n, 4))) n++;
    const c = { id: 'SYM-' + pad(n, 4), number: '9100 0000 0000 ' + pad(n, 4), name: $('#cf_name').value.trim(), balance: bal, status: 'active', created: nowISO() };
    state.cards.push(c); logCard(c, 'initial', 0, bal, 'Initial balance', 'Admin: create card'); save(); closeModal(); renderCards(); toast('Card ' + c.id + ' created.');
  };
}
function cardAdjustForm(c, mode) {
  const add = mode === 'add';
  openModal(`<h3>${add ? 'Add demo funds' : 'Adjust balance'} — ${esc(c.id)}</h3><p class="muted">Current balance: ${money(c.balance)}</p><form id="aForm" novalidate>
    <label for="af_amt">${add ? 'Amount to add' : 'Adjustment (use − to deduct, e.g. -5.00)'} (${esc(state.settings.currency)})</label><input id="af_amt" inputmode="decimal" placeholder="0.00">
    <label for="af_reason">Reason ${add ? '(optional)' : '*'}</label><input id="af_reason" value="${add ? 'Demo funds added' : ''}">
    <p id="af_err" class="error" role="alert"></p><div class="row end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Continue</button></div></form>`);
  $('#aForm').onsubmit = async ev => {
    ev.preventDefault();
    const amt = add ? parseMoney($('#af_amt').value) : parseSigned($('#af_amt').value), reason = $('#af_reason').value.trim();
    const err = m => { $('#af_err').textContent = m; };
    if (amt === null || amt === 0) return err('Enter a valid non-zero amount.');
    if (add && amt < 0) return err('Amount must be positive.');
    if (!reason) return err('A reason is required.');
    if (c.balance + amt < 0) return err('This would make the balance negative. Not allowed.');
    if (!(await confirmDialog(`${add ? 'Add' : 'Apply'} ${money(amt)} ${add ? 'to' : 'to'} ${c.id}? New balance: ${money(c.balance + amt)}.`, 'Confirm'))) return;
    const live = state.cards.find(x => x.id === c.id), prev = live.balance;
    if (prev + amt < 0) return err('Balance changed; this would now be negative.');
    live.balance = prev + amt; logCard(live, add ? 'funds' : 'adjust', prev, amt, reason, add ? 'Admin: add funds' : 'Admin: adjust balance');
    save(); closeModal(); renderCards(); toast('Balance updated.');
  };
}
function cardHistory(c) {
  const rows = state.cardHistory.filter(h => h.cardId === c.id).slice().reverse();
  openModal(`<h3>History — ${esc(c.id)}</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>WHEN</th><th>ACTION</th><th class="num">PREV</th><th class="num">AMOUNT</th><th class="num">NEW</th><th>REASON</th></tr></thead><tbody>` +
    (rows.length ? rows.map(h => `<tr><td>${esc(fmtDate(h.ts))}</td><td>${esc(h.action)}</td><td class="num">${money(h.prev)}</td><td class="num">${money(h.amount)}</td><td class="num">${money(h.balance)}</td><td>${esc(h.reason)}${h.txRef ? '<br><span class="muted small">' + esc(h.txRef) + '</span>' : ''}</td></tr>`).join('') : '<tr><td colspan="6" class="muted">No history.</td></tr>') +
    '</tbody></table></div><div class="row end"><button class="btn btn-primary" data-close>Close</button></div>');
}

/* transactions */
function filteredTx() {
  const q = tf.q.trim().toLowerCase(), code = tf.code.trim().toLowerCase();
  const from = tf.from ? new Date(tf.from + 'T00:00:00') : null, to = tf.to ? new Date(tf.to + 'T23:59:59.999') : null;
  return state.transactions.filter(t => {
    if (q && !(t.ref.toLowerCase().includes(q) || (t.receipt || '').toLowerCase().includes(q))) return false;
    if (code && !t.items.some(i => i.code.toLowerCase().includes(code))) return false;
    if (tf.method && t.method !== tf.method) return false;
    if (tf.status && t.status !== tf.status) return false;
    const d = new Date(t.ts); if (from && d < from) return false; if (to && d > to) return false;
    return true;
  }).slice().reverse();
}
function renderTx() {
  body().innerHTML = `<div class="toolbar"><input type="search" id="tq" placeholder="Transaction ref or receipt no." value="${esc(tf.q)}"><input type="search" id="tc" placeholder="Product code" value="${esc(tf.code)}" style="max-width:160px">
  <select id="tm" aria-label="Payment method"><option value="">All methods</option>${METHODS.map(m => `<option value="${m.id}" ${tf.method === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}<option value="none" ${tf.method === 'none' ? 'selected' : ''}>(none)</option></select>
  <select id="ts" aria-label="Status"><option value="">All statuses</option>${['processing', 'successful', 'failed', 'cancelled'].map(s => `<option value="${s}" ${tf.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
  <input type="date" id="tfrom" aria-label="From date" value="${esc(tf.from)}"><input type="date" id="tto" aria-label="To date" value="${esc(tf.to)}"><button class="btn btn-ghost btn-sm" data-act="t-clear">Clear</button></div><div id="tTable"></div>`;
  const bind = (id, k) => { $(id).oninput = e => { tf[k] = e.target.value; drawTx(); }; };
  bind('#tq', 'q'); bind('#tc', 'code'); bind('#tm', 'method'); bind('#ts', 'status'); bind('#tfrom', 'from'); bind('#tto', 'to');
  drawTx();
}
function drawTx() {
  const rows = filteredTx();
  const cls = s => s === 'successful' ? 'ok' : s === 'failed' ? 'bad' : s === 'processing' ? 'warn' : '';
  $('#tTable').innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>REFERENCE</th><th>RECEIPT</th><th>DATE</th><th>ITEMS</th><th>METHOD</th><th class="num">TOTAL</th><th>STATUS</th><th>NOTES</th><th></th></tr></thead><tbody>` +
    (rows.length ? rows.map(t => `<tr data-ref="${esc(t.ref)}"><td>${esc(t.ref)}</td><td>${esc(t.receipt || '—')}</td><td>${esc(fmtDate(t.ts))}</td>
      <td>${t.items.map(i => esc(i.name) + ' <span class="muted">(' + esc(i.code) + ') ×' + i.qty + '</span>').join('<br>')}</td>
      <td>${t.method === 'none' ? '—' : esc(methodLabel(t.method))}</td><td class="num">${money(t.total)}</td><td><span class="badge ${cls(t.status)}">${t.status.toUpperCase()}</span></td>
      <td>${t.cardId ? 'Card ' + esc(t.cardId) + '<br>' : ''}${esc(t.failReason || '')}</td><td><button class="btn btn-ghost btn-sm" data-act="t-view">View</button></td></tr>`).join('') : '<tr><td colspan="9" class="muted">No transactions found.</td></tr>') + '</tbody></table></div>';
}
function viewTx(t) {
  openModal(`<h3>Transaction</h3>${receiptHTML(t)}<div class="row end"><button class="btn btn-ghost" data-close>Close</button>${t.status === 'successful' ? '<button class="btn btn-primary" id="btnPrintTx">Print Receipt</button>' : ''}</div>`);
  const b = $('#btnPrintTx'); if (b) b.onclick = () => printReceipt(t);
}

/* payment settings */
function renderPaymentSettings() {
  const s = state.settings;
  body().innerHTML = `<div class="form-card"><h3>Payment methods <span class="demo-badge">DEMO MODE</span></h3><p class="muted small">All methods are simulated. No real payment provider is ever contacted.</p>
  ${METHODS.map(m => `<label class="chk"><input type="checkbox" data-pm="${m.id}" ${s.methods[m.id] ? 'checked' : ''}> ${m.label}</label>`).join('')}
  <label for="ps_def">Default method</label><select id="ps_def">${METHODS.map(m => `<option value="${m.id}" ${s.defaultMethod === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}</select>
  <label>Simulated outcome</label>
  <label class="chk"><input type="radio" name="outc" value="succeed" ${s.outcome === 'succeed' ? 'checked' : ''}> Always succeed</label>
  <label class="chk"><input type="radio" name="outc" value="fail" ${s.outcome === 'fail' ? 'checked' : ''}> Always fail</label>
  <label class="chk"><input type="radio" name="outc" value="scenario" ${s.outcome === 'scenario' ? 'checked' : ''}> Use the selected test scenario</label>
  <label for="ps_sc">Test scenario</label><select id="ps_sc">${Object.entries(SCENARIOS).map(([k, v]) => `<option value="${k}" ${s.scenario === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <p class="muted small">Prepaid payments are additionally checked against the card’s real demo balance, status and existence.</p>
  <p id="ps_err" class="error" role="alert"></p>
  <div class="row end"><button class="btn btn-ghost" data-act="ps-cancel">Cancel</button><button class="btn btn-primary" data-act="ps-save">Save</button></div></div>`;
}
function renderGeneral() {
  const s = state.settings;
  body().innerHTML = `<div class="form-card"><h3>General settings</h3>
  <label for="g_store">Store name</label><input id="g_store" value="${esc(s.storeName)}">
  <div class="grid2"><div><label for="g_cur">Currency code</label><input id="g_cur" maxlength="3" value="${esc(s.currency)}"></div>
  <div><label for="g_to">Session timeout (minutes, 0 = off)</label><input id="g_to" inputmode="numeric" value="${s.timeoutMin}"></div></div>
  <label for="g_sub">Welcome subtitle</label><input id="g_sub" value="${esc(s.subtitle)}">
  <label for="g_foot">Receipt footer message</label><input id="g_foot" value="${esc(s.footer)}">
  <label for="g_pin">Administrator PIN (4–8 digits)</label><input id="g_pin" inputmode="numeric" maxlength="8" value="${esc(s.pin)}">
  <p class="muted small">This PIN is stored in the browser and anyone able to inspect the page can read it. It is a demo convenience, not real security. Payment methods and the demo outcome are on the Payment Settings tab.</p>
  <p id="g_err" class="error" role="alert"></p>
  <div class="row end"><button class="btn btn-ghost" data-act="g-cancel">Cancel</button><button class="btn btn-primary" data-act="g-save">Save</button></div></div>
  <div class="form-card section-gap"><h3>Demo data</h3><p class="muted small">LocalStorage is suitable only for a local prototype. It is not secure shared storage and must never hold real balances or transactions.</p>
  <div class="row" style="justify-content:flex-start"><button class="btn btn-ghost" data-act="d-sample">Restore sample products &amp; cards</button><button class="btn btn-danger" data-act="d-reset">Reset entire demo</button></div></div>`;
}

/* manage click delegation */
body().addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, row = b.closest('tr');
  const prod = row && product(row.dataset.id), card = row && state.cards.find(c => c.id === row.dataset.id);
  switch (act) {
    case 'p-add': return productForm(null);
    case 'p-edit': return productForm(prod);
    case 'p-toggle': prod.active = !prod.active; save(); return drawProducts();
    case 'p-arch':
      if (!prod.archived && !(await confirmDialog('Archive “' + prod.name + '”? It will no longer be sold. Past transactions are kept.', 'Archive'))) return;
      prod.archived = !prod.archived; if (prod.archived) prod.active = false; save(); return drawProducts();
    case 'p-del':
      if (!(await confirmDialog('Permanently delete “' + prod.name + '”? Past transactions keep their own copy of the item details.', 'Delete', true))) return;
      state.products = state.products.filter(p => p.id !== prod.id); save(); return drawProducts();
    case 'c-new': return cardCreateForm();
    case 'c-add': return cardAdjustForm(card, 'add');
    case 'c-adj': return cardAdjustForm(card, 'adjust');
    case 'c-block': {
      const to = card.status === 'active' ? 'blocked' : 'active';
      if (!(await confirmDialog((to === 'blocked' ? 'Block ' : 'Reactivate ') + card.id + '?', 'Confirm'))) return;
      card.status = to; logCard(card, 'status', card.balance, 0, 'Card ' + to, 'Admin: ' + (to === 'blocked' ? 'block card' : 'reactivate card')); save(); return renderCards();
    }
    case 'c-hist': return cardHistory(card);
    case 't-view': return viewTx(state.transactions.find(t => t.ref === row.dataset.ref));
    case 't-clear': tf = { q: '', code: '', method: '', status: '', from: '', to: '' }; return renderTx();
    case 'ps-cancel': return renderPaymentSettings();
    case 'ps-save': {
      const m = {}; $$('[data-pm]').forEach(i => { m[i.dataset.pm] = i.checked; });
      let def = $('#ps_def').value; if (!m[def]) def = (METHODS.find(x => m[x.id]) || { id: '' }).id;
      if (!Object.values(m).some(Boolean)) { $('#ps_err').textContent = 'Enable at least one payment method.'; return; }
      Object.assign(state.settings, { methods: m, defaultMethod: def, outcome: (document.querySelector('input[name=outc]:checked') || { value: 'succeed' }).value, scenario: $('#ps_sc').value });
      save(); renderPaymentSettings(); return toast('Payment settings saved.');
    }
    case 'g-cancel': return renderGeneral();
    case 'g-save': {
      const cur = $('#g_cur').value.trim().toUpperCase(), to = $('#g_to').value.trim(), pin = $('#g_pin').value.trim(), store = $('#g_store').value.trim();
      const err = m => { $('#g_err').textContent = m; };
      if (!store) return err('Store name is required.');
      if (!/^[A-Z]{3}$/.test(cur)) return err('Currency must be a 3-letter code, e.g. MYR.');
      if (!/^\d+$/.test(to) || +to > 120) return err('Timeout must be 0–120 minutes.');
      if (!/^\d{4,8}$/.test(pin)) return err('PIN must be 4–8 digits.');
      Object.assign(state.settings, { storeName: store, currency: cur, timeoutMin: +to, subtitle: $('#g_sub').value.trim() || 'SELF-CHECKOUT', footer: $('#g_foot').value.trim(), pin });
      save(); applyWelcome(); renderGeneral(); return toast('General settings saved.');
    }
    case 'd-sample': {
      if (!(await confirmDialog('Restore sample products and cards? Current products, cards and card history will be replaced. Transactions are kept.', 'Restore', true))) return;
      const s = seed(); state.products = s.products; state.cards = s.cards; state.cardHistory = s.cardHistory; save(); return toast('Sample data restored.');
    }
    case 'd-reset': {
      if (!(await confirmDialog('Reset the ENTIRE demo? All products, cards, transactions and settings will be erased.', 'Reset everything', true))) return;
      state = seed(); save(); applyWelcome(); renderManage(); return toast('Demo reset.');
    }
  }
});

/* ---------- init ---------- */
applyWelcome();
renderBasket();
})();
