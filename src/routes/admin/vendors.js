/**
 * Admin vendor management. Preserves the existing approval/rejection
 * workflows and adds search, filtering, suspension/reactivation and a full
 * detail view (business + owner info, products, orders, activity history).
 * Every sensitive action is confirmed on the client and audit-logged here.
 */
const express = require('express');
const router = express.Router();
const db = require('../../db');
const audit = require('../../audit');
const queries = require('./admin-queries');
const { notify } = require('./notifications');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

const ALLOWED_STATUS_FILTERS = ['pending', 'approved', 'rejected', 'suspended'];

// GET /api/admin/vendors — approved vendors (existing behavior) + search/pagination
router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, ...queries.getAdminVendors({
      status: req.query.status || 'approved',
      search: req.query.search,
      page: req.query.page, limit: req.query.limit, sort: req.query.sort
    })});
  } catch (err) {
    console.error('Error fetching vendors:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/vendors/status/:status
router.get('/status/:status', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const status = req.params.status;
    if (!ALLOWED_STATUS_FILTERS.includes(status)) {
      return res.status(400).json({ error: 'Invalid status filter' });
    }
    res.json({ success: true, ...queries.getAdminVendors({
      status, search: req.query.search,
      page: req.query.page, limit: req.query.limit, sort: req.query.sort
    })});
  } catch (err) {
    console.error('Error fetching vendors by status:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/vendors/:vendorId — full detail (products, orders, history)
router.get('/:vendorId', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const vendorId = Number(req.params.vendorId);
    const result = queries.getAdminVendorDetail(vendorId);
    if (!result) return res.status(404).json({ error: 'Vendor not found' });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('Error fetching vendor:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/vendors/:vendorId/approve — existing workflow, now audit-logged
router.put('/:vendorId/approve', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const vendorId = Number(req.params.vendorId);
    const vendor = db.findVendorById(vendorId);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    if (vendor.approval_status === 'approved') {
      return res.status(400).json({ error: 'فروشنده از قبل تأیید شده است' });
    }

    db.updateVendorApproval(vendorId, 'approved');
    db.addVendorHistory(vendorId, 'approved', 'Vendor approved by admin');
    db.getDb().prepare(`
      UPDATE vendors SET suspended_at = NULL WHERE id = ?
    `).run(vendorId);

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.vendor.approve', entityType: 'vendor', entityId: vendorId,
      success: true,
      description: `تأیید فروشنده «${vendor.business_name}»`,
      previousValues: { approval_status: vendor.approval_status },
      newValues: { approval_status: 'approved' }
    }, req);

    res.json({ success: true, message: 'Vendor approved successfully' });
  } catch (err) {
    console.error('Error approving vendor:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/vendors/:vendorId/reject — existing workflow, now audit-logged
router.put('/:vendorId/reject', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const vendorId = Number(req.params.vendorId);
    const vendor = db.findVendorById(vendorId);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    if (vendor.approval_status === 'rejected') {
      return res.status(400).json({ error: 'فروشنده از قبل رد شده است' });
    }

    db.updateVendorApproval(vendorId, 'rejected');
    db.addVendorHistory(vendorId, 'rejected', 'Vendor rejected by admin');

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.vendor.reject', entityType: 'vendor', entityId: vendorId,
      success: true,
      description: `رد فروشنده «${vendor.business_name}»`,
      previousValues: { approval_status: vendor.approval_status },
      newValues: { approval_status: 'rejected' }
    }, req);

    res.json({ success: true, message: 'Vendor rejected successfully' });
  } catch (err) {
    console.error('Error rejecting vendor:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/vendors/:vendorId/suspend — approved store taken offline
router.put('/:vendorId/suspend', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const vendorId = Number(req.params.vendorId);
    const reason = req.body && req.body.reason;
    const reasonText = typeof reason === 'string' && reason.length > 0 && reason.length <= 300
      ? reason.trim() : null;

    const vendor = db.findVendorById(vendorId);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    if (vendor.approval_status !== 'approved') {
      return res.status(400).json({ error: 'فروشنده تأیید شده نیست' });
    }

    db.updateVendorApproval(vendorId, 'suspended');
    db.getDb().prepare(`
      UPDATE vendors SET suspended_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(vendorId);
    db.addVendorHistory(vendorId, 'suspended', 'Vendor suspended by admin');

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.vendor.suspend', entityType: 'vendor', entityId: vendorId,
      success: true,
      description: `تعلیق فروشنده «${vendor.business_name}»${reasonText ? ' — دلیل: ' + reasonText : ''}`,
      previousValues: { approval_status: 'approved' },
      newValues: { approval_status: 'suspended', reason: reasonText }
    }, req);

    res.json({ success: true, message: 'فروشنده تعلیق شد' });
  } catch (err) {
    console.error('Error suspending vendor:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/vendors/:vendorId/reactivate — suspended store back online
router.put('/:vendorId/reactivate', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const vendorId = Number(req.params.vendorId);
    const vendor = db.findVendorById(vendorId);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    if (vendor.approval_status !== 'suspended') {
      return res.status(400).json({ error: 'فروشنده تعلیق نشده است' });
    }

    db.updateVendorApproval(vendorId, 'approved');
    db.getDb().prepare(`
      UPDATE vendors SET suspended_at = NULL WHERE id = ?
    `).run(vendorId);
    db.addVendorHistory(vendorId, 'reactivated', 'Vendor reactivated by admin');

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.vendor.reactivate', entityType: 'vendor', entityId: vendorId,
      success: true,
      description: `فعال‌سازی مجدد فروشنده «${vendor.business_name}»`,
      previousValues: { approval_status: 'suspended' },
      newValues: { approval_status: 'approved' }
    }, req);

    res.json({ success: true, message: 'فروشنده دوباره فعال شد' });
  } catch (err) {
    console.error('Error reactivating vendor:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
