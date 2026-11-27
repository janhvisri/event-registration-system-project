const express = require('express');
const Registration = require('../models/Registration');
const RegistrationLog = require('../models/RegistrationLog');
const Session = require('../models/Session');
const { requireAuth, requireOrganizer } = require('../middleware/auth');
const { expireOverdueHolds } = require('../services/expiryService');
const {
  importRegistrationsCsv,
  buildRegistrationsCsv,
  buildAuditLogsCsv,
} = require('../services/csvService');

const router = express.Router();

// POST /api/csv/import/:sessionId (Organizer only)
// Accepts JSON { csvText: "..." } or raw text/csv body
router.post(
  '/import/:sessionId',
  requireAuth,
  requireOrganizer,
  express.text({ type: ['text/csv', 'text/plain'], limit: '2mb' }),
  async (req, res, next) => {
    try {
      const csvText =
        typeof req.body === 'string' ? req.body : req.body?.csvText || req.body?.csv || '';

      const result = await importRegistrationsCsv({
        sessionId: req.params.sessionId,
        csvText,
        actorId: req.user._id,
        actorRole: req.user.role,
      });

      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

// GET /api/csv/export/registrations?sessionId=...&eventId=...&status=...
router.get('/export/registrations', requireAuth, async (req, res, next) => {
  try {
    await expireOverdueHolds({ sessionId: req.query.sessionId });

    const filter = {};
    if (req.query.sessionId) filter.sessionId = req.query.sessionId;
    if (req.query.eventId) filter.eventId = req.query.eventId;
    if (req.query.status) filter.status = req.query.status;

    if (req.user.role === 'staff') {
      const assignedSessions = await Session.find({ assignedStaff: req.user._id }).select('_id');
      const allowedIds = assignedSessions.map((s) => s._id);
      if (filter.sessionId) {
        const isAllowed = allowedIds.some((id) => String(id) === String(filter.sessionId));
        if (!isAllowed) {
          return res.status(403).json({ error: 'You are not assigned to this session' });
        }
      } else {
        filter.sessionId = { $in: allowedIds };
      }
    }

    const registrations = await Registration.find(filter)
      .populate('sessionId', 'title')
      .populate('eventId', 'name')
      .sort({ createdAt: -1 });
    const csv = buildRegistrationsCsv(registrations);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="registrations.csv"');
    return res.status(200).send(csv);
  } catch (err) {
    return next(err);
  }
});

// GET /api/csv/export/logs?sessionId=...&eventId=...&registrationId=...
router.get('/export/logs', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.sessionId) filter.sessionId = req.query.sessionId;
    if (req.query.eventId) filter.eventId = req.query.eventId;
    if (req.query.registrationId) filter.registrationId = req.query.registrationId;

    const logs = await RegistrationLog.find(filter).sort({ createdAt: -1 });
    const csv = buildAuditLogsCsv(logs);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="registration-logs.csv"');
    return res.status(200).send(csv);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
