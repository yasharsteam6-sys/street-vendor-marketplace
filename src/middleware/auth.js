const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('../db');

// Generate JWT token for a user
function generateToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, vendorId: user.vendorId },
    process.env.JWT_SECRET || 'your_jwt_secret_key_here',
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
}

// Hash password using bcrypt
async function hashPassword(password) {
  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 10;
  return await bcrypt.hash(password, saltRounds);
}

// Compare password
async function comparePassword(candidatePassword, hash) {
  return await bcrypt.compare(candidatePassword, hash);
}

// Auth middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret_key_here', (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token.' });
    }
    req.user = decoded;
    next();
  });
}

// Role middleware
function authorizeRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
    }
    next();
  }
}

// Vendor ownership middleware
function authorizeVendor(req, res, next) {
  if (!req.user || req.user.role !== 'vendor') {
    return res.status(403).json({ error: 'Access denied. Vendor role required.' });
  }
  next();
}

// Vendor approval middleware - vendor must be approved by admin before acting
function authorizeApprovedVendor(req, res, next) {
  if (!req.user || req.user.role !== 'vendor') {
    return res.status(403).json({ error: 'Access denied. Vendor role required.' });
  }
  const db = require('../db');
  const vendor = db.findVendorByUserId(req.user.id);
  if (!vendor) {
    return res.status(403).json({ error: 'Vendor profile not found.' });
  }
  if (vendor.approval_status !== 'approved') {
    return res.status(403).json({ error: 'Vendor not approved by admin yet.' });
  }
  req.user.vendorId = vendor.id;
  next();
}

// Optional auth: resolve the Bearer token when present, stay silent for
// guests. Used by public catalog/recommendation routes so one endpoint can
// serve anonymous visitors and authenticated customers.
function optionalAuthenticate(req, _res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return next();

  jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret_key_here', (err, decoded) => {
    if (!err) req.user = decoded;
    next();
  });
}

// Customer-only middleware
function authorizeCustomer(req, res, next) {
  if (!req.user || req.user.role !== 'customer') {
    return res.status(403).json({ error: 'Access denied. Customer role required.' });
  }
  next();
}

// Admin-only middleware
function authorizeAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Admin role required.' });
  }
  next();
}

module.exports = {
  generateToken,
  hashPassword,
  comparePassword,
  authenticateToken,
  optionalAuthenticate,
  authorizeRole,
  authorizeVendor,
  authorizeApprovedVendor,
  authorizeCustomer,
  authorizeAdmin
};