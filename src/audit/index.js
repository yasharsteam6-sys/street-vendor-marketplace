/**
 * Central audit logging service.
 *
 * Design constraints (from Phase 9 of the admin-center specification):
 *  - Never logs passwords, tokens or secrets.
 *  - Never puts sensitive values (passwords, customer coordinates, tokens)
 *    inside before/after snapshots.
 *  - Append-only: no update/delete helpers exist on purpose. The admin UI can
 *    read the log but never modify it.
 *  - Best-effort: a failing audit write must not break the business operation
 *    it records. The error is reported to the server log instead.
 */

const crypto = require('crypto');
const db = require('../db');

// Fields that must never enter an audit snapshot, whatever the entity.
const FORBIDDEN_FIELDS = new Set([
  'password_hash', 'password', 'token', 'tokens', 'authtoken', 'secret',
  'latitude', 'longitude', 'lat', 'lng'
]);

const SNAPSHOT_VALUE_MAX = 240;

function sanitizeSnapshot(input) {
  if (input === null || input === undefined) return null;
  const clean = {};
  for (const [key, value] of Object.entries(input)) {
    const lower = String(key).toLowerCase();
    if (FORBIDDEN_FIELDS.has(lower) || lower.includes('password') ||
        lower.includes('token') || lower.includes('secret')) {
      continue;
    }
    if (value !== null && value !== undefined && typeof value === 'object') continue;
    if (typeof value === 'string' && value.length > SNAPSHOT_VALUE_MAX) {
      clean[key] = value.slice(0, SNAPSHOT_VALUE_MAX) + '…';
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

function jsonStringify(value) {
  try { return JSON.stringify(value); } catch { return null; }
}

/**
 * Record one audit event. Always resolves; never throws to the caller so the
 * business operation it records still completes on a logging failure.
 *
 * @param {object} entry
 * @param {object} [req] Optional Express request for correlation id + IP.
 */
async function record(entry, req) {
  try {
    const eventId = entry.eventId || crypto.randomUUID();
    const requestId = (req && req.headers && req.headers['x-request-id']) ||
      (req && req.correlationId) || null;
    const ip = req && req.ip ? req.ip : null;

    db.insertAuditLog({
      event_id: eventId,
      actor_user_id: entry.actorUserId != null ? Number(entry.actorUserId) : null,
      actor_role: entry.actorRole || null,
      action: entry.action || null,
      entity_type: entry.entityType || null,
      entity_id: entry.entityId != null ? Number(entry.entityId) : null,
      success: entry.success === false ? 0 : 1,
      description: entry.description || null,
      previous_values: jsonStringify(sanitizeSnapshot(entry.previousValues || null)),
      new_values: jsonStringify(sanitizeSnapshot(entry.newValues || null)),
      request_id: requestId,
      ip
    });
    return eventId;
  } catch (err) {
    console.error('AUDIT_LOG_WRITE_FAILED:', err && err.message);
    return null;
  }
}

/** Synchronous variant for use inside better-sqlite3 transactions. */
function recordSync(entry, req) {
  try {
    const eventId = entry.eventId || crypto.randomUUID();
    const requestId = (req && req.headers && req.headers['x-request-id']) ||
      (req && req.correlationId) || null;
    const ip = req && req.ip ? req.ip : null;

    db.insertAuditLog({
      event_id: eventId,
      actor_user_id: entry.actorUserId != null ? Number(entry.actorUserId) : null,
      actor_role: entry.actorRole || null,
      action: entry.action || null,
      entity_type: entry.entityType || null,
      entity_id: entry.entityId != null ? Number(entry.entityId) : null,
      success: entry.success === false ? 0 : 1,
      description: entry.description || null,
      previous_values: jsonStringify(sanitizeSnapshot(entry.previousValues || null)),
      new_values: jsonStringify(sanitizeSnapshot(entry.newValues || null)),
      request_id: requestId,
      ip
    });
    return eventId;
  } catch (err) {
    console.error('AUDIT_LOG_WRITE_FAILED:', err && err.message);
    return null;
  }
}

module.exports = { record, recordSync, sanitizeSnapshot };
