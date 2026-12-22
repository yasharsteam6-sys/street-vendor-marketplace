const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Ensure data directory exists
const dbPath = path.resolve(process.env.DB_PATH || './database.sqlite');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// Initialize database with WAL mode and foreign keys
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ============================================================
// USER OPERATIONS
// ============================================================

// Create a new user
function createUser(name, email, passwordHash, role) {
  const stmt = db.prepare(`
    INSERT INTO users (name, email, password_hash, role)
    VALUES (?, ?, ?, ?)
  `);
  const info = stmt.run(name, email, passwordHash, role);
  return { id: info.lastInsertRowid, name, email, role };
}

// Find user by email
function findUserByEmail(email) {
  const stmt = db.prepare('SELECT * FROM users WHERE email = ?');
  return stmt.get(email);
}

// Find user by ID
function findUserById(id) {
  const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
  return stmt.get(id);
}

// ============================================================
// VENDOR OPERATIONS
// ============================================================

// Create a new vendor (after approval)
function createVendor(userId, businessName, description, phone, latitude, longitude, address) {
  const stmt = db.prepare(`
    INSERT INTO vendors (user_id, business_name, description, phone, latitude, longitude, address, approval_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'approved')
  `);
  const info = stmt.run(userId, businessName, description, phone, latitude, longitude, address);
  return { id: info.lastInsertRowid, userId, businessName, approvalStatus: 'approved' };
}

// Find vendor by user ID
function findVendorByUserId(userId) {
  const stmt = db.prepare('SELECT * FROM vendors WHERE user_id = ?');
  return stmt.get(userId);
}

// Find vendor by ID (joined with the owner user so admin views show name/email).
// Columns are listed explicitly: u.* would expose the owner's password_hash
// through the public customer-facing vendor route.
function findVendorById(vendorId) {
  const stmt = db.prepare(`
    SELECT v.id, v.user_id, v.business_name, v.description, v.phone,
           v.latitude, v.longitude, v.address, v.approval_status,
           v.created_at, v.updated_at, u.name, u.email
    FROM vendors v
    LEFT JOIN users u ON u.id = v.user_id
    WHERE v.id = ?
  `);
  return stmt.get(vendorId);
}

// Update vendor approval status (admin only)
function updateVendorApproval(vendorId, status) {
  const stmt = db.prepare(`
    UPDATE vendors SET approval_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `);
  stmt.run(status, vendorId);
  return { vendorId, approvalStatus: status };
}

// Update vendor location (manual)
function updateVendorLocation(vendorId, latitude, longitude, address) {
  const stmt = db.prepare(`
    UPDATE vendors SET latitude = ?, longitude = ?, address = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `);
  stmt.run(latitude, longitude, address, vendorId);
  return { vendorId, latitude, longitude, address };
}

// Get vendors by approval status
function getVendorsByStatus(status) {
  const stmt = db.prepare(`
    SELECT v.id, v.user_id, v.business_name, v.description, v.phone,
           v.latitude, v.longitude, v.address, v.approval_status,
           v.created_at, v.updated_at, u.name, u.email
    FROM vendors v
    LEFT JOIN users u ON u.id = v.user_id
    WHERE v.approval_status = ?
    ORDER BY v.created_at DESC
  `);
  return stmt.all(status);
}

// Get approved vendors with owner info (admin "all vendors" view)
function getApprovedVendors() {
  return getVendorsByStatus('approved');
}

// Approved vendors with a live active-product count and one representative
// product image, for the homepage recommended-stores section. Single query:
// avoids one round-trip per store card.
// A suspended vendor must never surface here as an approved store.
function getApprovedStoresForRecommendations() {
  const stmt = db.prepare(`
    SELECT
      v.id, v.business_name, v.description, v.phone, v.latitude, v.longitude,
      v.address, v.approval_status, v.created_at,
      (SELECT COUNT(*) FROM products p
        WHERE p.vendor_id = v.id AND p.is_active = 1) AS product_count,
      (SELECT p2.image FROM products p2
        WHERE p2.vendor_id = v.id AND p2.is_active = 1
        ORDER BY p2.created_at ASC LIMIT 1) AS product_image
    FROM vendors v
    WHERE v.approval_status = 'approved'
    ORDER BY v.created_at ASC
  `);
  return stmt.all();
}

// ============================================================
// PRODUCT OPERATIONS
// ============================================================

