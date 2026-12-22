const { test, expect } = require('@playwright/test');
const BASE = 'http://localhost:3000';

// Pre-existing backend/environment noise (see ui-smoke.spec.js):
//  - /api/customer/* requires auth, so logged-out browsing gets 401s.
//  - No favicon is registered, so browsers 404 on /favicon.ico.
//  - Geoapify map tiles may 403/500 depending on quota and HTTP/2 handling.
// All expected noise, filtered out of the assertions.
const ignore = (e) => /401|403|404|500|favicon|Access denied|No token provided|API Error|Error loading|geoapify|Geoapify|Failed to load resource|ERR_HTTP2|CONFIG_LOAD/i.test(e);

const ALL_PAGES = ['/', '/login.html', '/register.html', '/vendor-register.html', '/search.html',
  '/product.html', '/vendor.html', '/cart.html', '/orders.html', '/profile.html',
  '/vendor-dashboard.html', '/admin.html'];

async function login(page, email, password) {
  // localStorage is per-origin, so land on the site before storing the token.
  await page.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  return page.evaluate(async ({ email, password }) => {
    const r = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await r.json();
    if (data.success) localStorage.setItem('authToken', data.token);
    return data;
  }, { email, password });
}

/* ---------- Part 1: footer navigation centering ---------- */

test('footer: links are centered on the full footer width, desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);

  const g = await page.evaluate(() => {
    const f = document.querySelector('footer.footer');
    const links = f.querySelector('.footer-links');
    const brand = f.querySelector('.footer-brand');
    const copy = f.querySelector('p');
    const fr = f.getBoundingClientRect(), lr = links.getBoundingClientRect();
    return {
      linksCx: lr.left + lr.width / 2,
      footerCx: fr.left + fr.width / 2,
      brandRight: brand.getBoundingClientRect().right,
      copyLeft: copy.getBoundingClientRect().left,
      linksLeft: lr.left, linksRight: lr.right
    };
  });

  expect(Math.abs(g.linksCx - g.footerCx)).toBeLessThan(1);
  expect(g.brandRight).toBeGreaterThan(g.linksRight);
  expect(g.copyLeft).toBeLessThan(g.linksLeft);
});

test('footer: centered with no collisions at every breakpoint', async ({ page }) => {
  for (const w of [1440, 1280, 1024, 900, 768, 600, 480, 390, 360]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);

    const m = await page.evaluate(() => {
      const f = document.querySelector('footer.footer');
      const links = f.querySelector('.footer-links');
      const brand = f.querySelector('.footer-brand');
      const copy = f.querySelector('p');
      const lr = links.getBoundingClientRect(), fr = f.getBoundingClientRect();
      const br = brand.getBoundingClientRect(), cr = copy.getBoundingClientRect();
      const vOverlap = (a, b) => a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const horizontallyClear = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1;
      return {
        linksCx: lr.left + lr.width / 2,
        footerCx: fr.left + fr.width / 2,
        collide: (vOverlap(lr, br) && !horizontallyClear(lr, br)) ||
                 (vOverlap(lr, cr) && !horizontallyClear(lr, cr)),
        scrollW: document.documentElement.scrollWidth
      };
    });

    expect(m.collide).toBe(false);
    expect(m.scrollW).toBeLessThanOrEqual(w);
    expect(Math.abs(m.linksCx - m.footerCx)).toBeLessThan(2);
  }
});

test('footer: centering applies on every page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const p of ALL_PAGES) {
    await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    const g = await page.evaluate(() => {
      const f = document.querySelector('footer.footer');
      if (!f) return null;
      const lr = f.querySelector('.footer-links').getBoundingClientRect();
      const fr = f.getBoundingClientRect();
      return { d: Math.abs(lr.left + lr.width / 2 - (fr.left + fr.width / 2)) };
    });
    expect(g).not.toBeNull();
    expect(g.d).toBeLessThan(2);
  }
});

