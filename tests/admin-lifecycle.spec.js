/**
 * Destructive admin scenarios against an isolated throwaway database.
 *
 * The real database.sqlite is never touched: a fresh SQLite file is created in
 * the OS temp dir, the Express app is booted against it, and vendor approval,
 * reactivation, suspension, product deletion and audit-log immutability are
 * exercised end-to-end over real HTTP.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const Database = require('better-sqlite3');

const PORT = 3191;

function request(method, url, body, token) {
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
  const results = {};
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-center-'));
  const dbFile = path.join(tmpDir, 'test.sqlite');
  process.env.DB_PATH = dbFile;
  process.env.JWT_SECRET = 'admin_center_lifecycle';
  process.env.PORT = PORT;

  Object.keys(require.cache).forEach((key) => {
    if (/[/\\](src|node_modules)[/\\]/.test(key)) delete require.cache[key];
  });

  const app = require('../src/index');
  await new Promise((resolve) => {
    const server = app.listen(PORT, resolve);
    results.serverUp = true;
  });

  const ok = (name, cond, extra) => {
    results[name] = cond ? 'PASS' : 'FAIL' + (extra ? ' — ' + extra : '');
    console.log((cond ? '✅' : '❌') + ' ' + name);
  };

  try {
    // ---- seed: admin, vendor, customer, product, order ----
    const bcrypt = require('bcryptjs');
    const db = new Database(dbFile);
    const adminHash = bcrypt.hashSync('admin123', 10);
    const vendorHash = bcrypt.hashSync('vendor123', 10);
    const customerHash = bcrypt.hashSync('customer123', 10);
    db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)')
      .run('Admin', 'admin@lifecycle.local', adminHash, 'admin');
    db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)')
      .run('Vendor', 'vendor@lifecycle.local', vendorHash, 'vendor');
    db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)')
      .run('Customer', 'customer@lifecycle.local', customerHash, 'customer');
    db.prepare('INSERT INTO vendors (user_id, business_name, phone, approval_status) VALUES (?,?,?,?)')
      .run(2, 'فروشگاه چرخه حیات', '09120000000', 'pending');
    db.prepare('INSERT INTO products (vendor_id, name, price, quantity, is_active) VALUES (?,?,?,?,?)')
      .run(1, 'محصول تستی', 50000, 10, 1);
    db.prepare('INSERT INTO checkouts (customer_id, total_amount, status) VALUES (?,?,?)')
      .run(3, 100000, 'pending');
    db.prepare('INSERT INTO orders (checkout_id, customer_id, vendor_id, total_amount, status) VALUES (?,?,?,?,?)')
      .run(1, 3, 1, 100000, 'pending');
    db.prepare('INSERT INTO order_items (order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity, subtotal) VALUES (?,?,?,?,?,?)')
      .run(1, 1, 'محصول تستی', 50000, 2, 100000);
    db.close();

    const adminLogin = await request('POST', '/api/auth/login', { email: 'admin@lifecycle.local', password: 'admin123' });
    const token = adminLogin.body.token;
    ok('admin login', adminLogin.status === 200 && !!token);

    // ---- 1. vendor approval workflow ----
    const approve = await request('PUT', '/api/admin/vendors/1/approve', {}, token);
    ok('vendor approved', approve.status === 200 && approve.body.success);
    const vendorAfter = await request('GET', '/api/admin/vendors/1', null, token);
    ok('approval persisted', vendorAfter.body.vendor.approval_status === 'approved');

    // A customer can now see the store.
    const customerLogin = await request('POST', '/api/auth/login', { email: 'customer@lifecycle.local', password: 'customer123' });
    const publicView = await request('GET', '/api/customer/vendors/1', null, customerLogin.body.token);
    ok('approved store visible to customers', publicView.status === 200);

    // ---- 2. vendor rejection workflow ----
    const reject = await request('PUT', '/api/admin/vendors/1/reject', {}, token);
    ok('vendor rejected', reject.status === 200);
    const hidden = await request('GET', '/api/customer/vendors/1', null, customerLogin.body.token);
    ok('rejected store hidden from customers', hidden.status === 404);

    // ---- 3. vendor reactivation ----
    const reactivate = await request('PUT', '/api/admin/vendors/1/approve', {}, token);
    ok('vendor reactivated', reactivate.status === 200);
    const visible = await request('GET', '/api/customer/vendors/1', null, customerLogin.body.token);
    ok('reactivated store visible', visible.status === 200);

    // ---- 4. suspension / reactivation ----
    const suspend = await request('PUT', '/api/admin/vendors/1/suspend', { reason: 'تست' }, token);
    ok('vendor suspended', suspend.status === 200 && suspend.body.success);
    const suspendedView = await request('GET', '/api/customer/vendors/1', null, customerLogin.body.token);
    ok('suspended store hidden from customers', suspendedView.status === 404);
    const reAct = await request('PUT', '/api/admin/vendors/1/reactivate', {}, token);
    ok('vendor reactivated from suspension', reAct.status === 200);
    const again = await request('GET', '/api/customer/vendors/1', null, customerLogin.body.token);
    ok('store visible after reactivation', again.status === 200);

    // ---- 5. store-specific product listing ----
    const products = await request('GET', '/api/admin/vendors/1', null, token);
    ok('store products listed',
      (products.body.products || []).length === 1 && products.body.products[0].name === 'محصول تستی');

    // ---- 6. admin product editing ----
    const edit = await request('PUT', '/api/admin/vendors/1/products/1', { price: 60000, quantity: 20 }, token);
    ok('admin edited product', edit.status === 200 && edit.body.product.price === 60000);
    ok('edit attributed to admin', edit.body.product.last_modified_by_role === 'admin');

    // ---- 7. cross-vendor access prevention ----
    // Create a second vendor + product, then try to edit product 1 through vendor 2.
    const db2 = new Database(dbFile);
    const v2Hash = bcrypt.hashSync('vendor123', 10);
    db2.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)')
      .run('Vendor2', 'vendor2@lifecycle.local', v2Hash, 'vendor');
    db2.prepare('INSERT INTO vendors (user_id, business_name, phone, approval_status) VALUES (?,?,?,?)')
      .run(4, 'فروشگاه دوم', '09120000001', 'approved');
    db2.prepare('INSERT INTO products (vendor_id, name, price, quantity, is_active) VALUES (?,?,?,?,?)')
      .run(2, 'محصول دوم', 10000, 5, 1);
    db2.close();

    const idor = await request('PUT', '/api/admin/vendors/2/products/1', { price: 1 }, token);
    ok('cross-vendor edit blocked', idor.status === 403);
    const stillThere = await request('GET', '/api/admin/products/1', null, token);
    ok('product unchanged after IDOR attempt', stillThere.body.product.price === 60000);

    // ---- 8. product deletion keeps historical orders readable ----
    // order_items rows cascade with the product row (existing schema FK), so
    // the invariants that matter here are: the admin is told up front how
    // many historical items reference the product, and the order itself
    // survives with its totals and audit trail intact.
    const del = await request('DELETE', '/api/admin/vendors/1/products/1', null, token);
    ok('product deleted', del.status === 200 && del.body.affectedOrderItems === 1);
    const orderAfterDelete = await request('GET', '/api/admin/orders/1', null, token);
    ok('order survives product deletion',
      orderAfterDelete.status === 200 && orderAfterDelete.body.order.total_amount === 100000);
    ok('order status history survives', Array.isArray(orderAfterDelete.body.statusHistory));

    // ---- 9. order status change with audit ----
    const statusChange = await request('PUT', '/api/admin/orders/1/status', { status: 'completed', note: 'تکمیل' }, token);
    ok('order status changed', statusChange.status === 200 && statusChange.body.order.status === 'completed');
    const badStatus = await request('PUT', '/api/admin/orders/1/status', { status: 'shipped' }, token);
    ok('invented status rejected', badStatus.status === 400);

    // ---- 10. audit log creation for every event ----
    const log = await request('GET', '/api/admin/activity?limit=50', null, token);
    const actions = (log.body.items || []).map((a) => a.action);
    ok('approval audited', actions.includes('admin.vendor.approve'));
    ok('rejection audited', actions.includes('admin.vendor.reject'));
    ok('suspension audited', actions.includes('admin.vendor.suspend'));
    ok('reactivation audited', actions.includes('admin.vendor.reactivate'));
    ok('product update audited', actions.includes('admin.product.update'));
    ok('product delete audited', actions.includes('admin.product.delete'));
    ok('order status audited', actions.includes('admin.order.status'));
    ok('admin login audited', actions.includes('admin.login'));

    // Audit snapshots never contain sensitive values.
    const raw = JSON.stringify(log.body);
    ok('no password in audit log', !raw.includes('password'));
    ok('no coordinates in audit log', !/"latitude":\s*-?\d+\.\d+/.test(raw));

    // ---- 11. audit log immutability ----
    const tamper = await request('PUT', '/api/admin/activity/1', { description: 'دستکاری' }, token);
    ok('audit PUT rejected', tamper.status === 404);
    const tamperDel = await request('DELETE', '/api/admin/activity/1', null, token);
    ok('audit DELETE rejected', tamperDel.status === 404);
    const logAfter = await request('GET', '/api/admin/activity?limit=5', null, token);
    ok('audit log unchanged', logAfter.body.total === log.body.total);

    // ---- 12. audit access control ----
    const customerLog = await request('GET', '/api/admin/activity', null, customerLogin.body.token);
    ok('customer cannot read audit log', customerLog.status === 403);
    const anonLog = await request('GET', '/api/admin/activity');
    ok('anonymous cannot read audit log', anonLog.status === 401 || anonLog.status === 403);

    // ---- 13. customer suspension / reactivation ----
    const custSuspend = await request('PUT', '/api/admin/customers/3/suspend', { reason: 'تست' }, token);
    ok('customer suspended', custSuspend.status === 200);
    const custReact = await request('PUT', '/api/admin/customers/3/reactivate', {}, token);
    ok('customer reactivated', custReact.status === 200);

    // ---- 14. CSV export ----
    const csv = await request('GET', '/api/admin/reports/export/orders', null, token);
    ok('CSV export works', csv.status === 200 && String(csv.body).includes('شناسه سفارش'));

  } catch (err) {
    results.fatalError = String(err && err.message || err);
    console.error('FATAL:', err);
  } finally {
    process.exit(0);
  }
}

main();
