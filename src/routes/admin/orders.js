/**
 * Admin order management. Uses the existing order model and its existing
 * statuses (pending/completed/cancelled). No new payment or delivery states,
 * no transitions that conflict with existing business logic. Every admin
 * status change is validated on the backend and recorded in the audit log.
 */
const express = require('express');
const router = express.Router();
const db = require('../../db');
const audit = require('../../audit');
const queries = require('./admin-queries');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

const ALLOWED_STATUSES = queries.ORDER_STATUS_VALUES;
const STATUS_TEXT_FA = { pending: 'در انتظار', completed: 'تکمیل شده', cancelled: 'لغو شده' };

router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, ...queries.getAdminOrders({
      orderId: req.query.orderId, customerId: req.query.customerId,
      vendorId: req.query.vendorId, status: req.query.status,
      from: req.query.from, to: req.query.to, search: req.query.search,
      page: req.query.page, limit: req.query.limit, sort: req.query.sort
    })});
  } catch (err) {
    console.error('Error fetching admin orders:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/statuses', authenticateToken, authorizeRole('admin'), (req, res) => {
  res.json({ success: true, statuses: ALLOWED_STATUSES.map((s) => ({ value: s, label: STATUS_TEXT_FA[s] || s })) });
});

router.get('/:orderId', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const result = queries.getAdminOrderDetail(Number(req.params.orderId));
    if (!result) return res.status(404).json({ error: 'سفارش یافت نشد' });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('Error fetching admin order detail:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:orderId/status', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const parsedId = Number(req.params.orderId);
  const { status, note } = req.body;

  if (!ALLOWED_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'وضعیت نامعتبر است. وضعیت‌های مجاز: ' + ALLOWED_STATUSES.join('، ') });
  }
  const noteText = (note === undefined || note === null)
    ? null
    : (typeof note === 'string' && note.length <= 300 ? note.trim() : null);
  if (note !== undefined && note !== null && noteText === null) {
    return res.status(400).json({ error: 'یادداشت وضعیت نامعتبر است' });
  }

  const order = db.findOrderById(parsedId);
  if (!order) return res.status(404).json({ error: 'سفارش یافت نشد' });
  if (order.status === status) {
    return res.status(400).json({ error: 'سفارش از قبل در این وضعیت است' });
  }

  const info = db.getDb().prepare(`
    UPDATE orders SET status = ?, status_note = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(status, noteText, parsedId);

  if (info.changes === 0) return res.status(404).json({ error: 'سفارش یافت نشد' });

  await audit.record({
    actorUserId: req.user.id, actorRole: req.user.role,
    action: 'admin.order.status', entityType: 'order', entityId: parsedId,
    success: true,
    description: `تغییر وضعیت سفارش ${parsedId} از «${STATUS_TEXT_FA[order.status] || order.status}» به «${STATUS_TEXT_FA[status]}»${noteText ? ' — ' + noteText : ''}`,
    previousValues: { status: order.status },
    newValues: { status, note: noteText }
  }, req);

  res.json({ success: true, order: queries.getAdminOrderDetail(parsedId).order });
});

module.exports = router;