// Create a new product
function createProduct(vendorId, name, description, price, image, quantity, isActive = 1, category = null) {
  const stmt = db.prepare(`
    INSERT INTO products (vendor_id, name, description, price, image, quantity, is_active, category)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(vendorId, name, description, price, image, quantity, isActive, category);
  return { id: info.lastInsertRowid, vendorId, name, price, quantity, isActive, category };
}

// Find products by vendor ID
function findProductsByVendorId(vendorId, activeOnly = true) {
  let query = 'SELECT * FROM products WHERE vendor_id = ?';
  let params = [vendorId];

  if (activeOnly) {
    query += ' AND is_active = 1';
  }

  const stmt = db.prepare(query);
  return stmt.all(...params);
}

// Public catalog rows: active products, joined to their vendors so anonymous
// visitors can be limited to *approved* vendors in a single query.
function getActiveCatalogProducts(approvedOnly) {
  const stmt = db.prepare(`
    SELECT p.* FROM products p
    JOIN vendors v ON v.id = p.vendor_id
    WHERE p.is_active = 1
      AND (? = 0 OR v.approval_status = 'approved')
    ORDER BY p.created_at ASC
  `);
  return stmt.all(approvedOnly ? 1 : 0);
}

// Find product by ID
function findProductById(productId) {
  const stmt = db.prepare('SELECT * FROM products WHERE id = ?');
  return stmt.get(productId);
}

// Update product quantity
function updateProductQuantity(productId, quantity) {
  const stmt = db.prepare(`
    UPDATE products SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `);
  stmt.run(quantity, productId);
  return { productId, quantity };
}

// Update product status
function updateProductStatus(productId, isActive) {
  const stmt = db.prepare(`
    UPDATE products SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `);
  stmt.run(isActive, productId);
  return { productId, isActive };
}

// ============================================================
// CHECKOUT OPERATIONS
// ============================================================

// Create a new checkout
function createCheckout(customerId, totalAmount) {
  const stmt = db.prepare(`
    INSERT INTO checkouts (customer_id, total_amount, status)
    VALUES (?, ?, 'pending')
  `);
  const info = stmt.run(customerId, totalAmount);
  return { id: info.lastInsertRowid, customerId, totalAmount, status: 'pending' };
}

// Find checkout by ID
function findCheckoutById(checkoutId) {
  const stmt = db.prepare('SELECT * FROM checkouts WHERE id = ?');
  return stmt.get(checkoutId);
}

// Find checkouts by customer ID
function findCheckoutsByCustomerId(customerId) {
  const stmt = db.prepare('SELECT * FROM checkouts WHERE customer_id = ? ORDER BY created_at DESC');
  return stmt.all(customerId);
}

// Update checkout status
function updateCheckoutStatus(checkoutId, status) {
  const stmt = db.prepare(`
    UPDATE checkouts SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `);
  stmt.run(status, checkoutId);
  return { checkoutId, status };
}

// ============================================================
// ORDER OPERATIONS
// ============================================================

// Create a new order (for a specific vendor)
function createOrder(checkoutId, customerId, vendorId, totalAmount) {
  const stmt = db.prepare(`
    INSERT INTO orders (checkout_id, customer_id, vendor_id, total_amount, status)
    VALUES (?, ?, ?, ?, 'pending')
  `);
  const info = stmt.run(checkoutId, customerId, vendorId, totalAmount);
  return { id: info.lastInsertRowid, checkoutId, customerId, vendorId, totalAmount, status: 'pending' };
}

// Find orders by checkout ID
function findOrdersByCheckoutId(checkoutId) {
  const stmt = db.prepare('SELECT * FROM orders WHERE checkout_id = ? ORDER by created_at DESC');
  return stmt.all(checkoutId);
}

// Find orders by vendor ID
function findOrdersByVendorId(vendorId) {
  const stmt = db.prepare('SELECT * FROM orders WHERE vendor_id = ? ORDER BY created_at DESC');
  return stmt.all(vendorId);
}

// Find order by ID
function findOrderById(orderId) {
  const stmt = db.prepare('SELECT * FROM orders WHERE id = ?');
  return stmt.get(orderId);
}

// Update order status
function updateOrderStatus(orderId, status) {
  const stmt = db.prepare(`
    UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `);
  stmt.run(status, orderId);
  return { orderId, status };
}

// ============================================================
// ORDER ITEM OPERATIONS
// ============================================================
// Create an order item
function createOrderItem(orderId, productId, productNameSnapshot, unitPriceSnapshot, quantity) {
  const subtotal = unitPriceSnapshot * quantity;
  const stmt = db.prepare(`
    INSERT INTO order_items (order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity, subtotal)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(orderId, productId, productNameSnapshot, unitPriceSnapshot, quantity, subtotal);
  return { id: info.lastInsertRowid, orderId, productId, productNameSnapshot, unitPriceSnapshot, quantity, subtotal };
}

// Find order items by order ID
function findOrderItemsByOrderId(orderId) {
  const stmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  return stmt.all(orderId);
}

// ============================================================
// AUDIT LOG OPERATIONS (append-only by design: no update/delete helpers)
// ============================================================

// Insert one audit event. Parameterized; columns match audit_logs exactly.
function insertAuditLog(fields) {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (
      event_id, actor_user_id, actor_role, action, entity_type, entity_id,
      success, description, previous_values, new_values, request_id, ip
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    fields.event_id, fields.actor_user_id, fields.actor_role, fields.action,
    fields.entity_type, fields.entity_id, fields.success, fields.description,
    fields.previous_values, fields.new_values, fields.request_id, fields.ip
  );
  return { id: info.lastInsertRowid, event_id: fields.event_id };
}

// Total event count — used by the activity overview and CSV export guard.
function getAuditLogCount(filters) {
  const where = [];
  const params = [];
  if (filters) {
    if (filters.action) { where.push('action = ?'); params.push(filters.action); }
    if (filters.entityType) { where.push('entity_type = ?'); params.push(filters.entityType); }
    if (filters.actorUserId) { where.push('actor_user_id = ?'); params.push(filters.actorUserId); }
    if (filters.success !== undefined && filters.success !== null && filters.success !== '') {
      where.push('success = ?'); params.push(filters.success === '0' || filters.success === false || filters.success === 0 ? 0 : 1);
    }
    if (filters.from) { where.push('created_at >= ?'); params.push(filters.from); }
    if (filters.to) { where.push('created_at <= ?'); params.push(filters.to); }
  }
  const sql = 'SELECT COUNT(*) AS count FROM audit_logs' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '');
  return db.prepare(sql).get(...params).count;
}

