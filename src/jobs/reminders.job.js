const cron = require('node-cron');
const Interview = require('../models/Interview');
const emailService = require('../services/email.service');
const { notifyUsers } = require('../services/audit.service');
const logger = require('../config/logger');

let scheduledTask = null;

async function processInterviewReminders(now = new Date()) {
  const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const in1Hour = new Date(now.getTime() + 60 * 60 * 1000);

  const upcoming24h = await Interview.find({
    status: 'scheduled',
    scheduledAt: { $gt: now, $lte: in24Hours },
    'reminderSentAt.h24': null,
  }).populate({
    path: 'applicationId',
    populate: [
      { path: 'candidateId', select: 'name email' },
      { path: 'requisitionId', select: 'title code recruiter' },
    ],
  });

  for (const interview of upcoming24h) {
    const candidate = interview.applicationId?.candidateId;
    const job = interview.applicationId?.requisitionId;

    if (candidate?.email) {
      await emailService.sendNotificationEmail({
        to: candidate.email,
        name: candidate.name,
        subject: `Interview Reminder (24h): ${job?.title || 'Role'}`,
        heading: 'Upcoming Interview Reminder (24 Hours)',
        message: `This is a reminder for your upcoming round ${interview.round} interview for ${job?.title || 'your application'}.`,
        details: [
          { label: 'Role', value: job?.title || 'Role' },
          { label: 'Round', value: String(interview.round) },
          { label: 'Scheduled At', value: new Date(interview.scheduledAt).toUTCString() },
          { label: 'Mode', value: interview.mode || 'video' },
        ],
        idempotencyKey: `interview-reminder-24h-${interview._id}`,
      });
    }
    if (job?.recruiter) {
      await notifyUsers({
        userIds: [job.recruiter],
        type: 'interview_reminder_24h',
        title: `24h Interview Reminder: ${candidate?.name || 'Candidate'}`,
        message: `Round ${interview.round} for ${job.title} (${job.code}) is within 24 hours.`,
        link: `/admin/interviews/${interview._id}`,
      });
    }

    interview.reminderSentAt.h24 = new Date();
    await interview.save();
  }

  const upcoming1h = await Interview.find({
    status: 'scheduled',
    scheduledAt: { $gt: now, $lte: in1Hour },
    'reminderSentAt.h1': null,
  }).populate({
    path: 'applicationId',
    populate: [
      { path: 'candidateId', select: 'name email' },
      { path: 'requisitionId', select: 'title code recruiter' },
    ],
  });

  for (const interview of upcoming1h) {
    const candidate = interview.applicationId?.candidateId;
    const job = interview.applicationId?.requisitionId;

    if (candidate?.email) {
      await emailService.sendNotificationEmail({
        to: candidate.email,
        name: candidate.name,
        subject: `Interview Starting Soon (1h): ${job?.title || 'Role'}`,
        heading: 'Interview Starting Within 1 Hour',
        message: `Your round ${interview.round} interview is starting soon.`,
        details: [
          { label: 'Role', value: job?.title || 'Role' },
          { label: 'Round', value: String(interview.round) },
          { label: 'Scheduled At', value: new Date(interview.scheduledAt).toUTCString() },
          { label: 'Mode', value: interview.mode || 'video' },
        ],
        idempotencyKey: `interview-reminder-1h-${interview._id}`,
      });
    }
    if (job?.recruiter) {
      await notifyUsers({
        userIds: [job.recruiter],
        type: 'interview_reminder_1h',
        title: `1h Interview Reminder: ${candidate?.name || 'Candidate'}`,
        message: `Round ${interview.round} for ${job.title} (${job.code}) starts within 1 hour.`,
        link: `/admin/interviews/${interview._id}`,
      });
    }

    interview.reminderSentAt.h1 = new Date();
    await interview.save();
  }

  return { h24Count: upcoming24h.length, h1Count: upcoming1h.length };
}

function startReminderJob() {
  if (scheduledTask) return scheduledTask;
  scheduledTask = cron.schedule('*/15 * * * *', async () => {
    try {
      await processInterviewReminders();
    } catch (err) {
      logger.error({ err: err.message }, 'Interview reminder job failed');
    }
  });
  logger.info('Interview reminder cron job started (every 15 minutes)');
  return scheduledTask;
}

function stopReminderJob() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}

module.exports = {
  processInterviewReminders,
  startReminderJob,
  stopReminderJob,
};
