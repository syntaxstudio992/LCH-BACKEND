const mongoose = require('mongoose');

const opsSummarySchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    category: {
      type: String,
      enum: ['marketing_campaign', 'ecommerce_catalogue', 'ecommerce_orders', 'hr_pipeline'],
      required: true,
    },
    periodLabel: { type: String, required: true, trim: true, maxlength: 120 },
    summaryText: { type: String, required: true, trim: true, maxlength: 4000 },
    metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
    visibleToClient: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

opsSummarySchema.index({ projectId: 1, createdAt: -1 });
opsSummarySchema.index({ clientId: 1, category: 1 });

module.exports = mongoose.model('OpsSummary', opsSummarySchema);
