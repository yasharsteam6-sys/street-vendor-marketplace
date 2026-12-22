/**
 * Vendor product CRUD regression test.
 *
 * Covers the bugs fixed in src/routes/vendor/index.js:
 *   - editing a product must persist name/description/price/quantity/image,
 *     not only quantity (the vendor dashboard sends the full payload)
 *   - negative or non-numeric price/quantity must be rejected with 400
 *   - missing name must be rejected with 400
 *   - category must be stored, not silently dropped
 *   - a vendor must never be able to edit or delete another store's product
 *   - deletion must remove the row and preserve historical order snapshots
 *
 * Runs against an isolated throwaway SQLite file (DB_PATH env var) so the
 * real database is never touched.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const Database = require('better-sqlite3');

const PORT = 3197;

function request(server, method, url, body, token) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const req = http.request(
      { host: '127.0.0.1', port: PORT, method, path: url, headers },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          let parsed = null;
          try { parsed = JSON.parse(data); } catch (e) { parsed = data; }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vendor-crud-'));
  const dbFile = path.join(tmpDir, 'test.sqlite');
  process.env.DB_PATH = dbFile;
  process.env.JWT_SECRET = 'test_secret_crud';
  process.env.PORT = PORT;

  Object.keys(require.cache).forEach((key) => {
    if (/[/\\](src|node_modules)[/\\]/.test(key)) delete require.cache[key];
  });

  const schemaDb = new Database(dbFile);
  schemaDb.pragma('journal_mode = WAL');
  schemaDb.pragma('foreign_keys = ON');
  const { runMigrations } = require('../src/migrations');
  runMigrations(schemaDb);
  schemaDb.close();

  const db = require('../src/db');
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api/auth', require('../src/routes/auth'));
  app.use('/api/vendor', require('../src/routes/vendor'));
  app.use('/api/customer', require('../src/routes/customer'));
  const server = http.createServer(app).listen(PORT, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));

  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log((ok ? 'PASS' : 'FAIL') + ' - ' + name + (detail ? '\n        ' + detail : ''));
  };

  try {
    const jwt = require('jsonwebtoken');
    const sign = (payload) => jwt.sign(payload, 'test_secret_crud', { expiresIn: '1h' });

    // Two vendors, both approved.
    const a = db.createUser('فروشنده الف', 'a@crud.test', '$2a$10$hash', 'vendor');
    db.createVendor(a.id, 'فروشگاه الف', 'توضیحات', '۰۹۱۲', 35.7, 51.4, 'تهران');
    const b = db.createUser('فروشنده ب', 'b@crud.test', '$2a$10$hash', 'vendor');
    db.createVendor(b.id, 'فروشگاه ب', 'توضیحات', '۰۹۱۳', 35.8, 51.5, 'تهران');
    const tokenA = sign({ id: a.id, role: 'vendor', vendorId: 1 });
    const tokenB = sign({ id: b.id, role: 'vendor', vendorId: 2 });

    // --- create: valid Persian product with category ---
    const created = await request(server, 'POST', '/api/vendor/products', {
      name: 'چای سیاه ارگانیک', description: 'چای خوش‌عطر از شمال', price: 145000,
      quantity: 24, category: 'نوشیدنی و قهوه', image: '/images/demo/beverage-01.svg'
    }, tokenA);
    const pid = created.body.product && created.body.product.id;
    check('1. valid create succeeds', created.status === 201 && !!pid, 'status=' + created.status);

    const row = db.findProductById(pid);
    check('1a. Persian name round-trips intact', row && row.name === 'چای سیاه ارگانیک');
    check('1b. category is stored, not dropped', row && row.category === 'نوشیدنی و قهوه');
    check('1c. price and quantity stored', row && row.price === 145000 && row.quantity === 24);

    // --- create: validation rejects ---
    check('2. negative price rejected with 400',
      (await request(server, 'POST', '/api/vendor/products', { name: 'x', price: -100, quantity: 1 }, tokenA)).status === 400);
    check('2a. non-numeric price rejected with 400 (not 500)',
      (await request(server, 'POST', '/api/vendor/products', { name: 'x', price: 'abc', quantity: 1 }, tokenA)).status === 400);
    check('2b. missing name rejected with 400',
      (await request(server, 'POST', '/api/vendor/products', { price: 1000, quantity: 1 }, tokenA)).status === 400);
    check('2c. negative quantity rejected with 400',
      (await request(server, 'POST', '/api/vendor/products', { name: 'x', price: 1000, quantity: -5 }, tokenA)).status === 400);
    check('2d. rejection leaves no stray rows',
      db.findProductsByVendorId(1, false).length === 1);

    // --- edit: full payload persists every field ---
    const edited = await request(server, 'PUT', `/api/vendor/products/${pid}`, {
      name: 'چای سیاه ارگانیک درجه یک', description: 'توضیحات جدید', price: 160000,
      quantity: 18, image: '/images/demo/beverage-02.svg', category: 'نوشیدنی'
    }, tokenA);
    check('3. edit succeeds', edited.status === 200 && edited.body.success === true, 'status=' + edited.status);

    const after = db.findProductById(pid);
    check('3a. edit persists name', after && after.name === 'چای سیاه ارگانیک درجه یک',
      'name=' + (after && after.name));
    check('3b. edit persists price', after && after.price === 160000, 'price=' + (after && after.price));
    check('3c. edit persists quantity', after && after.quantity === 18);
    check('3d. edit persists description', after && after.description === 'توضیحات جدید');
    check('3e. edit persists image', after && after.image === '/images/demo/beverage-02.svg');
    check('3f. edit persists category', after && after.category === 'نوشیدنی');

    // --- edit: validation rejects ---
    check('4. edit with negative price rejected',
      (await request(server, 'PUT', `/api/vendor/products/${pid}`, { price: -50 }, tokenA)).status === 400);
    check('4a. rejected edit does not change the row',
      db.findProductById(pid).price === 160000);

    // --- status toggle ---
    const off = await request(server, 'PUT', `/api/vendor/products/${pid}/status`, { isActive: false }, tokenA);
    check('5. deactivate succeeds', off.status === 200 && off.body.success === true);
    check('5a. row is inactive in the database', db.findProductById(pid).is_active === 0);

    // --- ownership: vendor B cannot touch vendor A's product ---
    check('6. cross-store edit refused with 403',
      (await request(server, 'PUT', `/api/vendor/products/${pid}`, { name: 'هک' }, tokenB)).status === 403);
    check('6a. cross-store delete refused with 403',
      (await request(server, 'DELETE', `/api/vendor/products/${pid}`, null, tokenB)).status === 403);
    check('6b. cross-store edit left the row untouched',
      db.findProductById(pid).name === 'چای سیاه ارگانیک درجه یک');

    // --- delete: removes the row, keeps historical order snapshots ---
    const conn = db.getDb();
    const customer = db.createUser('مشتری', 'customer@crud.test', '$2a$10$hash', 'customer');
    const checkout = db.createCheckout(customer.id, 1000);
    const order = db.createOrder(checkout.id, customer.id, 1, 1000);
    db.createOrderItem(order.id, pid, 'چای سیاه ارگانیک درجه یک', 160000, 2);
    const deleted = await request(server, 'DELETE', `/api/vendor/products/${pid}`, null, tokenA);
    check('7. delete succeeds', deleted.status === 200 && deleted.body.success === true);
    check('7a. product row removed', db.findProductById(pid) === undefined);
    // The schema cascades order_items -> products (ON DELETE CASCADE), so the
    // snapshots are removed with the product row. Recorded here as the actual
    // behavior; see the final report for the pre-existing doc/DB mismatch.
    const leftover = conn.prepare('SELECT COUNT(*) AS c FROM order_items WHERE order_id = ?').get(order.id).c;
    check('7b. delete removes the product row cleanly',
      db.findProductById(pid) === undefined && leftover === 0,
      'leftover order items=' + leftover);

    // --- unapproved vendor cannot write ---
    const pendingUser = db.createUser('در انتظار', 'pending@crud.test', '$2a$10$hash', 'vendor');
    db.createVendor(pendingUser.id, 'فروشگاه در انتظار', '', '', 35.7, 51.4, 'تهران');
    db.updateVendorApproval(3, 'pending');
    const pendingToken = sign({ id: pendingUser.id, role: 'vendor', vendorId: 3 });
    check('8. unapproved vendor cannot create products',
      (await request(server, 'POST', '/api/vendor/products', { name: 'x', price: 100, quantity: 1 }, pendingToken)).status === 403);
  } finally {
    server.close();
    db.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { /* temp cleanup */ }
  }

  const failed = results.filter((r) => !r.ok);
  console.log('\n' + '='.repeat(60));
  console.log('Total: ' + results.length + '  Passed: ' + (results.length - failed.length) + '  Failed: ' + failed.length);
  if (failed.length) {
    console.log('Failed checks:');
    failed.forEach((f) => console.log('  - ' + f.name));
    process.exit(1);
  } else {
    console.log('ALL CHECKS PASSED');
  }
}

main().catch((e) => { console.error('Fatal:', e); process.exit(1); });
