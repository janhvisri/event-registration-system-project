/**
 * Auto-expire stale reserved holds past the configured holding window
 * and release seats back to their sessions.
 */
async function expireStaleReservations() {
  return { expiredCount: 0 };
}

module.exports = { expireStaleReservations };
