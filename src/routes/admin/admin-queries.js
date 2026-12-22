/**
 * Read-side query layer for the admin management center.
 *
 * Every query is parameterized. Personal information rules:
 *  - customer rows never include password_hash (explicit column lists)
 *  - residential customer coordinates (customer_locations) are never selected
 *    here; the admin customer views deliberately expose only order/account
 *    aggregates. See the dedicated, audited location endpoint instead.
 */

const db = require('../../db');

function buildwhere(filters, allowed, mapper) {
  const where = [];
  const params = [];
  for (const key of allowed) {
    const value = filters[key];
    if (value === undefined || value === null || value === '') continue;
    const mapped = mapper ? mapper(key, value) : { sql: `${key} = ?`, param: value };
    if (!mapped) continue;
    where.push(mapped.sql);
    params.push(mapped.param);
  }
  return { where: where.length ? ' WHERE ' + where.join(' AND ') : '', params };
}

function paginate(page, limit) {
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(200, Math.max(1, Number(limit) || 25));
  return { limit: l, offset: (p - 1) * l };
}

function like(value) {
  return `%${String(value).trim()}%`;
}

const around = (s) => `%${String(s).trim()}%`;

// ============================================================
// DASHBOARD
// ============================================================

function getAdminDashboardStats() {
  const conn = db.getDb();
  const one = (sql, ...params) => conn.prepare(sql).get(...params);

  const vendorStatusCounts = conn.prepare(`
    SELECT approval_status, COUNT(*) AS count
    FROM vendors GROUP BY approval_status
  `).all();
  const vendorsByStatus = {};
  for (const row of vendorStatusCounts) vendorsByStatus[row.approval_status] = row.count;

  const productStats = one(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN is_active = 1 AND quantity <= 0 THEN 1 ELSE 0 END) AS out_of_stock,
      SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END) AS all_out_of_stock
    FROM products
  `);

  const customerCount = one(`SELECT COUNT(*) AS count FROM users WHERE role = 'customer'`).count;
  const vendorUsers = one(`SELECT COUNT(*) AS count FROM users WHERE role = 'vendor'`).count;
  const adminCount = one(`SELECT COUNT(*) AS count FROM users WHERE role = 'admin'`).count;
  const suspendedCustomers = one(`SELECT COUNT(*) AS count FROM users WHERE role = 'customer' AND status = 'suspended'`).count;

  const orderStatusCounts = conn.prepare(`
    SELECT status, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS total_amount
    FROM orders GROUP BY status
  `).all();
  const ordersByStatus = {};
  for (const row of orderStatusCounts) ordersByStatus[row.status] = row;

  const totalOrders = orderStatusCounts.reduce((s, r) => s + r.count, 0);

  const recentAdminActivity = conn.prepare(`
    SELECT a.event_id, a.actor_role, a.action, a.entity_type, a.entity_id,
           a.success, a.description, a.created_at,
           u.name AS actor_name
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_user_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 8
  `).all();

  const recentVendorActivity = conn.prepare(`
    SELECT vh.id, vh.vendor_id, vh.action, vh.description, vh.created_at,
           v.business_name
    FROM vendor_history vh
    LEFT JOIN vendors v ON v.id = vh.vendor_id
    ORDER BY vh.created_at DESC
    LIMIT 8
  `).all();

  // Stores needing attention: approved but no active products, or all out of stock.
  const storesWithNoActiveProducts = conn.prepare(`
    SELECT v.id, v.business_name,
      SUM(CASE WHEN p.is_active = 1 THEN 1 ELSE 0 END) AS active_products,
      COUNT(p.id) AS total_products
    FROM vendors v
    LEFT JOIN products p ON p.vendor_id = v.id
    WHERE v.approval_status = 'approved'
    GROUP BY v.id, v.business_name
    HAVING active_products = 0
    ORDER BY v.business_name ASC
    LIMIT 10
  `).all();

  return {
    vendors: {
      approved: vendorsByStatus.approved || 0,
      pending: vendorsByStatus.pending || 0,
      rejected: vendorsByStatus.rejected || 0,
      suspended: vendorsByStatus.suspended || 0,
      total: Object.values(vendorsByStatus).reduce((a, b) => a + b, 0)
    },
    vendorUsers,
    admins: adminCount,
    products: {
      total: productStats.total || 0,
      active: productStats.active || 0,
      outOfStock: productStats.out_of_stock || 0,
      allOutOfStock: productStats.all_out_of_stock || 0
    },
    customers: { total: customerCount, suspended: suspendedCustomers },
    orders: {
      total: totalOrders,
      byStatus: ordersByStatus
    },
    recentAdminActivity,
    recentVendorActivity,
    alerts: { storesWithNoActiveProducts }
  };
}

// ============================================================
// VENDORS (list with product aggregates + last activity)
// ============================================================

const VENDOR_LIST_COLUMNS = `
  v.id, v.user_id, v.business_name, v.description, v.phone,
  v.latitude, v.longitude, v.address, v.approval_status, v.created_at, v.updated_at,
  u.name AS owner_name, u.email AS owner_email,
  (SELECT COUNT(*) FROM products p WHERE p.vendor_id = v.id) AS product_count,
  (SELECT COUNT(*) FROM products p WHERE p.vendor_id = v.id AND p.is_active = 1) AS active_product_count,
  (SELECT MAX(vh.created_at) FROM vendor_history vh WHERE vh.vendor_id = v.id) AS last_activity_at,
  (SELECT MAX(o.created_at) FROM orders o WHERE o.vendor_id = v.id) AS last_order_at
