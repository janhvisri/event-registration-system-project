const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema(
  {
    // Define Session fields (eventId, title, startTime, durationMinutes, location, capacity, assignedStaff, etc.)
  },
  { timestamps: true }
);

module.exports = mongoose.models.Session || mongoose.model('Session', sessionSchema);
