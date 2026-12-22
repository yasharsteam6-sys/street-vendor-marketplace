/**
 * Additive, idempotent database migrations for the admin management center.
 *
 * Every migration here is guarded and non-destructive: tables use
 * CREATE TABLE IF NOT EXISTS, columns are added only when missing (SQLite has
 * no ADD COLUMN IF NOT EXISTS), and indexes use CREATE INDEX IF NOT EXISTS.
 * No DROP, TRUNCATE or table rewrite is ever performed, so existing users,
 * vendors, products, orders and customer locations are preserved untouched.
 */

const COLUMN_DEFAULTS = {
  users: [
    { name: 'status', type: 'TEXT NOT NULL', default: "'active'" },
    { name: 'suspended_at', type: 'TEXT', default: null },
    { name: 'suspended_reason', type: 'TEXT', default: null }
  ],
  products: [
    { name: 'category', type: 'TEXT', default: null },
    { name: 'last_modified_by_role', type: 'TEXT', default: null },
    { name: 'last_modified_by_user_id', type: 'INTEGER', default: null }
  ],
  vendors: [
    { name: 'suspended_at', type: 'TEXT', default: null }
  ],
  orders: [
    { name: 'status_note', type: 'TEXT', default: null }
  ]
};

function existingColumns(tableName) {
  const rows = global.__adminDb.prepare(`PRAGMA table_info(${tableName})`).all();
  return new Set(rows.map((r) => r.name));
}

function addMissingColumns(tableName) {
  const present = existingColumns(tableName);
  for (const column of COLUMN_DEFAULTS[tableName] || []) {
    if (present.has(column.name)) continue;
    const sql = `ALTER TABLE ${tableName} ADD COLUMN ${column.name} ${column.type}` +
      (column.default !== null && column.default !== undefined
        ? ` DEFAULT ${column.default}`
        : '');
    global.__adminDb.exec(sql);
  }
}

function createAuditLogsTable() {
  global.__adminDb.exec(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      actor_user_id INTEGER,
      actor_role TEXT,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      success INTEGER NOT NULL DEFAULT 1,
      description TEXT,
      previous_values TEXT,
      new_values TEXT,
      request_id TEXT,
      ip TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  global.__adminDb.exec(`CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);`);
  global.__adminDb.exec(`CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);`);
  global.__adminDb.exec(`CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);`);
  global.__adminDb.exec(`CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id, created_at);`);
}

function createAdminNotificationsTable() {
  global.__adminDb.exec(`
    CREATE TABLE IF NOT EXISTS admin_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      link TEXT,
      entity_type TEXT,
      entity_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  global.__adminDb.exec(`CREATE INDEX IF NOT EXISTS idx_admin_notifications_is_read ON admin_notifications(is_read, created_at);`);
  global.__adminDb.exec(`CREATE INDEX IF NOT EXISTS idx_admin_notifications_type ON admin_notifications(type, created_at);`);
}

function createAdminSettingsTable() {
  global.__adminDb.exec(`
    CREATE TABLE IF NOT EXISTS admin_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by INTEGER,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

// The base schema lives in init-db.js but nothing in the server startup path
// invokes it, so a *fresh* database file would reach the migrations without
// any tables at all. Bootstrap it here (every statement is IF NOT EXISTS, so
// on an existing database this is a no-op that preserves all data).
function bootstrapBaseSchema() {
  global.__adminDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS vendors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE,
      business_name TEXT,
      description TEXT,
      phone TEXT,
      latitude REAL,
      longitude REAL,
      address TEXT,
      approval_status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vendor_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      price INTEGER NOT NULL DEFAULT 0,
      image TEXT,
      quantity INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS checkouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      checkout_id INTEGER,
      customer_id INTEGER NOT NULL,
      vendor_id INTEGER NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (checkout_id) REFERENCES checkouts(id) ON DELETE SET NULL,
      FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name_snapshot TEXT NOT NULL,
      unit_price_snapshot INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      subtotal INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS vendor_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vendor_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      description TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
    );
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
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_vendors_user_id ON vendors(user_id);
    CREATE INDEX IF NOT EXISTS idx_vendors_approval_status ON vendors(approval_status);
    CREATE INDEX IF NOT EXISTS idx_products_vendor_id ON products(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_products_is_active ON products(is_active);
    CREATE INDEX IF NOT EXISTS idx_checkouts_customer_id ON checkouts(customer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_checkout_id ON orders(checkout_id);
    CREATE INDEX IF NOT EXISTS idx_orders_vendor_id ON orders(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items(product_id);
    CREATE INDEX IF NOT EXISTS idx_vendor_history_vendor_id ON vendor_history(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_customer_locations_user_id ON customer_locations(user_id);
  `);
}

function runMigrations(db) {
  global.__adminDb = db;
  bootstrapBaseSchema();
  createAuditLogsTable();
  createAdminNotificationsTable();
  createAdminSettingsTable();
  for (const table of Object.keys(COLUMN_DEFAULTS)) {
    addMissingColumns(table);
  }
  delete global.__adminDb;
}

module.exports = { runMigrations };
