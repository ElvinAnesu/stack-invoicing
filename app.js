/* =====================================================================
   Stack — simple invoicing (customers, invoices, payments, receipts, debt)
   Pure vanilla JS, persisted in localStorage. Works offline via file:// or http://.
   ===================================================================== */
(function () {
  'use strict';

  const STORAGE_KEY = 'stack_invoicing_v1';
  const CURRENCIES = {
    USD: { label: 'USD · US Dollar', symbol: '$', rate: 1, decimals: 2 },
    TZS: { label: 'TZS · Tanzanian Shilling', symbol: 'TSh ', rate: 2600, decimals: 0 },
    KES: { label: 'KES · Kenyan Shilling', symbol: 'KSh ', rate: 129, decimals: 0 },
  };
  const METHODS = ['M-Pesa', 'Bank Transfer', 'Cash', 'Airtel Money', 'Card'];
  const BUSINESS = {
    name: 'Stack',
    tagline: 'Invoicing & Debt Tracking',
    address: 'Dar es Salaam, Tanzania',
    email: 'billing@stack.app',
    phone: '+255 700 000 000',
  };

  /* ---------------- Utilities ---------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const pad = (n, w = 2) => String(n).padStart(w, '0');

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function parseISO(s) { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(iso) { if (!iso) return '—'; const d = parseISO(iso); return pad(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function fmtDateShort(iso) { if (!iso) return '—'; const d = parseISO(iso); return pad(d.getDate()) + ' ' + MONTHS[d.getMonth()]; }

  function fmtMoney(usd, opts = {}) {
    const cur = CURRENCIES[state.settings.currency] || CURRENCIES.USD;
    const v = (Number(usd) || 0) * cur.rate;
    const dec = opts.compact && Math.abs(v) >= 10000 ? 0 : cur.decimals;
    const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return (v < 0 ? '-' : '') + cur.symbol + s;
  }
  function currencySymbol() { return (CURRENCIES[state.settings.currency] || CURRENCIES.USD).symbol.trim(); }
  function toDisplay(usd) { const c = CURRENCIES[state.settings.currency]; return round2((Number(usd) || 0) * c.rate * (c.decimals === 0 ? 1 : 1)); }
  function fromDisplay(v) { const c = CURRENCIES[state.settings.currency]; return round2((Number(v) || 0) / c.rate); }

  const AVATAR_COLORS = ['#4f46e5', '#0891b2', '#059669', '#d97706', '#db2777', '#7c3aed', '#0d9488', '#dc2626', '#2563eb'];
  function avatarColor(str) { let h = 0; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AVATAR_COLORS[h % AVATAR_COLORS.length]; }
  function initials(name) { return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join(''); }
  function avatar(name, lg) { return '<div class="avatar' + (lg ? ' lg' : '') + '" style="background:' + avatarColor(name) + '">' + esc(initials(name)) + '</div>'; }

  const ICONS = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    customers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    invoices: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>',
    payments: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/></svg>',
    receipts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    debt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1"/><path d="M16 14h2"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.1V12a10 10 0 1 1-5.9-9.1"/><path d="M22 4 12 14l-3-3"/></svg>',
    layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17l8 4 8-4"/><path d="M4 12l8 4 8-4"/><path d="M12 3l8 4-8 4-8-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  };

  /* ---------------- Demo data ---------------- */
  function demoData() {
    const t = todayISO();
    const D = (n) => addDays(t, n);
    const customers = [
      { id: 'cus_juma', name: 'Juma Bakari', company: 'Bakari Hardware & Supplies', email: 'juma@bakarihardware.co.tz', phone: '+255 754 210 884', city: 'Kariakoo, Dar es Salaam', notes: 'Prefers M-Pesa payments. Net 14 terms.' },
      { id: 'cus_amina', name: 'Amina Hassan', company: 'Zanzibar Spice Traders', email: 'amina@zanzibarspices.co.tz', phone: '+255 777 412 036', city: 'Stone Town, Zanzibar', notes: 'Seasonal orders ahead of export shipments.' },
      { id: 'cus_baraka', name: 'Baraka Mwangi', company: 'Mwangi Logistics', email: 'baraka@mwangilogistics.co.tz', phone: '+255 713 905 221', city: 'Arusha', notes: 'Pays by bank transfer; requests statements monthly.' },
      { id: 'cus_neema', name: 'Neema Mushi', company: 'Mushi Creative Studio', email: 'neema@mushicreative.co.tz', phone: '+255 765 338 190', city: 'Masaki, Dar es Salaam', notes: 'Branding and design retainer client.' },
      { id: 'cus_rashid', name: 'Rashid Omari', company: 'Omari Fresh Foods', email: 'rashid@omarifresh.co.tz', phone: '+255 784 556 702', city: 'Mwanza', notes: '' },
      { id: 'cus_fatuma', name: 'Fatuma Selemani', company: 'Pwani Textiles', email: 'fatuma@pwanitextiles.co.tz', phone: '+255 715 640 318', city: 'Tanga', notes: 'Often pays in two instalments.' },
      { id: 'cus_zawadi', name: 'Zawadi Kimaro', company: 'Kilimanjaro Coffee Roasters', email: 'zawadi@kilicoffee.co.tz', phone: '+255 768 129 475', city: 'Moshi', notes: 'Reliable payer, usually settles early.' },
    ];
    // [num, customer, issueOffset, dueOffset, taxRate, items, notes]
    const inv = [
      ['001', 'cus_juma', -170, -156, 0, [['Point-of-sale setup & configuration', 1, 650], ['Barcode scanner (wireless)', 3, 120], ['Staff training session', 2, 150]], ''],
      ['002', 'cus_amina', -158, -144, 0, [['Export packaging design', 1, 900], ['Printed spice labels (per 1,000)', 6, 85], ['Product photography', 1, 440]], ''],
      ['003', 'cus_baraka', -140, -126, 18, [['Fleet tracking software licence (annual)', 5, 380], ['GPS tracker installation', 5, 90]], 'Includes 18% VAT.'],
      ['004', 'cus_neema', -126, -112, 0, [['Brand identity package', 1, 1200], ['Social media template kit', 1, 400]], ''],
      ['005', 'cus_rashid', -110, -96, 0, [['Inventory management module', 1, 1800], ['Data migration from spreadsheets', 1, 550], ['On-site support (days)', 2, 200]], ''],
      ['006', 'cus_fatuma', -92, -78, 0, [['E-commerce website build', 1, 1600], ['Payment gateway integration', 1, 500]], ''],
      ['007', 'cus_zawadi', -78, -64, 0, [['Roastery batch tracking system', 1, 2400], ['Label design for 4 blends', 4, 150], ['Staff training session', 3, 150]], ''],
      ['008', 'cus_juma', -60, -46, 0, [['Monthly software maintenance', 3, 300], ['Additional user licences', 8, 75], ['Custom stock report', 1, 500]], ''],
      ['009', 'cus_amina', -48, -34, 0, [['Online spice catalogue', 1, 1300], ['Swahili & English translations', 1, 350], ['Hosting & domain (annual)', 1, 300]], ''],
      ['010', 'cus_baraka', -36, -22, 18, [['Delivery route optimisation', 1, 2500], ['Driver mobile app setup', 6, 150], ['Operations dashboard', 1, 700]], 'Includes 18% VAT.'],
      ['011', 'cus_neema', -24, -12, 0, [['Website redesign — phase 1', 1, 980], ['Content writing (pages)', 5, 60]], ''],
      ['012', 'cus_rashid', -12, 3, 0, [['Cold storage monitoring sensors', 4, 320], ['Installation & calibration', 1, 420], ['Alert notifications setup', 1, 600]], ''],
      ['013', 'cus_zawadi', -10, 4, 0, [['Wholesale ordering portal', 1, 1900], ['Customer loyalty module', 1, 750]], ''],
      ['014', 'cus_fatuma', -5, 9, 0, [['Fabric sample catalogue', 1, 820], ['Product photography (days)', 2, 300], ['Catalogue printing (per 100)', 3, 100]], ''],
    ];
    const invoices = inv.map(([num, customerId, io, du, taxRate, items, notes]) => ({
      id: 'inv_' + num, number: 'INV-2026-' + num, customerId, issueDate: D(io), dueDate: D(du), taxRate,
      items: items.map(([description, qty, unitPrice]) => ({ description, qty, unitPrice })), notes, createdAt: D(io),
    }));
    // [receiptSeq, invoiceNum, dayOffset, amount, method, reference]
    const pays = [
      ['001', '001', -160, null, 'M-Pesa', 'QGH7K2LM9P'],
      ['002', '002', -141, null, 'Bank Transfer', 'CRDB-88213407'],
      ['003', '003', -122, null, 'Bank Transfer', 'NMB-55120938'],
      ['004', '004', -108, 700, 'Airtel Money', 'AM4T9X21QZ'],
      ['005', '005', -92, null, 'M-Pesa', 'QJK3P8RT5W'],
      ['006', '007', -66, 2000, 'Bank Transfer', 'NBC-30418872'],
      ['007', '007', -60, null, 'M-Pesa', 'QLM9D4VB2X'],
      ['008', '008', -40, 1200, 'Cash', 'CASH-0142'],
      ['009', '010', -15, 1500, 'Bank Transfer', 'CRDB-88590711'],
      ['010', '013', -3, 1000, 'Airtel Money', 'AM7Q2L58KD'],
      ['011', '014', -1, null, 'Card', 'CARD-778201'],
    ];
    const payments = [], receipts = [];
    const invByNum = Object.fromEntries(invoices.map((i) => [i.number.slice(-3), i]));
    pays.forEach(([seq, invNum, off, amount, method, reference]) => {
      const invoice = invByNum[invNum];
      const alreadyPaid = payments.filter((p) => p.invoiceId === invoice.id).reduce((s, p) => s + p.amount, 0);
      const amt = amount == null ? round2(Math.max(0, invoiceTotal(invoice) - alreadyPaid)) : amount;
      const pid = 'pay_' + seq, rid = 'rcp_' + seq;
      payments.push({ id: pid, invoiceId: invoice.id, customerId: invoice.customerId, date: D(off), amount: round2(amt), method, reference, notes: '', receiptId: rid });
      receipts.push({ id: rid, number: 'RCP-2026-' + seq, paymentId: pid, invoiceId: invoice.id, customerId: invoice.customerId, date: D(off), amount: round2(amt), method });
    });
    return { version: 2, settings: { currency: 'USD' }, customers, invoices, payments, receipts, seededOn: t };
  }

  /* ---------------- State & persistence ---------------- */
  let state = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.customers) && Array.isArray(d.invoices)) {
          d.payments = d.payments || []; d.receipts = d.receipts || [];
          d.settings = Object.assign({ currency: 'USD' }, d.settings || {});
          if (!CURRENCIES[d.settings.currency]) d.settings.currency = 'USD';
          if ((d.version || 1) < 2) {
            const p6 = d.payments.find((p) => p.id === 'pay_006' && p.invoiceId === 'inv_007' && p.amount === 2000);
            const p7 = d.payments.find((p) => p.id === 'pay_007' && p.invoiceId === 'inv_007' && p.amount === 3450);
            if (p6 && p7) {
              p7.amount = 1450;
              const r7 = d.receipts.find((r) => r.id === 'rcp_007' && r.paymentId === 'pay_007' && r.amount === 3450);
              if (r7) r7.amount = 1450;
            }
            d.version = 2;
            save(d);
          }
          return d;
        }
      }
    } catch (e) { console.warn('Stack: could not read saved data, loading demo data.', e); }
    const d = demoData();
    save(d);
    return d;
  }
  function save(d = state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); } catch (e) { toast('Could not save to localStorage: ' + e.message, 'warn'); }
  }

  /* ---------------- Derived data ---------------- */
  function invoiceSubtotal(inv) { return round2(inv.items.reduce((s, it) => s + Number(it.qty) * Number(it.unitPrice), 0)); }
  function invoiceTax(inv) { return round2(invoiceSubtotal(inv) * (Number(inv.taxRate) || 0) / 100); }
  function invoiceTotal(inv) { return round2(invoiceSubtotal(inv) + invoiceTax(inv)); }
  function invoicePaid(inv) { return round2(state.payments.filter((p) => p.invoiceId === inv.id).reduce((s, p) => s + Number(p.amount), 0)); }
  function invoiceBalance(inv) { return round2(Math.max(0, invoiceTotal(inv) - invoicePaid(inv))); }
  function invoiceStatus(inv) {
    const total = invoiceTotal(inv), paid = invoicePaid(inv);
    if (paid >= total - 0.005) return 'paid';
    if (inv.dueDate < todayISO()) return 'overdue';
    if (paid > 0.005) return 'partial';
    return 'unpaid';
  }
  function daysOverdue(inv) { const d = daysBetween(inv.dueDate, todayISO()); return invoiceBalance(inv) > 0.005 && d > 0 ? d : 0; }
  const STATUS_LABEL = { paid: 'Paid', partial: 'Partial', unpaid: 'Unpaid', overdue: 'Overdue' };
  function statusBadge(inv) { const s = invoiceStatus(inv); return '<span class="badge ' + s + '">' + STATUS_LABEL[s] + '</span>'; }
  const customerById = (id) => state.customers.find((c) => c.id === id);
  const invoiceById = (id) => state.invoices.find((i) => i.id === id);
  const custName = (id) => { const c = customerById(id); return c ? c.name : 'Unknown customer'; };
  function customerStats(c) {
    const invs = state.invoices.filter((i) => i.customerId === c.id);
    const billed = round2(invs.reduce((s, i) => s + invoiceTotal(i), 0));
    const paid = round2(state.payments.filter((p) => p.customerId === c.id).reduce((s, p) => s + Number(p.amount), 0));
    const debt = round2(invs.reduce((s, i) => s + invoiceBalance(i), 0));
    const overdue = round2(invs.filter((i) => invoiceStatus(i) === 'overdue').reduce((s, i) => s + invoiceBalance(i), 0));
    return { count: invs.length, billed, paid, debt, overdue, invoices: invs };
  }
  function totals() {
    const invoiced = round2(state.invoices.reduce((s, i) => s + invoiceTotal(i), 0));
    const collected = round2(state.payments.reduce((s, p) => s + Number(p.amount), 0));
    const outstanding = round2(state.invoices.reduce((s, i) => s + invoiceBalance(i), 0));
    const overdueInvs = state.invoices.filter((i) => invoiceStatus(i) === 'overdue');
    const overdue = round2(overdueInvs.reduce((s, i) => s + invoiceBalance(i), 0));
    const openInvs = state.invoices.filter((i) => invoiceBalance(i) > 0.005);
    const debtors = new Set(openInvs.map((i) => i.customerId)).size;
    const rate = invoiced > 0 ? (collected / invoiced) * 100 : 0;
    return { invoiced, collected, outstanding, overdue, overdueCount: overdueInvs.length, openCount: openInvs.length, debtors, rate, invoiceCount: state.invoices.length };
  }
  function nextNumber(prefix, list) {
    const year = todayISO().slice(0, 4);
    let max = 0;
    list.forEach((x) => { const m = /-(\d+)$/.exec(x.number); if (m) max = Math.max(max, Number(m[1])); });
    return prefix + '-' + year + '-' + pad(max + 1, 3);
  }
  const nextInvoiceNumber = () => nextNumber('INV', state.invoices);
  const nextReceiptNumber = () => nextNumber('RCP', state.receipts);

  /* ---------------- Navigation ---------------- */
  const VIEWS = {
    dashboard: { label: 'Dashboard', icon: 'dashboard', sub: 'Overview of billing, collections and outstanding debt' },
    customers: { label: 'Customers', icon: 'customers', sub: 'Create and manage your customers' },
    invoices: { label: 'Invoices', icon: 'invoices', sub: 'Issue, track and print invoices' },
    payments: { label: 'Payments', icon: 'payments', sub: 'Record full or partial payments' },
    receipts: { label: 'Receipts', icon: 'receipts', sub: 'Official receipts issued for every payment' },
    debt: { label: 'Debt Tracker', icon: 'debt', sub: 'Outstanding balances, overdue invoices and aging' },
  };
  let currentView = 'dashboard';
  const ui = { invoiceFilter: 'all', invoiceSearch: '', customerSearch: '', paymentSearch: '', receiptSearch: '' };

  function renderNav() {
    const debtors = totals().debtors;
    $('#nav').innerHTML = '<div class="nav-label">Menu</div>' + Object.entries(VIEWS).map(([k, v]) =>
      '<button class="nav-item' + (k === currentView ? ' active' : '') + '" data-nav="' + k + '">' + ICONS[v.icon] + '<span>' + v.label + '</span>' +
      (k === 'debt' && debtors ? '<span class="nav-badge">' + debtors + '</span>' : '') + '</button>').join('');
    const sel = $('#currencySelect');
    sel.innerHTML = Object.entries(CURRENCIES).map(([k, c]) => '<option value="' + k + '"' + (k === state.settings.currency ? ' selected' : '') + '>' + c.label + '</option>').join('');
  }

  function navigate(view) {
    if (!VIEWS[view]) view = 'dashboard';
    currentView = view;
    if (location.hash !== '#/' + view) history.replaceState(null, '', '#/' + view);
    render();
    document.body.classList.remove('sidebar-open');
    window.scrollTo(0, 0);
  }

  function render() {
    renderNav();
    const v = VIEWS[currentView];
    $('#pageTitle').textContent = v.label;
    const d = new Date();
    $('#pageSub').textContent = currentView === 'dashboard'
      ? 'Welcome back — here is how your business is doing today.'
      : v.sub;
    $('#todayPill').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    const root = $('#view');
    root.innerHTML = ({ dashboard: viewDashboard, customers: viewCustomers, invoices: viewInvoices, payments: viewPayments, receipts: viewReceipts, debt: viewDebt })[currentView]();
  }

  /* ---------------- Shared fragments ---------------- */
  function personCell(customerId) {
    const c = customerById(customerId);
    if (!c) return '<span class="muted">Unknown</span>';
    return '<div class="person">' + avatar(c.name) + '<div class="txt"><div class="name">' + esc(c.name) + '</div><div class="sub">' + esc(c.company || '') + '</div></div></div>';
  }
  function invoiceRow(inv, opts = {}) {
    const bal = invoiceBalance(inv);
    return '<tr class="clickable" data-action="view-invoice" data-id="' + inv.id + '">' +
      '<td class="nowrap"><button class="id-link" data-action="view-invoice" data-id="' + inv.id + '">' + esc(inv.number) + '</button></td>' +
      '<td>' + personCell(inv.customerId) + '</td>' +
      (opts.hideDue ? '' : '<td class="nowrap">' + fmtDate(inv.dueDate) + '</td>') +
      '<td class="r money">' + fmtMoney(invoiceTotal(inv)) + '</td>' +
      '<td class="r money ' + (bal > 0 ? '' : 'muted') + '">' + fmtMoney(bal) + '</td>' +
      '<td>' + statusBadge(inv) + '</td>' +
      (opts.payAction ? '<td class="r">' + (bal > 0 ? '<button class="btn btn-secondary btn-sm" data-action="record-payment" data-invoice="' + inv.id + '">' + ICONS.wallet + 'Record Payment</button>' : '<span class="muted">Settled</span>') + '</td>' : '') +
      '</tr>';
  }

  /* ---------------- Charts ---------------- */
  function monthlyChart() {
    const now = parseISO(todayISO());
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ key: d.getFullYear() + '-' + pad(d.getMonth() + 1), label: MONTHS[d.getMonth()], billed: 0, collected: 0 });
    }
    const idx = Object.fromEntries(months.map((m, i) => [m.key, i]));
    state.invoices.forEach((inv) => { const k = inv.issueDate.slice(0, 7); if (k in idx) months[idx[k]].billed += invoiceTotal(inv); });
    state.payments.forEach((p) => { const k = p.date.slice(0, 7); if (k in idx) months[idx[k]].collected += Number(p.amount); });

    const W = 640, H = 280, padL = 58, padR = 12, padT = 16, padB = 36;
    const cw = W - padL - padR, ch = H - padT - padB;
    const maxV = Math.max(1, ...months.map((m) => Math.max(m.billed, m.collected)));
    const mag = Math.pow(10, Math.floor(Math.log10(maxV)));
    const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => maxV / s <= 4.2) || mag * 10;
    const top = Math.ceil(maxV / step) * step;
    const y = (v) => padT + ch - (v / top) * ch;
    const cur = CURRENCIES[state.settings.currency];
    const axisFmt = (v) => { const x = v * cur.rate; return x >= 1000 ? (x / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'k' : x.toLocaleString('en-US', { maximumFractionDigits: 0 }); };

    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Monthly revenue versus billed">';
    s += '<defs><linearGradient id="gBilled" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c7d2fe"/><stop offset="1" stop-color="#a5b4fc"/></linearGradient>' +
      '<linearGradient id="gColl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#4338ca"/></linearGradient></defs>';
    for (let v = 0; v <= top + 1e-9; v += step) {
      const yy = y(v);
      s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yy + '" y2="' + yy + '" stroke="' + (v === 0 ? '#d5d9e3' : '#eef0f5') + '" stroke-width="1"/>';
      s += '<text x="' + (padL - 10) + '" y="' + (yy + 4) + '" text-anchor="end" font-size="11" fill="#7b8798" font-family="inherit">' + axisFmt(v) + '</text>';
    }
    const gw = cw / months.length, bw = Math.min(26, gw * 0.28);
    months.forEach((m, i) => {
      const cx = padL + gw * i + gw / 2;
      const r = 5;
      const bar = (x, v, fill) => {
        const h = Math.max(0, padT + ch - y(v));
        if (h <= 0) return '';
        const yy = y(v), rr = Math.min(r, h);
        return '<path d="M' + x + ' ' + (padT + ch) + ' V' + (yy + rr) + ' Q' + x + ' ' + yy + ' ' + (x + rr) + ' ' + yy + ' H' + (x + bw - rr) + ' Q' + (x + bw) + ' ' + yy + ' ' + (x + bw) + ' ' + (yy + rr) + ' V' + (padT + ch) + ' Z" fill="' + fill + '"><title>' + m.label + ': ' + fmtMoney(v) + '</title></path>';
      };
      s += bar(cx - bw - 3, m.billed, 'url(#gBilled)');
      s += bar(cx + 3, m.collected, 'url(#gColl)');
      s += '<text x="' + cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="12" fill="#475569" font-family="inherit" font-weight="550">' + m.label + '</text>';
    });
    s += '</svg>';
    return '<div class="chart-wrap">' + s + '</div>';
  }

  const STATUS_COLORS = { paid: '#10b981', partial: '#f59e0b', unpaid: '#94a3b8', overdue: '#f43f5e' };
  function donutChart() {
    const groups = { paid: { n: 0, amt: 0 }, partial: { n: 0, amt: 0 }, unpaid: { n: 0, amt: 0 }, overdue: { n: 0, amt: 0 } };
    state.invoices.forEach((inv) => { const s = invoiceStatus(inv); groups[s].n++; groups[s].amt += invoiceTotal(inv); });
    const total = state.invoices.length;
    const R = 72, C = 2 * Math.PI * R, cx = 95, cy = 95;
    let svg = '<svg viewBox="0 0 190 190" aria-label="Invoice status breakdown">';
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="#f1f5f9" stroke-width="22"/>';
    let offset = 0;
    ['paid', 'partial', 'unpaid', 'overdue'].forEach((k) => {
      const frac = total ? groups[k].n / total : 0;
      if (frac <= 0) return;
      const len = frac * C;
      const gap = total > 1 && frac < 1 ? 3 : 0;
      svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="' + STATUS_COLORS[k] + '" stroke-width="22" stroke-dasharray="' + Math.max(0, len - gap) + ' ' + (C - Math.max(0, len - gap)) + '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" stroke-linecap="butt"><title>' + STATUS_LABEL[k] + ': ' + groups[k].n + '</title></circle>';
      offset += len;
    });
    svg += '</svg>';
    const paidPct = total ? Math.round((groups.paid.n / total) * 100) : 0;
    const legend = ['paid', 'partial', 'unpaid', 'overdue'].map((k) =>
      '<div class="row"><i style="background:' + STATUS_COLORS[k] + '"></i><span class="lbl">' + STATUS_LABEL[k] + '</span><span class="val">' + groups[k].n + '</span><span class="amt">' + fmtMoney(groups[k].amt, { compact: true }) + '</span></div>').join('');
    return '<div class="donut-layout"><div class="donut-box">' + svg + '<div class="donut-center"><div class="big">' + total + '</div><div class="small">invoices</div><div class="small" style="color:#059669;font-weight:600">' + paidPct + '% paid</div></div></div><div class="donut-legend">' + legend + '</div></div>';
  }

  /* ---------------- Views ---------------- */
  function viewDashboard() {
    const t = totals();
    const recent = [...state.invoices].sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number)).slice(0, 6);
    const debtors = state.customers.map((c) => ({ c, s: customerStats(c) })).filter((x) => x.s.debt > 0.005).sort((a, b) => b.s.debt - a.s.debt).slice(0, 5);
    const paidCount = state.invoices.filter((i) => invoiceStatus(i) === 'paid').length;

    return '' +
      '<div class="kpi-grid">' +
        kpi('emerald', 'Total Collected', ICONS.wallet, fmtMoney(t.collected), state.payments.length + ' payments received', '<div class="kpi-bar"><span style="width:' + Math.min(100, t.rate) + '%;background:#10b981"></span></div>') +
        kpi('indigo', 'Total Invoiced', ICONS.invoices, fmtMoney(t.invoiced), t.invoiceCount + ' invoices issued · ' + paidCount + ' fully paid') +
        kpi('amber', 'Outstanding Debt', ICONS.clock, fmtMoney(t.outstanding), t.openCount + ' open invoices · ' + t.debtors + ' debtors') +
        kpi('rose', 'Overdue Balance', ICONS.alert, fmtMoney(t.overdue), t.overdueCount + ' overdue · collection rate <b style="color:#0f172a">' + t.rate.toFixed(1) + '%</b>') +
      '</div>' +
      '<div class="quick-actions"><span class="qa-label">Quick actions</span>' +
        '<button class="btn btn-primary" data-action="new-invoice">' + ICONS.plus + 'New Invoice</button>' +
        '<button class="btn btn-secondary" data-action="record-payment">' + ICONS.wallet + 'Record Payment</button>' +
        '<button class="btn btn-secondary" data-action="new-customer">' + ICONS.user + 'New Customer</button>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><div class="card-head"><div><h3>Revenue vs. Billed</h3><p>Last 6 months</p></div><div class="legend"><span><i style="background:#a5b4fc"></i>Billed</span><span><i style="background:#4f46e5"></i>Collected</span></div></div><div class="card-body">' + monthlyChart() + '</div></div>' +
        '<div class="card"><div class="card-head"><div><h3>Invoice Status</h3><p>Breakdown by current status</p></div></div><div class="card-body">' + donutChart() + '</div></div>' +
      '</div>' +
      '<div class="grid-main-side">' +
        '<div class="card"><div class="card-head"><div><h3>Recent Invoices</h3><p>Latest issued invoices</p></div><button class="link-btn" data-nav="invoices">View all →</button></div>' +
          '<div class="table-wrap"><table class="tbl"><thead><tr><th>Invoice</th><th>Customer</th><th class="r">Total</th><th class="r">Balance</th><th>Status</th></tr></thead><tbody>' +
          (recent.map((i) => invoiceRow(i, { hideDue: true })).join('') || '<tr><td colspan="6" class="empty">No invoices yet</td></tr>') +
          '</tbody></table></div></div>' +
        '<div class="card"><div class="card-head"><div><h3>Top Debtors</h3><p>Customers with the highest balance</p></div><button class="link-btn" data-nav="debt">Debt tracker →</button></div>' +
          '<div>' + (debtors.map((x, i) => debtorRow(x, i)).join('') || '<div class="empty"><div class="t">All clear 🎉</div>No outstanding debt.</div>') + '</div></div>' +
      '</div>';
  }
  function kpi(tone, label, icon, value, foot, extra) {
    return '<div class="kpi tone-' + tone + '"><div class="kpi-top"><span class="kpi-label">' + label + '</span><span class="kpi-icon">' + icon + '</span></div><div class="kpi-value">' + value + '</div>' + (extra || '') + '<div class="kpi-foot">' + foot + '</div></div>';
  }
  function debtorRow(x, i) {
    const openInv = x.s.invoices.filter((iv) => invoiceBalance(iv) > 0.005).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    return '<div class="debtor"><span class="rank">' + (i + 1) + '</span>' + avatar(x.c.name) +
      '<div class="info"><div class="name">' + esc(x.c.name) + '</div><div class="sub">' + esc(x.c.company) + (x.s.overdue > 0 ? ' · <span style="color:#be123c;font-weight:600">' + fmtMoney(x.s.overdue) + ' overdue</span>' : '') + '</div></div>' +
      '<div class="amt"><div class="money">' + fmtMoney(x.s.debt) + '</div>' + (openInv ? '<button class="link-btn" style="font-size:12px" data-action="record-payment" data-invoice="' + openInv.id + '">Record Payment</button>' : '') + '</div></div>';
  }

  function viewCustomers() {
    const q = ui.customerSearch.trim().toLowerCase();
    const list = state.customers.filter((c) => !q || [c.name, c.company, c.email, c.phone, c.city].some((v) => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
    return '<div class="card">' +
      '<div class="toolbar"><div class="search">' + ICONS.search + '<input id="customerSearch" placeholder="Search customers by name, company, email…" value="' + esc(ui.customerSearch) + '"></div><div class="spacer"></div>' +
      '<span class="muted">' + list.length + ' customer' + (list.length === 1 ? '' : 's') + '</span>' +
      '<button class="btn btn-primary" data-action="new-customer">' + ICONS.plus + 'New Customer</button></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>Customer</th><th>Contact</th><th>City</th><th class="c">Invoices</th><th class="r">Total Billed</th><th class="r">Total Paid</th><th class="r">Debt Balance</th><th></th></tr></thead><tbody>' +
      (list.map((c) => { const s = customerStats(c); return '<tr class="clickable" data-action="view-customer" data-id="' + c.id + '"><td>' + personCell(c.id) + '</td>' +
        '<td><div>' + esc(c.email || '—') + '</div><div class="sub">' + esc(c.phone || '') + '</div></td><td>' + esc(c.city || '—') + '</td>' +
        '<td class="c">' + s.count + '</td><td class="r money">' + fmtMoney(s.billed) + '</td><td class="r money" style="color:#047857">' + fmtMoney(s.paid) + '</td>' +
        '<td class="r money" style="color:' + (s.debt > 0 ? (s.overdue > 0 ? '#be123c' : '#b45309') : '#94a3b8') + '">' + fmtMoney(s.debt) + '</td>' +
        '<td class="r"><div class="actions"><button class="btn btn-secondary btn-sm" data-action="edit-customer" data-id="' + c.id + '" title="Edit customer">' + ICONS.edit + '</button></div></td></tr>'; }).join('') ||
        '<tr><td colspan="8"><div class="empty"><div class="t">No customers found</div>Try a different search or add a new customer.</div></td></tr>') +
      '</tbody></table></div></div>';
  }

  function viewInvoices() {
    const counts = { all: state.invoices.length, paid: 0, partial: 0, unpaid: 0, overdue: 0 };
    state.invoices.forEach((i) => counts[invoiceStatus(i)]++);
    const q = ui.invoiceSearch.trim().toLowerCase();
    const list = state.invoices.filter((i) => (ui.invoiceFilter === 'all' || invoiceStatus(i) === ui.invoiceFilter) &&
      (!q || i.number.toLowerCase().includes(q) || custName(i.customerId).toLowerCase().includes(q) || String((customerById(i.customerId) || {}).company || '').toLowerCase().includes(q)))
      .sort((a, b) => b.number.localeCompare(a.number));
    const seg = ['all', 'paid', 'partial', 'unpaid', 'overdue'].map((k) => '<button class="' + (ui.invoiceFilter === k ? 'active' : '') + '" data-action="invoice-filter" data-filter="' + k + '">' + (k === 'all' ? 'All' : STATUS_LABEL[k]) + '<span class="n">' + counts[k] + '</span></button>').join('');
    return '<div class="card">' +
      '<div class="toolbar"><div class="segmented">' + seg + '</div><div class="search">' + ICONS.search + '<input id="invoiceSearch" placeholder="Search invoices…" value="' + esc(ui.invoiceSearch) + '"></div><div class="spacer"></div>' +
      '<button class="btn btn-primary" data-action="new-invoice">' + ICONS.plus + 'New Invoice</button></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Balance</th><th>Status</th><th></th></tr></thead><tbody>' +
      (list.map((inv) => { const bal = invoiceBalance(inv); return '<tr class="clickable" data-action="view-invoice" data-id="' + inv.id + '">' +
        '<td class="nowrap"><button class="id-link" data-action="view-invoice" data-id="' + inv.id + '">' + esc(inv.number) + '</button></td>' +
        '<td>' + personCell(inv.customerId) + '</td><td class="nowrap">' + fmtDate(inv.issueDate) + '</td><td class="nowrap">' + fmtDate(inv.dueDate) + (daysOverdue(inv) ? '<div class="sub" style="color:#be123c">' + daysOverdue(inv) + ' days overdue</div>' : '') + '</td>' +
        '<td class="r money">' + fmtMoney(invoiceTotal(inv)) + '</td><td class="r money" style="color:#047857">' + fmtMoney(invoicePaid(inv)) + '</td><td class="r money">' + fmtMoney(bal) + '</td><td>' + statusBadge(inv) + '</td>' +
        '<td class="r"><div class="actions">' +
        (bal > 0 ? '<button class="btn btn-secondary btn-sm" data-action="record-payment" data-invoice="' + inv.id + '">' + ICONS.wallet + 'Pay</button>' : '<button class="btn btn-secondary btn-sm" data-action="view-invoice" data-id="' + inv.id + '">' + ICONS.eye + 'View</button>') + '</div></td></tr>'; }).join('') ||
        '<tr><td colspan="9"><div class="empty"><div class="t">No invoices match</div>Adjust the filter or create a new invoice.</div></td></tr>') +
      '</tbody></table></div></div>';
  }

  function viewPayments() {
    const q = ui.paymentSearch.trim().toLowerCase();
    const list = [...state.payments].filter((p) => { const inv = invoiceById(p.invoiceId); const rc = state.receipts.find((r) => r.id === p.receiptId); return !q || custName(p.customerId).toLowerCase().includes(q) || (inv && inv.number.toLowerCase().includes(q)) || (rc && rc.number.toLowerCase().includes(q)) || String(p.reference || '').toLowerCase().includes(q) || p.method.toLowerCase().includes(q); })
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.receiptId).localeCompare(String(a.receiptId)));
    const total = round2(state.payments.reduce((s, p) => s + Number(p.amount), 0));
    const thisMonth = todayISO().slice(0, 7);
    const monthTotal = round2(state.payments.filter((p) => p.date.slice(0, 7) === thisMonth).reduce((s, p) => s + Number(p.amount), 0));
    const byMethod = {};
    state.payments.forEach((p) => { byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount); });
    const topMethod = Object.entries(byMethod).sort((a, b) => b[1] - a[1])[0];
    return '<div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">' +
      kpi('emerald', 'Total Collected', ICONS.wallet, fmtMoney(total), state.payments.length + ' payments recorded') +
      kpi('indigo', 'Collected This Month', ICONS.check, fmtMoney(monthTotal), MONTHS[new Date().getMonth()] + ' ' + new Date().getFullYear()) +
      kpi('slate', 'Top Payment Method', ICONS.payments, topMethod ? esc(topMethod[0]) : '—', topMethod ? fmtMoney(topMethod[1]) + ' received via ' + esc(topMethod[0]) : 'No payments yet') +
      '</div>' +
      '<div class="card"><div class="toolbar"><div class="search">' + ICONS.search + '<input id="paymentSearch" placeholder="Search payments, invoices, references…" value="' + esc(ui.paymentSearch) + '"></div><div class="spacer"></div>' +
      '<button class="btn btn-primary" data-action="record-payment">' + ICONS.plus + 'Record Payment</button></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Customer</th><th>Invoice</th><th>Method</th><th>Reference</th><th>Receipt</th><th class="r">Amount</th></tr></thead><tbody>' +
      (list.map((p) => { const inv = invoiceById(p.invoiceId); const rc = state.receipts.find((r) => r.id === p.receiptId); return '<tr>' +
        '<td class="nowrap">' + fmtDate(p.date) + '</td><td>' + personCell(p.customerId) + '</td>' +
        '<td>' + (inv ? '<button class="id-link" data-action="view-invoice" data-id="' + inv.id + '">' + esc(inv.number) + '</button>' : '—') + '</td>' +
        '<td><span class="badge plain unpaid">' + esc(p.method) + '</span></td><td class="muted nowrap">' + esc(p.reference || '—') + '</td>' +
        '<td>' + (rc ? '<button class="id-link" data-action="view-receipt" data-id="' + rc.id + '">' + esc(rc.number) + '</button>' : '—') + '</td>' +
        '<td class="r money" style="color:#047857">+' + fmtMoney(p.amount) + '</td></tr>'; }).join('') ||
        '<tr><td colspan="7"><div class="empty"><div class="t">No payments found</div></div></td></tr>') +
      '</tbody></table></div></div>';
  }

  function viewReceipts() {
    const q = ui.receiptSearch.trim().toLowerCase();
    const list = [...state.receipts].filter((r) => { const inv = invoiceById(r.invoiceId); return !q || r.number.toLowerCase().includes(q) || custName(r.customerId).toLowerCase().includes(q) || (inv && inv.number.toLowerCase().includes(q)); })
      .sort((a, b) => b.number.localeCompare(a.number));
    return '<div class="card"><div class="toolbar"><div class="search">' + ICONS.search + '<input id="receiptSearch" placeholder="Search receipts, customers, invoices…" value="' + esc(ui.receiptSearch) + '"></div><div class="spacer"></div>' +
      '<span class="muted">' + state.receipts.length + ' receipts issued</span>' +
      '<button class="btn btn-primary" data-action="issue-receipt">' + ICONS.plus + 'Issue Receipt</button></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>Receipt</th><th>Customer</th><th>Invoice</th><th>Date</th><th>Method</th><th class="r">Amount</th><th></th></tr></thead><tbody>' +
      (list.map((r) => { const inv = invoiceById(r.invoiceId); return '<tr class="clickable" data-action="view-receipt" data-id="' + r.id + '">' +
        '<td class="nowrap"><button class="id-link" data-action="view-receipt" data-id="' + r.id + '">' + esc(r.number) + '</button></td>' +
        '<td>' + personCell(r.customerId) + '</td>' +
        '<td>' + (inv ? '<button class="id-link" data-action="view-invoice" data-id="' + inv.id + '">' + esc(inv.number) + '</button>' : '—') + '</td>' +
        '<td class="nowrap">' + fmtDate(r.date) + '</td><td><span class="badge plain unpaid">' + esc(r.method) + '</span></td>' +
        '<td class="r money" style="color:#047857">' + fmtMoney(r.amount) + '</td>' +
        '<td class="r"><button class="btn btn-secondary btn-sm" data-action="view-receipt" data-id="' + r.id + '">' + ICONS.print + 'Preview &amp; Print</button></td></tr>'; }).join('') ||
        '<tr><td colspan="7"><div class="empty"><div class="t">No receipts yet</div>Receipts are generated automatically when you record a payment.</div></td></tr>') +
      '</tbody></table></div></div>';
  }

  function agingBuckets() {
    const b = { current: { amt: 0, n: 0 }, d30: { amt: 0, n: 0 }, d60: { amt: 0, n: 0 }, d60p: { amt: 0, n: 0 } };
    state.invoices.forEach((inv) => {
      const bal = invoiceBalance(inv); if (bal <= 0.005) return;
      const d = daysBetween(inv.dueDate, todayISO());
      const k = d <= 0 ? 'current' : d <= 30 ? 'd30' : d <= 60 ? 'd60' : 'd60p';
      b[k].amt += bal; b[k].n++;
    });
    Object.values(b).forEach((x) => (x.amt = round2(x.amt)));
    return b;
  }
  const AGING = [['current', 'Current (not yet due)', '#6366f1'], ['d30', '1–30 days overdue', '#f59e0b'], ['d60', '31–60 days overdue', '#fb7185'], ['d60p', '60+ days overdue', '#e11d48']];

  function viewDebt() {
    const t = totals();
    const ag = agingBuckets();
    const agTotal = AGING.reduce((s, [k]) => s + ag[k].amt, 0) || 1;
    const debtors = state.customers.map((c) => ({ c, s: customerStats(c) })).filter((x) => x.s.debt > 0.005).sort((a, b) => b.s.debt - a.s.debt);
    const open = state.invoices.filter((i) => invoiceBalance(i) > 0.005).sort((a, b) => daysOverdue(b) - daysOverdue(a) || a.dueDate.localeCompare(b.dueDate));
    return '<div class="kpi-grid">' +
      kpi('amber', 'Total Outstanding Debt', ICONS.clock, fmtMoney(t.outstanding), t.openCount + ' open invoices') +
      kpi('rose', 'Overdue Debt', ICONS.alert, fmtMoney(t.overdue), t.overdueCount + ' invoices past due date') +
      kpi('indigo', 'Debtors', ICONS.customers, String(t.debtors), 'of ' + state.customers.length + ' customers owe money') +
      kpi('emerald', 'Collection Rate', ICONS.check, t.rate.toFixed(1) + '%', fmtMoney(t.collected) + ' collected of ' + fmtMoney(t.invoiced), '<div class="kpi-bar"><span style="width:' + Math.min(100, t.rate) + '%;background:#10b981"></span></div>') +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h3>Aging Breakdown</h3><p>Outstanding balances grouped by how long they are overdue</p></div></div><div class="card-body">' +
        '<div class="aging-grid">' + AGING.map(([k, label, color]) => '<div class="aging" style="--c:' + color + '"><div class="l">' + label + '</div><div class="v">' + fmtMoney(ag[k].amt) + '</div><div class="s">' + ag[k].n + ' invoice' + (ag[k].n === 1 ? '' : 's') + ' · ' + Math.round((ag[k].amt / agTotal) * 100) + '%</div></div>').join('') + '</div>' +
        '<div class="aging-bar" style="margin-top:16px">' + AGING.map(([k, label, color]) => ag[k].amt > 0 ? '<span title="' + label + ': ' + fmtMoney(ag[k].amt) + '" style="width:' + ((ag[k].amt / agTotal) * 100) + '%;background:' + color + '"></span>' : '').join('') + '</div>' +
        '<div class="aging-legend">' + AGING.map(([k, label, color]) => '<span><i style="background:' + color + '"></i>' + label + '</span>').join('') + '</div>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><div><h3>Debt by Customer</h3><p>Sorted by highest balance owed</p></div></div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>Customer</th><th class="c">Open Invoices</th><th class="r">Total Billed</th><th class="r">Total Paid</th><th>Paid %</th><th class="r">Overdue</th><th class="r">Balance Owed</th><th></th></tr></thead><tbody>' +
        (debtors.map((x, i) => { const openInvs = x.s.invoices.filter((iv) => invoiceBalance(iv) > 0.005); const oldest = [...openInvs].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]; const pct = x.s.billed ? Math.round((x.s.paid / x.s.billed) * 100) : 0;
          return '<tr class="clickable" data-action="view-customer" data-id="' + x.c.id + '"><td class="muted">' + (i + 1) + '</td><td>' + personCell(x.c.id) + '</td><td class="c">' + openInvs.length + '</td>' +
          '<td class="r money">' + fmtMoney(x.s.billed) + '</td><td class="r money" style="color:#047857">' + fmtMoney(x.s.paid) + '</td>' +
          '<td><div style="display:flex;align-items:center;gap:8px"><div class="progress" style="flex:1"><span style="width:' + pct + '%"></span></div><span class="sub">' + pct + '%</span></div></td>' +
          '<td class="r money" style="color:' + (x.s.overdue > 0 ? '#be123c' : '#94a3b8') + '">' + fmtMoney(x.s.overdue) + '</td>' +
          '<td class="r money" style="font-size:14.5px">' + fmtMoney(x.s.debt) + '</td>' +
          '<td class="r"><button class="btn btn-secondary btn-sm" data-action="record-payment" data-invoice="' + oldest.id + '" title="Record payment">' + ICONS.wallet + 'Pay</button></td></tr>'; }).join('') ||
          '<tr><td colspan="9"><div class="empty"><div class="t">No outstanding debt</div>Every invoice has been settled.</div></td></tr>') +
        '</tbody></table></div></div>' +
      '<div class="card"><div class="card-head"><div><h3>Unpaid &amp; Overdue Invoices</h3><p>Most overdue first</p></div></div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>Invoice</th><th>Customer</th><th>Due Date</th><th>Days Overdue</th><th class="r">Total</th><th class="r">Balance</th><th>Status</th><th></th></tr></thead><tbody>' +
        (open.map((inv) => { const d = daysOverdue(inv); const until = daysBetween(todayISO(), inv.dueDate); return '<tr class="clickable" data-action="view-invoice" data-id="' + inv.id + '">' +
          '<td class="nw"><button class="id-link" data-action="view-invoice" data-id="' + inv.id + '">' + esc(inv.number) + '</button></td><td>' + personCell(inv.customerId) + '</td>' +
          '<td class="nowrap">' + fmtDate(inv.dueDate) + '</td>' +
          '<td>' + (d > 0 ? '<span style="color:#be123c;font-weight:650">' + d + ' day' + (d === 1 ? '' : 's') + '</span>' : '<span class="muted">' + (until === 0 ? 'Due today' : 'Due in ' + until + ' day' + (until === 1 ? '' : 's')) + '</span>') + '</td>' +
          '<td class="r money">' + fmtMoney(invoiceTotal(inv)) + '</td><td class="r money">' + fmtMoney(invoiceBalance(inv)) + '</td><td>' + statusBadge(inv) + '</td>' +
          '<td class="r"><button class="btn btn-secondary btn-sm" data-action="record-payment" data-invoice="' + inv.id + '">' + ICONS.wallet + 'Record Payment</button></td></tr>'; }).join('') ||
          '<tr><td colspan="8"><div class="empty"><div class="t">Nothing outstanding</div></div></td></tr>') +
        '</tbody></table></div></div>';
  }

  /* ---------------- Modals ---------------- */
  let modalStackInfo = null;
  function openModal(html, size) {
    $('#modalRoot').innerHTML = '<div class="overlay" id="modalOverlay"><div class="modal ' + (size || '') + '" role="dialog" aria-modal="true">' + html + '</div></div>';
    const first = $('#modalRoot input:not([readonly]):not([type=hidden]), #modalRoot select');
    if (first && !first.dataset.nofocus) setTimeout(() => first.focus(), 30);
  }
  function closeModal() { $('#modalRoot').innerHTML = ''; modalStackInfo = null; }
  function closeDrawer() { $('#drawerRoot').innerHTML = ''; }
  function modalHead(title, sub) { return '<div class="modal-head"><div><h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><button class="icon-btn x" data-action="close-modal" aria-label="Close">✕</button></div>'; }

  function toast(msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind === 'warn' ? ' warn' : '');
    el.innerHTML = '<span class="dot"></span><span>' + esc(msg) + '</span>';
    $('#toastRoot').appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 320); }, 3200);
  }

  /* ---- Customer form ---- */
  function customerForm(id) {
    const c = id ? customerById(id) : null;
    openModal(modalHead(c ? 'Edit Customer' : 'New Customer', c ? 'Update ' + esc(c.name) + "'s details" : 'Add a customer to start issuing invoices') +
      '<form id="customerForm" data-id="' + (c ? c.id : '') + '" novalidate><div class="modal-body"><div class="form-grid">' +
      field('name', 'Full name', c && c.name, 'text', true, 'e.g. Juma Bakari') +
      field('company', 'Company', c && c.company, 'text', false, 'e.g. Bakari Hardware & Supplies') +
      field('email', 'Email', c && c.email, 'email', false, 'name@example.com') +
      field('phone', 'Phone', c && c.phone, 'tel', false, '+255 …') +
      '<div class="full">' + field('city', 'City / Address', c && c.city, 'text', false, 'e.g. Kariakoo, Dar es Salaam') + '</div>' +
      '<div class="field full"><label for="f_notes">Notes</label><textarea id="f_notes" name="notes" placeholder="Payment preferences, terms…">' + esc((c && c.notes) || '') + '</textarea></div>' +
      '</div></div><div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">' + (c ? 'Save Changes' : 'Create Customer') + '</button></div></form>');
  }
  function field(name, label, value, type, req, ph) {
    return '<div class="field" data-field="' + name + '"><label for="f_' + name + '">' + label + (req ? ' <span class="req">*</span>' : '') + '</label><input id="f_' + name + '" name="' + name + '" type="' + (type || 'text') + '" value="' + esc(value || '') + '" placeholder="' + esc(ph || '') + '"><span class="err">Required</span></div>';
  }
  function submitCustomer(form) {
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    const nf = form.querySelector('[data-field=name]');
    if (!name) { nf.classList.add('invalid'); form.querySelector('#f_name').focus(); return; }
    const data = { name, company: fd.get('company').trim(), email: fd.get('email').trim(), phone: fd.get('phone').trim(), city: fd.get('city').trim(), notes: fd.get('notes').trim() };
    const id = form.dataset.id;
    if (id) { Object.assign(customerById(id), data); toast('Customer updated'); }
    else { const c = Object.assign({ id: uid('cus'), createdAt: todayISO() }, data); state.customers.push(c); toast('Customer ' + name + ' created'); }
    save(); closeModal(); render();
    if (id && $('#drawerRoot').innerHTML) openCustomerDrawer(id);
  }

  /* ---- Customer drawer ---- */
  function openCustomerDrawer(id) {
    const c = customerById(id); if (!c) return;
    const s = customerStats(c);
    const invs = [...s.invoices].sort((a, b) => b.issueDate.localeCompare(a.issueDate));
    const pays = state.payments.filter((p) => p.customerId === id).sort((a, b) => b.date.localeCompare(a.date));
    const oldestOpen = invs.filter((i) => invoiceBalance(i) > 0.005).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    $('#drawerRoot').innerHTML = '<div class="drawer-overlay" data-action="close-drawer"></div><aside class="drawer" role="dialog" aria-label="Customer details">' +
      '<div class="drawer-head">' + avatar(c.name, true) + '<div style="flex:1;min-width:0"><h2 style="font-size:19px">' + esc(c.name) + '</h2><div class="muted">' + esc(c.company || '') + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn btn-secondary btn-sm" data-action="edit-customer" data-id="' + c.id + '">' + ICONS.edit + 'Edit</button>' +
      '<button class="btn btn-secondary btn-sm" data-action="new-invoice" data-customer="' + c.id + '">' + ICONS.plus + 'New Invoice</button>' +
      (oldestOpen ? '<button class="btn btn-primary btn-sm" data-action="record-payment" data-invoice="' + oldestOpen.id + '">' + ICONS.wallet + 'Record Payment</button>' : '') + '</div></div>' +
      '<button class="icon-btn" data-action="close-drawer" aria-label="Close">✕</button></div>' +
      '<div class="drawer-body">' +
      '<div class="stat-row"><div class="mini-stat"><div class="l">Invoices</div><div class="v">' + s.count + '</div></div><div class="mini-stat"><div class="l">Total billed</div><div class="v">' + fmtMoney(s.billed, { compact: true }) + '</div></div>' +
      '<div class="mini-stat"><div class="l">Total paid</div><div class="v" style="color:#047857">' + fmtMoney(s.paid, { compact: true }) + '</div></div><div class="mini-stat"><div class="l">Debt</div><div class="v" style="color:' + (s.debt > 0 ? '#be123c' : '#047857') + '">' + fmtMoney(s.debt, { compact: true }) + '</div></div></div>' +
      '<div><div class="section-title">Contact</div><div class="info-list"><div><div class="k">Email</div>' + esc(c.email || '—') + '</div><div><div class="k">Phone</div>' + esc(c.phone || '—') + '</div><div><div class="k">City / Address</div>' + esc(c.city || '—') + '</div><div><div class="k">Notes</div>' + esc(c.notes || '—') + '</div></div></div>' +
      '<div><div class="section-title">Invoices</div><div class="list-card table-wrap"><table class="tbl"><thead><tr><th>Invoice</th><th>Due</th><th class="r">Total</th><th class="r">Balance</th><th>Status</th></tr></thead><tbody>' +
      (invs.map((i) => '<tr class="clickable" data-action="view-invoice" data-id="' + i.id + '"><td><button class="id-link" data-action="view-invoice" data-id="' + i.id + '">' + esc(i.number) + '</button></td><td class="nowrap">' + fmtDateShort(i.dueDate) + '</td><td class="r money">' + fmtMoney(i ? invoiceTotal(i) : 0) + '</td><td class="r money">' + fmtMoney(invoiceBalance(i)) + '</td><td>' + statusBadge(i) + '</td></tr>').join('') || '<tr><td colspan="5" class="empty">No invoices yet</td></tr>') +
      '</tbody></table></div></div>' +
      '<div><div class="section-title">Payment history</div><div class="list-card table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Receipt</th><th>Method</th><th class="r">Amount</th></tr></thead><tbody>' +
      (pays.map((p) => { const r = state.receipts.find((x) => x.id === p.receiptId); return '<tr><td class="nowrap">' + fmtDate(p.date) + '</td><td>' + (r ? '<button class="id-link" data-action="view-receipt" data-id="' + r.id + '">' + esc(r.number) + '</button>' : '—') + '</td><td>' + esc(p.method) + '</td><td class="r money" style="color:#047857">+' + fmtMoney(p.amount) + '</td></tr>'; }).join('') || '<tr><td colspan="4" class="empty">No payments yet</td></tr>') +
      '</tbody></table></div></div>' +
      '</div></aside>';
  }

  /* ---- Invoice form ---- */
  function invoiceForm(customerId) {
    if (!state.customers.length) { toast('Create a customer first', 'warn'); customerForm(); return; }
    const t = todayISO();
    const opts = [...state.customers].sort((a, b) => a.name.localeCompare(b.name)).map((c) => '<option value="' + c.id + '"' + (c.id === customerId ? ' selected' : '') + '>' + esc(c.name) + (c.company ? ' — ' + esc(c.company) : '') + '</option>').join('');
    openModal(modalHead('New Invoice', 'Issue an invoice to a customer') +
      '<form id="invoiceForm" novalidate><div class="modal-body" style="display:flex;flex-direction:column;gap:16px"><div class="form-grid">' +
      '<div class="field" data-field="customerId"><label for="f_customer">Customer <span class="req">*</span></label><select id="f_customer" name="customerId"><option value="">Select a customer…</option>' + opts + '</select><span class="err">Please select a customer</span></div>' +
      '<div class="field"><label for="f_number">Invoice number</label><input id="f_number" value="' + nextInvoiceNumber() + '" readonly data-nofocus="1"></div>' +
      '<div class="field" data-field="issueDate"><label for="f_issue">Issue date</label><input id="f_issue" name="issueDate" type="date" value="' + t + '"><span class="err">Required</span></div>' +
      '<div class="field" data-field="dueDate"><label for="f_due">Due date</label><input id="f_due" name="dueDate" type="date" value="' + addDays(t, 14) + '"><span class="err">Must be on or after the issue date</span></div>' +
      '</div>' +
      '<div><div class="section-title">Line items</div><div class="items"><div class="items-head"><span>Description</span><span>Qty</span><span>Unit price (' + esc(currencySymbol()) + ')</span><span style="text-align:right">Amount</span><span></span></div><div id="itemsBody">' + itemRow() + '</div>' +
      '<div class="items-foot"><button type="button" class="btn btn-secondary btn-sm" data-action="add-item">' + ICONS.plus + 'Add line</button></div></div>' +
      '<div class="field" data-field="items" style="margin-top:6px"><span class="err">Add at least one line item with a description, quantity and price</span></div></div>' +
      '<div class="form-grid"><div class="field"><label for="f_tax">Tax (%)</label><input id="f_tax" name="taxRate" type="number" min="0" max="100" step="0.01" value="0"></div><div></div>' +
      '<div class="field full"><label for="f_invnotes">Notes</label><textarea id="f_invnotes" name="notes" placeholder="Payment instructions, thank-you note…"></textarea></div></div>' +
      '<div class="totals" id="invoiceTotals"></div>' +
      '</div><div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Issue Invoice</button></div></form>', 'lg');
    updateInvoiceTotals();
  }
  function itemRow(it) {
    it = it || { description: '', qty: 1, unitPrice: '' };
    return '<div class="item-row"><input class="desc" data-k="description" placeholder="Description of goods or service" value="' + esc(it.description) + '">' +
      '<input data-k="qty" type="number" min="0" step="any" value="' + esc(it.qty) + '">' +
      '<input data-k="unitPrice" type="number" min="0" step="any" placeholder="0.00" value="' + esc(it.unitPrice === '' ? '' : toDisplay(it.unitPrice)) + '">' +
      '<div class="amt">—</div><button type="button" class="rm" data-action="remove-item" aria-label="Remove line">' + ICONS.trash + '</button></div>';
  }
  function readItems(form) {
    return $$('.item-row', form).map((row) => ({
      description: row.querySelector('[data-k=description]').value.trim(),
      qty: Number(row.querySelector('[data-k=qty]').value),
      unitPrice: fromDisplay(row.querySelector('[data-k=unitPrice]').value),
      rawPrice: row.querySelector('[data-k=unitPrice]').value,
    }));
  }
  function updateInvoiceTotals() {
    const form = $('#invoiceForm'); if (!form) return;
    const items = readItems(form);
    let sub = 0;
    $$('.item-row', form).forEach((row, i) => { const a = round2((items[i].qty || 0) * (items[i].unitPrice || 0)); sub += a; row.querySelector('.amt').textContent = fmtMoney(a); });
    const taxRate = Number(form.querySelector('[name=taxRate]').value) || 0;
    const tax = round2(sub * taxRate / 100);
    $('#invoiceTotals').innerHTML = '<div class="row"><span class="muted">Subtotal</span><span>' + fmtMoney(sub) + '</span></div><div class="row"><span class="muted">Tax (' + taxRate + '%)</span><span>' + fmtMoney(tax) + '</span></div><div class="row grand"><span>Total</span><span>' + fmtMoney(sub + tax) + '</span></div>';
  }
  function submitInvoice(form) {
    const fd = new FormData(form);
    let ok = true;
    const mark = (f, bad) => { form.querySelector('[data-field=' + f + ']').classList.toggle('invalid', bad); if (bad) ok = false; };
    mark('customerId', !fd.get('customerId'));
    mark('issueDate', !fd.get('issueDate'));
    mark('dueDate', !fd.get('dueDate') || fd.get('dueDate') < fd.get('issueDate'));
    const items = readItems(form).filter((it) => it.description || it.rawPrice !== '');
    const valid = items.length && items.every((it) => it.description && it.qty > 0 && it.unitPrice >= 0 && it.rawPrice !== '');
    mark('items', !valid);
    if (!ok) return;
    const inv = {
      id: uid('inv'), number: nextInvoiceNumber(), customerId: fd.get('customerId'), issueDate: fd.get('issueDate'), dueDate: fd.get('dueDate'),
      taxRate: Number(fd.get('taxRate')) || 0, notes: String(fd.get('notes') || '').trim(), createdAt: todayISO(),
      items: items.map((it) => ({ description: it.description, qty: it.qty, unitPrice: it.unitPrice })),
    };
    state.invoices.push(inv); save(); closeModal(); render();
    toast('Invoice ' + inv.number + ' issued to ' + custName(inv.customerId));
    viewInvoice(inv.id);
  }

  /* ---- Invoice document ---- */
  function docHeader(title, number) {
    return '<div class="doc-top"><div class="doc-brand"><div class="brand-mark">' + ICONS.layers + '</div><div><div class="n">' + BUSINESS.name + '</div><div class="s">' + BUSINESS.tagline + '<br>' + BUSINESS.address + ' · ' + BUSINESS.email + '</div></div></div>' +
      '<div class="doc-title"><div class="t">' + title + '</div><div class="no">' + esc(number) + '</div></div></div>';
  }
  function invoiceDoc(inv) {
    const c = customerById(inv.customerId) || {};
    const st = invoiceStatus(inv), paid = invoicePaid(inv), bal = invoiceBalance(inv);
    const pays = state.payments.filter((p) => p.invoiceId === inv.id).sort((a, b) => a.date.localeCompare(b.date));
    return '<div class="doc" id="invoiceDoc">' + docHeader('INVOICE', inv.number) + '<div class="stamp-slot"><div class="stamp ' + st + '">' + STATUS_LABEL[st].toUpperCase() + '</div></div>' +
      '<div class="doc-meta"><div class="to"><div class="k">Billed to</div><div class="n">' + esc(c.name || 'Unknown') + '</div>' +
      (c.company ? '<div class="l">' + esc(c.company) + '</div>' : '') + (c.city ? '<div class="l">' + esc(c.city) + '</div>' : '') + (c.email ? '<div class="l">' + esc(c.email) + '</div>' : '') + (c.phone ? '<div class="l">' + esc(c.phone) + '</div>' : '') + '</div>' +
      '<div class="doc-dates"><span class="k">Issue date</span><span class="v">' + fmtDate(inv.issueDate) + '</span><span class="k">Due date</span><span class="v">' + fmtDate(inv.dueDate) + '</span><span class="k">Status</span><span class="v">' + STATUS_LABEL[st] + (daysOverdue(inv) ? ' · ' + daysOverdue(inv) + 'd' : '') + '</span></div></div>' +
      '<table><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr></thead><tbody>' +
      inv.items.map((it) => '<tr><td>' + esc(it.description) + '</td><td class="r">' + Number(it.qty) + '</td><td class="r">' + fmtMoney(it.unitPrice) + '</td><td class="r">' + fmtMoney(it.qty * it.unitPrice) + '</td></tr>').join('') +
      '</tbody></table>' +
      '<div class="doc-totals"><div class="row"><span>Subtotal</span><span>' + fmtMoney(invoiceSubtotal(inv)) + '</span></div>' +
      (Number(inv.taxRate) ? '<div class="row"><span>Tax (' + Number(inv.taxRate) + '%)</span><span>' + fmtMoney(invoiceTax(inv)) + '</span></div>' : '') +
      '<div class="row grand"><span>Total</span><span>' + fmtMoney(invoiceTotal(inv)) + '</span></div>' +
      '<div class="row"><span>Amount paid</span><span style="color:#047857">' + fmtMoney(paid) + '</span></div>' +
      '<div class="row bal' + (bal <= 0.005 ? ' zero' : '') + '"><span>Balance due</span><span>' + fmtMoney(bal) + '</span></div></div>' +
      (pays.length ? '<div class="doc-notes"><div class="k">Payments received</div>' + pays.map((p) => { const r = state.receipts.find((x) => x.id === p.receiptId); return fmtDate(p.date) + ' · ' + esc(p.method) + (p.reference ? ' · ' + esc(p.reference) : '') + (r ? ' · ' + esc(r.number) : '') + ' — <b>' + fmtMoney(p.amount) + '</b>'; }).join('<br>') + '</div>' : '') +
      (inv.notes ? '<div class="doc-notes"><div class="k">Notes</div>' + esc(inv.notes) + '</div>' : '') +
      '<div class="doc-footer">Thank you for your business · ' + BUSINESS.name + ' · ' + BUSINESS.phone + '</div></div>';
  }
  function viewInvoice(id) {
    const inv = invoiceById(id); if (!inv) return;
    const bal = invoiceBalance(inv);
    openModal(modalHead('Invoice ' + esc(inv.number), esc(custName(inv.customerId)) + ' · ' + STATUS_LABEL[invoiceStatus(inv)]) +
      '<div class="modal-body" style="background:#f6f7fb">' + invoiceDoc(inv) + '</div>' +
      '<div class="modal-foot"><button class="btn btn-secondary left" data-action="close-modal">Close</button>' +
      '<button class="btn btn-secondary" data-action="print-doc" data-kind="invoice" data-id="' + inv.id + '">' + ICONS.print + 'Print / Save PDF</button>' +
      (bal > 0 ? '<button class="btn btn-primary" data-action="record-payment" data-invoice="' + inv.id + '">' + ICONS.wallet + 'Record Payment</button>' : '') + '</div>', 'lg');
  }

  /* ---- Payment form ---- */
  function paymentForm(invoiceId, opts = {}) {
    const open = state.invoices.filter((i) => invoiceBalance(i) > 0.005 || i.id === invoiceId).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    if (!open.length) { toast('There are no unpaid invoices to record a payment against', 'warn'); return; }
    const sel = invoiceId && invoiceById(invoiceId) ? invoiceId : '';
    const options = open.map((i) => '<option value="' + i.id + '"' + (i.id === sel ? ' selected' : '') + '>' + esc(i.number) + ' · ' + esc(custName(i.customerId)) + ' · balance ' + fmtMoney(invoiceBalance(i)) + '</option>').join('');
    const title = opts.receipt ? 'Issue Receipt' : 'Record Payment';
    const sub = opts.receipt ? 'Record the payment and generate an official receipt' : 'Full or partial payment — a receipt is generated automatically';
    openModal(modalHead(title, sub) +
      '<form id="paymentForm" novalidate><div class="modal-body"><div class="form-grid">' +
      '<div class="field full" data-field="invoiceId"><label for="f_invoice">Invoice <span class="req">*</span></label><select id="f_invoice" name="invoiceId"><option value="">Select an unpaid invoice…</option>' + options + '</select><span class="err">Please select an invoice</span></div>' +
      '<div class="full" id="paySummary"></div>' +
      '<div class="field" data-field="amount"><label for="f_amount">Amount (' + esc(currencySymbol()) + ') <span class="req">*</span></label><div class="input-prefix"><span class="pfx">' + esc(currencySymbol()) + '</span><input id="f_amount" name="amount" type="number" min="0" step="any" placeholder="0.00"></div><span class="err" id="amountErr">Enter an amount greater than zero</span></div>' +
      '<div class="field" data-field="date"><label for="f_date">Payment date</label><input id="f_date" name="date" type="date" value="' + todayISO() + '"><span class="err">Required</span></div>' +
      '<div class="field"><label for="f_method">Payment method</label><select id="f_method" name="method">' + METHODS.map((m) => '<option>' + m + '</option>').join('') + '</select></div>' +
      '<div class="field"><label for="f_ref">Reference code</label><input id="f_ref" name="reference" placeholder="e.g. QGH7K2LM9P"></div>' +
      '<div class="field full"><label for="f_paynotes">Notes</label><textarea id="f_paynotes" name="notes" placeholder="Optional"></textarea></div>' +
      '<div class="full muted" style="font-size:12.5px">Receipt number to be issued: <b style="color:#0f172a">' + nextReceiptNumber() + '</b></div>' +
      '</div></div><div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>' +
      '<button type="button" class="btn btn-secondary" data-action="pay-full" id="payFullBtn" disabled>Pay full balance</button>' +
      '<button type="submit" class="btn btn-success">' + (opts.receipt ? 'Issue Receipt' : 'Record Payment') + '</button></div></form>');
    updatePaySummary();
  }
  function updatePaySummary() {
    const form = $('#paymentForm'); if (!form) return;
    const id = form.querySelector('[name=invoiceId]').value;
    const inv = invoiceById(id);
    const box = $('#paySummary'), btn = $('#payFullBtn');
    if (!inv) { box.innerHTML = ''; btn.disabled = true; return; }
    btn.disabled = false;
    const c = customerById(inv.customerId) || {};
    box.innerHTML = '<div class="stat-row" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="mini-stat"><div class="l">Invoice total</div><div class="v">' + fmtMoney(invoiceTotal(inv)) + '</div></div>' +
      '<div class="mini-stat"><div class="l">Already paid</div><div class="v" style="color:#047857">' + fmtMoney(invoicePaid(inv)) + '</div></div>' +
      '<div class="mini-stat"><div class="l">Balance due</div><div class="v" style="color:#b45309">' + fmtMoney(invoiceBalance(inv)) + '</div></div></div>' +
      '<div class="sub" style="margin-top:6px">' + esc(c.name || '') + ' · due ' + fmtDate(inv.dueDate) + ' · ' + statusBadge(inv) + '</div>';
    const amt = form.querySelector('[name=amount]');
    if (!amt.value) amt.value = toDisplay(invoiceBalance(inv));
  }
  function submitPayment(form) {
    const fd = new FormData(form);
    let ok = true;
    const mark = (f, bad) => { form.querySelector('[data-field=' + f + ']').classList.toggle('invalid', bad); if (bad) ok = false; };
    const inv = invoiceById(fd.get('invoiceId'));
    mark('invoiceId', !inv);
    const amount = fromDisplay(fd.get('amount'));
    const bal = inv ? invoiceBalance(inv) : 0;
    const amtErr = $('#amountErr');
    if (!(amount > 0)) { amtErr.textContent = 'Enter an amount greater than zero'; mark('amount', true); }
    else if (inv && amount > bal + 0.005) { amtErr.textContent = 'Amount exceeds the balance due of ' + fmtMoney(bal); mark('amount', true); }
    else mark('amount', false);
    mark('date', !fd.get('date'));
    if (!ok) return;
    const pid = uid('pay'), rid = uid('rcp');
    const receipt = { id: rid, number: nextReceiptNumber(), paymentId: pid, invoiceId: inv.id, customerId: inv.customerId, date: fd.get('date'), amount, method: fd.get('method') };
    state.payments.push({ id: pid, invoiceId: inv.id, customerId: inv.customerId, date: fd.get('date'), amount, method: fd.get('method'), reference: String(fd.get('reference') || '').trim(), notes: String(fd.get('notes') || '').trim(), receiptId: rid });
    state.receipts.push(receipt);
    save(); closeModal(); render();
    const drawerCust = $('#drawerRoot [data-action=edit-customer]');
    if (drawerCust) openCustomerDrawer(drawerCust.dataset.id);
    toast('Payment of ' + fmtMoney(amount) + ' recorded · receipt ' + receipt.number + ' issued');
    viewReceipt(rid);
  }

  /* ---- Receipt document ---- */
  function receiptDoc(r) {
    const inv = invoiceById(r.invoiceId);
    const c = customerById(r.customerId) || {};
    const p = state.payments.find((x) => x.id === r.paymentId) || {};
    // Remaining balance on the invoice as of this receipt (payments up to and including this one)
    let remaining = inv ? invoiceTotal(inv) : 0;
    if (inv) {
      const ordered = state.payments.filter((x) => x.invoiceId === inv.id).sort((a, b) => a.date.localeCompare(b.date));
      let cum = 0;
      for (const x of ordered) { cum += Number(x.amount); if (x.id === r.paymentId) break; }
      remaining = round2(Math.max(0, invoiceTotal(inv) - cum));
    }
    const settled = remaining <= 0.005;
    return '<div class="doc" id="receiptDoc">' + docHeader('RECEIPT', r.number) +
      '<div class="stamp-slot" style="margin-top:10px"><div class="stamp ' + (settled ? 'paid' : 'partial') + '">' + (settled ? 'PAID' : 'PARTIAL') + '</div></div><div style="clear:both"></div>' +
      '<div class="receipt-amount"><div><div class="l">Amount received</div><div class="v">' + fmtMoney(r.amount) + '</div></div><div style="text-align:right"><div class="l">Payment method</div><div style="font-weight:700;font-size:16px">' + esc(r.method) + '</div></div></div>' +
      '<div class="receipt-grid">' +
      '<div><div class="k">Received from</div><div class="v">' + esc(c.name || 'Unknown') + (c.company ? '<div class="sub" style="font-weight:500">' + esc(c.company) + '</div>' : '') + '</div></div>' +
      '<div><div class="k">Receipt date</div><div class="v">' + fmtDate(r.date) + '</div></div>' +
      '<div><div class="k">For invoice</div><div class="v">' + (inv ? esc(inv.number) : '—') + (inv ? '<div class="sub" style="font-weight:500">Invoice total ' + fmtMoney(invoiceTotal(inv)) + '</div>' : '') + '</div></div>' +
      '<div><div class="k">Reference</div><div class="v">' + esc(p.reference || '—') + '</div></div>' +
      '<div><div class="k">Remaining balance on invoice</div><div class="v" style="color:' + (settled ? '#047857' : '#b45309') + '">' + fmtMoney(remaining) + (settled ? ' · Settled in full' : '') + '</div></div>' +
      '<div><div class="k">Customer debt balance (current)</div><div class="v">' + (customerById(r.customerId) ? fmtMoney(customerStats(customerById(r.customerId)).debt) : '—') + '</div></div>' +
      '</div>' +
      (p.notes ? '<div class="doc-notes"><div class="k">Notes</div>' + esc(p.notes) + '</div>' : '') +
      '<div class="sign-row"><div class="sign">Received by (Stack)</div><div class="sign">Customer signature</div></div>' +
      '<div class="doc-footer">This receipt confirms payment received · ' + BUSINESS.name + ' · ' + BUSINESS.email + '</div></div>';
  }
  function viewReceipt(id) {
    const r = state.receipts.find((x) => x.id === id); if (!r) return;
    openModal(modalHead('Receipt ' + esc(r.number), esc(custName(r.customerId)) + ' · ' + fmtMoney(r.amount) + ' via ' + esc(r.method)) +
      '<div class="modal-body" style="background:#f6f7fb">' + receiptDoc(r) + '</div>' +
      '<div class="modal-foot"><button class="btn btn-secondary left" data-action="close-modal">Close</button>' +
      (invoiceById(r.invoiceId) ? '<button class="btn btn-secondary" data-action="view-invoice" data-id="' + r.invoiceId + '">' + ICONS.invoices + 'View Invoice</button>' : '') +
      '<button class="btn btn-primary" data-action="print-doc" data-kind="receipt" data-id="' + r.id + '">' + ICONS.print + 'Print / Save PDF</button></div>', 'lg');
  }

  function printDoc(kind, id) {
    let html = '';
    if (kind === 'invoice') { const inv = invoiceById(id); if (inv) html = invoiceDoc(inv); }
    else { const r = state.receipts.find((x) => x.id === id); if (r) html = receiptDoc(r); }
    $('#printRoot').innerHTML = html;
    window.print();
  }

  /* ---- Confirm ---- */
  let confirmCb = null;
  function confirmDialog(title, msg, okLabel, cb) {
    confirmCb = cb;
    openModal(modalHead(title) + '<div class="modal-body"><p style="color:#475569">' + msg + '</p></div><div class="modal-foot"><button class="btn btn-secondary" data-action="close-modal">Cancel</button><button class="btn btn-danger" data-action="confirm-ok">' + okLabel + '</button></div>', 'sm');
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'stack-backup-' + todayISO() + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('Backup exported');
  }

  /* ---------------- Events ---------------- */
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { navigate(nav.dataset.nav); return; }
    const el = e.target.closest('[data-action]');
    if (!el) {
      if (e.target.id === 'modalOverlay') closeModal();
      return;
    }
    const a = el.dataset.action, id = el.dataset.id;
    // avoid row click firing twice when a nested button is clicked
    if (el.tagName === 'TR') { const inner = e.target.closest('button'); if (inner && inner !== el) return; }
    switch (a) {
      case 'toggle-sidebar': document.body.classList.toggle('sidebar-open'); break;
      case 'close-modal': closeModal(); break;
      case 'close-drawer': closeDrawer(); break;
      case 'new-customer': customerForm(); break;
      case 'edit-customer': customerForm(id); break;
      case 'view-customer': openCustomerDrawer(id); break;
      case 'new-invoice': closeModal(); invoiceForm(el.dataset.customer); break;
      case 'add-item': $('#itemsBody').insertAdjacentHTML('beforeend', itemRow()); updateInvoiceTotals(); break;
      case 'remove-item': { const rows = $$('.item-row'); if (rows.length > 1) el.closest('.item-row').remove(); else { $$('.item-row input').forEach((i) => (i.value = i.dataset.k === 'qty' ? 1 : '')); } updateInvoiceTotals(); break; }
      case 'view-invoice': viewInvoice(id); break;
      case 'invoice-filter': ui.invoiceFilter = el.dataset.filter; render(); break;
      case 'record-payment': closeModal(); paymentForm(el.dataset.invoice); break;
      case 'issue-receipt': closeModal(); paymentForm(null, { receipt: true }); break;
      case 'pay-full': { const f = $('#paymentForm'); const inv = invoiceById(f.querySelector('[name=invoiceId]').value); if (inv) f.querySelector('[name=amount]').value = toDisplay(invoiceBalance(inv)); break; }
      case 'view-receipt': viewReceipt(id); break;
      case 'print-doc': printDoc(el.dataset.kind, id); break;
      case 'export-json': exportJSON(); break;
      case 'reset-demo': confirmDialog('Reset demo data?', 'This replaces all customers, invoices, payments and receipts with the original Swahili demo records. Export a JSON backup first if you want to keep your changes.', 'Reset Demo Data', () => { const cur = state.settings.currency; state = demoData(); state.settings.currency = cur; save(); closeModal(); closeDrawer(); render(); toast('Demo data restored'); }); break;
      case 'confirm-ok': { const cb = confirmCb; confirmCb = null; if (cb) cb(); break; }
    }
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'customerForm') submitCustomer(e.target);
    else if (e.target.id === 'invoiceForm') submitInvoice(e.target);
    else if (e.target.id === 'paymentForm') submitPayment(e.target);
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'customerSearch') { ui.customerSearch = t.value; rerenderKeepFocus('customerSearch'); }
    else if (t.id === 'invoiceSearch') { ui.invoiceSearch = t.value; rerenderKeepFocus('invoiceSearch'); }
    else if (t.id === 'paymentSearch') { ui.paymentSearch = t.value; rerenderKeepFocus('paymentSearch'); }
    else if (t.id === 'receiptSearch') { ui.receiptSearch = t.value; rerenderKeepFocus('receiptSearch'); }
    else if (t.closest && t.closest('#invoiceForm')) { updateInvoiceTotals(); t.closest('.field') && t.closest('.field').classList.remove('invalid'); }
    if (t.closest && t.closest('.field.invalid')) t.closest('.field').classList.remove('invalid');
  });
  function rerenderKeepFocus(id) {
    render();
    const el = document.getElementById(id);
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'currencySelect') { state.settings.currency = t.value; save(); render(); toast('Currency set to ' + t.value); }
    else if (t.closest && t.closest('#paymentForm') && t.name === 'invoiceId') { t.form.querySelector('[name=amount]').value = ''; updatePaySummary(); }
    else if (t.closest && t.closest('#invoiceForm')) updateInvoiceTotals();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if ($('#modalRoot').innerHTML) closeModal(); else closeDrawer(); }
  });
  window.addEventListener('hashchange', () => { const v = location.hash.replace('#/', ''); if (v && v !== currentView) navigate(v); });

  /* ---------------- Init ---------------- */
  state = load();
  navigate(location.hash.replace('#/', '') || 'dashboard');

  // Small API for testing / debugging
  window.Stack = { getState: () => state, totals, invoiceStatus, invoiceBalance, STORAGE_KEY };
})();
