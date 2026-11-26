const mongoose = require('mongoose');

const registrationLogSchema = new mongoose.Schema(
  {
    // Define append-only audit history fields (registrationId, action, fromStatus, toStatus, actorId, note, etc.)
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.RegistrationLog ||
  mongoose.model('RegistrationLog', registrationLogSchema);
