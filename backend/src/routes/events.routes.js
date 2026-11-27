const express = require('express');
const Event = require('../models/Event');
const Session = require('../models/Session');
const Registration = require('../models/Registration');
const RegistrationLog = require('../models/RegistrationLog');
const CapacityAlert = require('../models/CapacityAlert');
const { requireAuth, requireOrganizer } = require('../middleware/auth');
const { expireOverdueHolds } = require('../services/expiryService');

const router = express.Router();

// GET /api/events?includeArchived=true
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const includeArchived = String(req.query.includeArchived || '').toLowerCase() === 'true';
    const filter = includeArchived ? {} : { isArchived: false };

    const events = await Event.find(filter).sort({ startDate: 1, createdAt: -1 });
    return res.json({ events });
  } catch (err) {
    return next(err);
  }
});

// GET /api/events/:id
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    await expireOverdueHolds();

    const sessionFilter = { eventId: event._id };
    if (req.user.role === 'staff') {
      sessionFilter.assignedStaff = req.user._id;
    }

    const sessions = await Session.find(sessionFilter)
      .populate('assignedStaff', 'name email role')
      .sort({ startTime: 1 });

    return res.json({ event, sessions });
  } catch (err) {
    return next(err);
  }
});

// POST /api/events (Organizer only)
router.post('/', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const event = await Event.create({
      name: req.body.name,
      description: req.body.description ?? '',
      startDate: req.body.startDate,
      endDate: req.body.endDate,
      venue: req.body.venue,
      isArchived: Boolean(req.body.isArchived),
      createdBy: req.user._id,
    });

    return res.status(201).json({ event });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/events/:id (Organizer only)
router.patch('/:id', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const existing = await Event.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const allowedFields = ['name', 'description', 'startDate', 'endDate', 'venue', 'isArchived'];
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        existing[field] = req.body[field];
      }
    }

    await existing.save();
    return res.json({ event: existing });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/events/:id (Organizer only - cascades to sessions, registrations, logs, alerts)
router.delete('/:id', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    await Promise.all([
      CapacityAlert.deleteMany({ eventId: event._id }),
      RegistrationLog.deleteMany({ eventId: event._id }),
      Registration.deleteMany({ eventId: event._id }),
      Session.deleteMany({ eventId: event._id }),
      Event.deleteOne({ _id: event._id }),
    ]);

    return res.json({ deleted: true, eventId: event._id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;