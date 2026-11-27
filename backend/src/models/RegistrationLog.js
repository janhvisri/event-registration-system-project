const mongoose = require('mongoose');

const registrationLogSchema = new mongoose.Schema(
  {
    registrationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Registration',
      required: true,
      index: true,
    },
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
    action: {
      type: String,
      enum: [
        'created_hold',
        'confirmed',
        'checked_in',
        'cancelled',
        'expired',
        'imported',
        'note',
      ],
      required: true,
      index: true,
    },
    fromStatus: {
      type: String,
      enum: [null, 'reserved', 'confirmed', 'checked_in', 'cancelled', 'expired'],
      default: null,
    },
    toStatus: {
      type: String,
      enum: ['reserved', 'confirmed', 'checked_in', 'cancelled', 'expired'],
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      enum: ['organizer', 'staff', 'system', 'guest'],
      default: 'system',
    },
    note: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

registrationLogSchema.index({ registrationId: 1, createdAt: 1 });
registrationLogSchema.index({ action: 1, createdAt: -1 });

function blockLogMutation() {
  throw new Error('RegistrationLog entries are append-only and cannot be modified or deleted');
}

registrationLogSchema.pre('updateOne', blockLogMutation);
registrationLogSchema.pre('updateMany', blockLogMutation);
registrationLogSchema.pre('findOneAndUpdate', blockLogMutation);
registrationLogSchema.pre('replaceOne', blockLogMutation);
registrationLogSchema.pre('findOneAndDelete', blockLogMutation);

module.exports = mongoose.model('RegistrationLog', registrationLogSchema);