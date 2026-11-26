const mongoose = require('mongoose');

const registrationSchema = new mongoose.Schema(
  {
    // Define Registration fields (sessionId, attendeeName, attendeeEmail, status, reservedAt, expiresAt, etc.)
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.Registration || mongoose.model('Registration', registrationSchema);
