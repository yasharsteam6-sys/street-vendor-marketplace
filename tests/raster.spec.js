const { test, expect } = require('@playwright/test');
const BASE = 'http://127.0.0.1:3000';

test('raster mode renders real map content', async ({ page }) => {
  const consoleMessages = [];
  page.on('console', m => consoleMessages.push(`${m.type()}: ${m.text()}`));

  await page.goto(`${BASE}/vendor-register.html`);
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });

  const debug = await page.evaluate(() => {
    const instance = window.__vendorMapInstance;
    return {
      renderModeOption: instance?.options?.renderMode,
      mapConstructorStyle: instance?.map?.style ? Object.keys(instance.map.style.sources || {}) : null
    };
  });
  console.log('INSTANCE_DEBUG', JSON.stringify(debug, null, 1));

  await page.evaluate(() => window.__vendorMapInstance.map.jumpTo({ center: [51.389, 35.6892], zoom: 16 }));
  await page.waitForTimeout(4000);

  const state = await page.evaluate(() => {
    const map = window.__vendorMapInstance.map;
    const style = map.getStyle();
    return {
      sources: Object.keys(style.sources),
      sourceType: style.sources.default?.type,
      layers: style.layers.length,
      zoom: map.getZoom()
    };
  });
  console.log('RASTER_STATE', JSON.stringify(state, null, 1));

  await page.locator('#vendor-map canvas').screenshot({ path: 'tests/raster-canvas.png' });
  console.log('CONSOLE_ERRORS', JSON.stringify(consoleMessages.filter(m => m.startsWith('error')), null, 1));
  expect(state.sourceType).toBe('raster');
});