`;

function getAdminVendors({ status, search, page, limit, sort } = {}) {
  const conn = db.getDb();
  const allowedStatus = ['pending', 'approved', 'rejected', 'suspended'];
  const where = [];
  const params = [];
  if (status && allowedStatus.includes(status)) {
    where.push('v.approval_status = ?');
    params.push(status);
  }
  if (search) {
    where.push('(v.business_name LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR v.phone LIKE ?)');
    params.push(like(search), like(search), like(search), like(search));
  }
  const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';

  const total = conn.prepare(`SELECT COUNT(*) AS count FROM vendors v LEFT JOIN users u ON u.id = v.user_id${whereSql}`).get(...params).count;
  const pg = paginate(page, limit);

  const sortMap = {
    name: 'v.business_name ASC',
    oldest: 'v.created_at ASC',
    newest: 'v.created_at DESC',
    products: 'product_count DESC',
    activity: 'last_activity_at DESC'
  };
  const orderSql = sortMap[sort] || 'v.created_at DESC';

  const items = conn.prepare(`
    SELECT ${VENDOR_LIST_COLUMNS}
    FROM vendors v
    LEFT JOIN users u ON u.id = v.user_id
    ${whereSql}
    ORDER BY ${orderSql}
    LIMIT ? OFFSET ?
  `).all(...params, pg.limit, pg.offset);

  return { items, total, page: pg.page, limit: pg.limit };
}

function getAdminVendorDetail(vendorId) {
  const conn = db.getDb();
  const vendor = conn.prepare(`
    SELECT ${VENDOR_LIST_COLUMNS}
    FROM vendors v
    LEFT JOIN users u ON u.id = v.user_id
    WHERE v.id = ?
  `).get(vendorId);
  if (!vendor) return null;

  const products = conn.prepare(`
    SELECT id, name, price, quantity, is_active, category, created_at, updated_at,
           last_modified_by_role, last_modified_by_user_id
    FROM products WHERE vendor_id = ?
    ORDER BY created_at ASC
  `).all(vendorId);

  const orders = conn.prepare(`
    SELECT o.id, o.checkout_id, o.customer_id, o.total_amount, o.status, o.created_at,
           u.name AS customer_name, u.email AS customer_email
    FROM orders o
    LEFT JOIN users u ON u.id = o.customer_id
    WHERE o.vendor_id = ?
    ORDER BY o.created_at DESC
    LIMIT 100
  `).all(vendorId);

  const history = conn.prepare(`
    SELECT id, action, description, created_at
    FROM vendor_history WHERE vendor_id = ?
    ORDER BY created_at DESC
    LIMIT 50
  `).all(vendorId);

  return { vendor, products, orders, history };
}

// ============================================================
// PRODUCTS (cross-store + store-specific)
// ============================================================

function getAdminProducts({ vendorId, search, category, availability, page, limit, sort } = {}) {
  const conn = db.getDb();
  const where = [];
  const params = [];
  if (vendorId) { where.push('p.vendor_id = ?'); params.push(Number(vendorId)); }
  if (search) {
    where.push('(p.name LIKE ? OR p.description LIKE ?)');
    params.push(like(search), like(search));
  }
  if (category) { where.push('p.category = ?'); params.push(category); }
  if (availability === 'active') { where.push('p.is_active = 1'); }
  if (availability === 'inactive') { where.push('p.is_active = 0'); }
  if (availability === 'out_of_stock') { where.push('p.quantity <= 0'); }
  if (availability === 'in_stock') { where.push('p.quantity > 0'); }

  const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const total = conn.prepare(`SELECT COUNT(*) AS count FROM products p${whereSql}`).get(...params).count;
  const pg = paginate(page, limit);

  const sortMap = {
    name: 'p.name ASC',
    price_asc: 'p.price ASC',
    price_desc: 'p.price DESC',
    oldest: 'p.created_at ASC',
    newest: 'p.created_at DESC',
    stock: 'p.quantity DESC'
  };
  const orderSql = sortMap[sort] || 'p.created_at DESC';

  const items = conn.prepare(`
    SELECT p.id, p.vendor_id, p.name, p.description, p.price, p.image, p.quantity,
           p.is_active, p.category, p.created_at, p.updated_at,
           p.last_modified_by_role, p.last_modified_by_user_id,
           v.business_name AS vendor_name,
           u.name AS last_modified_by_name
    FROM products p
    LEFT JOIN vendors v ON v.id = p.vendor_id
    LEFT JOIN users u ON u.id = p.last_modified_by_user_id
    ${whereSql}
    ORDER BY ${orderSql}
    LIMIT ? OFFSET ?
  `).all(...params, pg.limit, pg.offset);

  return { items, total, page: pg.page, limit: pg.limit };
}

function getAdminProductDetail(productId) {
  const conn = db.getDb();
  return conn.prepare(`
    SELECT p.id, p.vendor_id, p.name, p.description, p.price, p.image, p.quantity,
           p.is_active, p.category, p.created_at, p.updated_at,
           p.last_modified_by_role, p.last_modified_by_user_id,
           v.business_name AS vendor_name,
           u.name AS last_modified_by_name
    FROM products p
    LEFT JOIN vendors v ON v.id = p.vendor_id
    LEFT JOIN users u ON u.id = p.last_modified_by_user_id
    WHERE p.id = ?
  `).get(productId) || null;
}

function getAdminCategories() {
  const conn = db.getDb();
  const explicit = conn.prepare(`
    SELECT category, COUNT(*) AS count FROM products
    WHERE category IS NOT NULL AND category != ''
    GROUP BY category ORDER BY category ASC
  `).all();
  // Categories also live as a "دسته‌بندی:" tag inside descriptions (seed data).
  const tagged = conn.prepare(`
    SELECT description FROM products
    WHERE (category IS NULL OR category = '') AND description LIKE '%دسته‌بندی:%'
  `).all()
    .map((r) => {
      const m = /دسته‌بندی:\s*([^.\n]+)/.exec(String(r.description || ''));
      return m ? m[1].trim() : null;
    })
    .filter(Boolean);
  const counts = new Map(explicit.map((r) => [r.category, r.count]));
  for (const t of tagged) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts.entries()].map(([category, count]) => ({ category, count }))
    .sort((a, b) => a.category.localeCompare(b.category, 'fa'));
}

// ============================================================
// CUSTOMERS
// ============================================================

function getAdminCustomers({ search, status, page, limit, sort } = {}) {
  const conn = db.getDb();
  const where = [`u.role = 'customer'`];
  const params = [];
  if (search) {
    where.push('(u.name LIKE ? OR u.email LIKE ?)');
    params.push(like(search), like(search));
  }
  if (status === 'active' || status === 'suspended') {
    where.push('u.status = ?');
    params.push(status);
  }
  const whereSql = ' WHERE ' + where.join(' AND ');

  const total = conn.prepare(`SELECT COUNT(*) AS count FROM users u${whereSql}`).get(...params).count;
  const pg = paginate(page, limit);
  const sortMap = {
    name: 'u.name ASC',
    oldest: 'u.created_at ASC',
    newest: 'u.created_at DESC',
    orders: 'order_count DESC'
  };
  const orderSql = sortMap[sort] || 'u.created_at DESC';

  const items = conn.prepare(`
    SELECT u.id, u.name, u.email, u.role, u.status, u.created_at,
           (SELECT COUNT(*) FROM orders o WHERE o.customer_id = u.id) AS order_count,
           (SELECT COALESCE(SUM(o.total_amount), 0) FROM orders o WHERE o.customer_id = u.id) AS total_spent,
           (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = u.id) AS last_order_at
    FROM users u
    ${whereSql}
    ORDER BY ${orderSql}
    LIMIT ? OFFSET ?
  `).all(...params, pg.limit, pg.offset);

  return { items, total, page: pg.page, limit: pg.limit };
}

function getAdminCustomerDetail(customerId) {
  const conn = db.getDb();
  const customer = conn.prepare(`
    SELECT u.id, u.name, u.email, u.role, u.status, u.created_at,
           u.suspended_at, u.suspended_reason
    FROM users u
    WHERE u.id = ? AND u.role = 'customer'
  `).get(customerId);
  if (!customer) return null;

  const orderStats = conn.prepare(`
    SELECT COUNT(*) AS order_count, COALESCE(SUM(total_amount), 0) AS total_spent,
           MAX(created_at) AS last_order_at
    FROM orders WHERE customer_id = ?
  `).get(customerId);

  const orders = conn.prepare(`
    SELECT o.id, o.checkout_id, o.vendor_id, o.total_amount, o.status, o.created_at,
           v.business_name AS vendor_name,
           (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
    FROM orders o
    LEFT JOIN vendors v ON v.id = o.vendor_id
    WHERE o.customer_id = ?
    ORDER BY o.created_at DESC
    LIMIT 100
  `).all(customerId);

  return { customer, orderStats, orders };
}

// ============================================================
// ORDERS
// ============================================================

const ORDER_STATUS_VALUES = ['pending', 'completed', 'cancelled'];

function getAdminOrders({ orderId, customerId, vendorId, status, from, to, search, page, limit, sort } = {}) {
  const conn = db.getDb();
  const where = [];
  const params = [];
  if (orderId) {
    const parsed = Number(orderId);
    if (Number.isInteger(parsed)) { where.push('o.id = ?'); params.push(parsed); }
  }
  if (customerId) { where.push('o.customer_id = ?'); params.push(Number(customerId)); }
  if (vendorId) { where.push('o.vendor_id = ?'); params.push(Number(vendorId)); }
  if (status && ORDER_STATUS_VALUES.includes(status)) {
    where.push('o.status = ?'); params.push(status);
  }
  if (from) { where.push('DATE(o.created_at) >= DATE(?)'); params.push(from); }
  if (to) { where.push('DATE(o.created_at) <= DATE(?)'); params.push(to); }
  if (search) {
    where.push('(v.business_name LIKE ? OR u.name LIKE ? OR u.email LIKE ?)');
    params.push(like(search), like(search), like(search));
  }

  const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const total = conn.prepare(`
    SELECT COUNT(*) AS count FROM orders o
    LEFT JOIN vendors v ON v.id = o.vendor_id
    LEFT JOIN users u ON u.id = o.customer_id
    ${whereSql}
  `).get(...params).count;
  const pg = paginate(page, limit);

  const sortMap = {
    oldest: 'o.created_at ASC',
    newest: 'o.created_at DESC',
    total_asc: 'o.total_amount ASC',
    total_desc: 'o.total_amount DESC'
  };
  const orderSql = sortMap[sort] || 'o.created_at DESC';

  const items = conn.prepare(`
    SELECT o.id, o.checkout_id, o.customer_id, o.vendor_id, o.total_amount,
           o.status, o.status_note, o.created_at, o.updated_at,
           v.business_name AS vendor_name,
           u.name AS customer_name, u.email AS customer_email,
           (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
    FROM orders o
    LEFT JOIN vendors v ON v.id = o.vendor_id
    LEFT JOIN users u ON u.id = o.customer_id
    ${whereSql}
    ORDER BY ${orderSql}
    LIMIT ? OFFSET ?
  `).all(...params, pg.limit, pg.offset);

  return { items, total, page: pg.page, limit: pg.limit };
}

function getAdminOrderDetail(orderId) {
  const conn = db.getDb();
  const order = conn.prepare(`
    SELECT o.id, o.checkout_id, o.customer_id, o.vendor_id, o.total_amount,
           o.status, o.status_note, o.created_at, o.updated_at,
           v.business_name AS vendor_name, v.id AS vendor_db_id,
           u.name AS customer_name, u.email AS customer_email,
           c.total_amount AS checkout_total, c.status AS checkout_status,
           (SELECT GROUP_CONCAT(DISTINCT o2.vendor_id) FROM orders o2 WHERE o2.checkout_id = o.checkout_id) AS checkout_vendor_ids
    FROM orders o
    LEFT JOIN vendors v ON v.id = o.vendor_id
    LEFT JOIN users u ON u.id = o.customer_id
    LEFT JOIN checkouts c ON c.id = o.checkout_id
    WHERE o.id = ?
  `).get(orderId);
  if (!order) return null;

  const items = conn.prepare(`
    SELECT oi.id, oi.product_id, oi.product_name_snapshot, oi.unit_price_snapshot,
           oi.quantity, oi.subtotal,
           p.name AS current_product_name, p.is_active AS product_active
    FROM order_items oi
    LEFT JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ?
    ORDER BY oi.id ASC
  `).all(orderId);

  // Sibling orders = the same checkout's other vendor orders (multi-vendor view).
  const siblingOrders = order.checkout_id
    ? conn.prepare(`
        SELECT o2.id, o2.vendor_id, o2.total_amount, o2.status, o2.created_at,
               v.business_name AS vendor_name
        FROM orders o2
        LEFT JOIN vendors v ON v.id = o2.vendor_id
        WHERE o2.checkout_id = ? AND o2.id != ?
        ORDER BY o2.id ASC
      `).all(order.checkout_id, orderId)
    : [];

  const statusHistory = conn.prepare(`
    SELECT a.event_id, a.action, a.description, a.previous_values, a.new_values,
           a.actor_role, a.created_at, u.name AS actor_name
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE a.entity_type = 'order' AND a.entity_id = ?
    ORDER BY a.created_at ASC, a.id ASC
  `).all(orderId);

  return { order, items, siblingOrders, statusHistory };
}

// ============================================================
// MONITORING
// ============================================================

function getStoreMonitoring() {
  const conn = db.getDb();
  const approved = conn.prepare(`
    SELECT v.id, v.business_name, v.approval_status, v.latitude, v.longitude,
           v.updated_at,
           (SELECT COUNT(*) FROM products p WHERE p.vendor_id = v.id) AS product_count,
           (SELECT COUNT(*) FROM products p WHERE p.vendor_id = v.id AND p.is_active = 1) AS active_product_count,
           (SELECT SUM(CASE WHEN p.quantity <= 0 THEN 1 ELSE 0 END) FROM products p WHERE p.vendor_id = v.id) AS out_of_stock_products,
           (SELECT MAX(vh.created_at) FROM vendor_history vh WHERE vh.vendor_id = v.id) AS last_activity_at,
           (SELECT MAX(o.created_at) FROM orders o WHERE o.vendor_id = v.id) AS last_order_at,
           (SELECT MAX(p.updated_at) FROM products p WHERE p.vendor_id = v.id) AS last_product_change_at
    FROM vendors v
    WHERE v.approval_status = 'approved'
    ORDER BY v.business_name ASC
  `).all();

  const invalidCoords = conn.prepare(`
    SELECT id, business_name, latitude, longitude
    FROM vendors
    WHERE approval_status = 'approved'
      AND (latitude IS NULL OR longitude IS NULL
           OR latitude < -90 OR latitude > 90
           OR longitude < -180 OR longitude > 180)
    ORDER BY business_name ASC
  `).all();

  return { approved, invalidCoords };
}

function getSystemMonitoring() {
  const conn = db.getDb();
  const startedAt = new Date();
  const checks = [];

  try {
    conn.prepare('SELECT 1').get();
    checks.push({ key: 'database', status: 'ok', message: 'SQLite اتصال برقرار است' });
  } catch (err) {
    checks.push({ key: 'database', status: 'error', message: String(err && err.message || err) });
  }

  const tableCount = conn.prepare(`
    SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table'
  `).get().count;
  checks.push({ key: 'schema', status: 'ok', message: `${tableCount} جدول` });

  const latencyMs = Number((Date.now() - startedAt.getTime()));
  return {
    checks,
    latencyMs: latencyMs < 0 ? 0 : latencyMs,
    uptimeSeconds: Math.max(0, Math.floor(process.uptime())),
    nodeVersion: process.version,
    memoryBytes: process.memoryUsage().rss,
    environment: process.env.NODE_ENV || 'development'
  };
}

function getFailedOperations({ page, limit } = {}) {
  const pg = paginate(page, limit);
  const conn = db.getDb();
  const total = conn.prepare(`SELECT COUNT(*) AS count FROM audit_logs WHERE success = 0`).get().count;
  const items = conn.prepare(`
    SELECT a.id, a.event_id, a.actor_role, a.action, a.entity_type, a.entity_id,
           a.description, a.created_at, u.name AS actor_name
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE a.success = 0
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ? OFFSET ?
  `).all(pg.limit, pg.offset);
  return { items, total, page: pg.page, limit: pg.limit };
}

// ============================================================
// REPORTS
// ============================================================

function getReportData({ from, to } = {}) {
  const conn = db.getDb();
  const range = [];
  const params = [];
  if (from) { range.push('created_at >= ?'); params.push(from); }
  if (to) { range.push('created_at <= ?'); params.push(to); }
  const rangeWhere = range.length ? ' WHERE ' + range.join(' AND ') : '';

  const vendorGrowth = conn.prepare(`
    SELECT DATE(created_at) AS day, COUNT(*) AS count
    FROM vendors
    ${range.length ? ' WHERE ' + range.join(' AND ') : ''}
    GROUP BY DATE(created_at)
    ORDER BY day ASC
  `).all(...params);

  const productAvailability = conn.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactive,
      SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END) AS out_of_stock,
      SUM(CASE WHEN quantity > 0 AND quantity <= 5 THEN 1 ELSE 0 END) AS low_stock
    FROM products
  `).get();

  const orderStatusDistribution = conn.prepare(`
    SELECT status, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS total_amount
    FROM orders
    ${range.length ? ' WHERE ' + range.join(' AND ') : ''}
    GROUP BY status
  `).all(...params);

  const orderVolume = conn.prepare(`
    SELECT DATE(created_at) AS day, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS total_amount
    FROM orders
    ${range.length ? ' WHERE ' + range.join(' AND ') : ''}
    GROUP BY DATE(created_at)
    ORDER BY day ASC
  `).all(...params);

  const storePerformance = conn.prepare(`
    SELECT v.id, v.business_name,
           COUNT(o.id) AS order_count,
           COALESCE(SUM(o.total_amount), 0) AS revenue,
           MAX(o.created_at) AS last_order_at,
           (SELECT COUNT(*) FROM products p WHERE p.vendor_id = v.id AND p.is_active = 1) AS active_products
    FROM vendors v
    LEFT JOIN orders o ON o.vendor_id = v.id
    GROUP BY v.id, v.business_name
    ORDER BY order_count DESC, v.business_name ASC
  `).all();

  const topProducts = conn.prepare(`
    SELECT oi.product_id,
           oi.product_name_snapshot AS name,
           SUM(oi.quantity) AS units_sold,
           SUM(oi.subtotal) AS revenue,
           COUNT(DISTINCT oi.order_id) AS order_count,
           p.category
    FROM order_items oi
    LEFT JOIN products p ON p.id = oi.product_id
    GROUP BY oi.product_id, oi.product_name_snapshot, p.category
    ORDER BY units_sold DESC
    LIMIT 20
  `).all();

  const customerActivity = conn.prepare(`
    SELECT COUNT(*) AS total_customers,
           SUM(CASE WHEN last_order.last_order_at IS NOT NULL THEN 1 ELSE 0 END) AS with_orders,
           SUM(CASE WHEN last_order.last_order_at IS NULL THEN 1 ELSE 0 END) AS without_orders
    FROM users u
    LEFT JOIN (
      SELECT customer_id, MAX(created_at) AS last_order_at
      FROM orders GROUP BY customer_id
    ) last_order ON last_order.customer_id = u.id
    WHERE u.role = 'customer'
  `).get();

  return {
    range: { from: from || null, to: to || null },
    vendorGrowth,
    productAvailability,
    orderStatusDistribution,
    orderVolume,
    storePerformance,
    topProducts,
    customerActivity
  };
}

module.exports = {
  getAdminDashboardStats,
  getAdminVendors,
  getAdminVendorDetail,
  getAdminProducts,
  getAdminProductDetail,
  getAdminCategories,
  getAdminCustomers,
  getAdminCustomerDetail,
  getAdminOrders,
  getAdminOrderDetail,
  getStoreMonitoring,
  getSystemMonitoring,
  getFailedOperations,
  getReportData,
  ORDER_STATUS_VALUES
};
