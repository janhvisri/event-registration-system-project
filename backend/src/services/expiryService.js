const Registration = require('../models/Registration');
const Session = require('../models/Session');
const RegistrationLog = require('../models/RegistrationLog');
const { evaluateSessionCapacity } = require('./alertService');

/**
 * Finds all registrations with status 'reserved' whose expiresAt <= now,
 * transitions them to 'expired', atomically decrements Session.activeSeats,
 * updates capacity alerts, and records an audit entry in RegistrationLog.
 *
 * @param {object} [options]
 * @param {string} [options.sessionId] - Optional session ID to scope expiry to one session
 * @returns {Promise<{ expiredCount: number, releasedBySession: Record<string, number> }>}
 */
async function expireOverdueHolds(options = {}) {
  const now = new Date();
  const filter = {
    status: 'reserved',
    expiresAt: { $lte: now },
  };

  if (options.sessionId) {
    filter.sessionId = options.sessionId;
  }

  const overdueRegs = await Registration.find(filter).sort({ expiresAt: 1 });

  if (overdueRegs.length === 0) {
    return { expiredCount: 0, releasedBySession: {} };
  }

  let expiredCount = 0;
  const releasedBySession = {};

  for (const reg of overdueRegs) {
    // Atomically transition only if still 'reserved' and past expiresAt
    const updatedReg = await Registration.findOneAndUpdate(
      {
        _id: reg._id,
        status: 'reserved',
        expiresAt: { $lte: now },
      },
      {
        $set: { status: 'expired' },
      },
      { new: true }
    );

    if (!updatedReg) {
      continue;
    }

    expiredCount += 1;
    const sessionKey = String(updatedReg.sessionId);
    releasedBySession[sessionKey] = (releasedBySession[sessionKey] || 0) + 1;

    // Atomically decrement activeSeats without dropping below 0
    await Session.updateOne(
      { _id: updatedReg.sessionId, activeSeats: { $gt: 0 } },
      { $inc: { activeSeats: -1 } }
    );

    const expiryIso = updatedReg.expiresAt
      ? updatedReg.expiresAt.toISOString()
      : now.toISOString();

    await RegistrationLog.create({
      registrationId: updatedReg._id,
      sessionId: updatedReg.sessionId,
      eventId: updatedReg.eventId,
      action: 'expired',
      fromStatus: 'reserved',
      toStatus: 'expired',
      actorId: null,
      actorRole: 'system',
      note: `Hold expired automatically after ${expiryIso}`,
    });
  }

  for (const sessionKey of Object.keys(releasedBySession)) {
    await evaluateSessionCapacity(sessionKey);
  }

  return { expiredCount, releasedBySession };
}

/**
 * Starts a lightweight interval loop that checks for expired holds periodically.
 * Safe to call once on server startup.
 *
 * @param {number} [intervalMs=15000]
 * @returns {NodeJS.Timeout}
 */
function startExpiryWorker(intervalMs = 15000) {
  return setInterval(async () => {
    try {
      const result = await expireOverdueHolds();
      if (result.expiredCount > 0) {
        console.log(
          `[expiryService] Expired ${result.expiredCount} overdue seat hold(s)`
        );
      }
    } catch (err) {
      console.error('[expiryService] Error expiring overdue holds:', err.message);
    }
  }, intervalMs);
}

module.exports = {
  expireOverdueHolds,
  startExpiryWorker,
};
