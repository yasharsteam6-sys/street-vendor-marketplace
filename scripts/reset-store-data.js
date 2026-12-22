#!/usr/bin/env node
'use strict';

/*
 * Reset store/product data (development reset, per project request).
 *
 * Removes every vendor (store) and product row plus their dependent records,
 * while preserving:
 *   - the schema (no DROP TABLE, no recreation),
 *   - user accounts, roles and password hashes,
 *   - customer_locations, audit_logs, admin_settings, admin_notifications.
 *
 * Usage:
 *   node scripts/reset-store-data.js          delete and report
 *   node scripts/reset-store-data.js --status report counts only (no writes)
 */

const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = path.resolve(__dirname, '..', 'database.sqlite');

function connect() {
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  return db;
}

function counts(db) {
  const pick = (sql) => db.prepare(sql).get().c;
  return {
    vendors: pick('SELECT COUNT(*) c FROM vendors'),
    products: pick('SELECT COUNT(*) c FROM products'),
    orders: pick('SELECT COUNT(*) c FROM orders'),
    order_items: pick('SELECT COUNT(*) c FROM order_items'),
    checkouts: pick('SELECT COUNT(*) c FROM checkouts'),
    vendor_history: pick('SELECT COUNT(*) c FROM vendor_history'),
    users: pick('SELECT COUNT(*) c FROM users'),
    customer_locations: pick('SELECT COUNT(*) c FROM customer_locations')
  };
}

function reset(db) {
  // Child-first deletion respecting the FK graph in migrations.js:
  //   products -> vendors -> users, order_items -> orders/products,
  //   orders -> checkouts/users/vendors, vendor_history -> vendors.
  const stmts = [
    'DELETE FROM order_items',
    'DELETE FROM orders',
    'DELETE FROM checkouts',
    'DELETE FROM products',
    'DELETE FROM vendor_history',
    'DELETE FROM vendors'
  ];
  for (const sql of stmts) db.prepare(sql).run();
}

function main() {
  const statusOnly = process.argv.slice(2).includes('--status');
  const db = connect();
  try {
    const before = counts(db);
    if (statusOnly) {
      console.log(JSON.stringify({ mode: 'status', before }, null, 2));
      return;
    }
    const run = db.transaction(() => reset(db));
    run();
    const after = counts(db);
    console.log(JSON.stringify({
      mode: 'reset',
      deleted: {
        vendors: before.vendors - after.vendors,
        products: before.products - after.products,
        orders: before.orders - after.orders,
        order_items: before.order_items - after.order_items,
        checkouts: before.checkouts - after.checkouts,
        vendor_history: before.vendor_history - after.vendor_history
      },
      preserved: {
        users: after.users,
        customer_locations: after.customer_locations
      },
      after
    }, null, 2));
  } finally {
    db.close();
  }
}

main();
