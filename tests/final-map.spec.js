const { test, expect, request } = require('@playwright/test');

const BASE = 'http://127.0.0.1:3000';

function collectDiagnostics(page) {
  const consoleErrors = [];
  const networkErrors = [];
  const mapRequests = [];

  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('requestfailed', request => {
    networkErrors.push(`${request.url()} ${request.failure()?.errorText || ''}`);
  });
  page.on('response', response => {
    const url = response.url();
    if (/geoapify\.com|maps\.geoapify/.test(url)) {
      mapRequests.push(`${response.status()} ${url}`);
    }
  });

  return { consoleErrors, networkErrors, mapRequests };
}

test.describe('Final map verification (MapLibre + Geoapify)', () => {
  test('real tiles and geographic details load', async ({ page }) => {
    const diagnostics = collectDiagnostics(page);
    await page.goto(`${BASE}/vendor-register.html`);

    await page.waitForSelector('#vendor-map .maplibregl-canvas', { timeout: 30000 });
    await page.waitForFunction(() => {
      const map = window.__vendorMapInstance;
      return map && map.loaded === true;
    }, null, { timeout: 30000 });

    const canvas = page.locator('#vendor-map .maplibregl-canvas');
    await expect(canvas).toBeVisible();
    const screenshot = await canvas.screenshot();
    expect(screenshot.length).toBeGreaterThan(20000);

    const rendered = await page.evaluate(() => {
      const map = window.__vendorMapInstance;
      const canvas = document.querySelector('#vendor-map .maplibregl-canvas');
      return {
        loaded: map?.loaded || false,
        styleLoaded: map?.styleLoaded || false,
        canvasSize: canvas ? `${canvas.width}x${canvas.height}` : 'none',
        zoom: map?.map?.getZoom?.() ?? null,
        center: map?.map?.getCenter?.() ? [map.map.getCenter().lat, map.map.getCenter().lng] : null,
        sources: map?.map ? Object.keys(map.map.getStyle().sources) : []
      };
    });
    console.log('MAP_RENDERED', JSON.stringify(rendered));
    console.log('MAP_REQUESTS', JSON.stringify(diagnostics.mapRequests.slice(0, 12)));

    expect(rendered.loaded).toBeTruthy();
    expect(rendered.canvasSize).not.toBe('none');
    expect(rendered.sources.length).toBeGreaterThan(0);
    expect(diagnostics.mapRequests.some(entry => entry.startsWith('200 '))).toBeTruthy();
  });

  test('streets and detail are visible at street zoom', async ({ page }) => {
    const diagnostics = collectDiagnostics(page);
    await page.goto(`${BASE}/vendor-register.html`);
    await page.waitForSelector('#vendor-map .maplibregl-canvas', { timeout: 30000 });
    await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });

    await page.evaluate(() => {
      window.__vendorMapInstance.map.jumpTo({ center: [51.389, 35.6892], zoom: 16 });
    });
    await page.waitForTimeout(2500);

    const screenshot = await page.locator('#vendor-map .maplibregl-canvas').screenshot();
    expect(screenshot.length).toBeGreaterThan(20000);

    const statistics = await page.evaluate(() => {
      const style = window.__vendorMapInstance.map.getStyle();
      const visibleLayers = style.layers.filter(layer => {
        const layout = layer.layout || {};
        return layout.visibility !== 'none';
      }).length;
      return {
        zoom: window.__vendorMapInstance.map.getZoom(),
        sources: Object.keys(style.sources),
        sourceType: style.sources.default?.type,
        totalLayers: style.layers.length,
        visibleLayers
      };
    });
    console.log('STREET_DETAIL', JSON.stringify(statistics));
    console.log('MAP_REQUESTS', JSON.stringify(diagnostics.mapRequests.slice(0, 15)));

    expect(statistics.zoom).toBeGreaterThanOrEqual(16);
    // Vector styles expose many styled layers; a raster style renders one
    // raster layer whose street detail is verified by tile content.
    if (statistics.sourceType === 'vector') {
      expect(statistics.visibleLayers).toBeGreaterThan(20);
    } else {
      expect(statistics.visibleLayers).toBeGreaterThanOrEqual(1);
    }
    expect(diagnostics.mapRequests.some(entry => entry.startsWith('200 '))).toBeTruthy();
  });

  test('clicking the map updates coordinates and marker', async ({ page }) => {
    collectDiagnostics(page);
    await page.goto(`${BASE}/vendor-register.html`);
    await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });

    const canvas = page.locator('#vendor-map canvas');
    const canvasBox = await canvas.boundingBox();
    await canvas.scrollIntoViewIfNeeded();
    await canvas.click({ position: { x: canvasBox.width * 0.55, y: canvasBox.height * 0.45 } });
    await page.waitForTimeout(600);

    const lat = await page.locator('#latitude').inputValue();
    const lng = await page.locator('#longitude').inputValue();
    const marker = await page.evaluate(() => {
      const markerEl = document.querySelector('#vendor-map .maplibregl-marker');
      const markerInstance = window.__vendorMapInstance?.locationMarker;
      const lngLat = markerInstance ? markerInstance.getLngLat() : null;
      return {
        count: document.querySelectorAll('#vendor-map .maplibregl-marker').length,
        lngLat: lngLat ? [lngLat.lat, lngLat.lng] : null,
        transform: markerEl ? markerEl.style.transform : null
      };
    });
    console.log('CLICK_RESULT', JSON.stringify({ lat, lng, marker }));
    console.log('MAP_CENTER', JSON.stringify(
      await page.evaluate(() => {
        const c = window.__vendorMapInstance.map.getCenter();
        return [c.lat, c.lng, window.__vendorMapInstance.map.getZoom()];
      })
    ));

    expect(lat).not.toBe('');
    expect(lng).not.toBe('');
    expect(Number(lat)).toBeGreaterThan(-90);
    expect(Number(lat)).toBeLessThan(90);
    expect(marker.count).toBe(1);
    expect(marker.lngLat).toBeTruthy();
    expect(marker.lngLat[0]).toBeCloseTo(Number(lat), 5);
    expect(marker.lngLat[1]).toBeCloseTo(Number(lng), 5);
  });

  test('GPS acquires the real position and focuses the map', async ({ page }) => {
    collectDiagnostics(page);
    await page.goto(`${BASE}/vendor-register.html`);
    await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });

    const injected = { latitude: 35.752, longitude: 51.336 };
    await page.context().grantPermissions(['geolocation'], { origin: BASE });
    await page.context().setGeolocation(injected);

    await page.click('#get-gps-btn');
    await page.waitForFunction(() => document.getElementById('latitude').value !== '', null, { timeout: 20000 });
    await page.waitForTimeout(500);

    const result = await page.evaluate(() => {
      const markerInstance = window.__vendorMapInstance?.locationMarker;
      const center = window.__vendorMapInstance.map.getCenter();
      return {
        lat: document.getElementById('latitude').value,
        lng: document.getElementById('longitude').value,
        marker: markerInstance ? [markerInstance.getLngLat().lat, markerInstance.getLngLat().lng] : null,
        center: [center.lat, center.lng],
        zoom: window.__vendorMapInstance.map.getZoom()
      };
    });
    console.log('GPS_RESULT', JSON.stringify(result));

    expect(Number(result.lat)).toBeCloseTo(injected.latitude, 3);
    expect(Number(result.lng)).toBeCloseTo(injected.longitude, 3);
    expect(result.marker).toBeTruthy();
    expect(result.marker[0]).toBeCloseTo(injected.latitude, 4);
    expect(result.marker[1]).toBeCloseTo(injected.longitude, 4);
    expect(result.zoom).toBeGreaterThanOrEqual(15);
  });

  test('location is saved and reappears after refresh', async ({ browser }) => {
    const api = await request.newContext({ baseURL: BASE });
    const email = `finalmap_${Date.now()}@example.com`;
    const register = await api.post('/api/auth/vendor/register', {
      data: {
        name: 'تست نهایی نقشه',
        email,
        password: 'password123',
        businessName: 'فروشگاه تست نهایی',
        description: 'تست',
        phone: '09120000000',
        latitude: 35.752,
        longitude: 51.336,
        address: 'تبریز'
      }
    });
    expect(register.ok()).toBeTruthy();
    const token = (await register.json()).token;

    const page = await browser.newPage();
    collectDiagnostics(page);
    await page.addInitScript(t => localStorage.setItem('authToken', t), token);
    await page.goto(`${BASE}/vendor-dashboard.html`);

    await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });
    await page.waitForFunction(() => document.getElementById('latitude').value !== '', null, { timeout: 20000 });

    const before = await page.evaluate(() => ({
      lat: document.getElementById('latitude').value,
      lng: document.getElementById('longitude').value,
      address: document.getElementById('address').value,
      marker: window.__vendorMapInstance?.locationMarker
        ? [window.__vendorMapInstance.locationMarker.getLngLat().lat, window.__vendorMapInstance.locationMarker.getLngLat().lng]
        : null
    }));
    console.log('BEFORE_REFRESH', JSON.stringify(before));

    expect(before.lat).toBe('35.752000');
    expect(before.lng).toBe('51.336000');
    expect(before.marker).toBeTruthy();
    expect(before.marker[0]).toBeCloseTo(35.752, 4);

    await page.reload();
    await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });
    await page.waitForFunction(() => document.getElementById('latitude').value !== '', null, { timeout: 20000 });

    const after = await page.evaluate(() => ({
      lat: document.getElementById('latitude').value,
      lng: document.getElementById('longitude').value,
      address: document.getElementById('address').value,
      marker: window.__vendorMapInstance?.locationMarker
        ? [window.__vendorMapInstance.locationMarker.getLngLat().lat, window.__vendorMapInstance.locationMarker.getLngLat().lng]
        : null
    }));
    console.log('AFTER_REFRESH', JSON.stringify(after));

    expect(after.lat).toBe('35.752000');
    expect(after.lng).toBe('51.336000');
    expect(after.address).toBe('تبریز');
    expect(after.marker).toBeTruthy();
    expect(after.marker[0]).toBeCloseTo(35.752, 4);
    expect(after.marker[1]).toBeCloseTo(51.336, 4);
  });

  test('console and network errors are collected across pages', async ({ browser }) => {
    const page = await browser.newPage();
    const diagnostics = collectDiagnostics(page);
    await page.goto(`${BASE}/vendor-register.html`);
    await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });
    await page.waitForTimeout(2000);

    const home = await browser.newPage();
    const homeDiagnostics = collectDiagnostics(home);
    await home.goto(`${BASE}/`);
    await home.waitForTimeout(3000);

    console.log('CONSOLE_ERRORS', JSON.stringify(diagnostics.consoleErrors.slice(0, 8)));
    console.log('NETWORK_ERRORS', JSON.stringify(diagnostics.networkErrors.slice(0, 8)));
    console.log('MAP_REQUESTS', JSON.stringify(diagnostics.mapRequests.slice(0, 10)));
    console.log('HOME_MAP_REQUESTS', JSON.stringify(homeDiagnostics.mapRequests.slice(0, 10)));
    console.log('HOME_CONSOLE_ERRORS', JSON.stringify(homeDiagnostics.consoleErrors.slice(0, 8)));

    expect(diagnostics.mapRequests.some(entry => entry.startsWith('200 '))).toBeTruthy();
    expect(diagnostics.mapRequests.some(entry => entry.startsWith('4') || entry.startsWith('5'))).toBeFalsy();
  });
});
