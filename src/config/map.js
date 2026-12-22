const GEOAPIFY_ORIGIN = 'https://maps.geoapify.com';

function getMapConfig() {
  const customStyleUrl = (process.env.MAP_STYLE_URL || '').trim();
  const apiKey = (process.env.GEOAPIFY_API_KEY || '').trim();
  const style = encodeURIComponent((process.env.GEOAPIFY_MAP_STYLE || 'osm-bright').trim());

  return {
    provider: customStyleUrl ? 'custom' : 'geoapify',
    styleUrl: customStyleUrl || (apiKey
      ? `${GEOAPIFY_ORIGIN}/v1/styles/${style}/style.json?apiKey=${encodeURIComponent(apiKey)}`
      : null),
    renderMode: (process.env.MAP_RENDER_MODE || 'auto').trim().toLowerCase(),
    attribution: customStyleUrl ? (process.env.MAP_ATTRIBUTION || '').trim() : null
  };
}

function getMapAllowedOrigins() {
  const origins = new Set([GEOAPIFY_ORIGIN]);
  const configuredUrls = [
    process.env.MAP_STYLE_URL,
    ...(process.env.MAP_PROVIDER_ORIGINS || '').split(',')
  ];

  for (const value of configuredUrls) {
    if (!value || !value.trim()) continue;
    try {
      const url = new URL(value.trim());
      if (url.protocol === 'https:') origins.add(url.origin);
    } catch {
      // Invalid provider URLs are reported by the browser's map error handling.
    }
  }

  return [...origins];
}

module.exports = { getMapConfig, getMapAllowedOrigins };
