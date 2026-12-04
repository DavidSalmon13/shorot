/**
 * Content reports: the ⚑ Report control on each lobby player row (public/js/main.js) posts
 * here; reports land in Postgres (migrations/010_reports.sql) and the admin reviews them in
 * /admin's Reports tab (server/admin.js). Open to guests too - the reporter is whatever
 * in-game name they typed, plus their account when signed in. Needs DATABASE_URL.
 *
 * This is the user-generated-content reporting path required by app-store policies: a way for
 * any player to flag another player's uploaded sticker/photo or behaviour as objectionable.
 */
const express = require('express');
const db = require('./db');
const accounts = require('./accounts');

const MAX_REASON = 500;
const MAX_NAME = 40;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 10;

// key (ip|clientId) -> recent report timestamps. In-memory, like everything else per-process here.
const recentReports = new Map();

/** Trims and validates a report body. Returns { ok, error } or { ok, value }. */
function cleanReport(body) {
  const reportedName = String((body && body.reportedName) || '').trim();
  if (!reportedName) return { ok: false, error: 'Nothing to report' };
  if (reportedName.length > MAX_NAME) return { ok: false, error: 'Name too long' };
  const short = (v, max) => String(v || '').trim().slice(0, max) || null;
  return {
    ok: true,
    value: {
      reportedName: reportedName.slice(0, MAX_NAME),
      reportedSticker: short(body.reportedSticker, 200),
      reason: short(body.reason, MAX_REASON),
      reporterName: short(body.reporterName, MAX_NAME),
      clientId: short(body.clientId, 64),
      room: short(body.room, 8),
    },
  };
}

/** True when `key` may report now (and records the report). */
function allowReport(key, now = Date.now()) {
  const list = (recentReports.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX) {
    recentReports.set(key, list);
    return false;
  }
  list.push(now);
  recentReports.set(key, list);
  return true;
}

function registerReportRoutes(app) {
  const json = express.json({ limit: '4kb' });

  app.post('/api/reports', json, async (req, res) => {
    try {
      if (!db.isEnabled()) return res.status(503).json({ ok: false, error: 'Reporting is not available right now' });
      const cleaned = cleanReport(req.body);
      if (!cleaned.ok) return res.status(400).json(cleaned);
      // Per device: a whole room on one wifi shares an IP, so the IP alone is too coarse.
      if (!allowReport(`${req.ip || 'unknown'}|${cleaned.value.clientId || ''}`)) {
        return res.status(429).json({ ok: false, error: 'Too many reports - try again in a few minutes' });
      }
      const user = await accounts.userFromRequest(req);
      const { reportedName, reportedSticker, reason, reporterName, clientId, room } = cleaned.value;
      await db.query(
        `INSERT INTO reports
           (reported_name, reported_sticker, reason, reporter_name, reporter_user_id, client_id, room_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [reportedName, reportedSticker, reason, reporterName, user ? user.id : null, clientId, room]
      );
      res.json({ ok: true });
    } catch (err) {
      console.error('Saving a report failed:', err.message);
      res.status(500).json({ ok: false, error: 'Something went wrong' });
    }
  });
}

module.exports = { registerReportRoutes, cleanReport, allowReport, MAX_REASON };
