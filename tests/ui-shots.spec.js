const { test, request } = require('@playwright/test');
const BASE = 'http://localhost:3000';

test('capture desktop screenshots', async ({ browser }) => {
  const api = await request.newContext({ baseURL: BASE });
  const email = `shot_${Date.now()}@example.com`;
  
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  for (const p of ['/', '/login.html', '/register.html', '/search.html', '/cart.html', '/vendor-register.html']) {
    await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    const name = p === '/' ? 'home' : p.replace('/', '').replace('.html', '');
    await page.screenshot({ path: `tests/shot-${name}.png` });
  }
  await page.close();
});
