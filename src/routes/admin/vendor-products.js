/**
 * Store-specific product management (Phase 5).
 *
 * Mounted at /api/admin/vendors, so every write URL names the store:
 *   PUT    /api/admin/vendors/:vendorId/products/:productId
 *   PUT    /api/admin/vendors/:vendorId/products/:productId/status
 *   DELETE /api/admin/vendors/:vendorId/products/:productId
 *
 * Ownership is enforced in SQL, not in the frontend: every statement carries
 * `WHERE id = ? AND vendor_id = ?`, so a crafted request can never modify a
 * product belonging to another store. Historical order items are never
 * touched — order_items keep their snapshots.
 */
const express = require('express');
const router = express.Router();
const db = require('../../db');
const audit = require('../../audit');
const queries = require('./admin-queries');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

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

function loadVendorProduct(vendorId, productId) {
  const vendor = db.findVendorById(vendorId);
  if (!vendor) return { error: 'فروشنده یافت نشد', status: 404 };
  const product = db.findProductById(productId);
  if (!product) return { error: 'محصول یافت نشد', status: 404 };
  if (product.vendor_id !== vendorId) {
    return { error: 'این محصول به این فروشنده تعلق ندارد', status: 403 };
  }
  return { vendor, product };
}

// PUT /api/admin/vendors/:vendorId/products/:productId
router.put('/:vendorId/products/:productId', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  const productId = Number(req.params.productId);
  const loaded = loadVendorProduct(vendorId, productId);
  if (loaded.error) {
    if (loaded.status === 403) {
      await audit.record({
        actorUserId: req.user.id, actorRole: req.user.role,
        action: 'admin.product.update', entityType: 'product', entityId: productId,
        success: false,
        description: `تلاش ادمین برای ویرایش محصول ${productId} از مسیر فروشنده ${vendorId} (محصول متعلق به فروشنده دیگر)`
      }, req);
    }
    return res.status(loaded.status).json({ error: loaded.error });
  }
  const { vendor, product: existing } = loaded;

  const { name, description, price, quantity, category, isActive } = req.body;
  if (name !== undefined && !isNonEmptyString(name)) {
    return res.status(400).json({ error: 'نام محصول نامعتبر است' });
  }
  const parsedPrice = price !== undefined ? parsePrice(price) : undefined;
  if (price !== undefined && parsedPrice === null) {
    return res.status(400).json({ error: 'قیمت باید عدد صحیح نامنفی باشد' });
  }
  const parsedQuantity = quantity !== undefined ? parseQuantity(quantity) : undefined;
  if (quantity !== undefined && parsedQuantity === null) {
    return res.status(400).json({ error: 'موجودی باید عدد صحیح نامنفی باشد' });
  }
  if (category !== undefined && category !== null) {
    if (typeof category !== 'string' || category.length > 100) {
      return res.status(400).json({ error: 'دسته‌بندی نامعتبر است' });
    }
  }
  if (description !== undefined && description !== null && typeof description !== 'string') {
    return res.status(400).json({ error: 'توضیحات نامعتبر است' });
  }
  if (isActive !== undefined && typeof isActive !== 'boolean') {
    return res.status(400).json({ error: 'وضعیت محصول نامعتبر است' });
  }

  const updates = {};
  if (name !== undefined) updates.name = String(name).trim();
  if (description !== undefined) updates.description = String(description || '');
  if (parsedPrice !== undefined) updates.price = parsedPrice;
  if (parsedQuantity !== undefined) updates.quantity = parsedQuantity;
  if (category !== undefined) updates.category = category ? String(category).trim() : null;
  if (isActive !== undefined) updates.is_active = isActive ? 1 : 0;

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'هیچ فیلدی برای بروزرسانی ارسال نشده است' });
  }

  try {
    const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
    const info = db.getDb().prepare(`
      UPDATE products
      SET ${setClauses.join(', ')},
          last_modified_by_role = 'admin',
          last_modified_by_user_id = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND vendor_id = ?
    `).run(...Object.values(updates), req.user.id, productId, vendorId);

    if (info.changes === 0) {
      return res.status(404).json({ error: 'محصول یافت نشد' });
    }

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.product.update', entityType: 'product', entityId: productId,
      success: true,
      description: `بروزرسانی محصول «${existing.name}» فروشگاه «${vendor.business_name}» توسط ادمین`,
      previousValues: {
        name: existing.name, price: existing.price, quantity: existing.quantity,
        is_active: existing.is_active, category: existing.category
      },
      newValues: updates
    }, req);

    res.json({ success: true, product: queries.getAdminProductDetail(productId) });
  } catch (err) {
    console.error('Error updating admin product:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/vendors/:vendorId/products/:productId/status
router.put('/:vendorId/products/:productId/status', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  const productId = Number(req.params.productId);
  const { isActive } = req.body;

  if (typeof isActive !== 'boolean') {
    return res.status(400).json({ error: 'وضعیت محصول نامعتبر است' });
  }

  const loaded = loadVendorProduct(vendorId, productId);
  if (loaded.error) {
    if (loaded.status === 403) {
      await audit.record({
        actorUserId: req.user.id, actorRole: req.user.role,
        action: 'admin.product.status', entityType: 'product', entityId: productId,
        success: false,
        description: `تلاش ناموفق تغییر وضعیت محصول ${productId} از مسیر فروشنده ${vendorId}`
      }, req);
    }
    return res.status(loaded.status).json({ error: loaded.error });
  }
  const { vendor, product: existing } = loaded;

  try {
    const info = db.getDb().prepare(`
      UPDATE products
      SET is_active = ?, last_modified_by_role = 'admin',
          last_modified_by_user_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND vendor_id = ?
    `).run(isActive ? 1 : 0, req.user.id, productId, vendorId);

    if (info.changes === 0) return res.status(404).json({ error: 'محصول یافت نشد' });

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.product.status', entityType: 'product', entityId: productId,
      success: true,
      description: `تغییر وضعیت محصول «${existing.name}» فروشگاه «${vendor.business_name}» به ${isActive ? 'فعال' : 'غیرفعال'}`,
      previousValues: { is_active: existing.is_active },
      newValues: { is_active: isActive ? 1 : 0 }
    }, req);

    res.json({ success: true, product: queries.getAdminProductDetail(productId) });
  } catch (err) {
    console.error('Error updating product status:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/admin/vendors/:vendorId/products/:productId
// Historical order items are never deleted: their snapshots keep name/price.
router.delete('/:vendorId/products/:productId', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  const productId = Number(req.params.productId);

  const loaded = loadVendorProduct(vendorId, productId);
  if (loaded.error) {
    if (loaded.status === 403) {
      await audit.record({
        actorUserId: req.user.id, actorRole: req.user.role,
        action: 'admin.product.delete', entityType: 'product', entityId: productId,
        success: false,
        description: `تلاش ناموفق حذف محصول ${productId} از مسیر فروشنده ${vendorId}`
      }, req);
    }
    return res.status(loaded.status).json({ error: loaded.error });
  }
  const { vendor, product: existing } = loaded;

  const orderItemCount = db.getDb().prepare(
    'SELECT COUNT(*) AS count FROM order_items WHERE product_id = ?'
  ).get(productId).count;

  try {
    const info = db.getDb().prepare(`
      DELETE FROM products WHERE id = ? AND vendor_id = ?
    `).run(productId, vendorId);

    if (info.changes === 0) return res.status(404).json({ error: 'محصول یافت نشد' });

    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.product.delete', entityType: 'product', entityId: productId,
      success: true,
      description: `حذف محصول «${existing.name}» فروشگاه «${vendor.business_name}»${orderItemCount ? ` (${orderItemCount} آیتم سفارش تاریخی نگه داشته شد)` : ''}`,
      previousValues: {
        name: existing.name, price: existing.price, quantity: existing.quantity,
        is_active: existing.is_active, vendor_id: existing.vendor_id
      },
      newValues: null
    }, req);

    res.json({ success: true, message: 'محصول حذف شد', affectedOrderItems: orderItemCount });
  } catch (err) {
    console.error('Error deleting admin product:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
