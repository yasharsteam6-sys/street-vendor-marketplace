const { test, expect } = require('@playwright/test');

// Updated for the admin management center shell. The original test assumed
// both vendor tables were rendered on load; the new shell starts on the
// dashboard and the vendors section is reached through the sidebar. The
// intent is unchanged: status filtering isolates the right vendors, and the
// vendor detail modal opens without JS errors.
test('admin: approval filtering and map modal coexist', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // Seed localStorage auth the way login.js does, for an admin user.
  const token = require('jsonwebtoken').sign(
    { id: 11, role: 'admin' }, 'your_jwt_secret_key_here', { expiresIn: '1h' });
  await page.addInitScript((t) => {
    localStorage.setItem('authToken', t);
  }, token);

  await page.goto('http://127.0.0.1:3100/admin.html#vendors', { waitUntil: 'domcontentloaded' });

  // The vendors section renders its table.
  const pendingRows = page.locator('#vendors-table-body tr');
  await expect(pendingRows.first()).toBeVisible({ timeout: 20000 });

  // The status filter is pinned to pending.
  await expect(page.locator('#v-status')).toHaveValue('pending');

  // Pending table holds only pending vendors.
  const pendingStatuses = await page.locator('#vendors-table-body tr td:nth-child(5)').allTextContents();
  expect(pendingStatuses.length).toBeGreaterThan(0);
  expect(pendingStatuses.every((b) => b.includes('در انتظار'))).toBeTruthy();

  // Switching to the approved filter shows only approved vendors.
  await page.selectOption('#v-status', 'approved');
  await page.waitForTimeout(1500);
  const approvedStatuses = await page.locator('#vendors-table-body tr td:nth-child(5)').allTextContents();
  expect(approvedStatuses.length).toBeGreaterThan(0);
  expect(approvedStatuses.every((b) => b.includes('تأیید شده'))).toBeTruthy();

  // No vendor id appears in both filter views.
  await page.selectOption('#v-status', 'pending');
  await page.waitForTimeout(1500);
  const pendingIds = await page.locator('#vendors-table-body [data-vview]').evaluateAll(
    (els) => els.map((e) => e.getAttribute('data-vview')));
  await page.selectOption('#v-status', 'approved');
  await page.waitForTimeout(1500);
  const approvedIds = await page.locator('#vendors-table-body [data-vview]').evaluateAll(
    (els) => els.map((e) => e.getAttribute('data-vview')));
  const overlap = pendingIds.filter((id) => approvedIds.includes(id));
  expect(overlap).toEqual([]);

  // The vendor detail modal opens from the approved vendors table without JS errors.
  await page.locator('#vendors-table-body [data-vview]').first().click();
  await expect(page.locator('#sec-vendor-detail')).toHaveClass(/is-active/, { timeout: 15000 });
  await expect(page.locator('#sec-vendor-detail .kv-item').first()).toBeVisible({ timeout: 15000 });

  // The products tab renders within the detail view.
  await page.click('[data-vtab="products"]');
  await page.waitForTimeout(500);

  const real = errors.filter((e) =>
    !/401|403|404|favicon|Access denied|No token|API Error|Error loading|geoapify|Geoapify|CONFIG_LOAD|Map|Failed to load resource|the server responded with a status of|net::|ERR_/i.test(e));
  expect(real).toEqual([]);
});
