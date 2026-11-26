const express = require('express');
const mongoose = require('mongoose');

const authRoutes = require('./auth.routes');
const eventsRoutes = require('./events.routes');
const sessionsRoutes = require('./sessions.routes');
const registrationsRoutes = require('./registrations.routes');
const dashboardRoutes = require('./dashboard.routes');
const csvRoutes = require('./csv.routes');

const router = express.Router();

router.get('/health', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'degraded',
    database: dbReady ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/events', eventsRoutes);
router.use('/sessions', sessionsRoutes);
router.use('/registrations', registrationsRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/csv', csvRoutes);

module.exports = router;
