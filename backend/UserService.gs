/**
 * UserService.gs — admin.users.* (จัดการผู้ใช้/role, ระงับบัญชี) — เฉพาะ admin เท่านั้น (RBAC §9)
 */

var TIERS_ = ['bronze', 'silver', 'gold'];

/** ===================== Tier / แต้ม ===================== */
/** เกณฑ์ Tier จากยอดใช้จ่ายรวม (บาท) — ต้อง "มากกว่า" เกณฑ์ถึงจะได้ Tier นั้น (แก้ได้จากหน้าผู้ใช้งาน/ตั้งค่า) */
function tierRules_() {
  return {
    silver: Number(getSetting('tier_silver_spend', '')) || 5000,
    gold: Number(getSetting('tier_gold_spend', '')) || 10000
  };
}

/** ยอดใช้จ่ายรวมต่อผู้ใช้ {user_id: บาท} — รวมออเดอร์เก่าที่ย้ายไป Orders_Archive แล้ว ไม่นับที่ยกเลิก/คืนเงิน */
var SPEND_CACHE_SEC_ = 120;
function computeSpendByUser_() {
  var out = {};
  ['Orders', 'Orders_Archive'].forEach(function (sheet) {
    findAll(sheet, function (o) { return o.status !== 'cancelled' && o.payment_status !== 'refunded'; }).forEach(function (o) {
      out[o.user_id] = round2((out[o.user_id] || 0) + numFrom(o.grand_total));
    });
  });
  try { CacheService.getScriptCache().put('spend_by_user', JSON.stringify(out), SPEND_CACHE_SEC_); } catch (e) { /* ใหญ่เกิน cache limit ก็ข้ามได้ */ }
  return out;
}

/** แบบมี cache สั้นๆ สำหรับจุดที่ถูกเรียกบ่อย (ลูกค้าเปิดแอป/login) กันอ่านชีตออเดอร์ทั้งหมดทุกครั้ง */
function spendByUser_() {
  var cached = CacheService.getScriptCache().get('spend_by_user');
  return cached ? JSON.parse(cached) : computeSpendByUser_();
}

/** Tier ที่ใช้จริง: tier_mode = manual ใช้ค่าที่แอดมินล็อกไว้ นอกนั้นคำนวณจากยอดใช้จ่ายรวมเสมอ (เปลี่ยนเกณฑ์แล้วมีผลทันทีทุกคน) */
function tierOf_(u, spend, rules) {
  if (u.tier_mode === 'manual' && TIERS_.indexOf(u.tier) > -1) return u.tier;
  rules = rules || tierRules_();
  return spend > rules.gold ? 'gold' : (spend > rules.silver ? 'silver' : 'bronze');
}

/**
 * แก้แต้มภายใต้ Lock (อ่าน-คำนวณ-เขียน) กันแอดมินปรับแต้มพร้อมกับออเดอร์สำเร็จแล้วยอดหาย
 * compute(แต้มเดิม) → แต้มใหม่, extra = คอลัมน์อื่นที่บันทึกพร้อมกัน — คืน {before, after} หรือ null ถ้าไม่พบผู้ใช้
 */
function changeUserPoints_(userId, compute, extra) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new ApiError('E_SERVER', 'ระบบกำลังทำรายการอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var user = findOne('Users', function (u) { return u.user_id === userId; }, true);
    if (!user) return null;
    var patch = extra || {};
    patch.points = compute(numFrom(user.points));
    return { before: user, after: updateRowAt('Users', user.__row, patch) };
  } finally {
    lock.releaseLock();
  }
}

/**
 * แอดมินปรับแต้ม/Tier รายคน: points_op = add | deduct | set (ไม่ส่ง = ไม่แตะแต้ม), points_value,
 * tier = auto | bronze | silver | gold (ไม่ส่ง = ไม่แตะ Tier), reason = เหตุผล (เก็บใน AuditLog)
 */
