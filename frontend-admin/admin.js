/**
 * admin.js — router (hash-based) + shell (sidebar/topbar) + helper UI กลาง
 */
var UI = (function () {
  function toast(msg, type) {
    var wrap = document.getElementById('toastWrap');
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () { el.remove(); }, 3500);
  }
  function money(n) { return '฿' + Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function loading() { return '<div class="loading-center">กำลังโหลด...</div>'; }
  /** วันที่ล้วน 'yyyy-MM-dd' → "ส. 2 ม.ค. 70" (สร้างจากปี/เดือน/วันตรงๆ ไม่ผ่าน UTC กันวันเลื่อน) */
  function fmtDate(ymd) {
    var p = String(ymd || '').split('-').map(Number);
    if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return '';
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' });
  }
  /**
   * แท็ก <img> ที่ทนกับลิงก์รูป Google Drive: ลิงก์แบบเก่า (uc?export=view) ถูก Google บล็อกไม่ให้ฝังในหน้าเว็บแล้ว
   * จึงแปลงเป็นลิงก์ lh3 และเตรียม thumbnail ไว้เป็นตัวสำรอง — ต้องเรียก wireImages(root) หลังใส่ลงหน้าเสมอ
   */
  function imgTag(url, attrs) {
    var m = /drive\.google\.com\/uc\?(?:.*&)?id=([\w-]+)/.exec(url || '') || /lh3\.googleusercontent\.com\/d\/([\w-]+)/.exec(url || '');
    return '<img src="' + escapeHtml(m ? 'https://lh3.googleusercontent.com/d/' + m[1] + '=s0' : url) + '"' +
      (m ? ' data-alt-src="https://drive.google.com/thumbnail?id=' + m[1] + '&amp;sz=w1600"' : '') + ' ' + (attrs || '') + '>';
  }
  /** โหลดรูปหลักไม่ได้ → ลองลิงก์สำรอง, ไม่ได้อีก → onFail(img) */
  function wireImages(root, onFail) {
    root.querySelectorAll('img').forEach(function (img) {
      img.addEventListener('error', function () {
        var alt = img.getAttribute('data-alt-src');
        if (alt) { img.removeAttribute('data-alt-src'); img.src = alt; }
        else if (onFail) onFail(img);
      });
    });
  }
  /**
   * เตรียมรูปก่อนอัปโหลด: ย่อให้กว้างไม่เกิน maxW (อัปโหลดเร็วขึ้นมาก) และแปลง SVG เป็น PNG เพราะ Drive แสดง SVG ในหน้าเว็บไม่ได้
   * GIF ส่งไฟล์เดิมเสมอเพื่อให้ยังขยับได้
   */
  function prepareImage(file, maxW) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('อ่านไฟล์ไม่สำเร็จ')); };
      reader.onload = function () {
        if (file.type === 'image/gif') { resolve(reader.result); return; }
        var img = new Image();
        img.onerror = function () { reject(new Error('เปิดไฟล์รูปนี้ไม่ได้ กรุณาใช้ไฟล์ JPG, PNG, GIF หรือ SVG')); };
        img.onload = function () {
          var isSvg = file.type === 'image/svg+xml', isJpg = file.type === 'image/jpeg';
          var w = img.naturalWidth || maxW, h = img.naturalHeight || maxW / 2;
          var scale = isSvg ? maxW / w : Math.min(1, maxW / w);
          if (scale === 1 && (isJpg || file.type === 'image/png') && file.size < 1024 * 1024) { resolve(reader.result); return; }
          var c = document.createElement('canvas');
          c.width = Math.round(w * scale); c.height = Math.round(h * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL(isJpg ? 'image/jpeg' : 'image/png', 0.88));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  /** ป้ายสถานะแบนเนอร์/ประกาศตามที่ลูกค้าเห็นจริง (เปิดอยู่แต่ยังไม่ถึงวัน/หมดอายุแล้ว ต้องไม่ขึ้นว่า "เปิด" เฉยๆ) */
  function scheduleChip(row) {
    var d = new Date(), p = function (n) { return n < 10 ? '0' + n : n; };
    var today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    var from = String(row.start_at || '').slice(0, 10), to = String(row.end_at || '').slice(0, 10);
    var st = !row.is_active ? ['cancelled', 'ปิด'] : (to && to < today) ? ['cancelled', 'หมดอายุ'] : (from && from > today) ? ['pending', 'รอถึงวันแสดง'] : ['active', 'กำลังแสดง'];
    return '<span class="chip ' + st[0] + '">' + st[1] + '</span>' +
      (from || to ? '<div style="font-size:11px;color:var(--text-muted);margin-top:3px">' + (from ? fmtDate(from) : 'ทันที') + ' – ' + (to ? fmtDate(to) : 'ไม่มีกำหนด') + '</div>' : '');
  }
  function fmtDateRange(from, to) { return from === to ? fmtDate(from) : fmtDate(from) + ' – ' + fmtDate(to); }
  function fmtTime(iso) { if (!iso) return '-'; var d = new Date(iso); return isNaN(d) ? '-' : d.toLocaleString('th-TH', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function exportCsv(filename, rows) {
    if (!rows.length) { toast('ไม่มีข้อมูลให้ export', 'error'); return; }
    var headers = Object.keys(rows[0]);
    var csv = [headers.join(',')].concat(rows.map(function (r) {
      return headers.map(function (h) {
        var v = r[h] == null ? '' : String(r[h]).replace(/"/g, '""');
        // เบอร์โทรขึ้นต้นด้วย 0 — บังคับ Excel อ่านเป็นข้อความ ไม่งั้นจะตัดเลข 0 นำหน้าทิ้งตอนเปิดไฟล์
        if (/^0[0-9]{8,9}$/.test(v)) v = '="' + v + '"';
        return '"' + v + '"';
      }).join(',');
    })).join('\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
  }
  function modal(html) {
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = '<div class="modal">' + html + '</div>';
    document.body.appendChild(backdrop);
    backdrop.onclick = function (e) { if (e.target === backdrop) backdrop.remove(); };
    return backdrop;
  }
  function statusLabel(s) {
    return { pending: 'รอดำเนินการ', in_progress: 'กำลังดำเนินการ', completed: 'สำเร็จ', cancelled: 'ยกเลิก' }[s] || s;
  }
  /** เรียงลำดับ rows ตาม key — ตัวเลข (รวมค่าที่เป็น string ตัวเลขล้วน) เทียบเชิงตัวเลข ที่เหลือเทียบแบบ string (locale ไทย) */
  function sortRows(rows, key, dir) {
    var copy = (rows || []).slice();
    copy.sort(function (a, b) {
      var av = a ? a[key] : '', bv = b ? b[key] : '';
      if (av == null) av = ''; if (bv == null) bv = '';
      var na = Number(av), nb = Number(bv);
      var bothNumeric = av !== '' && bv !== '' && !isNaN(na) && !isNaN(nb);
      var cmp = bothNumeric ? (na - nb) : String(av).localeCompare(String(bv), 'th');
      return dir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }
  /**
   * ผูก event คลิกหัวตาราง (th[data-key]) ให้เรียงลำดับได้ — เรียกใหม่ทุกครั้งหลัง render ตาราง (thead เป็น
   * element ใหม่ทุกครั้งที่ render ใหม่ จึงไม่เก็บ state ทิศทางเรียงไว้ที่ DOM ตรงนี้ — ฝั่งที่เรียกใช้เก็บ
   * sortKey/sortDir ไว้เองใน closure แล้วสลับทิศทางก่อนเรียก UI.sortRows แล้ว render() ใหม่)
   * onClick(key) ถูกเรียกด้วย key ของคอลัมน์ที่คลิก
   */
  function wireSortHeaders(theadEl, onClick) {
    if (!theadEl) return;
    theadEl.querySelectorAll('th[data-key]').forEach(function (th) {
      th.classList.add('sortable-th');
      th.onclick = function () { onClick(th.dataset.key); };
    });
  }
  /**
   * ทำให้ตารางเรียงลำดับได้โดยตรงจาก DOM (ไม่ต้องมีสำเนา array ต้นทางแยกไว้ใน closure) — คลิกหัวตารางแล้ว
   * ย้าย <tr> ใน <tbody> ใหม่ตามข้อความในคอลัมน์นั้น (เทียบเป็นตัวเลขถ้าทั้งคู่เป็นตัวเลข/เงิน/% ล้วน ไม่งั้น
   * เทียบแบบข้อความ) ย้าย DOM node เดิม ไม่ได้สร้างใหม่ จึง event listener ที่ผูกไว้ก่อนหน้ายังทำงานปกติ
   * ใช้กับตารางที่ build จาก helper กลาง (เช่น reports.js table()/rankTable_()) ได้ทันทีโดยไม่ต้องแก้ data flow
   */
  function makeTableSortable(tableEl) {
    if (!tableEl) return;
    var thead = tableEl.querySelector('thead'), tbody = tableEl.querySelector('tbody');
    if (!thead || !tbody) return;
    var ths = thead.querySelectorAll('th');
    ths.forEach(function (th, colIdx) {
      th.classList.add('sortable-th');
      th.onclick = function () {
        var dir = th.dataset.dir === 'asc' ? 'desc' : 'asc';
        ths.forEach(function (t) { t.removeAttribute('data-dir'); });
        th.dataset.dir = dir;
        var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
        rows.sort(function (a, b) {
          var ca = a.children[colIdx], cb = b.children[colIdx];
          var av = ca ? ca.textContent.trim() : '', bv = cb ? cb.textContent.trim() : '';
          var numericLike = /^[฿\s0-9,.\-%]+$/;
          var bothNumeric = av !== '' && bv !== '' && numericLike.test(av) && numericLike.test(bv);
          var cmp = bothNumeric
            ? (Number(av.replace(/[^0-9.\-]/g, '')) - Number(bv.replace(/[^0-9.\-]/g, '')))
            : av.localeCompare(bv, 'th');
          return dir === 'asc' ? cmp : -cmp;
        });
        rows.forEach(function (r) { tbody.appendChild(r); });
      };
    });
  }
  /**
   * สร้างส่วนหัวเอกสารมาตรฐานสำหรับพิมพ์ (โลโก้/ชื่อร้าน + หัวข้อรายงาน)
   * ใช้ได้ทั้งหน้าเดิม (opts.logoSrc ชี้ไฟล์ icon.svg ในแอป) และ popup window ใหม่ (opts.noLogo:true
   * เพราะ about:blank ของ popup ไม่มี base URL ให้ resolve รูปสัมพัทธ์ได้)
   */
  function printHeaderHtml(title, opts) {
    opts = opts || {};
    var brandBlock = opts.noLogo
      ? '<div class="print-doc-brand"><b>CK Daily</b><span>by ihc - Central Kitchen</span></div>'
      : '<div class="print-doc-head-row"><img src="' + opts.logoSrc + '" class="print-doc-logo" alt="logo">' +
        '<div class="print-doc-brand"><b>CK Daily</b><span>by ihc - Central Kitchen</span></div></div>';
    return '<div class="print-doc-header">' + brandBlock +
      '<h2 class="print-doc-title">' + escapeHtml(title) + '</h2>' +
      '<hr class="print-doc-rule">' +
    '</div>';
  }
  /**
   * พิมพ์เฉพาะ "ส่วน" (scopeEl) ที่มีปุ่มพิมพ์นั้นๆ ไม่พิมพ์ทั้งหน้า — โคลนเนื้อหาของ scopeEl ไปใส่
   * container แยกท้าย body แล้วซ่อนทุกอย่างอื่นตอนพิมพ์ (ดู @media print ใน admin.css)
   * <canvas> (กราฟ Chart.js) ต้องแปลงเป็นรูปก่อนโคลน เพราะ cloneNode ไม่ก็อปปี้บิตแมพที่วาดไว้
   */
  function printWithHeader(title, scopeEl) {
    var old = document.getElementById('printScopeContainer');
    if (old) old.remove();
    if (!scopeEl) { toast('ไม่พบเนื้อหาที่จะพิมพ์', 'error'); return; }

    var clone = scopeEl.cloneNode(true);
    var origCanvases = scopeEl.querySelectorAll('canvas');
    var cloneCanvases = clone.querySelectorAll('canvas');
    origCanvases.forEach(function (c, i) {
      var target = cloneCanvases[i];
      if (!target || !target.parentNode) return;
      var img = document.createElement('img');
      try { img.src = c.toDataURL('image/png'); } catch (e) { return; }
      img.style.maxWidth = '100%';
      target.parentNode.replaceChild(img, target);
    });
    clone.querySelectorAll('.no-print').forEach(function (el) { el.remove(); });

    var container = document.createElement('div');
    container.id = 'printScopeContainer';
    container.innerHTML = printHeaderHtml(title, { logoSrc: '../icon.svg' });
    container.appendChild(clone);
    document.body.appendChild(container);

    var cleanup = function () {
      var el = document.getElementById('printScopeContainer'); if (el) el.remove();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 5000); // เผื่อเบราว์เซอร์ไม่ยิง afterprint (บาง browser/บาง OS)
  }
  return { toast: toast, imgTag: imgTag, wireImages: wireImages, prepareImage: prepareImage, scheduleChip: scheduleChip, money: money, loading: loading, fmtTime: fmtTime, fmtDate: fmtDate, fmtDateRange: fmtDateRange, escapeHtml: escapeHtml, exportCsv: exportCsv, modal: modal, statusLabel: statusLabel, printHeaderHtml: printHeaderHtml, printWithHeader: printWithHeader, sortRows: sortRows, wireSortHeaders: wireSortHeaders, makeTableSortable: makeTableSortable };
})();

var Views = {};

var MENU = [
  { section: '' , items: [
    { hash: '#/dashboard', icon: 'dashboard', label: 'Dashboard', perm: 'dashboard:view_limited' },
    { hash: '#/liveDashboard', icon: 'dashboard', label: 'Live Dashboard', perm: 'dashboard:view' }
  ] },
  { section: 'ออเดอร์', items: [
    { hash: '#/orders', icon: 'orders', label: 'ออเดอร์ทั้งหมด', perm: 'orders:view' },
    { hash: '#/kanban', icon: 'kanban', label: 'Kanban Board', perm: 'kanban:view' }
  ] },
  { section: 'รอบการขาย', items: [{ hash: '#/rounds', icon: 'rounds', label: 'จัดการรอบ', perm: 'rounds:view' }] },
  { section: 'สินค้า', items: [{ hash: '#/products', icon: 'products', label: 'สินค้า/หมวดหมู่', perm: 'products:manage' }] },
  { section: 'สต็อก', items: [{ hash: '#/stock', icon: 'stock', label: 'จัดการสต็อก', perm: 'stock:manage' }] },
  { section: 'การเงิน', items: [
    { hash: '#/payments', icon: 'payments', label: 'ตรวจสอบสลิป', perm: 'payments:verify' },
    { hash: '#/coupons', icon: 'coupons', label: 'คูปอง/โปรโมชั่น', perm: 'coupons:manage' }
  ] },
  { section: 'การตลาด', items: [
    { hash: '#/promotions', icon: 'promotions', label: 'โปรโมชั่น', perm: 'promotions:manage' },
    { hash: '#/banners', icon: 'banners', label: 'แบนเนอร์หน้าแรก', perm: 'banners:manage' },
    { hash: '#/announcements', icon: 'announcements', label: 'ประกาศหน้าแรก', perm: 'announcements:manage' }
  ] },
  { section: 'จัดการระบบ', items: [
    { hash: '#/users', icon: 'users', label: 'ผู้ใช้งาน', perm: 'users:manage' },
    { hash: '#/reports', icon: 'reports', label: 'รายงาน', perm: 'reports:view' },
    { hash: '#/settings', icon: 'settings', label: 'ตั้งค่าร้าน', perm: 'settings:manage' }
  ] }
];
var PAGE_TITLES = { dashboard: 'Dashboard', liveDashboard: 'Live Dashboard', orders: 'ออเดอร์ทั้งหมด', kanban: 'Kanban Board', rounds: 'จัดการรอบ', products: 'สินค้า/หมวดหมู่', stock: 'จัดการสต็อก', payments: 'ตรวจสอบสลิป', coupons: 'คูปอง/โปรโมชั่น', promotions: 'โปรโมชั่น', banners: 'แบนเนอร์หน้าแรก', announcements: 'ประกาศหน้าแรก', users: 'ผู้ใช้งาน', reports: 'รายงาน', settings: 'ตั้งค่าร้าน' };
var PERM_FOR_ROUTE = { dashboard: 'dashboard:view_limited', liveDashboard: 'dashboard:view', orders: 'orders:view', kanban: 'kanban:view', rounds: 'rounds:view', products: 'products:manage', stock: 'stock:manage', payments: 'payments:verify', coupons: 'coupons:manage', promotions: 'promotions:manage', banners: 'banners:manage', announcements: 'announcements:manage', users: 'users:manage', reports: 'reports:view', settings: 'settings:manage' };

/**
 * รายชื่อไฟล์สคริปต์ของแต่ละหน้า — โหลดเฉพาะตอนเข้าหน้านั้นจริง (dynamic <script>) แทนการโหลดทุกหน้าล่วงหน้า
 * ทำให้เข้าแอปครั้งแรกเร็วขึ้นมาก (ไม่ต้องรอดาวน์โหลด JS ของทุกหน้าที่อาจไม่ได้เปิดเลย)
 * บางหน้าต้องพ่วงไฟล์อื่นด้วยเพราะมีฟังก์ชันกลางที่ใช้ร่วมกัน (ดูคอมเมนต์ท้ายบรรทัด):
 * - dashboard/reports ใช้ charts.js (กราฟ) ร่วมกัน
 * - kanban/rounds/payments ใช้ฟังก์ชันจาก views/orders.js (openOrderDetailModal, ORDER_STATUS_LIST_, viewSlipInLightbox_ ฯลฯ)
 * - products ใช้ openStockAdjustModal_ จาก views/stock.js
 */
var VIEW_SCRIPTS_ = {
  login: ['views/login.js'],
  dashboard: ['charts.js', 'views/orders.js', 'views/dashboard.js'],
  liveDashboard: ['charts.js', 'views/liveDashboard.js'],
  orders: ['views/orders.js'],
  kanban: ['views/orders.js', 'views/kanban.js'],
  rounds: ['views/orders.js', 'views/rounds.js'],
  products: ['views/stock.js', 'views/products.js'],
  stock: ['views/stock.js'],
  payments: ['views/orders.js', 'views/payments.js'],
  coupons: ['views/coupons.js'],
  promotions: ['views/promotions.js'],
  announcements: ['views/announcements.js'],
  banners: ['views/banners.js'],
  users: ['views/users.js'],
  reports: ['charts.js', 'views/reports.js'],
  settings: ['views/settings.js']
};
var loadedScripts_ = {};
function loadScript_(src) {
  if (loadedScripts_[src]) return Promise.resolve();
  return new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = function () { loadedScripts_[src] = true; resolve(); };
    s.onerror = function () { reject(new Error('โหลดสคริปต์ไม่สำเร็จ: ' + src)); };
    document.body.appendChild(s);
  });
}
function ensureViewScripts_(routeName) {
  return Promise.all((VIEW_SCRIPTS_[routeName] || []).map(loadScript_));
}

var Router = (function () {
  var container, cleanupFn = null, renderToken_ = 0;

  /**
   * จำหน้าล่าสุดที่เปิดไว้ — เข้าหน้าแอดมินใหม่ (/admin ไม่มี #/...) หรือ login ใหม่หลัง session หมดอายุ
   * จะกลับมาหน้าเดิม ไม่เด้งไปหน้าออเดอร์ทุกครั้ง
   */
  var LAST_ROUTE_KEY_ = 'ckdaily_admin_last_route';
  function canOpen_(hash) {
    var name = String(hash || '').split('/')[1];
    return !!VIEW_SCRIPTS_[name] && name !== 'login' && (!PERM_FOR_ROUTE[name] || State.can(PERM_FOR_ROUTE[name]));
  }
  function rememberRoute_() { try { localStorage.setItem(LAST_ROUTE_KEY_, location.hash); } catch (e) {} }
  /** หน้าที่ควรเปิด: หน้าล่าสุด (ถ้า role นี้ยังมีสิทธิ์) ไม่งั้นหน้าออเดอร์ */
  function homeHash() {
    var last = null;
    try { last = localStorage.getItem(LAST_ROUTE_KEY_); } catch (e) {}
    return canOpen_(last) ? last : '#/orders';
  }

  function parseHash() {
    var hash = location.hash || '#/orders';
    var parts = hash.split('/').filter(Boolean);
    return { name: parts[1] || 'orders', params: parts.slice(2) };
  }

  function renderSidebar(routeName) {
    var html = '<div class="brand" style="display:flex;align-items:center;gap:10px">' +
      '<img src="../icon.svg" alt="CK Daily" style="width:36px;height:36px;border-radius:10px;flex:none">' +
      '<div><b>' + UI.escapeHtml(window.CK_CONFIG.APP_NAME) + '</b><span style="display:block">' + UI.escapeHtml(window.CK_CONFIG.APP_TAGLINE) + '</span></div></div>';
    MENU.forEach(function (group) {
      var visibleItems = group.items.filter(function (item) { return State.can(item.perm); });
      if (!visibleItems.length) return;
      if (group.section) html += '<div class="nav-section">' + group.section + '</div>';
      visibleItems.forEach(function (item) {
        var active = '#/' + routeName === item.hash;
        html += '<a class="nav-item ' + (active ? 'active' : '') + '" href="' + item.hash + '"><span style="color:var(--primary);display:flex">' + Icon(item.icon, 19) + '</span>' + item.label + '</a>';
      });
    });
    html += '<div class="nav-section">บัญชี</div>' +
      '<div class="nav-item" id="logoutItem"><span style="color:var(--primary);display:flex">' + Icon('logout', 19) + '</span>ออกจากระบบ (' + UI.escapeHtml(State.user ? State.user.name || State.user.phone : '') + ')</div>';
    document.getElementById('sidebar').innerHTML = html;
    var logoutItem = document.getElementById('logoutItem');
    if (logoutItem) logoutItem.onclick = function () {
      if (!confirm('ออกจากระบบ?')) return;
      Api.call('auth.logout').finally(function () { State.logout(); location.hash = '#/login'; });
    };
  }

  function render() {
    if (cleanupFn) { try { cleanupFn(); } catch (e) {} cleanupFn = null; }
    var route = parseHash();

    // ใช้ replace เพื่อไม่ให้หน้า login ค้างในประวัติ (กดย้อนกลับแล้วจะเด้งไปมา)
    if (route.name !== 'login' && !State.isLoggedIn()) {
      if (VIEW_SCRIPTS_[route.name]) rememberRoute_(); // login เสร็จแล้วกลับมาหน้าที่ตั้งใจเปิด
      location.replace('#/login');
      return;
    }
    if (route.name === 'login' && State.isLoggedIn()) { location.replace(homeHash()); return; }

    var showChrome = route.name !== 'login';
    document.getElementById('sidebarWrap').style.display = showChrome ? '' : 'none';
    document.getElementById('topbar').style.display = showChrome ? 'flex' : 'none';

    if (showChrome) {
      var requiredPerm = PERM_FOR_ROUTE[route.name];
      if (requiredPerm && !State.can(requiredPerm)) {
        container.innerHTML = '<div class="empty-state">🚫 คุณไม่มีสิทธิ์เข้าถึงหน้านี้ (role: ' + State.user.role + ')</div>';
        renderSidebar(route.name);
        return;
      }
      if (VIEW_SCRIPTS_[route.name]) rememberRoute_();
      renderSidebar(route.name);
      document.getElementById('pageTitle').textContent = PAGE_TITLES[route.name] || '';
      document.getElementById('storefrontLink').innerHTML = Icon('storefront', 19);
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').classList.remove('show');
    }

    var token = ++renderToken_;
    container.innerHTML = UI.loading();
    ensureViewScripts_(route.name).then(function () {
      if (token !== renderToken_) return; // ผู้ใช้เปลี่ยนหน้าไปแล้วระหว่างที่ยังโหลดสคริปต์ไม่เสร็จ ไม่ต้อง render ทับ
      var viewFn = Views[route.name] || Views.notFound;
      container.innerHTML = '';
      var result = viewFn(container, route.params);
      if (typeof result === 'function') cleanupFn = result;
    }).catch(function (err) {
      if (token !== renderToken_) return;
      container.innerHTML = '<div class="empty-state">โหลดหน้านี้ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่<br><span style="font-size:12px;color:var(--text-muted)">' + UI.escapeHtml(err.message) + '</span></div>';
    });
  }

  function start() {
    container = document.getElementById('content');
    window.addEventListener('hashchange', render);
    document.getElementById('hamburger').onclick = function () {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebarBackdrop').classList.toggle('show');
    };
    document.getElementById('sidebarBackdrop').onclick = function () {
      document.getElementById('sidebar').classList.remove('open');
      this.classList.remove('show');
    };
    if (!location.hash) { location.replace(State.isLoggedIn() ? homeHash() : '#/login'); return; } // hashchange จะยิง render() เอง กันเรนเดอร์ซ้ำสองครั้ง
    render();
  }

  return { start: start, render: render, homeHash: homeHash };
})();

Views.notFound = function (container) { container.innerHTML = '<div class="empty-state">ไม่พบหน้านี้</div>'; };

document.addEventListener('DOMContentLoaded', function () { Router.start(); });
