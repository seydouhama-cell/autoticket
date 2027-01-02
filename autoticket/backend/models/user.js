const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  phone: { type: String, required: true },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  balance: { type: Number, default: 0 },
  hotspotName: { type: String, default: '' },
  gpsEnabled: { type: Boolean, default: false },
  gpsLat: { type: Number, default: null },
  gpsLng: { type: Number, default: null },
  isActive: { type: Boolean, default: true },
  airtelNumber: { type: String, default: '' },
  waveNumber: { type: String, default: '' },
  smsSecret: { type: String, default: '', select: false }
}, { timestamps: true });

module.exports = mongoose.model('User', UserSchema);