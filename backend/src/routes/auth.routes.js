const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const env = require('../config/env');
const { requireAuth, requireOrganizer } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign(
      { sub: String(user._id), role: user.role },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn }
    );

    return res.json({
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  return res.json({
    user: req.user,
  });
});

// GET /api/auth/staff (for Organizer session staff assignment dropdowns)
router.get('/staff', requireAuth, requireOrganizer, async (req, res, next) => {
  try {
    const staffUsers = await User.find({ role: 'staff' })
      .select('-passwordHash')
      .sort({ name: 1 });

    return res.json({ staff: staffUsers });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;