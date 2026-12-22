const express = require('express');
const router = express.Router();
const db = require('../../db');
const { authenticateToken, optionalAuthenticate, authorizeCustomer } = require('../../middleware/auth');
const ordersRouter = require('./orders');

router.use('/orders', ordersRouter);

// GET products by vendor (for customer search/browsing)
// Public: guests must be able to browse the marketplace before signing up.
// Anonymous requests only ever receive products of *approved* vendors.
router.get('/products', optionalAuthenticate, async (req, res) => {
  try {
    const { vendorId } = req.query;
    let products;

    if (vendorId) {
      products = db.findProductsByVendorId(parseInt(vendorId));
      // A guest must never see products of a vendor that is not approved,
      // even when asking for that vendor explicitly.
      if (!req.user && products.length) {
        const vendor = db.findVendorById(parseInt(vendorId));
        if (!vendor || vendor.approval_status !== 'approved') {
          products = [];
        }
      }
    } else {
      products = db.getActiveCatalogProducts(!req.user);
    }

    res.json({ success: true, products });
  } catch (err) {
    console.error('Error fetching products:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET vendor by ID (for customer)
// Public read: anonymous visitors see *approved* vendors only.
// Suspended/pending/rejected vendors never surface to customers — including
// authenticated customers (Phase 4 requirement).
router.get('/vendors/:vendorId', optionalAuthenticate, async (req, res) => {
  try {
    const { vendorId } = req.params;
    const vendor = db.findVendorById(vendorId);
    if (!vendor) {
      return res.status(404).json({ error: 'Vendor not found' });
    }
    if (!req.user && vendor.approval_status !== 'approved') {
      return res.status(404).json({ error: 'Vendor not found' });
    }
    if (req.user && req.user.role === 'customer' && vendor.approval_status !== 'approved') {
      return res.status(404).json({ error: 'Vendor not found' });
    }
    res.json({ success: true, vendor });
  } catch (err) {
    console.error('Error fetching vendor:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST create checkout
router.post('/checkout', authenticateToken, authorizeCustomer, async (req, res) => {
  try {
    const { customerId, totalAmount } = req.body;

    if (!customerId || !totalAmount) {
      return res.status(400).json({ error: 'Missing required fields: customerId and totalAmount' });
    }

    const checkout = db.createCheckout(customerId, totalAmount);
    res.json({ success: true, checkout });
  } catch (err) {
    console.error('Error creating checkout:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET customer's checkouts
router.get('/checkout', authenticateToken, authorizeCustomer, async (req, res) => {
  try {
    const { customerId } = req.user;
    const checkouts = db.findCheckoutsByCustomerId(customerId);
    res.json({ success: true, checkouts });
  } catch (err) {
    console.error('Error fetching checkouts:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET the authenticated customer's own residential location.
// Only the caller's own record is returned — never another customer's.
router.get('/location', authenticateToken, authorizeCustomer, async (req, res) => {
  try {
    const location = db.findCustomerLocationByUserId(req.user.id);
    res.json({ success: true, location });
  } catch (err) {
    console.error('Error fetching customer location:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create or update the authenticated customer's own residential location.
// This is a *customer home* location and never writes to the vendors table.
router.put('/location', authenticateToken, authorizeCustomer, async (req, res) => {
  try {
    const { latitude, longitude, address, city } = req.body;

    if (latitude == null || longitude == null) {
      return res.status(400).json({ error: 'Missing required fields: latitude, longitude' });
    }
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'latitude and longitude must be numbers' });
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Coordinates are out of range' });
    }

    const location = db.upsertCustomerLocation(
      req.user.id, lat, lng, address, city
    );
    res.json({ success: true, location });
  } catch (err) {
    console.error('Error saving customer location:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Remove the authenticated customer's saved residential location. Recommendations
// then fall back to the general guest-style order.
router.delete('/location', authenticateToken, authorizeCustomer, async (req, res) => {
  try {
    const removed = db.deleteCustomerLocation(req.user.id);
    res.json({ success: true, removed });
  } catch (err) {
    console.error('Error deleting customer location:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;