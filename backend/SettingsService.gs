/**
 * SettingsService.gs — admin.settings.* (อ่าน/แก้ค่าตั้งค่าร้าน) — เฉพาะ admin
 */

function adminSettingsGet(payload, token) {
  requireRole(token, ['admin']);
  return ok(getAllSettings());
}

function adminSettingsUpdate(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['settings']);
  var before = getAllSettings();
  assertLoyaltySettings_(before, payload.settings);
  Object.keys(payload.settings).forEach(function (key) {
    setSetting(key, String(payload.settings[key]));
  });
  writeAudit(auth.user.user_id, auth.user.role, 'update_settings', 'Settings', '', before, payload.settings);
  return ok(getAllSettings(), 'บันทึกการตั้งค่าแล้ว');
}

/** กันตั้งเกณฑ์ Tier/อัตราแต้มผิด (ไม่ใช่ตัวเลข หรือ Gold ต่ำกว่า Silver) ซึ่งจะทำให้ Tier ของลูกค้าทุกคนเพี้ยนพร้อมกัน */
function assertLoyaltySettings_(current, changes) {
  var pick = function (key, def) { return changes[key] !== undefined ? changes[key] : (current[key] || def); };
  if (changes.points_per_baht !== undefined) {
    var rate = String(changes.points_per_baht).trim();
    if (rate === '' || !(Number(rate) >= 0)) throw new ApiError('E_INVALID_PAYLOAD', 'อัตราแต้มต่อบาทต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป', 'points_per_baht');
  }
  if (changes.tier_silver_spend !== undefined || changes.tier_gold_spend !== undefined) {
    var silver = Number(pick('tier_silver_spend', 5000)), gold = Number(pick('tier_gold_spend', 10000));
    if (!(silver >= 1) || !(gold > silver)) throw new ApiError('E_INVALID_PAYLOAD', 'เกณฑ์ Tier ไม่ถูกต้อง: Silver ต้องตั้งแต่ 1 บาท และ Gold ต้องมากกว่า Silver', 'tier_gold_spend');
  }
}

/** อัปโหลดรูป QR การชำระเงินของร้าน (แสดงในหน้าชำระเงินของลูกค้า) — เก็บ URL ไว้ที่ setting payment_qr_url */
function adminSettingsUploadQr(payload, token) {
  var auth = requireRole(token, ['admin']);
  requireFields(payload, ['image_base64']);
  var url = uploadImageToDrive_(payload.image_base64, 'payment-qr-' + Date.now() + '.jpg', 'settings');
  setSetting('payment_qr_url', url, 'รูป QR ชำระเงินของร้าน (อัปโหลดจากหน้าตั้งค่า)');
  writeAudit(auth.user.user_id, auth.user.role, 'upload_payment_qr', 'Settings', '', null, { payment_qr_url: url });
  return ok({ payment_qr_url: url }, 'อัปโหลด QR ชำระเงินแล้ว');
}
