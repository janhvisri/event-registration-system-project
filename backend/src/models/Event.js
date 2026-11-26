const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema(
  {
    // Define Event fields (name, description, startDate, endDate, venue, archived, etc.)
  },
  { timestamps: true }
);

module.exports = mongoose.models.Event || mongoose.model('Event', eventSchema);
