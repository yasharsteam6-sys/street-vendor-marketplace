const { test, expect } = require('@playwright/test');
const BASE = 'http://127.0.0.1:3000';

test('decoded raster tiles contain real map imagery', async ({ page }) => {
  await page.goto(`${BASE}/vendor-register.html`);
  await page.waitForFunction(() => window.__vendorMapInstance?.loaded === true, null, { timeout: 30000 });

  const result = await page.evaluate(async () => {
    const config = await fetch('/api/map/config').then(r => r.json());
    const apiKey = config.styleUrl.split('apiKey=')[1];
    const styleName = 'osm-bright';

    // Fetch one actual raster tile the map is displaying and decode it as an image.
    const tileUrl = `https://maps.geoapify.com/v1/tile/${styleName}/14/10530/6451.png?apiKey=${encodeURIComponent(apiKey)}`;
    const response = await fetch(tileUrl);
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);

    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

    const counts = new Map();
    for (let i = 0; i < data.length; i += 16) {
      const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const samples = Math.max(1, Math.floor(data.length / 16));

    return {
      status: response.status,
      tileBytes: blob.size,
      tileDims: `${bitmap.width}x${bitmap.height}`,
      distinctColors: counts.size,
      dominant: sorted[0][0],
      dominantRatio: sorted[0][1] / samples,
      topColors: sorted.slice(0, 5).map(([color, count]) => ({ color, count }))
    };
  });

  console.log('TILE_CONTENT', JSON.stringify(result, null, 1));
  expect(result.status).toBe(200);
  expect(result.tileDims).toBe('256x256');
  expect(result.distinctColors).toBeGreaterThan(100);
});
