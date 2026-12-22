/**
 * Admin reports & analytics + CSV export. Reports are built from actual data
 * only — no invented financial metrics. CSV writer follows RFC 4180 (values
 * containing comma/quote/newline are quoted and internal quotes doubled).
 */
const express = require('express');
const router = express.Router();
const queries = require('./admin-queries');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
  return text;
}

function sendCsv(res, filename, columns, rows) {
  const header = columns.map((c) => csvEscape(c.label)).join(',');
  const body = rows.map((row) =>
    columns.map((c) => csvEscape(typeof c.value === 'function' ? c.value(row) : row[c.key])).join(',')
  ).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  // BOM so Excel reads the UTF-8 Persian text correctly.
  res.send('﻿' + header + '\r\n' + body);
}

router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, ...queries.getReportData({
      from: req.query.from, to: req.query.to
    })});
  } catch (err) {
    console.error('Error fetching reports:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/export/vendors', authenticateToken, authorizeRole('admin'), (req, res) => {
  try {
    const data = queries.getReportData({ from: req.query.from, to: req.query.to });
    sendCsv(res, 'vendors-report.csv', [
      { key: 'id', label: 'شناسه' },
      { key: 'business_name', label: 'نام فروشگاه' },
      { key: 'order_count', label: 'تعداد سفارش' },
      { key: 'revenue', label: 'مبلغ کل (ریال)' },
      { key: 'active_products', label: 'محصولات فعال' },
      { key: 'last_order_at', label: 'آخرین سفارش' }
    ], data.storePerformance);
  } catch (err) {
    console.error('Error exporting vendors report:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/export/orders', authenticateToken, authorizeRole('admin'), (req, res) => {
  try {
    const result = queries.getAdminOrders({
      from: req.query.from, to: req.query.to, status: req.query.status,
      vendorId: req.query.vendorId, limit: 200, page: 1
    });
    sendCsv(res, 'orders-report.csv', [
      { key: 'id', label: 'شناسه سفارش' },
      { key: 'customer_name', label: 'مشتری' },
      { key: 'vendor_name', label: 'فروشنده' },
      { key: 'total_amount', label: 'مبلغ (ریال)' },
      { key: 'status', label: 'وضعیت' },
      { key: 'item_count', label: 'تعداد آیتم' },
      { key: 'created_at', label: 'تاریخ' }
    ], result.items);
  } catch (err) {
    console.error('Error exporting orders report:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/export/products', authenticateToken, authorizeRole('admin'), (req, res) => {
  try {
    const data = queries.getReportData({ from: req.query.from, to: req.query.to });
    sendCsv(res, 'products-report.csv', [
      { key: 'product_id', label: 'شناسه محصول' },
      { key: 'name', label: 'نام محصول' },
      { key: 'units_sold', label: 'واحد فروخته شده' },
      { key: 'revenue', label: 'مبلغ (ریال)' },
      { key: 'order_count', label: 'تعداد سفارش' },
      { key: 'category', label: 'دسته‌بندی' }
    ], data.topProducts);
  } catch (err) {
    console.error('Error exporting products report:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
