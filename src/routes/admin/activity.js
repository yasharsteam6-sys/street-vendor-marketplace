/**
 * Admin audit-log / activity history endpoints.
 *
 * Read-only by design: no POST/PUT/DELETE exists here, so the audit log
 * cannot be modified or deleted through the admin interface. Access is
 * restricted to authorized administrators via authenticateToken +
 * authorizeRole('admin').
 */
const express = require('express');
const router = express.Router();
const db = require('../../db');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

const MAX_LIMIT = 100;
const MAX_CSV_ROWS = 5000;

function parseFilters(req) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || 25));
  const filters = {};
  for (const key of ['action', 'entityType', 'actorUserId', 'success', 'from', 'to']) {
    if (req.query[key] !== undefined && req.query[key] !== null && req.query[key] !== '') {
      filters[key] = req.query[key];
    }
  }
  return { page, limit, filters };
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
  return text;
}

// GET /api/admin/activity — paginated, filtered audit log
router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const { page, limit, filters } = parseFilters(req);
    const items = db.getAuditLogs({ page, limit, ...filters });
    const total = db.getAuditLogCount(filters);
    const actions = db.getAuditActions();
    res.json({ success: true, items, total, page, limit, actions });
  } catch (err) {
    console.error('Error fetching audit log:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/activity/export — CSV export of the filtered log
router.get('/export', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const { filters } = parseFilters(req);
    const total = db.getAuditLogCount(filters);
    if (total > MAX_CSV_ROWS) {
      return res.status(400).json({
        error: `حجم خروجی بیش از حد مجاز است (${total} رکورد). فیلترها را محدودتر کنید.`
      });
    }
    const items = db.getAuditLogs({ page: 1, limit: MAX_CSV_ROWS, ...filters });
    const columns = [
      { key: 'event_id', label: 'شناسه رویداد' },
      { key: 'actor_role', label: 'نقش' },
      { key: 'actor_user_id', label: 'شناسه کاربر' },
      { key: 'action', label: 'عملیات' },
      { key: 'entity_type', label: 'نوع موجودیت' },
      { key: 'entity_id', label: 'شناسه موجودیت' },
      { key: 'success', label: 'موفق' },
      { key: 'description', label: 'توضیحات' },
      { key: 'created_at', label: 'زمان' },
      { key: 'ip', label: 'IP' }
    ];
    const header = columns.map((c) => csvEscape(c.label)).join(',');
    const body = items.map((row) =>
      columns.map((c) => csvEscape(row[c.key])).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="audit-log.csv"');
    res.send('﻿' + header + '\r\n' + body);
  } catch (err) {
    console.error('Error exporting audit log:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
