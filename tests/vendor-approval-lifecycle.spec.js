/**
 * Full vendor approval lifecycle test.
 *
 * Runs against an isolated throwaway SQLite file (DB_PATH env var) so the real
 * database is never touched. Boots the express app, then exercises register ->
 * admin review -> approve/reject -> page refresh through the real HTTP API.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const Database = require('better-sqlite3');

const PORT = 3199;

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
  // Isolated DB so the real database.sqlite is untouched
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vendor-lifecycle-'));
  const dbFile = path.join(tmpDir, 'test.sqlite');
  process.env.DB_PATH = dbFile;
  process.env.JWT_SECRET = 'test_secret_lifecycle';
  process.env.PORT = PORT;

  // Fresh module registry: db.js must bind to the temp file
  Object.keys(require.cache).forEach((key) => {
    if (/[/\\](src|node_modules)[/\\]/.test(key)) delete require.cache[key];
  });

  // Schema: run the same additive migrations src/index.js runs, so the
  // throwaway DB matches the real server schema (audit_logs, suspended_at, …).
  const schemaDb = new Database(dbFile);
  schemaDb.pragma('journal_mode = WAL');
  schemaDb.pragma('foreign_keys = ON');
  const { runMigrations } = require('../src/migrations');
  runMigrations(schemaDb);
  schemaDb.close();

  const db = require('../src/db');
  // Mount the real admin/auth routers. The full src/index.js is not required
  // here on purpose: it pulls in routes outside this change's scope.
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api/auth', require('../src/routes/auth'));
  app.use('/api/admin/vendors', require('../src/routes/admin/vendors'));
  app.use('/api/vendor', require('../src/routes/vendor'));
  const server = http.createServer(app).listen(PORT, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));

  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log((ok ? 'PASS' : 'FAIL') + ' - ' + name + (detail ? '\n        ' + detail : ''));
  };
  const BizAt = (names, biz) => names.filter((n) => n === biz).length;

  try {
    // --- setup: admin, approved demo vendor, approved legacy vendor ---
    const admin = db.createUser('Admin', 'admin@lifecycle.test', '$2a$10$hash', 'admin');
    const demoUser = db.createUser('Demo', 'demo@lifecycle.test', '$2a$10$hash', 'vendor');
    db.createVendor(demoUser.id, 'میوه‌فروشی دمو', 'دمو', '۰۹۱۲', 35.7, 51.4, 'تهران');
    const legacyUser = db.createUser('Legacy', 'legacy@lifecycle.test', '$2a$10$hash', 'vendor');
    db.createVendor(legacyUser.id, 'سوپرمارکت قدیمی', 'قدیمی', '۰۹۱۳', 35.8, 51.5, 'تهران');

    // --- 1. register a new vendor (approval_status must be pending) ---
    const reg = await request(server, 'POST', '/api/auth/vendor/register', {
      name: 'رضا محمدی', email: 'newvendor@lifecycle.test', password: 'Secret123!',
      businessName: 'fsellers Foods', description: 'تست', phone: '09120000000',
      latitude: 35.72, longitude: 51.33, address: 'تهران'
    });
    check('1. vendor registration succeeds', reg.status === 201 && reg.body.success !== undefined,
      'status=' + reg.status);

    const newVendorId = reg.body.vendor && reg.body.vendor.id;
    check('1a. registration reports pending', !!newVendorId && reg.body.vendor.approvalStatus === 'pending');

    // auth as admin
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ id: admin.id, role: 'admin' }, 'test_secret_lifecycle', { expiresIn: '1h' });

    const pending = await request(server, 'GET', '/api/admin/vendors/status/pending', null, token);
    const approved = await request(server, 'GET', '/api/admin/vendors', null, token);

    check('2. pending section contains ONLY the new vendor',
      pending.body.items.length === 1 && pending.body.items[0].id === newVendorId,
      'pending=' + JSON.stringify(pending.body.items.map((v) => v.id)));

    check('2a. new vendor is absent from All Vendors',
      !approved.body.items.some((v) => v.id === newVendorId),
      'all=' + JSON.stringify(approved.body.items.map((v) => v.id)));

    check('2b. All Vendors contains only approved rows',
      approved.body.items.length === 2 && approved.body.items.every((v) => v.approval_status === 'approved'),
      'statuses=' + JSON.stringify(approved.body.items.map((v) => v.approval_status)));

    check('2c. existing approved demo + legacy vendors stay visible',
      BizAt(approved.body.items.map((v) => v.business_name), 'میوه‌فروشی دمو') === 1 &&
      BizAt(approved.body.items.map((v) => v.business_name), 'سوپرمارکت قدیمی') === 1);

    check('2d. owner name/email are joined in the response',
      approved.body.items.some((v) => v.owner_name === 'Demo' && v.owner_email === 'demo@lifecycle.test'));

    check('2e. auth still enforced (no token -> 401)',
      (await request(server, 'GET', '/api/admin/vendors')).status === 401);

    check('2f. customer role still blocked from admin endpoints',
      (await request(server, 'GET', '/api/admin/vendors', null,
        jwt.sign({ id: 999, role: 'customer' }, 'test_secret_lifecycle', { expiresIn: '1h' }))).status === 403);

    // --- 3. approve the vendor ---
    const approve = await request(server, 'PUT', `/api/admin/vendors/${newVendorId}/approve`, {}, token);
    check('3. approve action succeeds', approve.status === 200 && approve.body.success === true);

    const afterApprovePending = await request(server, 'GET', '/api/admin/vendors/status/pending', null, token);
    const afterApproveAll = await request(server, 'GET', '/api/admin/vendors', null, token);

    check('4. approved vendor disappears from Pending',
      !afterApprovePending.body.items.some((v) => v.id === newVendorId),
      'pending=' + JSON.stringify(afterApprovePending.body.items.map((v) => v.id)));

    check('5. approved vendor appears in All Vendors',
      afterApproveAll.body.items.some((v) => v.id === newVendorId && v.approval_status === 'approved'));

    check('5a. All Vendors still holds only approved rows',
      afterApproveAll.body.items.every((v) => v.approval_status === 'approved'),
      'count=' + afterApproveAll.body.items.length);

    // --- 6. reject path ---
    const rej = await request(server, 'POST', '/api/auth/vendor/register', {
      name: 'فروشنده رد', email: 'rejected@lifecycle.test', password: 'Secret123!',
      businessName: 'مغازه رد شده', description: '', phone: '09120000000'
    });
    const rejectedId = rej.body.vendor.id;
    const rejectRes = await request(server, 'PUT', `/api/admin/vendors/${rejectedId}/reject`, {}, token);
    check('6. reject action succeeds', rejectRes.status === 200 && rejectRes.body.success === true);

    const finalPending = await request(server, 'GET', '/api/admin/vendors/status/pending', null, token);
    const finalAll = await request(server, 'GET', '/api/admin/vendors', null, token);
    const rejectedList = await request(server, 'GET', '/api/admin/vendors/status/rejected', null, token);

    check('6a. rejected vendor is in neither section',
      !finalPending.body.items.some((v) => v.id === rejectedId) &&
      !finalAll.body.items.some((v) => v.id === rejectedId));

    check('6b. rejected vendor is still retrievable via status filter',
      rejectedList.body.items.some((v) => v.id === rejectedId && v.approval_status === 'rejected'));

    // --- 7. refresh: re-fetch exactly as the page would after F5 ---
    const refreshPending = await request(server, 'GET', '/api/admin/vendors/status/pending', null, token);
    const refreshAll = await request(server, 'GET', '/api/admin/vendors', null, token);
    check('7. after refresh, sections stay consistent',
      JSON.stringify(refreshPending.body.items.map((v) => v.id)) ===
        JSON.stringify(finalPending.body.items.map((v) => v.id)) &&
      JSON.stringify(refreshAll.body.items.map((v) => v.id)) ===
        JSON.stringify(finalAll.body.items.map((v) => v.id)));

    check('8. invalid status filter is rejected',
      (await request(server, 'GET', '/api/admin/vendors/status/bogus', null, token)).status === 400);

    // The vendor this token belongs to is approved by now, so this asserts the
    // middleware consults live DB state instead of a stale approval flag.
    check('9. vendor approval middleware consults live approval status',
      (await request(server, 'GET', '/api/vendor/products', null,
        jwt.sign({ id: reg.body.user.id, role: 'vendor' }, 'test_secret_lifecycle', { expiresIn: '1h' }))).status === 200);

    const approvedVendorToken = jwt.sign(
      { id: reg.body.user.id, role: 'vendor', vendorId: newVendorId },
      'test_secret_lifecycle', { expiresIn: '1h' });
    check('9a. approved vendor can access vendor APIs',
      (await request(server, 'GET', '/api/vendor/products', null, approvedVendorToken)).status === 200);

    check('10. registration workflow untouched (second registration still pending)',
      (await request(server, 'POST', '/api/auth/vendor/register', {
        name: 'نفر سوم', email: 'third@lifecycle.test', password: 'Secret123!',
        businessName: 'سومین فروشگاه'
      })).status === 201 &&
      (await request(server, 'GET', '/api/admin/vendors/status/pending', null, token))
        .body.items.some((v) => v.business_name === 'سومین فروشگاه'));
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
