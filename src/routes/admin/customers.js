/**
 * Admin customer management.
 *
 * Privacy: customer rows are selected with explicit column lists —
 * password_hash is never included. Residential customer coordinates
 * (customer_locations) are deliberately NOT exposed in these listings or
 * detail views; the only access path for them is the separate, audited
 * location endpoint below.
 */

const express = require('express');
const router = express.Router();
const db = require('../../db');
const audit = require('../../audit');
const queries = require('./admin-queries');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

// GET /api/admin/customers
router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const result = queries.getAdminCustomers({
      search: req.query.search,
      status: req.query.status,
      page: req.query.page,
      limit: req.query.limit,
      sort: req.query.sort
    });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('Error fetching admin customers:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/customers/:customerId — profile + order history
router.get('/:customerId', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const parsedId = Number(req.params.customerId);
    const result = queries.getAdminCustomerDetail(parsedId);
    if (!result) return res.status(404).json({ error: 'مشتری یافت نشد' });

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.customer.view', entityType: 'customer', entityId: parsedId,
      success: true, description: 'مشاهده جزئیات مشتری توسط ادمین'
    }, req);

    res.json({ success: true, ...result });
  } catch (err) {
    console.error('Error fetching admin customer:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/customers/:customerId/suspend
router.put('/:customerId/suspend', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const parsedId = Number(req.params.customerId);
  const reason = req.body && req.body.reason;
  const reasonText = typeof reason === 'string' && reason.length > 0 && reason.length <= 300
    ? reason.trim() : null;

  const user = db.findUserById(parsedId);
  if (!user) return res.status(404).json({ error: 'کاربر یافت نشد' });
  if (user.role !== 'customer') return res.status(400).json({ error: 'این کاربر مشتری نیست' });
  if (user.status === 'suspended') {
    return res.status(400).json({ error: 'این حساب از قبل تعلیق شده است' });
  }

  const info = db.getDb().prepare(`
    UPDATE users SET status = 'suspended', suspended_at = CURRENT_TIMESTAMP,
                     suspended_reason = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND role = 'customer'
  `).run(reasonText, parsedId);

  if (info.changes === 0) return res.status(404).json({ error: 'مشتری یافت نشد' });

  await audit.record({
    actorUserId: req.user.id, actorRole: req.user.role,
    action: 'admin.customer.suspend', entityType: 'customer', entityId: parsedId,
    success: true,
    description: `تعلیق حساب مشتری «${user.name}»${reasonText ? ' — دلیل: ' + reasonText : ''}`,
    previousValues: { status: user.status || 'active' },
    newValues: { status: 'suspended', suspended_reason: reasonText }
  }, req);

  res.json({ success: true, message: 'حساب مشتری تعلیق شد' });
});

// PUT /api/admin/customers/:customerId/reactivate
router.put('/:customerId/reactivate', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const parsedId = Number(req.params.customerId);
  const user = db.findUserById(parsedId);
  if (!user) return res.status(404).json({ error: 'کاربر یافت نشد' });
  if (user.role !== 'customer') return res.status(400).json({ error: 'این کاربر مشتری نیست' });
  if (user.status !== 'suspended') {
    return res.status(400).json({ error: 'این حساب تعلیق نشده است' });
  }

  const info = db.getDb().prepare(`
    UPDATE users SET status = 'active', suspended_at = NULL, suspended_reason = NULL,
                     updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND role = 'customer'
  `).run(parsedId);

  if (info.changes === 0) return res.status(400).json({ error: 'مشتری یافت نشد' });

  await audit.record({
    actorUserId: req.user.id, actorRole: req.user.role,
    action: 'admin.customer.reactivate', entityType: 'customer', entityId: parsedId,
    success: true,
    description: `فعال‌سازی مجدد حساب مشتری «${user.name}»`,
    previousValues: { status: 'suspended' },
    newValues: { status: 'active' }
  }, req);

  res.json({ success: true, message: 'حساب مشتری فعال شد' });
});

// GET /api/admin/customers/:customerId/location
// The only admin access path to a customer's residential coordinates.
// Justified, restricted and audited: every read is recorded.
router.get('/:customerId/location', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const parsedId = Number(req.params.customerId);
  const user = db.findUserById(parsedId);
  if (!user) return res.status(404).json({ error: 'کاربر یافت نشد' });
  if (user.role !== 'customer') return res.status(400).json({ error: 'این کاربر مشتری نیست' });

  const location = db.findCustomerLocationByUserId(parsedId);

  await audit.record({
    actorUserId: req.user.id, actorRole: req.user.role,
    action: 'admin.customer.location.view', entityType: 'customer', entityId: parsedId,
    success: true,
    description: location
      ? 'دسترسی ادمین به موقعیت مکانی مشتری'
      : 'دسترسی ادمین به موقعیت مکانی مشتری (موقعیتی ثبت نشده است)'
  }, req);

  res.json({ success: true, location });
});

module.exports = router;
