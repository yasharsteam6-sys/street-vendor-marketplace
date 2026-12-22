/**
 * Location-based recommendation configuration.
 *
 * Single source of truth for every radius/limit used by the recommendations
 * API and the homepage. Nothing in the app hardcodes a radius elsewhere.
 * Override any of them with environment variables (e.g. in .env).
 */

const DEFAULT_RADIUS_KM = 5;
const MAX_RADIUS_KM = 50;

function readNumber(name, fallback) {
  const raw = process.env[name];
  const value = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function getRecommendationConfig() {
  const radiusKm = Math.min(
    readNumber('RECOMMENDATION_RADIUS_KM', DEFAULT_RADIUS_KM),
    MAX_RADIUS_KM
  );
  const expansionFactor = readNumber('RECOMMENDATION_EXPANSION_FACTOR', 4);
  const limit = Math.min(readNumber('RECOMMENDATION_LIMIT', 12), 48);

  return {
    // Initial search radius around the customer's home, in kilometres.
    radiusKm,
    // When fewer than `minNearby` approved stores fall inside `radiusKm`, the
    // radius is multiplied by this factor (once) rather than dropping stores.
    expansionFactor,
    // Minimum nearby results before considering the radius too sparse.
    minNearby: Math.min(readNumber('RECOMMENDATION_MIN_NEARBY', 4), limit),
    // Maximum stores returned in one response.
    limit,
    // Absolute cap so a misconfigured env var cannot effectively disable the
    // radius filter for every customer.
    maxRadiusKm: MAX_RADIUS_KM
  };
}

module.exports = { getRecommendationConfig, DEFAULT_RADIUS_KM, MAX_RADIUS_KM };
