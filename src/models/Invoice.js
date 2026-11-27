const mongoose = require('mongoose');
const { INVOICE_STATUSES } = require('../constants/statuses');

const invoiceItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true, maxlength: 300 },
    quantity: { type: Number, required: true, min: 0.01 },
    rate: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true, trim: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    milestoneId: { type: mongoose.Schema.Types.ObjectId, default: null },
    items: {
      type: [invoiceItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one invoice line item is required',
      },
    },
    subtotal: { type: Number, required: true, min: 0 },
    taxPercent: { type: Number, required: true, min: 0, max: 100, default: 18 },
    taxAmount: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', trim: true, maxlength: 10 },
    issueDate: { type: Date, required: true, default: Date.now },
    dueDate: { type: Date, required: true },
    status: { type: String, enum: INVOICE_STATUSES, default: 'draft' },
    amountPaid: { type: Number, min: 0, default: 0 },
    paymentHistory: [
      {
        amount: { type: Number, required: true, min: 0.01 },
        method: { type: String, trim: true, maxlength: 80 },
        reference: { type: String, trim: true, maxlength: 150 },
        recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        recordedAt: { type: Date, default: Date.now },
      },
    ],
    paidAt: { type: Date, default: null },
    paymentRef: { type: String, trim: true, maxlength: 150, default: null },
    notes: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

invoiceSchema.index({ clientId: 1, status: 1 });
invoiceSchema.index({ projectId: 1 });

module.exports = mongoose.model('Invoice', invoiceSchema);
