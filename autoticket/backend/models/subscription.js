const mongoose = require('mongoose');

const SubscriptionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  status: { type: String, enum: ['trial', 'active', 'expired', 'cancelled'], default: 'trial' },
  subscriptionStartDate: { type: Date, default: Date.now },
  subscriptionEndDate: { type: Date, required: true },
  plan: { type: String, enum: ['trial', 'monthly', 'quarterly', 'semester', 'yearly'], default: 'trial' },
  paymentMethod: { type: String },
  lastPaymentDate: { type: Date },
  amountPaid: { type: Number, default: 0 },
  autoRenew: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('Subscription', SubscriptionSchema);