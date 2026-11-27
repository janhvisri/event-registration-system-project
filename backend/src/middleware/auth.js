const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const Session = require('../models/Session');
const { AppError } = require('./errorHandler');

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required', 401));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Authentication required', 401));
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    const userId = decoded.sub || decoded.id;
    if (!userId) {
      return next(new AppError('Invalid token payload', 401));
    }

    const user = await User.findById(userId).select('-passwordHash');
    if (!user) {
      return next(new AppError('User account no longer exists', 401));
    }

    req.user = user;
    return next();
  } catch {
    return next(new AppError('Invalid or expired token', 401));
  }
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Forbidden: insufficient permissions', 403));
    }
    return next();
  };
}

const requireOrganizer = authorize('organizer');

async function canAccessSession(req, res, next) {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const sessionId =
      req.params.sessionId || req.body?.sessionId || req.query?.sessionId;
    if (!sessionId) {
      return next(new AppError('sessionId is required', 400));
    }

    const session = await Session.findById(sessionId);
    if (!session) {
      return next(new AppError('Session not found', 404));
    }

    if (req.user.role === 'organizer') {
      req.sessionDoc = session;
      return next();
    }

    const isAssigned = session.assignedStaff.some(
      (staffId) => String(staffId) === String(req.user._id)
    );
    if (!isAssigned) {
      return next(new AppError('You are not assigned to this session', 403));
    }

    req.sessionDoc = session;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  requireAuth,
  requireOrganizer,
  canAccessSession,
  authenticate: requireAuth,
  authorize,
};
