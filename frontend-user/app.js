/**
 * app.js — router (hash-based), shell (header/bottom nav), helper UI กลาง (toast/skeleton/format)
 */
var UI = (function () {
  function toast(msg, type) {
    var wrap = document.getElementById('toastWrap');
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () { el.remove(); }, 3000);
  }
  function money(n) { return '฿' + Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function skeletonGrid(n) {
    var html = '<div class="product-grid">';
    for (var i = 0; i < n; i++) html += '<div class="skeleton" style="height:170px"></div>';
    return html + '</div>';
  }
  function loading() { return '<div class="loading-center">กำลังโหลด...</div>'; }
  /**
   * ตั้ง innerHTML แบบปลอดภัยจาก callback แบบ async (.then/.catch/setInterval) — ถ้า element นั้นถูกลบไปแล้ว
   * เพราะผู้ใช้เปลี่ยนหน้าไปแล้วก่อน callback จะทำงาน จะไม่ throw "Cannot set properties of null" อีกต่อไป
   */
  function setHtml(id, html) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = html;
    return el;
  }
  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('th-TH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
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
  function fmtDateRange(from, to) { return from === to ? fmtDate(from) : fmtDate(from) + ' – ' + fmtDate(to); }
  function fmtTimeShort(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function modal(html) {
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = '<div class="modal">' + html + '</div>';
    document.body.appendChild(backdrop);
    backdrop.onclick = function (e) { if (e.target === backdrop) backdrop.remove(); };
    return backdrop;
  }
  return { toast: toast, imgTag: imgTag, wireImages: wireImages, money: money, skeletonGrid: skeletonGrid, loading: loading, fmtTime: fmtTime, fmtTimeShort: fmtTimeShort, fmtDate: fmtDate, fmtDateRange: fmtDateRange, escapeHtml: escapeHtml, modal: modal, setHtml: setHtml };
})();

var Views = {};

/**
 * รายชื่อไฟล์สคริปต์ของแต่ละหน้า — โหลดเฉพาะตอนเข้าหน้านั้นจริง (dynamic <script>) แทนการโหลดทุกหน้าล่วงหน้า
 * ทำให้เปิดแอปครั้งแรกเร็วขึ้น (ไม่ต้องรอดาวน์โหลด JS ของทุกหน้าที่อาจไม่ได้เปิดเลย เช่น หน้าประวัติ/โปรไฟล์)
 */
var VIEW_SCRIPTS_ = {
  home: ['views/home.js'], login: ['views/login.js'], product: ['views/product.js'],
  cart: ['views/cart.js'], payment: ['views/payment.js'], tracking: ['views/tracking.js'],
  history: ['views/history.js'], profile: ['views/profile.js'], notifications: ['views/notifications.js']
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
  var NAV_ITEMS = [
    { hash: '#/home', icon: 'home', label: 'หน้าแรก' },
    { hash: '#/history', icon: 'history', label: 'ประวัติ' },
    { hash: '#/cart', icon: 'cart', label: 'ตะกร้า' },
    { hash: '#/profile', icon: 'user', label: 'โปรไฟล์' }
  ];
  var NO_CHROME_ROUTES = ['#/login'];

  function parseHash() {
    var hash = location.hash || '#/home';
    var parts = hash.split('/').filter(Boolean); // ["#","home"] or ["#","product","PRD-1"]
    return { name: parts[1] || 'home', params: parts.slice(2), raw: hash };
  }

  function renderChrome(routeName) {
    var showChrome = NO_CHROME_ROUTES.indexOf('#/' + routeName) === -1;
    document.getElementById('header').style.display = showChrome ? 'flex' : 'none';
    document.getElementById('bottomNav').style.display = showChrome ? 'flex' : 'none';
    if (!showChrome) return;
    var user = State.user;
    document.getElementById('pointsChip').textContent = user ? (user.points + ' แต้ม') : 'เข้าสู่ระบบ';
    document.getElementById('cartBadge').textContent = State.cartCount();
    document.getElementById('cartBadge').style.display = State.cartCount() > 0 ? 'flex' : 'none';
    document.getElementById('bellIcon').innerHTML = Icon('bell', 18);
    document.getElementById('adminIcon').innerHTML = Icon('settings', 18);
    document.getElementById('cartIcon').innerHTML = Icon('cart', 18);
    if (State.isLoggedIn()) {
      Api.call('notify.list', { limit: 1 }).then(function (data) {
        var badge = document.getElementById('bellBadge');
        if (!badge) return;
        badge.textContent = data.unread_count;
        badge.style.display = data.unread_count > 0 ? 'flex' : 'none';
      }).catch(function () {});
    }

    var nav = document.getElementById('bottomNav');
    nav.innerHTML = NAV_ITEMS.map(function (item) {
      var active = location.hash.indexOf(item.hash) === 0 || (item.hash === '#/home' && location.hash === '');
      return '<a href="' + item.hash + '" class="' + (active ? 'active' : '') + '">' +
        '<span class="nav-icon">' + Icon(item.icon, 20) + '</span>' + item.label + '</a>';
    }).join('');
  }

  function render() {
    if (cleanupFn) { try { cleanupFn(); } catch (e) {} cleanupFn = null; }
    var route = parseHash();
    renderChrome(route.name);

    var authRequired = ['cart', 'history', 'profile', 'tracking', 'notifications', 'payment'];
    if (authRequired.indexOf(route.name) > -1 && !State.isLoggedIn()) {
      location.hash = '#/login';
      return;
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

  /** แต้ม/Tier ในเครื่องเป็นค่าตอน login — ดึงค่าล่าสุดทุกครั้งที่เปิดแอป และเด้งออกถ้าบัญชีถูกลบ/ระงับไปแล้ว */
  function refreshUser() {
    if (!State.isLoggedIn()) return Promise.resolve();
    return Api.call('auth.me').then(function (user) {
      State.updateUser(user);
      var chip = document.getElementById('pointsChip');
      if (chip) chip.textContent = user.points + ' แต้ม';
    }).catch(function () { if (!State.isLoggedIn()) render(); });
  }

  function start() {
    container = document.getElementById('app');
    refreshUser();
    window.addEventListener('hashchange', render);
    if (!location.hash) { location.hash = '#/home'; return; } // hashchange จะยิง render() เอง กันเรนเดอร์ซ้ำสองครั้ง
    render();
  }

  return { start: start, render: render, refreshUser: refreshUser };
})();

Views.notFound = function (container) {
  container.innerHTML = '<div class="empty-state"><div class="emoji">🔍</div>ไม่พบหน้านี้</div>';
};

document.addEventListener('DOMContentLoaded', function () {
  Router.start();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
});
