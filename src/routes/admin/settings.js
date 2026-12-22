/**
 * Admin settings.
 *
 * Settings are only stored for configuration that genuinely exists today
 * (notification toggles). No fake users or roles are created: the
 * role-based-access-control surface is documented as read-only capability
 * metadata describing the existing single admin role, ready to be extended
 * later without weakening current authorization.
 */
const express = require('express');
const router = express.Router();
const db = require('../../db');
const audit = require('../../audit');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

const SETTING_KEYS = new Set([
  'notifications.pending_vendors',
  'notifications.store_all_unavailable',
  'notifications.failed_operations'
]);

const DEFAULTS = {
  'notifications.pending_vendors': 'enabled',
  'notifications.store_all_unavailable': 'enabled',
  'notifications.failed_operations': 'enabled'
};

function getSettingValue(key) {
  const row = db.getDb().prepare('SELECT value FROM admin_settings WHERE key = ?').get(key);
  return row ? row.value : (DEFAULTS[key] || null);
}

function getAllSettings() {
  const out = {};
  for (const key of SETTING_KEYS) out[key] = getSettingValue(key);
  return out;
}

// GET /api/admin/settings
router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({
      success: true,
      settings: getAllSettings(),
      // Capability metadata only — no users or roles are created.
      roles: [
        { name: 'super_admin', label: 'مدیر ارشد', description: 'دسترسی کامل (نقش فعلی ادمین)', active: true },
        { name: 'vendor_manager', label: 'مدیر فروشندگان', description: 'مدیریت فروشندگان و تأیید درخواست‌ها', active: false },
        { name: 'product_manager', label: 'مدیر محصولات', description: 'مدیریت محصولات همه فروشگاه‌ها', active: false },
        { name: 'order_manager', label: 'مدیر سفارش‌ها', description: 'مشاهده و تغییر وضعیت سفارش‌ها', active: false },
        { name: 'support_manager', label: 'مدیر پشتیبانی', description: 'مشاهده مشتریان و تاریخچه سفارش‌ها', active: false }
      ]
    });
  } catch (err) {
    console.error('Error fetching admin settings:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/settings
router.put('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const settings = req.body && typeof req.body.settings === 'object' ? req.body.settings : {};
    const changes = {};
    for (const [key, value] of Object.entries(settings)) {
      if (!SETTING_KEYS.has(key)) continue;
      const normalized = value === 'enabled' || value === true ? 'enabled' : 'disabled';
      const before = getSettingValue(key);
      if (before === normalized) continue;
      db.getDb().prepare(`
        INSERT INTO admin_settings (key, value, updated_by, updated_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value,
          updated_by = excluded.updated_by, updated_at = excluded.updated_at
      `).run(key, normalized, req.user.id);
      changes[key] = { from: before, to: normalized };
    }
    if (Object.keys(changes).length) {
      await audit.record({
        actorUserId: req.user.id, actorRole: req.user.role,
        action: 'admin.settings.update', entityType: 'setting',
        success: true,
        description: 'بروزرسانی تنظیمات مدیریت',
        previousValues: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])),
        newValues: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.to]))
      }, req);
    }
    res.json({ success: true, settings: getAllSettings(), changes });
  } catch (err) {
    console.error('Error updating admin settings:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
