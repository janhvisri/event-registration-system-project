const express = require('express');
const Event = require('../models/Event');
const Session = require('../models/Session');
const User = require('../models/User');
const Registration = require('../models/Registration');
const RegistrationLog = require('../models/RegistrationLog');
const CapacityAlert = require('../models/CapacityAlert');
const { requireAuth, requireOrganizer } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { expireOverdueHolds } = require('../services/expiryService');
const { evaluateSessionCapacity } = require('../services/alertService');

const router = express.Router();

async function validateAssignedStaff(staffIds) {
  if (!Array.isArray(staffIds)) {
    throw new AppError('assignedStaff must be an array of user IDs', 400);
  }
  const uniqueIds = [...new Set(staffIds.map((id) => String(id)))];
  if (uniqueIds.length === 0) {
    return [];
  }
  const staffUsers = await User.find({
    _id: { $in: uniqueIds },
    role: 'staff',
  }).select('_id');

  if (staffUsers.length !== uniqueIds.length) {
    throw new AppError('One or more assignedStaff IDs are not valid staff accounts', 400);
  }
  return uniqueIds;
}

// GET /api/sessions?eventId=...
router.get('/', requireAuth, async (req, res, next) => {
  try {
    await expireOverdueHolds();

    const filter = {};
    if (req.query.eventId) {
      filter.eventId = req.query.eventId;
    }
    if (req.user.role === 'staff') {
      filter.assignedStaff = req.user._id;
    }

    const sessions = await Session.find(filter)
      .populate('eventId', 'name venue isArchived')
      .populate('assignedStaff', 'name email role')
      .sort({ startTime: 1 });

    return res.json({ sessions });
  } catch (err) {
    return next(err);
  }
});

// GET /api/sessions/my (Sessions assigned to the logged-in staff member, or all for organizer)
router.get('/my', requireAuth, async (req, res, next) => {
  try {
    await expireOverdueHolds();

    const filter =
      req.user.role === 'organizer'
        ? {}
        : { assignedStaff: req.user._id };

    const sessions = await Session.find(filter)
      .populate('eventId', 'name venue startDate endDate isArchived')
      .populate('assignedStaff', 'name email role')
      .sort({ startTime: 1 });

    return res.json({ sessions });
  } catch (err) {
    return next(err);
  }
});

// GET /api/sessions/:id
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    await expireOverdueHolds({ sessionId: req.params.id });

    const session = await Session.findById(req.params.id)
      .populate('eventId', 'name venue startDate endDate isArchived')
      .populate('assignedStaff', 'name email role');

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    if (req.user.role === 'staff') {
      const isAssigned = session.assignedStaff.some(
        (staff) => String(staff._id || staff) === String(req.user._id)
      );
      if (!isAssigned) {
        return res.status(403).json({ error: 'You are not assigned to this session' });
      }
    }

    return res.json({ session });
  } catch (err) {
    return next(err);
  }
});

// POST /api/sessions (Organizer only)
router.post('/', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const event = await Event.findById(req.body.eventId);
    if (!event) {
      return res.status(404).json({ error: 'Parent event not found' });
    }

    const assignedStaff =
      req.body.assignedStaff !== undefined
        ? await validateAssignedStaff(req.body.assignedStaff)
        : [];

    const session = await Session.create({
      eventId: event._id,
      title: req.body.title,
      startTime: req.body.startTime,
      durationMins: req.body.durationMins,
      location: req.body.location,
      capacity: req.body.capacity,
      activeSeats: 0,
      assignedStaff,
    });

    const populated = await Session.findById(session._id)
      .populate('eventId', 'name venue isArchived')
      .populate('assignedStaff', 'name email role');

    return res.status(201).json({ session: populated });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/sessions/:id (Organizer only)
router.patch('/:id', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const session = await Session.findById(req.params.id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    if (req.body.capacity !== undefined) {
      const nextCapacity = Number(req.body.capacity);
      if (Number.isNaN(nextCapacity) || nextCapacity < session.activeSeats) {
        return res.status(400).json({
          error: `Capacity cannot be less than current active seats (${session.activeSeats})`,
        });
      }
      session.capacity = nextCapacity;
    }

    if (req.body.assignedStaff !== undefined) {
      session.assignedStaff = await validateAssignedStaff(req.body.assignedStaff);
    }

    const allowedFields = ['title', 'startTime', 'durationMins', 'location'];
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        session[field] = req.body[field];
      }
    }

    await session.save();
    await evaluateSessionCapacity(session._id);

    const updated = await Session.findById(session._id)
      .populate('eventId', 'name venue isArchived')
      .populate('assignedStaff', 'name email role');

    return res.json({ session: updated });
  } catch (err) {
    return next(err);
  }
});

// POST /api/sessions/:id/staff (Organizer only - assign a staff user)
router.post('/:id/staff', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const staffId = req.body.staffId;
    if (!staffId) {
      return res.status(400).json({ error: 'staffId is required' });
    }

    await validateAssignedStaff([staffId]);

    const session = await Session.findByIdAndUpdate(
      req.params.id,
      { $addToSet: { assignedStaff: staffId } },
      { new: true }
    )
      .populate('eventId', 'name venue isArchived')
      .populate('assignedStaff', 'name email role');

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    return res.json({ session });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/sessions/:id/staff/:staffId (Organizer only - remove a staff user)
router.delete('/:id/staff/:staffId', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const session = await Session.findByIdAndUpdate(
      req.params.id,
      { $pull: { assignedStaff: req.params.staffId } },
      { new: true }
    )
      .populate('eventId', 'name venue isArchived')
      .populate('assignedStaff', 'name email role');

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    return res.json({ session });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/sessions/:id (Organizer only)
router.delete('/:id', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const session = await Session.findById(req.params.id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    await Promise.all([
      CapacityAlert.deleteMany({ sessionId: session._id }),
      RegistrationLog.deleteMany({ sessionId: session._id }),
      Registration.deleteMany({ sessionId: session._id }),
      Session.deleteOne({ _id: session._id }),
    ]);

    return res.json({ deleted: true, sessionId: session._id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
