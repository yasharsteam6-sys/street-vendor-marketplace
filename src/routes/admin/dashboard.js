/**
 * Admin dashboard — real database-backed metrics only.
 * The legacy /stats contract (totalUsers, totalVendors, pendingVendors,
 * totalProducts, pendingOrders, totalRevenue) is preserved for the existing
 * admin page, and a new /metrics endpoint serves the management center.
 */
const express = require('express');
const router = express.Router();
const db = require('../../db');
const queries = require('./admin-queries');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

// GET /api/admin/dashboard/stats — legacy contract (unchanged)
router.get('/stats', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const stats = db.getDashboardStats();
    res.json({ success: true, stats });
  } catch (err) {
    console.error('Error fetching stats:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/dashboard/metrics — management center dashboard
router.get('/metrics', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, metrics: queries.getAdminDashboardStats() });
  } catch (err) {
    console.error('Error fetching metrics:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
