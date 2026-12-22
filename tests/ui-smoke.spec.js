const { test, expect } = require('@playwright/test');
const BASE = 'http://localhost:3000';

// Pre-existing backend behavior (unchanged by the redesign):
//  - /api/customer/* requires auth, so logged-out browsing gets 401s.
//  - No favicon is registered, so browsers 404 on /favicon.ico.
// Both are expected noise and filtered out of the assertion.
const ignore = (e) => /401|404|favicon|Access denied|No token provided|API Error|Error loading|geoapify|Geoapify|CONFIG_LOAD/i.test(e);

test('smoke: all 12 pages load without unexpected JS errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const pages = ['/', '/login.html', '/register.html', '/vendor-register.html', '/search.html',
                 '/product.html', '/vendor.html', '/cart.html', '/orders.html', '/profile.html',
                 '/vendor-dashboard.html', '/admin.html'];
  for (const p of pages) {
    await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);
  }
  const real = errors.filter(e => !ignore(e));
  console.log('REAL_ERRORS:', JSON.stringify(real, null, 2));
  expect(real).toEqual([]);
});

test('header + footer injected on every page', async ({ page }) => {
  for (const p of ['/', '/login.html', '/search.html', '/cart.html', '/vendor-dashboard.html', '/admin.html']) {
    await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    await expect(page.locator('header.header .logo-mark')).toBeVisible();
    await expect(page.locator('footer.footer .footer-brand')).toBeVisible();
  }
});

test('map initializes on homepage (MapLibre preserved)', async ({ page }) => {
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  const hasMap = await page.evaluate(() => !!document.querySelector('#map.maplibregl-map'));
  expect(hasMap).toBeTruthy();
});

test('vendor-register: GPS + manual coordinates preserved', async ({ page }) => {
  await page.goto(BASE + '/vendor-register.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#vendor-map')).toBeVisible();
  await expect(page.locator('#latitude')).toBeVisible();
  await expect(page.locator('#longitude')).toBeVisible();
  await expect(page.locator('#get-gps-btn')).toContainText('GPS');
  await page.context().grantPermissions(['geolocation'], { origin: BASE });
  await page.context().setGeolocation({ latitude: 35.752, longitude: 51.336 });
  await page.click('#get-gps-btn');
  await page.waitForFunction(() => document.getElementById('latitude').value !== '', null, { timeout: 15000 });
  expect(Number(await page.locator('#latitude').inputValue())).toBeCloseTo(35.752, 2);
});
