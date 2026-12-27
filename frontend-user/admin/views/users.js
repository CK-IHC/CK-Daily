/**
 * views/users.js — จัดการผู้ใช้/role/แต้ม/Tier/ระงับ/ลบ/กู้คืนบัญชี (เฉพาะ admin)
 */
var TIER_LABEL_ = { bronze: '🥉 Bronze', silver: '🥈 Silver', gold: '🥇 Gold' };

Views.users = function (container) {
  var users = [], lastSearch = '', showDeleted = false;
  container.innerHTML = '<div class="card"><div class="card-head"><h3>ผู้ใช้งานทั้งหมด</h3>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="searchInput" class="form-control" style="width:auto" placeholder="ค้นหาชื่อ/เบอร์">' +
    '<button id="btnLoyalty" class="btn btn-outline">เกณฑ์ Tier/แต้ม</button>' +
    '<button id="btnExport" class="btn btn-outline">Export CSV</button>' +
    '<button id="btnAddUser" class="btn btn-primary">+ เพิ่มผู้ใช้</button></div></div>' +
    '<div class="tabs-row"><button class="tab-btn active" data-deleted="">ใช้งานอยู่</button><button class="tab-btn" data-deleted="1">ลบแล้ว</button></div><div id="area">' + UI.loading() + '</div></div>';

  document.getElementById('searchInput').addEventListener('input', debounce(function (e) { lastSearch = e.target.value; load(); }, 300));
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); var a = arguments; t = setTimeout(function () { fn.apply(null, a); }, ms); }; }

  container.querySelectorAll('[data-deleted]').forEach(function (tab) {
    tab.onclick = function () {
      showDeleted = !!tab.dataset.deleted;
      container.querySelectorAll('[data-deleted]').forEach(function (t) { t.classList.toggle('active', t === tab); });
      document.getElementById('area').innerHTML = UI.loading();
      load();
    };
  });
  document.getElementById('btnLoyalty').onclick = openLoyaltySettingsModal;
  document.getElementById('btnAddUser').onclick = function () { openAddUserModal(); };
  document.getElementById('btnExport').onclick = function () {
    UI.exportCsv('users.csv', users.map(function (u) {
      return { phone: u.phone, name: u.name, role: u.role, department: u.department, points: u.points, tier: u.tier, total_spend: u.total_spend, status: u.status, created_at: u.created_at };
    }));
  };

  function openAddUserModal() {
    var m = UI.modal(
      '<button class="modal-close" onclick="this.closest(\'.modal-backdrop\').remove()">✕</button>' +
      '<h3>เพิ่มผู้ใช้</h3>' +
      '<div class="form-group"><label>เบอร์โทร</label><input id="mPhone" class="form-control" placeholder="08xxxxxxxx"></div>' +
      '<div class="form-group"><label>ชื่อ</label><input id="mName" class="form-control"></div>' +
      '<div class="form-group"><label>แผนก</label><input id="mDept" class="form-control"></div>' +
      '<div class="form-group"><label>Role</label><select id="mRole" class="form-control">' +
        ['customer', 'staff', 'manager', 'admin'].map(function (r) { return '<option value="' + r + '">' + r + '</option>'; }).join('') + '</select></div>' +
      '<button id="mSubmit" class="btn btn-primary" style="width:100%">บันทึก</button>'
    );
    document.getElementById('mSubmit').onclick = function () {
      var phone = document.getElementById('mPhone').value.trim();
      if (!phone) { UI.toast('กรุณากรอกเบอร์โทร', 'error'); return; }
      Api.call('admin.users.create', {
        phone: phone, name: document.getElementById('mName').value.trim(),
        department: document.getElementById('mDept').value.trim(), role: document.getElementById('mRole').value
      }).then(function () { UI.toast('เพิ่มผู้ใช้แล้ว', 'success'); m.remove(); load(); }).catch(function (err) { UI.toast(err.message, 'error'); });
    };
  }

  function closeBtn_() { return '<button class="modal-close" onclick="this.closest(\'.modal-backdrop\').remove()">✕</button>'; }

  /** ผูกปุ่มบันทึกของ modal: กันกดซ้ำ + แสดง error + โหลดตารางใหม่เมื่อสำเร็จ */
  function submitModal_(m, btn, action, payload, onOk) {
    btn.disabled = true;
    Api.call(action, payload).then(function (data) { m.remove(); onOk(data); load(); })
      .catch(function (err) { btn.disabled = false; UI.toast(err.message, 'error'); });
  }

  function openLoyaltyModal(u) {
    var m = UI.modal(closeBtn_() +
      '<h3>แต้ม / Tier — ' + UI.escapeHtml(u.name || u.phone) + '</h3>' +
      '<div class="kpi-grid" style="margin-bottom:14px"><div class="kpi-card"><div class="label">แต้มปัจจุบัน</div><div class="value">' + u.points + '</div></div>' +
        '<div class="kpi-card"><div class="label">ยอดใช้จ่ายรวม</div><div class="value">' + UI.money(u.total_spend || 0) + '</div></div>' +
        '<div class="kpi-card"><div class="label">Tier ปัจจุบัน</div><div class="value">' + (TIER_LABEL_[u.tier] || u.tier) + '</div></div></div>' +
      '<div class="form-row"><div class="form-group"><label>ปรับแต้ม</label><select id="lOp" class="form-control">' +
        '<option value="">ไม่เปลี่ยน</option><option value="add">เพิ่ม</option><option value="deduct">หัก</option><option value="set">กำหนดเป็น</option></select></div>' +
      '<div class="form-group"><label>จำนวนแต้ม</label><input id="lValue" type="number" min="0" step="1" class="form-control" disabled></div></div>' +
      '<div class="form-group"><label>Tier</label><select id="lTier" class="form-control">' +
        '<option value="auto">อัตโนมัติ (ตามยอดใช้จ่ายรวม)</option>' +
        ['bronze', 'silver', 'gold'].map(function (t) { return '<option value="' + t + '">ล็อกเป็น ' + TIER_LABEL_[t] + '</option>'; }).join('') + '</select>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px">ถ้าล็อกไว้ Tier จะไม่เปลี่ยนตามยอดใช้จ่าย จนกว่าจะเลือกอัตโนมัติอีกครั้ง</div></div>' +
      '<div class="form-group"><label>เหตุผล (ถ้ามี)</label><input id="lReason" class="form-control" maxlength="200" placeholder="เช่น แลกของรางวัล, ชดเชยออเดอร์ผิด"></div>' +
      '<button id="lSubmit" class="btn btn-primary" style="width:100%">บันทึก</button>');
    var opEl = m.querySelector('#lOp'), valEl = m.querySelector('#lValue'), tierEl = m.querySelector('#lTier');
    var currentTier = u.tier_mode === 'manual' ? u.tier : 'auto';
    tierEl.value = currentTier;
    opEl.onchange = function () { valEl.disabled = !opEl.value; if (opEl.value) valEl.focus(); else valEl.value = ''; };
    m.querySelector('#lSubmit').onclick = function () {
      var op = opEl.value, value = Number(valEl.value);
      if (!op && tierEl.value === currentTier) { UI.toast('ยังไม่ได้เปลี่ยนแต้มหรือ Tier', 'error'); return; }
      if (op && (valEl.value === '' || value < 0 || Math.floor(value) !== value)) { UI.toast('กรุณาใส่จำนวนแต้มเป็นเลขจำนวนเต็ม', 'error'); return; }
      if (op === 'deduct' && value > u.points) { UI.toast('หักแต้มเกินที่มีอยู่ (มี ' + u.points + ' แต้ม)', 'error'); return; }
      var payload = { user_id: u.user_id, reason: m.querySelector('#lReason').value.trim() };
      if (op) { payload.points_op = op; payload.points_value = value; }
      if (tierEl.value !== currentTier) payload.tier = tierEl.value;
      submitModal_(m, this, 'admin.users.updateLoyalty', payload, function (r) {
        UI.toast('บันทึกแล้ว: ' + r.points + ' แต้ม · ' + (TIER_LABEL_[r.tier] || r.tier), 'success');
      });
    };
  }

  function openLoyaltySettingsModal() {
    Api.call('admin.settings.get').then(function (s) {
      var m = UI.modal(closeBtn_() + '<h3>เกณฑ์ Tier และแต้มสะสม</h3>' +
        '<div class="form-group"><label>แต้มที่ได้ต่อยอดซื้อ 1 บาท (0.01 = ทุก 100 บาทได้ 1 แต้ม)</label><input id="sRate" type="number" min="0" step="0.001" class="form-control" value="' + UI.escapeHtml(s.points_per_baht || '0.01') + '"></div>' +
        '<div class="form-row"><div class="form-group"><label>🥈 Silver: ยอดใช้จ่ายมากกว่า (บาท)</label><input id="sSilver" type="number" min="1" class="form-control" value="' + UI.escapeHtml(s.tier_silver_spend || '5000') + '"></div>' +
        '<div class="form-group"><label>🥇 Gold: ยอดใช้จ่ายมากกว่า (บาท)</label><input id="sGold" type="number" min="1" class="form-control" value="' + UI.escapeHtml(s.tier_gold_spend || '10000') + '"></div></div>' +
        '<div style="font-size:12px;color:var(--text-muted);margin-bottom:12px">ไม่ถึงเกณฑ์ Silver = 🥉 Bronze — เกณฑ์ใหม่มีผลกับทุกคนทันที ยกเว้นคนที่ล็อก Tier ไว้</div>' +
        '<button id="sSubmit" class="btn btn-primary" style="width:100%">บันทึก</button>');
      m.querySelector('#sSubmit').onclick = function () {
        var silver = Number(m.querySelector('#sSilver').value), gold = Number(m.querySelector('#sGold').value), rate = m.querySelector('#sRate').value;
        if (!(silver >= 1) || !(gold > silver)) { UI.toast('Gold ต้องมากกว่า Silver และ Silver ต้องตั้งแต่ 1 บาท', 'error'); return; }
        if (rate === '' || !(Number(rate) >= 0)) { UI.toast('อัตราแต้มต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป', 'error'); return; }
        submitModal_(m, this, 'admin.settings.update', { settings: { points_per_baht: rate, tier_silver_spend: String(silver), tier_gold_spend: String(gold) } }, function () { UI.toast('บันทึกเกณฑ์แล้ว', 'success'); });
      };
    }).catch(function (err) { UI.toast(err.message, 'error'); });
  }

  function openDeleteModal(u) {
    var m = UI.modal(closeBtn_() + '<h3>ลบผู้ใช้ — ' + UI.escapeHtml(u.name || u.phone) + '</h3>' +
      '<div style="font-size:13px;color:var(--text-muted);margin-bottom:12px">ประวัติออเดอร์เดิมยังอยู่ และกู้คืนบัญชีได้จากแท็บ "ลบแล้ว"</div>' +
      '<div class="form-group"><label>หลังลบแล้ว เบอร์ ' + u.phone + '</label><select id="dMode" class="form-control">' +
        '<option value="block">ห้ามสมัครใหม่</option><option value="allow">สมัครใหม่ได้ (เริ่มจาก 0 แต้ม)</option></select></div>' +
      '<button id="dSubmit" class="btn btn-danger" style="width:100%">ลบผู้ใช้</button>');
    m.querySelector('#dSubmit').onclick = function () {
      var allow = m.querySelector('#dMode').value === 'allow';
      submitModal_(m, this, 'admin.users.delete', { user_id: u.user_id, allow_signup: allow }, function (r) {
        if (!allow && !(r && r.signup_blocked)) UI.toast('ลบแล้ว แต่ยังห้ามสมัครใหม่ไม่ได้ — กรุณาอัปเดตไฟล์ backend บน Apps Script แล้ว Deploy ใหม่', 'error');
        else UI.toast('ลบแล้ว', 'success');
      });
    };
  }

  function renderDeleted_(el) {
    el.innerHTML = '<div class="table-wrap"><table><thead><tr><th>ชื่อ</th><th>เบอร์</th><th>แต้ม</th><th>Tier</th><th>ยอดใช้จ่ายรวม</th><th>สมัครใหม่</th><th>จัดการ</th></tr></thead><tbody>' +
      users.map(function (u) {
        return '<tr><td>' + UI.escapeHtml(u.name || '-') + '</td><td>' + u.phone + '</td><td>' + u.points + '</td><td>' + (TIER_LABEL_[u.tier] || u.tier) + '</td><td>' + UI.money(u.total_spend || 0) + '</td>' +
          '<td><span class="chip ' + (u.signup_blocked ? 'suspended' : 'active') + '">' + (u.signup_blocked ? 'ห้ามสมัคร' : 'สมัครได้') + '</span></td>' +
          '<td><button class="btn btn-sm btn-outline" data-restore="' + u.user_id + '">กู้คืน</button> ' +
          '<button class="btn btn-sm btn-outline" data-block="' + u.user_id + '" data-to="' + (u.signup_blocked ? '' : '1') + '">' + (u.signup_blocked ? 'ให้สมัครใหม่ได้' : 'ห้ามสมัครใหม่') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    var run = function (btn, action, payload, msg) {
      btn.disabled = true;
      Api.call(action, payload).then(function () { UI.toast(msg, 'success'); load(); }).catch(function (err) { btn.disabled = false; UI.toast(err.message, 'error'); });
    };
    el.querySelectorAll('[data-restore]').forEach(function (b) {
      b.onclick = function () { if (confirm('กู้คืนบัญชีนี้พร้อมแต้มและ Tier เดิม?')) run(b, 'admin.users.restore', { user_id: b.dataset.restore }, 'กู้คืนบัญชีแล้ว'); };
    });
    el.querySelectorAll('[data-block]').forEach(function (b) {
      b.onclick = function () { run(b, 'admin.users.setSignupBlocked', { user_id: b.dataset.block, blocked: !!b.dataset.to }, 'อัปเดตแล้ว'); };
    });
    UI.makeTableSortable(el.querySelector('table'));
  }

  function openUserHistoryModal(u) {
    var m = UI.modal(
      '<button class="modal-close" onclick="this.closest(\'.modal-backdrop\').remove()">✕</button>' +
      '<h3>ประวัติการสั่งซื้อ — ' + UI.escapeHtml(u.name || u.phone) + '</h3>' +
      '<div style="font-size:13px;color:var(--text-muted);margin-bottom:10px">' + u.phone + '</div>' +
      '<div id="userHistoryArea">' + UI.loading() + '</div>'
    );
    Api.call('admin.orders.list', { phone: u.phone, page_size: 1000 }).then(function (data) {
      var area = document.getElementById('userHistoryArea');
      if (!area) return;
      if (!data.items.length) { area.innerHTML = '<div class="empty-state">ยังไม่มีประวัติการสั่งซื้อ</div>'; return; }
      var totalSpend = data.items.filter(function (o) { return o.status !== 'cancelled'; })
        .reduce(function (s, o) { return s + Number(o.grand_total || 0); }, 0);
      area.innerHTML = '<div class="kpi-grid" style="margin-bottom:14px"><div class="kpi-card"><div class="label">ยอดใช้จ่ายรวม</div><div class="value">' + UI.money(totalSpend) + '</div></div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>เลขที่</th><th>ยอด</th><th>สถานะ</th><th>ชำระเงิน</th><th>เวลา</th></tr></thead><tbody>' +
        data.items.map(function (o) {
          return '<tr><td>#' + UI.escapeHtml(o.order_no) + '</td><td>' + UI.money(o.grand_total) + '</td>' +
            '<td><span class="chip ' + o.status + '">' + UI.statusLabel(o.status) + '</span></td>' +
            '<td><span class="chip ' + o.payment_status + '">' + o.payment_status + '</span></td><td>' + UI.fmtTime(o.placed_at) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div style="font-size:12px;color:var(--text-muted);margin-top:8px">ทั้งหมด ' + data.total + ' รายการ</div>';
    }).catch(function (err) { UI.toast(err.message, 'error'); });
  }

  function load() {
    var forDeleted = showDeleted;
    Api.call('admin.users.list', { search: lastSearch, deleted: forDeleted }).then(function (data) {
      if (forDeleted !== showDeleted) return; // สลับแท็บไปแล้วระหว่างรอ
      users = forDeleted ? data.filter(function (u) { return u.is_deleted; }) : data; // backend รุ่นเก่าไม่รู้จักตัวกรองนี้ จะส่งผู้ใช้ปกติกลับมา
      render();
    }).catch(function (err) { UI.toast(err.message, 'error'); });
  }

  function render() {
    var el = document.getElementById('area');
    if (!el) return; // ผู้ใช้เปลี่ยนหน้าไปแล้วก่อนตอบกลับ
    if (!users.length) { el.innerHTML = '<div class="empty-state">' + (showDeleted ? 'ไม่มีผู้ใช้ที่ลบแล้ว' : 'ไม่พบผู้ใช้') + '</div>'; return; }
    if (showDeleted) { renderDeleted_(el); return; }
    el.innerHTML = '<div class="table-wrap"><table><thead><tr><th>ชื่อ</th><th>เบอร์</th><th>Role</th><th>แต้ม</th><th>Tier</th><th>ยอดใช้จ่ายรวม</th><th>สถานะ</th><th>สมัครเมื่อ</th><th>จัดการ</th></tr></thead><tbody>' +
      users.map(function (u) {
        return '<tr><td>' + UI.escapeHtml(u.name || '-') + '</td><td>' + u.phone + '</td>' +
          '<td><select class="form-control roleSelect" data-id="' + u.user_id + '" style="width:auto">' +
          ['customer', 'staff', 'manager', 'admin'].map(function (r) { return '<option value="' + r + '" ' + (u.role === r ? 'selected' : '') + '>' + r + '</option>'; }).join('') + '</select></td>' +
          '<td>' + u.points + '</td><td style="white-space:nowrap">' + (TIER_LABEL_[u.tier] || u.tier) + (u.tier_mode === 'manual' ? ' <span title="แอดมินล็อก Tier ไว้">🔒</span>' : '') + '</td><td><b>' + UI.money(u.total_spend || 0) + '</b></td><td><span class="chip ' + u.status + '">' + u.status + '</span></td><td>' + UI.fmtTime(u.created_at) + '</td>' +
          '<td><button class="btn btn-sm btn-primary" data-loyalty="' + u.user_id + '">แต้ม/Tier</button> ' +
          '<button class="btn btn-sm btn-outline" data-history="' + u.user_id + '">ประวัติการสั่งซื้อ</button> ' +
          '<button class="btn btn-sm btn-outline" data-toggle="' + u.user_id + '" data-status="' + u.status + '">' + (u.status === 'active' ? 'ระงับ' : 'เปิดใช้งาน') + '</button> ' +
          '<button class="btn btn-sm btn-danger" data-del="' + u.user_id + '">' + Icon('trash', 13) + '</button></td></tr>';
      }).join('') + '</tbody></table></div>';

    function userById_(id) { return users.filter(function (x) { return x.user_id === id; })[0]; }
    el.querySelectorAll('[data-loyalty]').forEach(function (b) { b.onclick = function () { openLoyaltyModal(userById_(b.dataset.loyalty)); }; });
    el.querySelectorAll('[data-history]').forEach(function (b) {
      b.onclick = function () {
        var u = userById_(b.dataset.history);
        if (u) openUserHistoryModal(u);
      };
    });

    el.querySelectorAll('.roleSelect').forEach(function (sel) {
      sel.onchange = function () {
        Api.call('admin.users.updateRole', { user_id: sel.dataset.id, role: sel.value }).then(function () { UI.toast('เปลี่ยนสิทธิ์แล้ว', 'success'); }).catch(function (err) { UI.toast(err.message, 'error'); load(); });
      };
    });
    el.querySelectorAll('[data-toggle]').forEach(function (b) {
      b.onclick = function () {
        var newStatus = b.dataset.status === 'active' ? 'suspended' : 'active';
        if (newStatus === 'suspended' && !confirm('ระงับผู้ใช้นี้?')) return;
        Api.call('admin.users.setStatus', { user_id: b.dataset.toggle, status: newStatus }).then(function () { UI.toast('อัปเดตแล้ว', 'success'); load(); }).catch(function (err) { UI.toast(err.message, 'error'); });
      };
    });
    el.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () { openDeleteModal(userById_(b.dataset.del)); };
    });
    UI.makeTableSortable(el.querySelector('table'));
  }

  load();
};
