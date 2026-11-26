const mongoose = require('mongoose');

const capacityAlertSchema = new mongoose.Schema(
  {
    // Define CapacityAlert fields (sessionId, isActive, dismissed, triggeredAt, dismissedAt, etc.)
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.CapacityAlert || mongoose.model('CapacityAlert', capacityAlertSchema);
