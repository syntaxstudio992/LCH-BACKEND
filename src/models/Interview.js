const mongoose = require('mongoose');
const {
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  INTERVIEW_RECOMMENDATIONS,
} = require('../constants/statuses');

const interviewSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    round: { type: Number, min: 1, default: 1 },
    mode: { type: String, enum: INTERVIEW_MODES, required: true, default: 'video' },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, min: 10, max: 480, default: 45 },
    location: { type: String, trim: true, maxlength: 300 },
    meetingLink: { type: String, trim: true, maxlength: 500 },
    interviewers: [
      {
        name: { type: String, required: true, trim: true, maxlength: 120 },
        email: { type: String, lowercase: true, trim: true, maxlength: 180 },
      },
    ],
    status: { type: String, enum: INTERVIEW_STATUSES, default: 'scheduled' },
    reminderSentAt: {
      h24: { type: Date, default: null },
      h1: { type: Date, default: null },
    },
    feedback: {
      rating: { type: Number, min: 1, max: 5 },
      recommendation: { type: String, enum: INTERVIEW_RECOMMENDATIONS },
      comments: { type: String, trim: true, maxlength: 3000 },
    },
    scheduledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

interviewSchema.index({ scheduledAt: 1, status: 1 });
interviewSchema.index({ applicationId: 1 });

module.exports = mongoose.model('Interview', interviewSchema);
