const express = require('express');
const mongoose = require('mongoose');
const Session = require('../models/Session');
const Registration = require('../models/Registration');
const RegistrationLog = require('../models/RegistrationLog');
const { requireAuth, canAccessSession } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { expireOverdueHolds } = require('../services/expiryService');
const { evaluateSessionCapacity } = require('../services/alertService');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function ensureSessionAccess(user, sessionId) {
  if (user.role === 'organizer') {
    return;
  }
  const session = await Session.findById(sessionId).select('assignedStaff');
  const isAssigned =
    session &&
    session.assignedStaff.some((staffId) => String(staffId) === String(user._id));
  if (!isAssigned) {
    throw new AppError('You are not assigned to this session', 403);
  }
}

// GET /api/registrations?q=...&sessionId=...&eventId=...&status=...&sortBy=...&sortOrder=...&page=1&limit=20
router.get('/', requireAuth, async (req, res, next) => {
  try {
    await expireOverdueHolds({ sessionId: req.query.sessionId });

    const filter = {};
    if (req.query.sessionId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.sessionId)) {
        return res.status(400).json({ error: 'Invalid sessionId' });
      }
      filter.sessionId = new mongoose.Types.ObjectId(req.query.sessionId);
    }
    if (req.query.eventId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.eventId)) {
        return res.status(400).json({ error: 'Invalid eventId' });
      }
      filter.eventId = new mongoose.Types.ObjectId(req.query.eventId);
    }
    if (req.query.status) {
      filter.status = String(req.query.status);
    }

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

    const searchText = String(req.query.q || req.query.search || '').trim();
    if (searchText) {
      const pattern = new RegExp(escapeRegex(searchText), 'i');
      filter.$or = [{ attendeeName: pattern }, { attendeeEmail: pattern }];
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const sortBy = String(req.query.sortBy || 'reservedAt');
    const sortDir = String(req.query.sortOrder || 'desc').toLowerCase() === 'asc' ? 1 : -1;

    let registrations;
    let total;

    if (sortBy === 'session') {
      const [aggResult] = await Registration.aggregate([
        { $match: filter },
        {
          $lookup: {
            from: 'sessions',
            localField: 'sessionId',
            foreignField: '_id',
            as: 'sessionDoc',
          },
        },
        { $unwind: { path: '$sessionDoc', preserveNullAndEmptyArrays: true } },
        { $sort: { 'sessionDoc.title': sortDir, reservedAt: -1 } },
        {
          $facet: {
            metadata: [{ $count: 'total' }],
            data: [{ $skip: skip }, { $limit: limit }, { $project: { _id: 1 } }],
          },
        },
      ]);

      total = aggResult?.metadata?.[0]?.total || 0;
      const orderedIds = (aggResult?.data || []).map((doc) => doc._id);
      if (orderedIds.length === 0) {
        registrations = [];
      } else {
        const docs = await Registration.find({ _id: { $in: orderedIds } })
          .populate('sessionId', 'title startTime location capacity activeSeats')
          .populate('eventId', 'name venue');
        const docMap = new Map(docs.map((d) => [String(d._id), d]));
        registrations = orderedIds.map((id) => docMap.get(String(id))).filter(Boolean);
      }
    } else {
      const sortFieldMap = {
        reservedAt: { reservedAt: sortDir, createdAt: sortDir },
        status: { status: sortDir, reservedAt: -1 },
        createdAt: { createdAt: sortDir },
      };
      const sortSpec = sortFieldMap[sortBy] || sortFieldMap.reservedAt;

      [total, registrations] = await Promise.all([
        Registration.countDocuments(filter),
        Registration.find(filter)
          .populate('sessionId', 'title startTime location capacity activeSeats')
          .populate('eventId', 'name venue')
          .sort(sortSpec)
          .skip(skip)
          .limit(limit),
      ]);
    }

    return res.json({
      registrations,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/registrations/:id/logs
router.get('/:id/logs', requireAuth, async (req, res, next) => {
  try {
    const registration = await Registration.findById(req.params.id);
    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    await ensureSessionAccess(req.user, registration.sessionId);

    const logs = await RegistrationLog.find({ registrationId: registration._id })
      .populate('actorId', 'name email role')
      .sort({ createdAt: 1 });

    return res.json({ registration, logs });
  } catch (err) {
    return next(err);
  }
});

// POST /api/registrations/:id/notes (Add an immutable staff/organizer note to timeline)
router.post('/:id/notes', requireAuth, async (req, res, next) => {
  try {
    const note = String(req.body?.note || '').trim();
    if (!note) {
      return res.status(400).json({ error: 'Note text is required' });
    }

    const registration = await Registration.findById(req.params.id);
    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    await ensureSessionAccess(req.user, registration.sessionId);

    const log = await RegistrationLog.create({
      registrationId: registration._id,
      sessionId: registration.sessionId,
      eventId: registration.eventId,
      action: 'note',
      fromStatus: registration.status,
      toStatus: registration.status,
      actorId: req.user._id,
      actorRole: req.user.role,
      note,
    });

    const populatedLog = await RegistrationLog.findById(log._id).populate(
      'actorId',
      'name email role'
    );

    return res.status(201).json({ log: populatedLog });
  } catch (err) {
    return next(err);
  }
});

async function createReservationHold(req, res, next) {
  try {
    const sessionId = req.body?.sessionId;
    const attendeeName = String(req.body?.attendeeName || '').trim();
    const attendeeEmail = String(req.body?.attendeeEmail || '').trim().toLowerCase();

    if (!sessionId || !attendeeName || !attendeeEmail) {
      return res.status(400).json({
        error: 'sessionId, attendeeName, and attendeeEmail are required',
      });
    }

    if (!EMAIL_REGEX.test(attendeeEmail)) {
      return res.status(400).json({ error: 'Valid attendeeEmail is required' });
    }

    await expireOverdueHolds({ sessionId });

    const existingSession = await Session.findById(sessionId);
    if (!existingSession) {
      return res.status(404).json({ error: 'Session not found' });
    }

    await ensureSessionAccess(req.user, existingSession._id);

    const existingActive = await Registration.findOne({
      sessionId: existingSession._id,
      attendeeEmail,
      status: { $in: ['reserved', 'confirmed', 'checked_in'] },
    });

    if (existingActive) {
      return res.status(409).json({
        error: 'Attendee already has an active registration or hold for this session',
      });
    }

    // Atomically claim a seat only when activeSeats < capacity
    const lockedSession = await Session.findOneAndUpdate(
      {
        _id: existingSession._id,
        $expr: { $lt: ['$activeSeats', '$capacity'] },
      },
      {
        $inc: { activeSeats: 1 },
      },
      { new: true }
    );

    if (!lockedSession) {
      return res.status(409).json({
        error: 'Session is at full capacity',
      });
    }

    const holdMinutes = Number(process.env.HOLDING_WINDOW_MINUTES) || 10;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + holdMinutes * 60 * 1000);

    let registration;
    try {
      registration = await Registration.create({
        sessionId: lockedSession._id,
        eventId: lockedSession.eventId,
        attendeeName,
        attendeeEmail,
        status: 'reserved',
        reservedAt: now,
        expiresAt,
        checkedInAt: null,
      });
    } catch (createErr) {
      await Session.updateOne(
        { _id: lockedSession._id, activeSeats: { $gt: 0 } },
        { $inc: { activeSeats: -1 } }
      );
      throw createErr;
    }

    await RegistrationLog.create({
      registrationId: registration._id,
      sessionId: lockedSession._id,
      eventId: lockedSession.eventId,
      action: 'created_hold',
      fromStatus: null,
      toStatus: 'reserved',
      actorId: req.user._id,
      actorRole: req.user.role,
      note: req.body?.note || `Seat held for ${holdMinutes} minutes`,
    });

    await evaluateSessionCapacity(lockedSession._id);

    return res.status(201).json({
      registration,
      session: {
        id: lockedSession._id,
        capacity: lockedSession.capacity,
        activeSeats: lockedSession.activeSeats,
      },
    });
  } catch (err) {
    return next(err);
  }
}

// POST /api/registrations and POST /api/registrations/hold (Atomic seat lock)
router.post('/', requireAuth, createReservationHold);
router.post('/hold', requireAuth, createReservationHold);

// POST /api/registrations/:id/confirm
router.post('/:id/confirm', requireAuth, async (req, res, next) => {
  try {
    const existing = await Registration.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    await ensureSessionAccess(req.user, existing.sessionId);
    await expireOverdueHolds({ sessionId: existing.sessionId });

    const registration = await Registration.findById(req.params.id);
    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    if (registration.status !== 'reserved') {
      return res.status(409).json({
        error: `Cannot confirm registration with status "${registration.status}"`,
      });
    }

    registration.status = 'confirmed';
    registration.expiresAt = null;
    await registration.save();

    await RegistrationLog.create({
      registrationId: registration._id,
      sessionId: registration.sessionId,
      eventId: registration.eventId,
      action: 'confirmed',
      fromStatus: 'reserved',
      toStatus: 'confirmed',
      actorId: req.user._id,
      actorRole: req.user.role,
      note: req.body?.note || 'Hold confirmed',
    });

    return res.json({ registration });
  } catch (err) {
    return next(err);
  }
});

// POST /api/registrations/:id/check-in
router.post('/:id/check-in', requireAuth, async (req, res, next) => {
  try {
    const existing = await Registration.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    await ensureSessionAccess(req.user, existing.sessionId);
    await expireOverdueHolds({ sessionId: existing.sessionId });

    const registration = await Registration.findById(req.params.id);
    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    if (registration.status === 'checked_in') {
      return res.status(409).json({ error: 'Attendee is already checked in' });
    }

    if (!['confirmed', 'reserved'].includes(registration.status)) {
      return res.status(409).json({
        error: `Cannot check in registration with status "${registration.status}"`,
      });
    }

    const previousStatus = registration.status;
    registration.status = 'checked_in';
    registration.expiresAt = null;
    registration.checkedInAt = new Date();
    await registration.save();

    await RegistrationLog.create({
      registrationId: registration._id,
      sessionId: registration.sessionId,
      eventId: registration.eventId,
      action: 'checked_in',
      fromStatus: previousStatus,
      toStatus: 'checked_in',
      actorId: req.user._id,
      actorRole: req.user.role,
      note: req.body?.note || 'Checked in at event desk',
    });

    return res.json({ registration });
  } catch (err) {
    return next(err);
  }
});

// POST /api/registrations/:id/cancel
router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const existing = await Registration.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    await ensureSessionAccess(req.user, existing.sessionId);
    await expireOverdueHolds({ sessionId: existing.sessionId });

    const current = await Registration.findById(req.params.id);
    if (!current) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    if (current.status === 'checked_in') {
      return res.status(409).json({
        error: 'Cannot cancel a registration that is already checked in',
      });
    }

    if (['cancelled', 'expired'].includes(current.status)) {
      return res.status(409).json({
        error: `Registration is already "${current.status}"`,
      });
    }

    const previousStatus = current.status;
    const updatedReg = await Registration.findOneAndUpdate(
      {
        _id: current._id,
        status: { $in: ['reserved', 'confirmed'] },
      },
      {
        $set: { status: 'cancelled', expiresAt: null },
      },
      { new: true }
    );

    if (!updatedReg) {
      return res.status(409).json({
        error: 'Registration status changed concurrently and could not be cancelled',
      });
    }

    await Session.updateOne(
      { _id: updatedReg.sessionId, activeSeats: { $gt: 0 } },
      { $inc: { activeSeats: -1 } }
    );

    await RegistrationLog.create({
      registrationId: updatedReg._id,
      sessionId: updatedReg.sessionId,
      eventId: updatedReg.eventId,
      action: 'cancelled',
      fromStatus: previousStatus,
      toStatus: 'cancelled',
      actorId: req.user._id,
      actorRole: req.user.role,
      note: req.body?.note || 'Registration cancelled and seat released',
    });

    await evaluateSessionCapacity(updatedReg.sessionId);

    return res.json({ registration: updatedReg });
  } catch (err) {
    return next(err);
  }
});

// Re-export canAccessSession helper endpoint
router.use('/session-check/:sessionId', requireAuth, canAccessSession, (req, res) => {
  return res.json({ allowed: true, session: req.sessionDoc });
});

module.exports = router;
