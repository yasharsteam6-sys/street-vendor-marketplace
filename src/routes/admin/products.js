/**
 * Admin product management — store-specific and cross-store.
 *
 * Ownership is enforced in SQL, not in the frontend: every write statement
 * carries `WHERE vendor_id = ?` with the vendor taken from the validated
 * vendor path parameter, so a crafted request can never touch a product
 * belonging to another store. Deleting a product never deletes or alters
 * historical order items — order_items keep their snapshots.
 */

const express = require('express');
const router = express.Router();
const db = require('../../db');
const audit = require('../../audit');
const queries = require('./admin-queries');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

// Price must be a non-negative integer in rials; quantity a non-negative integer.
// These bounds are enforced on the backend before any write.
const MAX_PRICE = 9_999_999_999;
const MAX_QUANTITY = 1_000_000;

function parsePrice(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > MAX_PRICE) return null;
  return n;
}

function parseQuantity(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > MAX_QUANTITY) return null;
  return n;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 300;
}

// Validate that a vendor exists. Optionally require an exact status.
function validateVendor(vendorId, requireStatus) {
  const vendor = db.findVendorById(vendorId);
  if (!vendor) return { error: 'فروشنده یافت نشد', status: 404 };
  if (requireStatus && vendor.approval_status !== requireStatus) {
    return { error: `فروشنده در وضعیت ${requireStatus} نیست`, status: 400 };
  }
  return { vendor };
}

// GET /api/admin/products — all products, cross-store, with filters
router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const result = queries.getAdminProducts({
      vendorId: req.query.vendorId,
      search: req.query.search,
      category: req.query.category,
      availability: req.query.availability,
      page: req.query.page,
      limit: req.query.limit,
      sort: req.query.sort
    });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('Error fetching admin products:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/products/categories — category list for filters
router.get('/categories', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, categories: queries.getAdminCategories() });
  } catch (err) {
    console.error('Error fetching categories:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/products/:productId — single product detail
router.get('/:productId', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const product = queries.getAdminProductDetail(Number(req.params.productId));
    if (!product) return res.status(404).json({ error: 'محصول یافت نشد' });
    res.json({ success: true, product });
  } catch (err) {
    console.error('Error fetching admin product:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
