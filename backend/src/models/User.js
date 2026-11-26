const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    // Define User fields (name, email, passwordHash, role, etc.)
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
