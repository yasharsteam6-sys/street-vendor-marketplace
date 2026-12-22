/**
 * Admin notification center. Notifications are derived from real events only
 * (new pending vendor applications, stores with all products unavailable,
 * failed administrative operations). No duplicate notification is created for
 * an event that already has one.
 */
const express = require('express');
const router = express.Router();
const db = require('../../db');
const audit = require('../../audit');
const { authenticateToken, authorizeRole } = require('../../middleware/auth');

function NotificationRepository() {
  const conn = db.getDb();
  return {
    list({ unreadOnly = false, limit = 50, type = null } = {}) {
      const where = [];
      const params = [];
      if (unreadOnly) { where.push('is_read = 0'); }
      if (type) { where.push('type = ?'); params.push(type); }
      const sql = 'SELECT * FROM admin_notifications' +
        (where.length ? ' WHERE ' + where.join(' AND ') : '') +
        ' ORDER BY created_at DESC, id DESC LIMIT ?';
      return conn.prepare(sql).all(...params, Math.min(100, Number(limit) || 50));
    },
    unreadCount() {
      return conn.prepare('SELECT COUNT(*) AS count FROM admin_notifications WHERE is_read = 0').get().count;
    },
    insert(fields) {
      return conn.prepare(`
        INSERT INTO admin_notifications (type, title, body, link, entity_type, entity_id)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(fields.type, fields.title, fields.body || null, fields.link || null,
             fields.entityType || null, fields.entityId != null ? Number(fields.entityId) : null);
    },
    markRead(id) {
      return conn.prepare('UPDATE admin_notifications SET is_read = 1 WHERE id = ?').run(id);
    },
    markAllRead() {
      return conn.prepare('UPDATE admin_notifications SET is_read = 1 WHERE is_read = 0').run();
    },
    exists(type, entityId) {
      const row = conn.prepare(
        'SELECT COUNT(*) AS count FROM admin_notifications WHERE type = ? AND entity_id = ?'
      ).get(type, entityId);
      return row.count > 0;
    }
  };
}

/**
 * Create a notification unless one of the same type+entity already exists.
 * Safe to call from any route; never throws to the caller.
 */
function notify(fields) {
  try {
    const repo = NotificationRepository();
    if (fields.entityId != null && fields.entityId !== undefined &&
        repo.exists(fields.type, fields.entityId)) {
      return null;
    }
    if (fields.entityId == null || fields.entityId === undefined) {
      // Event-scoped (non-entity) notifications: avoid flooding by skipping
      // when an unread one of the same type already exists.
      const recent = NotificationRepository().list({ unreadOnly: true, limit: 100, type: fields.type });
      if (recent.length > 0) return null;
    }
    return repo.insert(fields);
  } catch (err) {
    console.error('NOTIFICATION_WRITE_FAILED:', err && err.message);
    return null;
  }
}

router.get('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const repo = NotificationRepository();
    res.json({
      success: true,
      notifications: repo.list({ unreadOnly: req.query.unreadOnly === 'true' || req.query.unreadOnly === '1' }),
      unreadCount: repo.unreadCount()
    });
  } catch (err) {
    console.error('Error fetching admin notifications:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/read-all', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    NotificationRepository().markAllRead();
    await audit.record({
      actorUserId: req.user.id, actorRole: req.user.role,
      action: 'admin.notifications.read_all', entityType: 'notification',
      success: true, description: 'علامت‌گذاری همه اعلان‌ها به‌عنوان خوانده شده'
    }, req);
    res.json({ success: true });
  } catch (err) {
    console.error('Error marking notifications read:', err);
    res.status(500).json({ error: 'Internal PUT' });
  }
});

router.put('/:notificationId/read', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.notificationId);
    NotificationRepository().markRead(id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = { router, notify };
