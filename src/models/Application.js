const mongoose = require('mongoose');
const { APPLICATION_STAGES } = require('../constants/statuses');

const stageHistorySchema = new mongoose.Schema(
  {
    stage: { type: String, enum: APPLICATION_STAGES, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: true }
);

const applicationSchema = new mongoose.Schema(
  {
    requisitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'JobRequisition', required: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Candidate', required: true },
    stage: { type: String, enum: APPLICATION_STAGES, default: 'sourced' },
    screeningNotes: { type: String, trim: true, maxlength: 3000 },
    matchScore: { type: Number, min: 0, max: 100, default: null },
    sharedWithClient: { type: Boolean, default: false },
    clientFeedback: { type: String, trim: true, maxlength: 2000 },
    rejectionReason: { type: String, trim: true, maxlength: 1000 },
    stageHistory: { type: [stageHistorySchema], default: [] },
    offer: {
      ctc: { type: Number, min: 0 },
      joiningDate: { type: Date },
      status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
    },
  },
  { timestamps: true }
);

applicationSchema.index({ requisitionId: 1, candidateId: 1 }, { unique: true });
applicationSchema.index({ requisitionId: 1, stage: 1 });

module.exports = mongoose.model('Application', applicationSchema);
