const express = require('express');
const router = express.Router();
const db = require('../db');
const audit = require('../audit');
const { generateToken, hashPassword, comparePassword } = require('../middleware/auth');

// POST register new user
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role, location } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Missing required fields: name, email, password' });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Check if user already exists
    const existingUser = db.findUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    // Hash password
    const passwordHash = await hashPassword(password);

    // Default role is customer, only allow customer or vendor role on registration
    const userRole = (role === 'vendor') ? 'vendor' : 'customer';

    // Create user
    const user = db.createUser(name, email, passwordHash, userRole);

    // Optional residential location, collected during registration with the
    // customer's consent. Stored separately from vendor business locations.
    // Invalid coordinates are ignored rather than failing registration.
    let savedLocation = null;
    if (userRole === 'customer' && location && location.latitude != null && location.longitude != null) {
      const lat = Number(location.latitude);
      const lng = Number(location.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) &&
          lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        savedLocation = db.upsertCustomerLocation(
          user.id, lat, lng, location.address, location.city
        );
      }
    }

    // Generate token
    const token = generateToken({ id: user.id, role: user.role });

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      location: savedLocation,
      token
    });
  } catch (err) {
    console.error('Error registering user:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST login user
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Missing required fields: email, password' });
    }

    // Find user
    const user = db.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Compare password
    const isValid = await comparePassword(password, user.password_hash);
    if (!isValid) {
      if (user.role === 'admin') {
        await audit.record({
          actorUserId: user.id, actorRole: user.role,
          action: 'admin.login', entityType: 'user', entityId: user.id,
          success: false, description: 'ورود ناموفق مدیر (رمز عبور نادرست)'
        }, req);
      }
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Get vendor ID if user is a vendor
    let vendorId = null;
    if (user.role === 'vendor') {
      const vendor = db.findVendorByUserId(user.id);
      if (vendor) {
        vendorId = vendor.id;
      }
    }

    // Generate token
    const token = generateToken({ id: user.id, role: user.role, vendorId });

    // Audit successful administrator login (Phase 9 requirement).
    if (user.role === 'admin') {
      await audit.record({
        actorUserId: user.id, actorRole: user.role,
        action: 'admin.login', entityType: 'user', entityId: user.id,
        success: true, description: 'ورود مدیر به سیستم'
      }, req);
    }

    res.json({
      success: true,
      message: 'Login successful',
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      token
    });
  } catch (err) {
    console.error('Error logging in:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST register vendor (requires approval)
router.post('/vendor/register', async (req, res) => {
  try {
    const { name, email, password, businessName, description, phone, latitude, longitude, address } = req.body;

    if (!name || !email || !password || !businessName) {
      return res.status(400).json({ error: 'Missing required fields: name, email, password, businessName' });
    }

    // Check if user already exists
    const existingUser = db.findUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    // Hash password
    const passwordHash = await hashPassword(password);

    // Create user with vendor role
    const user = db.createUser(name, email, passwordHash, 'vendor');

    // Create vendor entry with pending approval
    const vendor = db.createVendor(
      user.id,
      businessName,
      description || '',
      phone || '',
      latitude || null,
      longitude || null,
      address || ''
    );

    // Update approval status to pending
    db.updateVendorApproval(vendor.id, 'pending');

    // Add to vendor history
    db.addVendorHistory(vendor.id, 'created', 'Vendor registration submitted for approval');

    // Generate token
    const token = generateToken({ id: user.id, role: user.role, vendorId: vendor.id });

    res.status(201).json({
      success: true,
      message: 'Vendor registration submitted. Awaiting admin approval.',
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      vendor: { id: vendor.id, businessName: vendor.businessName, approvalStatus: 'pending' },
      token
    });
  } catch (err) {
    console.error('Error registering vendor:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET current user profile (requires auth)
router.get('/me', (req, res) => {
  // This will be protected by authenticateToken middleware
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  const jwt = require('jsonwebtoken');
  jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret_key_here', (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token.' });
    }

    const user = db.findUserById(decoded.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    let vendor = null;
    if (user.role === 'vendor') {
      vendor = db.findVendorByUserId(user.id);
    }

    // The customer's own residential location (never another customer's).
    let location = null;
    if (user.role === 'customer') {
      location = db.findCustomerLocationByUserId(user.id);
    }

    res.json({
      success: true,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      vendor,
      location
    });
  });
});

module.exports = router;