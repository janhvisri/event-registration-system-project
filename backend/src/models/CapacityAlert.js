const mongoose = require('mongoose');

const capacityAlertSchema = new mongoose.Schema(
  {
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Session',
      required: true,
      index: true,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    thresholdPct: {
      type: Number,
      default: 90,
      min: [1, 'Threshold percentage must be at least 1'],
      max: [100, 'Threshold percentage cannot exceed 100'],
    },
    utilizationPct: {
      type: Number,
      required: true,
      min: [0, 'Utilization percentage cannot be negative'],
    },
    activeSeatsAtTrigger: {
      type: Number,
      required: true,
      min: [0, 'Active seats cannot be negative'],
    },
    capacityAtTrigger: {
      type: Number,
      required: true,
      min: [1, 'Capacity must be at least 1'],
    },
    status: {
      type: String,
      enum: ['active', 'dismissed', 'resolved'],
      default: 'active',
      required: true,
      index: true,
    },
    rearmed: {
      type: Boolean,
      default: false,
    },
    dismissedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    dismissedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

capacityAlertSchema.index({ sessionId: 1, status: 1 });
capacityAlertSchema.index({ eventId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('CapacityAlert', capacityAlertSchema);