function adminUsersUpdateLoyalty(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['user_id']);
  var op = payload.points_op || '', value = Number(payload.points_value);
  if (op) {
    if (['add', 'deduct', 'set'].indexOf(op) === -1) throw new ApiError('E_INVALID_PAYLOAD', 'รูปแบบการปรับแต้มไม่ถูกต้อง', 'points_op');
    if (payload.points_value === '' || Math.floor(value) !== value || value < 0 || value > 10000000) {
      throw new ApiError('E_INVALID_PAYLOAD', 'จำนวนแต้มต้องเป็นเลขจำนวนเต็มตั้งแต่ 0 ขึ้นไป', 'points_value');
    }
  }
  var extra = {};
  if (payload.tier) {
    if (payload.tier !== 'auto' && TIERS_.indexOf(payload.tier) === -1) throw new ApiError('E_INVALID_PAYLOAD', 'Tier ไม่ถูกต้อง', 'tier');
    extra.tier_mode = payload.tier === 'auto' ? 'auto' : 'manual';
    if (payload.tier !== 'auto') extra.tier = payload.tier;
  }
  var result = changeUserPoints_(payload.user_id, function (current) {
    if (op === 'deduct' && value > current) throw new ApiError('E_INVALID_PAYLOAD', 'หักแต้มเกินที่มีอยู่ (มี ' + current + ' แต้ม)', 'points_value');
    return op === 'add' ? current + value : op === 'deduct' ? current - value : op === 'set' ? value : current;
  }, extra);
  if (!result) throw new ApiError('E_INVALID_PAYLOAD', 'ไม่พบผู้ใช้', 'user_id');
  var before = publicUserAdmin_(result.before), after = publicUserAdmin_(result.after);
  writeAudit(auth.user.user_id, auth.user.role, 'update_loyalty', 'User', payload.user_id,
    { points: before.points, tier: before.tier, tier_mode: before.tier_mode },
    { points: after.points, tier: after.tier, tier_mode: after.tier_mode, reason: String(payload.reason || '').slice(0, 200) });
  return ok(after, 'บันทึกแต้ม/Tier แล้ว');
}

/** ===================== ผู้ใช้ที่ลบแล้ว ===================== */
function isSignupBlocked_(u) { return boolFrom(u.is_deleted) && u.status === 'blocked'; }

/** ตั้งว่าเบอร์นี้สมัครใหม่เองได้หรือไม่ — ปรับทุกแถวที่ลบแล้วของเบอร์นี้ให้ตรงกัน (เบอร์เดียวอาจถูกลบมาแล้วหลายครั้ง) */
function setSignupBlocked_(phone, blocked) {
  findAll('Users', function (u) { return boolFrom(u.is_deleted) && normalizePhone_(u.phone) === phone; }, true).forEach(function (u) {
    if (isSignupBlocked_(u) !== blocked) updateRowAt('Users', u.__row, { status: blocked ? 'blocked' : 'deleted' });
  });
}

function findDeletedUserOrThrow_(userId) {
  var user = findOne('Users', function (u) { return u.user_id === userId && boolFrom(u.is_deleted); }, true);
  if (!user) throw new ApiError('E_INVALID_PAYLOAD', 'ไม่พบผู้ใช้ที่ลบแล้ว', 'user_id');
  return user;
}

function adminUsersSetSignupBlocked(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['user_id']);
  var user = findDeletedUserOrThrow_(payload.user_id), blocked = boolFrom(payload.blocked);
  setSignupBlocked_(normalizePhone_(user.phone), blocked);
  writeAudit(auth.user.user_id, auth.user.role, 'set_signup_blocked', 'User', payload.user_id, null, { blocked: blocked });
  return ok({ signup_blocked: blocked }, blocked ? 'ห้ามเบอร์นี้สมัครใหม่แล้ว' : 'อนุญาตให้เบอร์นี้สมัครใหม่แล้ว');
}

