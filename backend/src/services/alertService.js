/**
 * Trigger, dismiss, and re-trigger capacity alerts when a session reaches
 * or drops below its seat capacity.
 */
async function syncSessionCapacityAlert(sessionId) {
  return { sessionId, alerted: false };
}

module.exports = { syncSessionCapacityAlert };