// Paginated, filtered audit events, newest first.
function getAuditLogs({ page = 1, limit = 25, action, entityType, actorUserId, success, from, to } = {}) {
  const where = [];
  const params = [];
  if (action) { where.push('action = ?'); params.push(action); }
  if (entityType) { where.push('entity_type = ?'); params.push(entityType); }
  if (actorUserId) { where.push('actor_user_id = ?'); params.push(Number(actorUserId)); }
  if (success !== undefined && success !== null && success !== '') {
    where.push('success = ?'); params.push(success === '0' || success === false || success === 0 ? 0 : 1);
  }
  if (from) { where.push('created_at >= ?'); params.push(from); }
  if (to) { where.push('created_at <= ?'); params.push(to); }

  const page_ = Math.max(1, Number(page) || 1);
  const limit_ = Math.min(200, Math.max(1, Number(limit) || 25));
  const offset = (page_ - 1) * limit_;

  const sql = 'SELECT * FROM audit_logs' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') +
    ' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?';
  return db.prepare(sql).all(...params, limit_, offset);
}

// Distinct action values, for the filter dropdown in the activity UI.
function getAuditActions() {
  return db.prepare('SELECT DISTINCT action FROM audit_logs WHERE action IS NOT NULL ORDER BY action ASC').all()
    .map((r) => r.action);
}

// ============================================================
// VENDOR HISTORY OPERATIONS
// ============================================================
// Add a vendor history entry
function addVendorHistory(vendorId, action, description) {
  const stmt = db.prepare(`
    INSERT INTO vendor_history (vendor_id, action, description)
    VALUES (?, ?, ?)
  `);
  const info = stmt.run(vendorId, action, description);
  return { id: info.lastInsertRowid, vendorId, action, description };
}

// Get vendor history
function getVendorHistory(vendorId) {
  const stmt = db.prepare('SELECT * FROM vendor_history WHERE vendor_id = ? ORDER BY created_at DESC');
  return stmt.all(vendorId);
}

