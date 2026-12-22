/**
 * Store recommendations (homepage "فروشگاه‌های پیشنهادی").
 *
 * One endpoint serves both audiences:
 *
 *  - Guest (no token): every *approved* vendor, featured order. No location
 *    dependency, no geolocation, no auth required.
 *  - Authenticated customer with a saved residential location: approved
 *    vendors sorted by Haversine distance from the customer's home, nearby
 *    first, with the distance included on every store.
 *
 * A vendor appears for a guest purely on approval status — never on whether
 * anyone happens to live near it. Pending/rejected vendors are never
 * returned, and vendors without coordinates stay visible to guests but are
 * excluded from distance ranking.
 */

const express = require('express');
const router = express.Router();
const db = require('../../db');
const { haversineDistance } = require('../../utils/geo');
const { getRecommendationConfig } = require('../../config/recommendations');
const { optionalAuthenticate } = require('../../middleware/auth');

// "categories" for a store. The catalog does not carry a category column, so
// the category is recovered from the seeded description tag. Returns '' when
// no tag is present (demo data pre-dates this feature) — never a placeholder.
const CATEGORY_RE = /دسته‌بندی:\s*([^.\n]+)/;
function categoryFromDescription(description) {
  const match = CATEGORY_RE.exec(String(description || ''));
  return match ? match[1].trim() : '';
}

// Fields the homepage actually renders. Keeps the payload small and avoids
// leaking anything unrelated (e.g. other customers' locations).
function fetchApprovedStores() {
  return db.getApprovedStoresForRecommendations();
}

/**
 * Distance-ranked recommendations for a customer with a saved home location.
 *
 * The radius is a *ranking and grouping* device, never a hard filter that
 * could empty the section: stores inside the radius come first (nearest
 * first), then, if there are too few of them, the radius is expanded once in
 * a controlled way so available nearby stores are still shown.
 */
function rankByDistance(stores, customerLocation, config) {
  const radiusM = config.radiusKm * 1000;
  const expandedM = radiusM * config.expansionFactor;

  const withDistance = stores
    .map((store) => {
      const distance = haversineDistance(
        customerLocation.latitude, customerLocation.longitude,
        store.latitude, store.longitude
      );
      return Object.assign({}, store, {
        distance: distance == null ? null : Math.round(distance),
        hasCoordinates: !!(store.latitude && store.longitude)
      });
    });

  const rankable = withDistance.filter((s) => s.distance != null);
  const unrankable = withDistance.filter((s) => s.distance == null);

  rankable.sort((a, b) => a.distance - b.distance);

  const nearby = rankable.filter((s) => s.distance <= radiusM);
  const expanded = nearby.length >= config.minNearby
    ? []
    : rankable.filter((s) => s.distance > radiusM && s.distance <= expandedM);

  const rest = rankable.filter((s) => s.distance > expandedM);

  // nearby (nearest first) → controlled expansion → remaining by distance →
  // approved stores too far away to rank (no coordinates).
  const ordered = [
    ...nearby.map((s) => Object.assign(s, { withinRadius: true })),
    ...expanded.map((s) => Object.assign(s, { withinRadius: false })),
    ...rest.map((s) => Object.assign(s, { withinRadius: false })),
    ...unrankable.map((s) => Object.assign(s, { withinRadius: false }))
  ];

  return {
    stores: ordered.slice(0, config.limit),
    nearbyCount: nearby.length,
    expandedCount: expanded.length,
    totalRanked: rankable.length
  };
}

// Featured order for guests: stores with the most products first, then by
// name. Demo stores carry a full catalog, so they naturally rise to the top —
// no special-casing of any specific store.
function featuredOrder(stores) {
  return stores
    .slice()
    .sort((a, b) => {
      const diff = (b.productCount || 0) - (a.productCount || 0);
      if (diff !== 0) return diff;
      return String(a.businessName).localeCompare(String(b.businessName), 'fa');
    });
}

/**
 * GET /api/customer/recommendations/stores
 * Public. Sends an Authorization header when logged in to get distance-sorted
 * results plus the customer's own saved coordinates back (never anyone
 * else's).
 */
router.get('/recommendations/stores', optionalAuthenticate, (req, res) => {
  try {
    const config = getRecommendationConfig();
    const stores = fetchApprovedStores().map((s) => ({
      id: s.id,
      businessName: s.business_name,
      description: s.description,
      phone: s.phone,
      latitude: s.latitude,
      longitude: s.longitude,
      address: s.address,
      category: categoryFromDescription(s.description),
      productCount: s.product_count || 0,
      image: s.product_image || null
    }));

    // Only a logged-in *customer* gets distance ranking. Vendors/admins and
    // anonymous visitors see the general featured order.
    let customerLocation = null;
    if (req.user && req.user.role === 'customer') {
      const row = db.findCustomerLocationByUserId(req.user.id);
      if (row && Number.isFinite(row.latitude) && Number.isFinite(row.longitude)) {
        customerLocation = row;
      }
    }

    if (!customerLocation) {
      return res.json({
        success: true,
        mode: 'general',
        stores: featuredOrder(stores).slice(0, config.limit),
        total: stores.length
      });
    }

    const ranked = rankByDistance(stores, customerLocation, config);
    return res.json({
      success: true,
      mode: 'nearby',
      radiusKm: config.radiusKm,
      expandedRadiusKm: config.radiusKm * config.expansionFactor,
      nearbyCount: ranked.nearbyCount,
      expandedCount: ranked.expandedCount,
      // The customer's own coordinates, so the homepage can show context.
      // No other customer's location ever leaves this endpoint.
      customerLocation: {
        latitude: customerLocation.latitude,
        longitude: customerLocation.longitude,
        address: customerLocation.address || null,
        city: customerLocation.city || null
      },
      stores: ranked.stores,
      total: ranked.totalRanked
    });
  } catch (err) {
    console.error('Error building store recommendations:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
