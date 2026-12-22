/**
 * Admin monitoring: store monitoring + system health. Uses actual available
 * data only — no synthetic metrics. Lightweight: queried per request, no
 * real-time infrastructure.
 */
const express = require('express');
const router = express.Router();
const queries = require('./admin-queries');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

router.get('/stores', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, ...queries.getStoreMonitoring() });
  } catch (err) {
    console.error('Error fetching store monitoring:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/system', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, ...queries.getSystemMonitoring() });
  } catch (err) {
    console.error('Error fetching system monitoring:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/failed-operations', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, ...queries.getFailedOperations({
      page: req.query.page, limit: req.query.limit
    })});
  } catch (err) {
    console.error('Error fetching failed operations:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
