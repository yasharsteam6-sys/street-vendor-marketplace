/**
 * Geographic helpers for location-based recommendations.
 *
 * Distances are great-circle (Haversine) on a sphere of mean Earth radius.
 * Accurate enough for neighborhood-scale vendor discovery (< 100 km);
 * it never compares addresses as text.
 */

const EARTH_RADIUS_M = 6371000;

const toRadians = (degrees) => degrees * Math.PI / 180;

/**
 * Haversine great-circle distance in metres between two coordinates.
 * Returns null when either side is missing a coordinate.
 */
function haversineDistance(latA, lonA, latB, lonB) {
  // Number(null) is 0, which would otherwise silently plot a missing
  // coordinate onto the Gulf of Guinea — reject null/undefined explicitly.
  if (latA == null || lonA == null || latB == null || lonB == null) return null;
  const a = Number(latA);
  const b = Number(lonA);
  const c = Number(latB);
  const d = Number(lonB);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || !Number.isFinite(d)) {
    return null;
  }

  const phi1 = toRadians(a);
  const phi2 = toRadians(c);
  const deltaPhi = toRadians(c - a);
  const deltaLambda = toRadians(d - b);

  const sinPhi = Math.sin(deltaPhi / 2);
  const sinLambda = Math.sin(deltaLambda / 2);

  const h = sinPhi * sinPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinLambda * sinLambda;

  // Clamp to guard against floating-point drift past ±1.
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * "۰٫۸ کیلومتر" / "۳۵۰ متر" — Persian-localized, Persian numerals.
 */
function formatDistanceFa(metres) {
  const m = Number(metres);
  if (!Number.isFinite(m)) return '';
  if (m < 1000) return UI_faInt(Math.round(m)) + ' متر';
  const km = m / 1000;
  const rounded = km >= 100 ? Math.round(km) : Math.round(km * 10) / 10;
  return UI_faNum(String(rounded)) + ' کیلومتر';
}

/* Persian digits + Persian decimal separator, without pulling the DOM layer in. */
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
function UI_faNum(text) {
  return String(text).replace(/\d/g, (d) => FA_DIGITS[+d]).replace(/\./, '٫');
}
function UI_faInt(value) {
  return UI_faNum(String(Number(value) || 0));
}

module.exports = { haversineDistance, formatDistanceFa, EARTH_RADIUS_M };
