const express = require('express');
const Event = require('../models/Event');
const Session = require('../models/Session');
const Registration = require('../models/Registration');
const RegistrationLog = require('../models/RegistrationLog');
const CapacityAlert = require('../models/CapacityAlert');
const { requireAuth, requireOrganizer } = require('../middleware/auth');
const { expireOverdueHolds } = require('../services/expiryService');
const { dismissAlert, computeUtilizationPct } = require('../services/alertService');

const router = express.Router();

// GET /api/dashboard/summary
router.get('/summary', requireAuth, async (req, res, next) => {
  try {
    await expireOverdueHolds();

    const sessionFilter =
      req.user.role === 'staff' ? { assignedStaff: req.user._id } : {};

    const sessions = await Session.find(sessionFilter)
      .populate('eventId', 'name isArchived')
      .populate('assignedStaff', 'name email');

    const visibleSessionIds = sessions.map((s) => s._id);
    const regScopeFilter =
      req.user.role === 'staff' ? { sessionId: { $in: visibleSessionIds } } : {};

    const now = new Date();
    const startOfToday = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
    );
    const endOfToday = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
    );
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setUTCDate(startOfWeek.getUTCDate() - 6);

    const fourteenDaysAgo = new Date(startOfToday);
    fourteenDaysAgo.setUTCDate(fourteenDaysAgo.getUTCDate() - 13);

    const [
      activeEventsCount,
      checkedInTodayCount,
      expiredThisWeekCount,
      statusAgg,
      sessionStatusAgg,
      checkInLogs,
      alerts,
    ] = await Promise.all([
      Event.countDocuments({ isArchived: false }),
      Registration.countDocuments({
        ...regScopeFilter,
        status: 'checked_in',
        checkedInAt: { $gte: startOfToday, $lte: endOfToday },
      }),
      RegistrationLog.countDocuments({
        ...regScopeFilter,
        action: 'expired',
        createdAt: { $gte: startOfWeek },
      }),
      Registration.aggregate([
        { $match: regScopeFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Registration.aggregate([
        { $match: regScopeFilter },
        {
          $group: {
            _id: { sessionId: '$sessionId', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),
      RegistrationLog.find({
        ...regScopeFilter,
        action: 'checked_in',
        createdAt: { $gte: fourteenDaysAgo },
      }).select('createdAt'),
      CapacityAlert.find({
        ...regScopeFilter,
        status: 'active',
      })
        .populate('sessionId', 'title location capacity activeSeats')
        .populate('eventId', 'name')
        .sort({ createdAt: -1 }),
    ]);

    const byStatus = {
      reserved: 0,
      confirmed: 0,
      checked_in: 0,
      cancelled: 0,
      expired: 0,
    };
    for (const row of statusAgg) {
      if (Object.prototype.hasOwnProperty.call(byStatus, row._id)) {
        byStatus[row._id] = row.count;
      }
    }

    const sessionCountsMap = new Map();
    for (const row of sessionStatusAgg) {
      const key = String(row._id.sessionId);
      if (!sessionCountsMap.has(key)) {
        sessionCountsMap.set(key, {
          reserved: 0,
          confirmed: 0,
          checked_in: 0,
          cancelled: 0,
          expired: 0,
        });
      }
      const entry = sessionCountsMap.get(key);
      if (Object.prototype.hasOwnProperty.call(entry, row._id.status)) {
        entry[row._id.status] = row.count;
      }
    }

    const bySession = sessions.map((s) => {
      const counts = sessionCountsMap.get(String(s._id)) || {
        reserved: 0,
        confirmed: 0,
        checked_in: 0,
        cancelled: 0,
        expired: 0,
      };
      return {
        sessionId: s._id,
        title: s.title,
        eventName: s.eventId?.name || '',
        startTime: s.startTime,
        capacity: s.capacity,
        activeSeats: s.activeSeats,
        ...counts,
      };
    });

    const sessionsTodayCount = sessions.filter((s) => {
      const start = new Date(s.startTime);
      return start >= startOfToday && start <= endOfToday;
    }).length;

    const sessionsAtCapacityCount = sessions.filter(
      (s) => (s.activeSeats || 0) >= (s.capacity || 0)
    ).length;

    const totalCapacity = sessions.reduce((sum, s) => sum + (s.capacity || 0), 0);
    const totalActiveSeats = sessions.reduce((sum, s) => sum + (s.activeSeats || 0), 0);
    const overallUtilizationPct = computeUtilizationPct(totalActiveSeats, totalCapacity);

    const countsByDay = new Map();
    for (const log of checkInLogs) {
      const dayKey = new Date(log.createdAt).toISOString().slice(0, 10);
      countsByDay.set(dayKey, (countsByDay.get(dayKey) || 0) + 1);
    }

    const checkInSeries = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const dayKey = d.toISOString().slice(0, 10);
      checkInSeries.push({
        date: dayKey,
        checkIns: countsByDay.get(dayKey) || 0,
      });
    }

    return res.json({
      kpis: {
        sessionsToday: sessionsTodayCount,
        checkedInToday: checkedInTodayCount,
        expiredThisWeek: expiredThisWeekCount,
        sessionsAtCapacity: sessionsAtCapacityCount,
        activeEvents: activeEventsCount,
        totalSessions: sessions.length,
        totalCapacity,
        totalActiveSeats,
        overallUtilizationPct,
        activeHolds: byStatus.reserved,
        checkedIn: byStatus.checked_in,
        activeAlerts: alerts.length,
      },
      byStatus,
      bySession,
      checkInSeries,
      alerts,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/dashboard/alerts?status=active|dismissed|resolved|all
router.get('/alerts', requireAuth, async (req, res, next) => {
  try {
    await expireOverdueHolds();

    const statusParam = String(req.query.status || 'active').toLowerCase();
    const filter = {};
    if (statusParam !== 'all') {
      filter.status = statusParam;
    }

    if (req.user.role === 'staff') {
      const assigned = await Session.find({ assignedStaff: req.user._id }).select('_id');
      filter.sessionId = { $in: assigned.map((s) => s._id) };
    }

    const alerts = await CapacityAlert.find(filter)
      .populate('sessionId', 'title location capacity activeSeats')
      .populate('eventId', 'name')
      .populate('dismissedBy', 'name email')
      .sort({ createdAt: -1 });

    return res.json({ alerts });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/dashboard/alerts/:id/dismiss (Organizer only)
router.patch('/alerts/:id/dismiss', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const alert = await dismissAlert(req.params.id, req.user._id);
    if (!alert) {
      return res.status(404).json({ error: 'Active capacity alert not found' });
    }

    return res.json({ alert });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