/* ---------- Part 2: seller registration discoverability ---------- */

test('guest: header CTA, promo section and both CTAs work', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERR: ' + e.message));

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);

  await expect(page.locator('[data-seller-cta="header"]')).toBeVisible();
  await expect(page.locator('[data-seller-cta="header"]')).toContainText('ثبت مغازه');
  await expect(page.locator('#seller-promo')).toBeVisible();
  await expect(page.locator('[data-seller-cta="promo"]')).toContainText('ثبت مغازه من');

  await page.click('[data-seller-cta="header"]');
  await page.waitForURL('**/vendor-register.html');
  await expect(page.locator('#vendor-register-form')).toBeVisible();
  console.log('HEADER CTA -> vendor-register OK');

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.click('[data-seller-cta="promo"]');
  await page.waitForURL('**/vendor-register.html');
  await expect(page.locator('#vendor-register-form')).toBeVisible();
  console.log('PROMO CTA -> vendor-register OK');

  expect(errors.filter(e => !ignore(e))).toEqual([]);
});

test('guest: mobile bottom nav exposes the seller CTA', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await expect(page.locator('.mobile-nav a.is-seller-cta')).toBeVisible();
  await page.click('.mobile-nav a.is-seller-cta');
  await page.waitForURL('**/vendor-register.html');
});

test('customer: guest-only promo hidden, shopping undisturbed', async ({ page }) => {
  await login(page, 'test@example.com', 'test123');
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  expect(await page.locator('[data-seller-cta="header"]').count()).toBe(0);
  expect(await page.locator('[data-seller-cta="promo"]').count()).toBe(0);
  await expect(page.locator('#seller-promo[hidden]')).toBeAttached();
  await expect(page.locator('.user-chip')).toBeVisible();
});

test('vendor: no seller CTAs, dashboard reachable', async ({ page }) => {
  await login(page, 'vendor1_2@example.com', 'test123');
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  expect(await page.locator('[data-seller-cta="header"]').count()).toBe(0);
  expect(await page.locator('[data-seller-cta="promo"]').count()).toBe(0);

  await page.goto(BASE + '/vendor-dashboard.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  expect(await page.locator('[data-seller-cta="header"]').count()).toBe(0);
  await expect(page.locator('header.header .logo-mark')).toBeVisible();
});

test('admin: no seller CTAs, admin panel intact', async ({ page }) => {
  await login(page, 'admin@example.com', 'password123');
  await page.goto(BASE + '/admin.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  expect(await page.locator('[data-seller-cta="header"]').count()).toBe(0);
  expect(await page.locator('[data-seller-cta="promo"]').count()).toBe(0);
  // The admin shell brands itself in the sidebar, not the injected header.
  await expect(page.locator('.admin-sidebar-brand .logo-mark')).toBeVisible();
});

test('login page: existing seller registration link preserved', async ({ page }) => {
  await page.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  const link = page.locator('.auth-alt-links a[href="/vendor-register.html"]');
  await expect(link).toBeVisible();
  await expect(link).toContainText('ثبت‌نام به عنوان فروشنده');
  await link.click();
  await page.waitForURL('**/vendor-register.html');
});

test('seller registration flow: end-to-end submission still works', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERR: ' + e.message));
  await page.goto(BASE + '/vendor-register.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);

  await expect(page.locator('#vendor-map')).toBeVisible();
  await page.fill('#name', 'تست ثبت مغازه');
  const email = `seller.cta.${Date.now()}@example.com`;
  await page.fill('#email', email);
  await page.fill('#password', 'password123');
  await page.fill('#confirmPassword', 'password123');
  await page.fill('#businessName', 'مغازه تستی');
  await page.fill('#phone', '09120000000');
  await page.click('button[type="submit"]');
  await page.waitForTimeout(4000);
  expect(page.url()).toContain('vendor-dashboard');
  expect(errors.filter(e => !ignore(e))).toEqual([]);
});