/** กู้คืนบัญชีที่ลบไป พร้อมแต้ม/Tier/ประวัติเดิม */
function adminUsersRestore(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['user_id']);
  var user = findDeletedUserOrThrow_(payload.user_id), phone = normalizePhone_(user.phone);
  if (findOne('Users', function (u) { return normalizePhone_(u.phone) === phone; })) {
    throw new ApiError('E_INVALID_PAYLOAD', 'เบอร์นี้มีบัญชีใหม่ที่ใช้งานอยู่แล้ว กู้คืนบัญชีเดิมไม่ได้');
  }
  setSignupBlocked_(phone, false);
  var updated = updateRowAt('Users', user.__row, { is_deleted: false, status: 'active' });
  writeAudit(auth.user.user_id, auth.user.role, 'restore', 'User', payload.user_id, null, null);
  return ok(publicUserAdmin_(updated), 'กู้คืนบัญชีแล้ว');
}

function publicUserAdmin_(u, spendMap, rules) {
  var spend = (spendMap || spendByUser_())[u.user_id] || 0;
  return {
    user_id: u.user_id, phone: normalizePhone_(u.phone), name: u.name, role: u.role, points: numFrom(u.points),
    tier: tierOf_(u, spend, rules), total_spend: spend, tier_mode: u.tier_mode === 'manual' ? 'manual' : 'auto', is_deleted: boolFrom(u.is_deleted), signup_blocked: isSignupBlocked_(u),
    default_address: u.default_address, department: u.department || '', status: u.status, last_login_at: u.last_login_at,
    created_at: u.created_at
  };
}

function adminUsersList(payload, token) {
  requireRole(token, ['admin']);
  payload = payload || {};
  var wantDeleted = boolFrom(payload.deleted);
  var rows = findAll('Users', function (u) {
    if (boolFrom(u.is_deleted) !== wantDeleted) return false;
    if (payload.role && u.role !== payload.role) return false;
    if (payload.search) {
      var q = String(payload.search).toLowerCase();
      return normalizePhone_(u.phone).indexOf(q) > -1 || String(u.name).toLowerCase().indexOf(q) > -1;
    }
    return true;
  }, true).sort(function (a, b) { return toDate(b.created_at) - toDate(a.created_at); });

  // อ่านออเดอร์ครั้งเดียวแล้วใช้ร่วมกันทุกแถว (คำนวณสดเสมอในหน้าแอดมิน)
  var spendMap = computeSpendByUser_(), rules = tierRules_();
  return ok(rows.map(function (u) { return publicUserAdmin_(u, spendMap, rules); }));
}

/** เพิ่มผู้ใช้โดยตรงจากหน้า admin (เช่น ให้สิทธิ์ staff ล่วงหน้าก่อนเจ้าตัว login เอง) */
function adminUsersCreate(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['phone']);
  var phone = String(payload.phone).trim();
  if (!isValidThaiPhone(phone)) throw new ApiError('E_INVALID_PAYLOAD', 'รูปแบบเบอร์โทรไม่ถูกต้อง', 'phone');
  var existing = findOne('Users', function (u) { return normalizePhone_(u.phone) === phone; });
  if (existing) throw new ApiError('E_INVALID_PAYLOAD', 'มีผู้ใช้เบอร์นี้อยู่แล้ว', 'phone');
  setSignupBlocked_(phone, false); // แอดมินเพิ่มเองโดยตั้งใจ = ปลดการห้ามสมัครของเบอร์ที่เคยลบไว้
  var role = ['customer', 'staff', 'manager', 'admin'].indexOf(payload.role) > -1 ? payload.role : 'customer';
  var user = insertRow('Users', {
    user_id: genId('USR'), phone: phone, name: String(payload.name || '').slice(0, 100), role: role,
    points: 0, tier: 'bronze', default_address: '', department: String(payload.department || '').slice(0, 100),
    status: 'active', last_login_at: ''
  });
  writeAudit(auth.user.user_id, auth.user.role, 'create', 'User', user.user_id, null, publicUserAdmin_(user));
  return ok(publicUserAdmin_(user), 'เพิ่มผู้ใช้แล้ว');
}

