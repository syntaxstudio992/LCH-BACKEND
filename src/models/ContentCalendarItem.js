const mongoose = require('mongoose');
const fileAssetSchema = require('./common/fileAsset.schema');

const contentCalendarItemSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    platform: { type: String, required: true, trim: true, maxlength: 80 },
    contentType: {
      type: String,
      enum: ['post', 'reel', 'article', 'ad', 'email', 'landing_page', 'other'],
      default: 'post',
    },
    scheduledFor: { type: Date, required: true },
    status: {
      type: String,
      enum: ['planned', 'in_review', 'approved', 'changes_requested', 'published'],
      default: 'planned',
    },
    captionOrBrief: { type: String, trim: true, maxlength: 3000 },
    creativeUrl: { type: String, trim: true, maxlength: 500 },
    creativeAsset: { type: fileAssetSchema, default: null },
    clientFeedback: { type: String, trim: true, maxlength: 2000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

contentCalendarItemSchema.index({ projectId: 1, scheduledFor: 1 });
contentCalendarItemSchema.index({ clientId: 1, status: 1 });

module.exports = mongoose.model('ContentCalendarItem', contentCalendarItemSchema);
