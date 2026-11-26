const mongoose = require('mongoose');

const registrationSchema = new mongoose.Schema(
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
    attendeeName: {
      type: String,
      required: [true, 'Attendee name is required'],
      trim: true,
    },
    attendeeEmail: {
      type: String,
      required: [true, 'Attendee email is required'],
      lowercase: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['reserved', 'confirmed', 'checked_in', 'cancelled', 'expired'],
      default: 'reserved',
      required: true,
      index: true,
    },
    reservedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      index: true,
    },
    checkedInAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

registrationSchema.index({ sessionId: 1, attendeeEmail: 1 });
registrationSchema.index({ status: 1, expiresAt: 1 });

module.exports = mongoose.model('Registration', registrationSchema);