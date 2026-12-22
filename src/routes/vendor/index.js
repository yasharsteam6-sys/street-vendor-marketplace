const express = require('express');
const router = express.Router();
const db = require('../../db');
const { authenticateToken, authorizeApprovedVendor } = require('../../middleware/auth');

// GET vendor's products
router.get('/products', authenticateToken, authorizeApprovedVendor, async (req, res) => {
  try {
    const products = db.findProductsByVendorId(req.user.vendorId);
    res.json({ success: true, products });
  } catch (err) {
    console.error('Error fetching products:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Price must be a non-negative integer of rials, quantity a non-negative
// integer. Same bounds the admin routes enforce, so a product created by a
// vendor can never carry data the admin product tools would reject.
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

// POST create product
router.post('/products', authenticateToken, authorizeApprovedVendor, async (req, res) => {
  try {
    const {
      name,
      description,
      price,
      image,
      quantity,
      category
    } = req.body;
    const { vendorId } = req.user;

    if (!isNonEmptyString(name)) {
      return res.status(400).json({ error: 'نام محصول الزامی است' });
    }
    const parsedPrice = parsePrice(price);
    if (parsedPrice === null) {
      return res.status(400).json({ error: 'قیمت باید عدد صحیح نامنفی باشد' });
    }
    const parsedQuantity = parseQuantity(quantity);
    if (parsedQuantity === null) {
      return res.status(400).json({ error: 'موجودی باید عدد صحیح نامنفی باشد' });
    }

    const product = db.createProduct(
      vendorId,
      name.trim(),
      typeof description === 'string' ? description : '',
      parsedPrice,
      typeof image === 'string' ? image : '',
      parsedQuantity,
      1,
      typeof category === 'string' && category.trim() ? category.trim() : null
    );

    res.status(201).json({ success: true, product });
  } catch (err) {
    console.error('Error creating product:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT update product (name, description, price, quantity, image, category)
// The vendor dashboard edit form sends the full product payload, so every
// editable field is applied here — not just quantity.
router.put('/products/:productId', authenticateToken, authorizeApprovedVendor, async (req, res) => {
  try {
    const { productId } = req.params;
    const { vendorId } = req.user;
    const { name, description, price, quantity, image, category } = req.body;

    const existing = db.findProductById(productId);
    if (!existing) {
      return res.status(404).json({ error: 'محصول یافت نشد' });
    }
    // Ownership: the product must belong to the signed-in vendor's store.
    if (existing.vendor_id !== vendorId) {
      return res.status(403).json({ error: 'این محصول به فروشگاه شما تعلق ندارد' });
    }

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

    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (description !== undefined) updates.description = String(description || '');
    if (parsedPrice !== undefined) updates.price = parsedPrice;
    if (parsedQuantity !== undefined) updates.quantity = parsedQuantity;
    if (image !== undefined) updates.image = String(image || '');
    if ( category !== undefined) updates.category = category ? String(category).trim() : null;

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'هیچ فیلدی برای بروزرسانی ارسال نشده است' });
    }

    const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
    const info = db.getDb().prepare(`
      UPDATE products
      SET ${setClauses.join(', ')},
          last_modified_by_role = 'vendor',
          last_modified_by_user_id = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND vendor_id = ?
    `).run(...Object.values(updates), req.user.id, productId, vendorId);

    if (info.changes === 0) {
      return res.status(404).json({ error: 'محصول یافت نشد' });
    }

    const product = db.findProductById(productId);
    res.json({ success: true, product });
  } catch (err) {
    console.error('Error updating product:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT update product status (active/inactive)
router.put('/products/:productId/status', authenticateToken, authorizeApprovedVendor, async (req, res) => {
  try {
    const { productId } = req.params;
    const { vendorId } = req.user;
    const { isActive } = req.body;

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'وضعیت محصول نامعتبر است' });
    }

    const existing = db.findProductById(productId);
    if (!existing) {
      return res.status(404).json({ error: 'محصول یافت نشد' });
    }
    if (existing.vendor_id !== vendorId) {
      return res.status(403).json({ error: 'این محصول به فروشگاه شما تعلق ندارد' });
    }

    const result = db.updateProductStatus(productId, isActive ? 1 : 0);
    res.json({ success: true, product: result });
  } catch (err) {
    console.error('Error updating product status:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE product
// Historical order items are never deleted: their snapshots keep name/price.
router.delete('/products/:productId', authenticateToken, authorizeApprovedVendor, async (req, res) => {
  try {
    const { productId } = req.params;
    const { vendorId } = req.user;

    const existing = db.findProductById(productId);
    if (!existing) {
      return res.status(404).json({ error: 'محصول یافت نشد' });
    }
    if (existing.vendor_id !== vendorId) {
      return res.status(403).json({ error: 'این محصول به فروشگاه شما تعلق ندارد' });
    }

    const info = db.getDb().prepare('DELETE FROM products WHERE id = ? AND vendor_id = ?')
      .run(productId, vendorId);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'محصول یافت نشد' });
    }

    res.json({ success: true, message: 'محصول حذف شد' });
  } catch (err) {
    console.error('Error deleting product:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET vendor location
router.get('/location', authenticateToken, authorizeApprovedVendor, async (req, res) => {
  try {
    const { vendorId } = req.user;
    const vendor = db.findVendorById(vendorId);
    if (!vendor) {
      return res.status(404).json({ error: 'Vendor not found' });
    }
    res.json({ success: true, location: {
      latitude: vendor.latitude,
      longitude: vendor.longitude,
      address: vendor.address
    } });
  } catch (err) {
    console.error('Error fetching vendor location:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT update vendor location (GPS or manual)
router.put('/location', authenticateToken, authorizeApprovedVendor, async (req, res) => {
  try {
    const { vendorId } = req.user;
    const { latitude, longitude, address } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'Missing required fields: latitude and longitude' });
    }

    db.updateVendorLocation(vendorId, latitude, longitude, address || '');
    const vendor = db.findVendorById(vendorId);

    res.json({ success: true, location: {
      latitude: vendor.latitude,
      longitude: vendor.longitude,
      address: vendor.address
    } });
  } catch (err) {
    console.error('Error updating vendor location:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;