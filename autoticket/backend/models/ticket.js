const mongoose = require('mongoose');

const TicketSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  zoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'Zone', required: true },
  profileId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  username: { type: String, required: true },
  password: { type: String, default: '' },
  code: { type: String, required: true },
  etat: { type: String, enum: ['disponible', 'reserve', 'vendu', 'expire'], default: 'disponible' },
  source: { type: String, enum: ['api', 'import', 'bulk', 'manual'], default: 'import' },
  dateVente: { type: Date },
  clientPhone: { type: String },
  usedAt: { type: Date }
}, { timestamps: true });

TicketSchema.index({ zoneId: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('Ticket', TicketSchema);