const Session = require('../models/Session');
const CapacityAlert = require('../models/CapacityAlert');

const DEFAULT_THRESHOLD_PCT = 100;

function computeUtilizationPct(activeSeats, capacity) {
  if (!capacity || capacity <= 0) {
    return 0;
  }
  return Math.round(((activeSeats || 0) / capacity) * 10000) / 100;
}

/**
 * Evaluates capacity utilization for a session.
 * - Below threshold: resolves active alerts and rearms dismissed alerts so
 *   filling back up to capacity triggers a fresh alert.
 * - At/above threshold (100%): creates an active alert unless an active alert
 *   already exists or a dismissed alert has not yet seen a seat freed.
 *
 * @param {string|import('mongoose').Types.ObjectId} sessionId
 * @param {number} [thresholdPct=100]
 * @returns {Promise<{ alert: object|null, utilizationPct: number, triggered: boolean }>}
 */
async function evaluateSessionCapacity(sessionId, thresholdPct = DEFAULT_THRESHOLD_PCT) {
  const session = await Session.findById(sessionId);
  if (!session) {
    return { alert: null, utilizationPct: 0, triggered: false };
  }

  const activeSeats = session.activeSeats || 0;
  const capacity = session.capacity || 0;
  const utilizationPct = computeUtilizationPct(activeSeats, capacity);

  if (utilizationPct < thresholdPct) {
    await Promise.all([
      CapacityAlert.updateMany(
        { sessionId: session._id, status: 'active' },
        { $set: { status: 'resolved' } }
      ),
      CapacityAlert.updateMany(
        { sessionId: session._id, status: 'dismissed', rearmed: { $ne: true } },
        { $set: { rearmed: true } }
      ),
    ]);

    return {
      alert: null,
      utilizationPct,
      triggered: false,
    };
  }

  const existingActiveAlert = await CapacityAlert.findOne({
    sessionId: session._id,
    status: 'active',
  });

  if (existingActiveAlert) {
    return {
      alert: existingActiveAlert,
      utilizationPct,
      triggered: false,
    };
  }

  // If the alert was dismissed while still at capacity, do not re-trigger until a seat opens first
  const unReArmedDismissed = await CapacityAlert.findOne({
    sessionId: session._id,
    status: 'dismissed',
    rearmed: { $ne: true },
  });

  if (unReArmedDismissed) {
    return {
      alert: unReArmedDismissed,
      utilizationPct,
      triggered: false,
    };
  }

  const createdAlert = await CapacityAlert.create({
    sessionId: session._id,
    eventId: session.eventId,
    thresholdPct,
    utilizationPct,
    activeSeatsAtTrigger: activeSeats,
    capacityAtTrigger: capacity,
    status: 'active',
    rearmed: false,
  });

  return {
    alert: createdAlert,
    utilizationPct,
    triggered: true,
  };
}

/**
 * Dismisses an active capacity alert by ID.
 *
 * @param {string|import('mongoose').Types.ObjectId} alertId
 * @param {string|import('mongoose').Types.ObjectId} userId
 * @returns {Promise<object|null>}
 */
async function dismissAlert(alertId, userId) {
  return CapacityAlert.findOneAndUpdate(
    { _id: alertId, status: 'active' },
    {
      $set: {
        status: 'dismissed',
        dismissedBy: userId,
        dismissedAt: new Date(),
        rearmed: false,
      },
    },
    { new: true }
  );
}

module.exports = {
  DEFAULT_THRESHOLD_PCT,
  computeUtilizationPct,
  evaluateSessionCapacity,
  dismissAlert,
};
