require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const { getMapConfig, getMapAllowedOrigins } = require('./config/map');
const db = require('./db');

// Ensure the customer_locations table exists on existing databases
// (idempotent migration; leaves all other data untouched).
db.createCustomerLocationTable();

// Admin management center migrations: audit_logs, admin_notifications,
// admin_settings tables plus guarded ADD COLUMN additions. All additive.
const { runMigrations } = require('./migrations');
runMigrations(db.getDb());

const app = express();

// Middleware
app.use(helmet({
  contentSecurityPolicy: getMapConfig().styleUrl ? {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com', 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://unpkg.com'],
      imgSrc: ["'self'", 'data:', 'blob:', ...getMapAllowedOrigins()],
      connectSrc: ["'self'", ...getMapAllowedOrigins()],
      workerSrc: ["'self'", 'blob:']
    }
  } : undefined
}));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(morgan('dev'));

// Serve static files
app.use(express.static(path.join(__dirname, '../public')));

// Serve the installed MapLibre GL assets to the browser
app.use('/vendor/maplibre-gl', express.static(path.join(__dirname, '../node_modules/maplibre-gl/dist')));

// API routes
const authRoutes = require('./routes/auth');
const adminDashboard = require('./routes/admin/dashboard');
const adminVendors = require('./routes/admin/vendors');
const adminVendorProducts = require('./routes/admin/vendor-products');
const adminProducts = require('./routes/admin/products');
const adminCustomers = require('./routes/admin/customers');
const adminOrders = require('./routes/admin/orders');
const adminMonitoring = require('./routes/admin/monitoring');
const adminReports = require('./routes/admin/reports');
const adminNotifications = require('./routes/admin/notifications');
const adminActivity = require('./routes/admin/activity');
const adminSettings = require('./routes/admin/settings');
const customerIndex = require('./routes/customer');
const vendorIndex = require('./routes/vendor');
const checkoutRoutes = require('./routes/checkout');
const recommendationsRoutes = require('./routes/customer/recommendations');

app.use('/api/auth', authRoutes);
app.use('/api/admin/dashboard', adminDashboard);
app.use('/api/admin/vendors', adminVendors);
app.use('/api/admin/vendors', adminVendorProducts);
app.use('/api/admin/products', adminProducts);
app.use('/api/admin/customers', adminCustomers);
app.use('/api/admin/orders', adminOrders);
app.use('/api/admin/monitoring', adminMonitoring);
app.use('/api/admin/reports', adminReports);
app.use('/api/admin/notifications', adminNotifications.router);
app.use('/api/admin/activity', adminActivity);
app.use('/api/admin/settings', adminSettings);
app.use('/api/customer', customerIndex);
app.use('/api/vendor', vendorIndex);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/customer', recommendationsRoutes);

// Map configuration for the browser (public Maps API key only)
app.get('/api/map/config', (req, res) => {
  const { provider, styleUrl, renderMode, attribution } = getMapConfig();
  if (!styleUrl) {
    return res.status(503).json({
      error: {
        code: 'MISSING_API_KEY',
        message: 'GEOAPIFY_API_KEY is not configured on the server'
      }
    });
  }
  res.json({ provider, styleUrl, renderMode, attribution });
});

// Basic health check route
app.get('/', (req, res) => {
  res.json({
    message: 'Street Vendor Marketplace API',
    version: '1.0.0',
    status: 'running'
  });
});

// API status route
app.get('/api/status', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

// Handle 404
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = app;