function adminUsersUpdateRole(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['user_id', 'role']);
  if (['customer', 'staff', 'manager', 'admin'].indexOf(payload.role) === -1) {
    throw new ApiError('E_INVALID_PAYLOAD', 'role ไม่ถูกต้อง', 'role');
  }
  // กันแอดมินลดสิทธิ์ตัวเอง (จะหลุดจากหน้าแอดมินทันทีเพราะ role เช็คสดทุกครั้ง) เหมือนที่กันการลบบัญชีตัวเองไว้แล้ว
  if (payload.user_id === auth.user.user_id && payload.role !== 'admin') {
    throw new ApiError('E_INVALID_PAYLOAD', 'ลดสิทธิ์บัญชีตัวเองไม่ได้ (จะทำให้ออกจากระบบแอดมินทันที) ให้แอดมินคนอื่นเปลี่ยนสิทธิ์ให้แทน');
  }
  var user = findOne('Users', function (u) { return u.user_id === payload.user_id; }, true);
  if (!user) throw new ApiError('E_INVALID_PAYLOAD', 'ไม่พบผู้ใช้', 'user_id');
  var updated = updateRowAt('Users', user.__row, { role: payload.role });
  writeAudit(auth.user.user_id, auth.user.role, 'update_role', 'User', payload.user_id, { role: user.role }, { role: payload.role });
  return ok(publicUserAdmin_(updated), 'เปลี่ยนสิทธิ์แล้ว');
}

function adminUsersSetStatus(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['user_id', 'status']);
  if (['active', 'suspended'].indexOf(payload.status) === -1) {
    throw new ApiError('E_INVALID_PAYLOAD', 'status ไม่ถูกต้อง', 'status');
  }
  if (payload.user_id === auth.user.user_id && payload.status === 'suspended') {
    throw new ApiError('E_INVALID_PAYLOAD', 'ระงับบัญชีตัวเองไม่ได้ (จะออกจากระบบทันที) ให้แอดมินคนอื่นระงับให้แทน');
  }
  var user = findOne('Users', function (u) { return u.user_id === payload.user_id; }, true);
  if (!user) throw new ApiError('E_INVALID_PAYLOAD', 'ไม่พบผู้ใช้', 'user_id');
  var updated = updateRowAt('Users', user.__row, { status: payload.status });
  if (payload.status === 'suspended') {
    findAll('Sessions', function (s) { return s.user_id === payload.user_id; }, true)
      .forEach(function (s) { updateRowAt('Sessions', s.__row, { revoked: true }); });
  }
  writeAudit(auth.user.user_id, auth.user.role, 'set_status', 'User', payload.user_id, { status: user.status }, { status: payload.status });
  return ok(publicUserAdmin_(updated), payload.status === 'suspended' ? 'ระงับบัญชีแล้ว' : 'เปิดใช้งานบัญชีแล้ว');
}

function adminUsersDelete(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['user_id']);
  if (payload.user_id === auth.user.user_id) throw new ApiError('E_INVALID_PAYLOAD', 'ลบบัญชีตัวเองไม่ได้');
  var user = findOne('Users', function (u) { return u.user_id === payload.user_id; }, true);
  if (!user) throw new ApiError('E_INVALID_PAYLOAD', 'ไม่พบผู้ใช้', 'user_id');
  softDelete('Users', 'user_id', payload.user_id);
  // ค่าเริ่มต้น = ห้ามสมัครใหม่ด้วยเบอร์เดิม เว้นแต่แอดมินเลือกอนุญาตตอนลบ
  var blocked = !boolFrom(payload.allow_signup);
  setSignupBlocked_(normalizePhone_(user.phone), blocked);
  findAll('Sessions', function (s) { return s.user_id === payload.user_id; }, true)
    .forEach(function (s) { updateRowAt('Sessions', s.__row, { revoked: true }); });
  writeAudit(auth.user.user_id, auth.user.role, 'delete', 'User', payload.user_id, null, { signup_blocked: blocked });
  return ok({ signup_blocked: blocked }, 'ลบผู้ใช้แล้ว');
}
