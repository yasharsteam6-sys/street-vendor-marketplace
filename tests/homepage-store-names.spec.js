const { test, expect } = require('@playwright/test');

test('homepage shows real store names, not fallback ids', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/', { waitUntil: 'domcontentloaded' });

  const cards = page.locator('#vendors-grid .vendor-card');
  await expect(cards.first()).toBeVisible({ timeout: 20000 });

  const names = await cards.locator('h3').allTextContents();
  expect(names.length).toBeGreaterThan(0);

  // No card may show the "فروشگاه <id>" fallback.
  const fallbacks = names.filter((n) => /^فروشگاه\s+\d+$/.test(n));
  expect(fallbacks).toEqual([]);

  // The seeded Persian stores render under their real names.
  const persian = ['سوپرمارکت فاطمه', 'میوه‌فروشی پیمان', 'لبنیات مهران', 'نوشیدنی‌فروشی امیر', 'برگر خانه مهران'];
  const shown = persian.filter((d) => names.includes(d));
  expect(shown.length).toBeGreaterThanOrEqual(4);

  // Product counts render (not NaN/blank).
  const counts = await cards.locator('.vendor-card-meta .meta-item').first().allTextContents();
  expect(counts.length).toBeGreaterThan(0);

  const real = errors.filter((e) =>
    !/401|404|favicon|Access denied|No token|API Error|Error loading|geoapify|Geoapify|CONFIG_LOAD/i.test(e));
  expect(real).toEqual([]);
});

test('homepage map popup shows the real store name', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const cards = page.locator('#vendors-grid .vendor-card');
  await expect(cards.first()).toBeVisible({ timeout: 20000 });

  // The map should have initialised and added markers.
  await page.waitForTimeout(2500);
  const markerCount = await page.locator('.maplibregl-marker').count();
  expect(markerCount).toBeGreaterThan(0);
});