// ============================================================
// CUSTOMER LOCATION OPERATIONS
// A customer's *residential* location. Kept strictly separate from the
// vendors table (business address): the two never share a row or column.
// createCustomerLocation creates the table for existing databases.
// ============================================================
function createCustomerLocationTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      address TEXT,
      city TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_customer_locations_user_id ON customer_locations(user_id);
  `);
}

// Find a customer's saved residential location
function findCustomerLocationByUserId(userId) {
  const stmt = db.prepare(`
    SELECT id, user_id, latitude, longitude, address, city, updated_at
    FROM customer_locations WHERE user_id = ?
  `);
  return stmt.get(userId) || null;
}

// Insert or replace a customer's residential location ( Upsert via UNIQUE user_id )
function upsertCustomerLocation(userId, latitude, longitude, address, city) {
  const stmt = db.prepare(`
    INSERT INTO customer_locations (user_id, latitude, longitude, address, city)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      address = excluded.address,
      city = excluded.city,
      updated_at = CURRENT_TIMESTAMP
  `);
  const info = stmt.run(userId, latitude, longitude, address || null, city || null);
  return { id: info.lastInsertRowid, userId, latitude, longitude, address, city };
}

// Delete a customer's saved residential location
function deleteCustomerLocation(userId) {
  const stmt = db.prepare('DELETE FROM customer_locations WHERE user_id = ?');
  const info = stmt.run(userId);
  return info.changes > 0;
}

// ============================================================
// UTILITY FUNCTIONS
// ============================================================
// Get all users
function getAllUsers() {
  const stmt = db.prepare('SELECT id, name, email, role, created_at FROM users');
  return stmt.all();
}

// Get dashboard stats
function getDashboardStats() {
  const stats = {};

  // Count users by role
  const userStats = db.prepare(`
    SELECT role, COUNT(*) as count
    FROM users
    GROUP BY role
  `).all();

  stats.totalUsers = userStats.reduce((sum, u) => sum + u.count, 0);

  // Count vendors
  const vendorCount = db.prepare('SELECT COUNT(*) as count FROM vendors').get().count;
  stats.totalVendors = vendorCount;

  // Count pending vendors
  const pendingVendors = db.prepare('SELECT COUNT(*) as count FROM vendors WHERE approval_status = ?').get('pending');
  stats.pendingVendors = pendingVendors.count;

  // Count products
  const activeProducts = db.prepare('SELECT COUNT(*) as count FROM products WHERE is_active = 1').get().count;
  stats.totalProducts = activeProducts;

  // Count orders (pending)
  const pendingOrders = db.prepare('SELECT COUNT(*) as count FROM orders WHERE status = ?').get('pending');
  stats.pendingOrders = pendingOrders.count;

  // Total revenue from completed orders
  const revenue = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) as total
    FROM orders
    WHERE status = 'completed'
  `).get().total;
  stats.totalRevenue = revenue;

  return stats;
}

// Close database connection
function close() {
  db.close();
}

// Raw handle. Admin analytical queries (monitoring/reports) are built with
// db.prepare() through this, always parameterized.
function getDb() {
  return db;
}

// Transaction helper
function transaction(fn) {
  return db.transaction(fn);
}

module.exports = {
  transaction,
  createUser,
  findUserByEmail,
  findUserById,
  getAllUsers,
  getDashboardStats,
  createVendor,
  findVendorByUserId,
  findVendorById,
  updateVendorApproval,
  updateVendorLocation,
  getVendorsByStatus,
  getApprovedVendors,
  getApprovedStoresForRecommendations,
  createProduct,
  findProductsByVendorId,
  getActiveCatalogProducts,
  findProductById,
  updateProductQuantity,
  updateProductStatus,

  createCheckout,
  findCheckoutById,
  findCheckoutsByCustomerId,
  updateCheckoutStatus,

  createOrder,
  findOrdersByCheckoutId,
  findOrdersByVendorId,
  findOrderById,
  updateOrderStatus,

  createOrderItem,
  findOrderItemsByOrderId,

  addVendorHistory,
  getVendorHistory,

  insertAuditLog,
  getAuditLogs,
  getAuditLogCount,
  getAuditActions,

  getDb,

  createCustomerLocationTable,
  findCustomerLocationByUserId,
  upsertCustomerLocation,
  deleteCustomerLocation,

  close
};