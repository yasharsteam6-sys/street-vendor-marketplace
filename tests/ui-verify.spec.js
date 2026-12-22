const { test, expect } = require('@playwright/test');
const BASE = 'http://localhost:3000';

test('design system computes correctly on all pages', async ({ page }) => {
  const pages = ['/', '/login.html', '/search.html', '/cart.html', '/vendor-register.html', '/vendor-dashboard.html', '/admin.html'];
  for (const p of pages) {
    await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    const css = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return {
        font: s.getPropertyValue('--font-sans').includes('Vazirmatn'),
        primary: s.getPropertyValue('--color-primary').trim(),
        bg: s.getPropertyValue('--color-background').trim(),
        radius: s.getPropertyValue('--radius-md').trim(),
        shadow: s.getPropertyValue('--shadow-md').trim().length > 5,
        bodyFont: getComputedStyle(document.body).fontFamily.includes('Vazirmatn'),
        bodyBg: getComputedStyle(document.body).backgroundColor
      };
    });
    expect(css.font, p + ' font token').toBeTruthy();
    expect(css.primary, p + ' primary token').toBe('#C2410C');
    expect(css.bodyFont, p + ' body font').toBeTruthy();
  }
  console.log('DESIGN TOKENS_OK');
});

test('no horizontal overflow at mobile breakpoints', async ({ page }) => {
  for (const [name, w] of [['375', 375], ['390', 390], ['768', 768], ['1024', 1024], ['1440', 1440]]) {
    await page.setViewportSize({ width: w, height: 850 });
    for (const p of ['/', '/search.html', '/cart.html', '/vendor-dashboard.html', '/admin.html']) {
      await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        bodyH: document.body.scrollHeight
      }));
      expect(overflow.scrollW, `${name} ${p} h-overflow`).toBeLessThanOrEqual(overflow.innerW);
    }
    console.log('BREAKPOINT_OK', name);
  }
});

test('mobile nav appears below 768px, hidden above', async ({ page }) => {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 500, height: 850 });
  await page.waitForTimeout(300);
  expect(await page.locator('.mobile-nav').isVisible()).toBeTruthy();
  await page.setViewportSize({ width: 1024, height: 850 });
  await page.waitForTimeout(300);
  expect(await page.locator('.mobile-nav').isVisible()).toBeFalsy();
});

test('focus states + AA contrast on key elements', async ({ page }) => {
  await page.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  await page.locator('#email').focus();
  const boxShadow = await page.locator('#email').evaluate(el => getComputedStyle(el).boxShadow);
  expect(boxShadow).not.toBe('none');
  const contrast = await page.evaluate(() => {
    function ratio(a, b) {
      const lum = (c) => { const v = parseInt(c.slice(1), 16);
        const ch = [[0.2126, 0.7152, 0.0722][0]], x = [v >> 16, (v >> 8) & 255, v & 255].map(ch => { ch = ch / 255; return ch <= 0.03928 ? ch / 12.92 : Math.pow((ch + 0.055) / 1.055, 2.4); });
      return 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2]; };
      const l1 = lum(a) + 0.05, l2 = lum(b) + 0.05;
      return l1 > l2 ? l1 / l2 : l2 / l1;
    }
    const btn = document.querySelector('.btn-primary');
    const bg = getComputedStyle(btn).backgroundColor;
    const hex = '#' + bg.match(/\d+/g).map(n => Number(n).toString(16).padStart(2, '0')).join('');
    return ratio(hex, '#ffffff');
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  console.log('CONTRAST_OK', contrast.toFixed(2));
});
