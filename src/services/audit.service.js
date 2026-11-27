const ActivityLog = require('../models/ActivityLog');
const Notification = require('../models/Notification');
const User = require('../models/User');
const emailService = require('./email.service');
const logger = require('../config/logger');

async function recordActivity({ actor = null, action, entityType, entityId, changes = null, ip = null }) {
  try {
    await ActivityLog.create({
      actor,
      action,
      entityType,
      entityId,
      changes,
      ip,
    });
  } catch (err) {
    logger.warn({ err: err.message, action, entityType }, 'Failed to write activity log');
  }
}

async function notifyUsers({ userIds = [], type, title, message, link = '', sendEmail = false }) {
  const uniqueIds = [...new Set(userIds.filter(Boolean).map(String))];
  if (!uniqueIds.length) return;

  try {
    await Notification.insertMany(
      uniqueIds.map((userId) => ({
        userId,
        type,
        title,
        message,
        link,
      }))
    );

    if (sendEmail) {
      const users = await User.find({ _id: { $in: uniqueIds }, isActive: true }).select('email name');
      await Promise.allSettled(
        users.map((u) =>
          emailService.sendNotificationEmail({
            to: u.email,
            name: u.name,
            subject: `[LCH] ${title}`,
            heading: title,
            message,
            actionText: 'Open in Portal',
            actionUrl: link || undefined,
          })
        )
      );
    }
  } catch (err) {
    logger.warn({ err: err.message, type }, 'Failed to dispatch notifications');
  }
}

async function notifyAdmins({ type, title, message, link = '', sendEmail = false }) {
  const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
  await notifyUsers({
    userIds: admins.map((a) => a._id),
    type,
    title,
    message,
    link,
    sendEmail,
  });
}

module.exports = {
  recordActivity,
  notifyUsers,
  notifyAdmins,
};
