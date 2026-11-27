const { resendClient, defaultFrom } = require('../config/resend');
const env = require('../config/env');
const logger = require('../config/logger');
const ApiError = require('../utils/ApiError');
const { buildOtpEmailTemplate } = require('../templates/emails/otp.template');
const { buildWelcomeEmailTemplate } = require('../templates/emails/welcome.template');
const {
  buildPasswordResetEmailTemplate,
  buildPasswordChangedEmailTemplate,
} = require('../templates/emails/password-reset.template');
const { buildNotificationEmailTemplate } = require('../templates/emails/notification.template');

const MAX_TRANSIENT_RETRIES = 2;

function isTransientResendError(err) {
  const status = err?.statusCode || err?.status;
  return status === 429 || (typeof status === 'number' && status >= 500) || !status;
}

function redactEmailRecipient(to) {
  const list = Array.isArray(to) ? to : [to];
  return list.map((addr) => {
    const str = String(addr || '');
    const at = str.indexOf('@');
    if (at <= 1) return '***';
    return `${str[0]}***${str.slice(at)}`;
  });
}

/**
 * Sends an email via Resend. Rejects with ApiError(502) if Resend rejects delivery.
 * Never logs private keys, OTP codes, reset tokens, or full recipient PII.
 */
async function sendEmail({
  to,
  subject,
  html,
  text,
  from = defaultFrom,
  replyTo,
  tags,
  idempotencyKey,
}) {
  const recipients = (Array.isArray(to) ? to : [to])
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  if (recipients.length === 0 || !subject || (!html && !text)) {
    throw new ApiError(400, 'Invalid email delivery payload', 'INVALID_EMAIL_PAYLOAD');
  }

  const payload = {
    from,
    to: recipients,
    subject,
    ...(html ? { html } : {}),
    ...(text ? { text } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(Array.isArray(tags) && tags.length ? { tags } : {}),
  };

  const requestOptions = idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : undefined;

  let response;
  try {
    response = requestOptions
      ? await resendClient.emails.send(payload, requestOptions)
      : await resendClient.emails.send(payload);
  } catch (err) {
    logger.error(
      {
        err: err?.message || 'Resend network failure',
        statusCode: err?.statusCode || err?.status || null,
        recipients: redactEmailRecipient(recipients),
        subject,
      },
      'Resend API request failed'
    );
    throw new ApiError(
      502,
      'Email delivery service is temporarily unavailable. Please try again shortly.',
      'EMAIL_DELIVERY_FAILED',
      env.NODE_ENV === 'development'
        ? [{ reason: err?.message || 'Resend request failed', statusCode: err?.statusCode || err?.status || null }]
        : undefined
    );
  }

  if (response?.error) {
    logger.error(
      {
        err: response.error.message || 'Resend rejected email',
        name: response.error.name,
        statusCode: response.error.statusCode || null,
        recipients: redactEmailRecipient(recipients),
        subject,
      },
      'Resend rejected email send request'
    );
    throw new ApiError(
      502,
      'Unable to send email at this time. Please try again shortly.',
      'EMAIL_DELIVERY_FAILED',
      env.NODE_ENV === 'development'
        ? [{ reason: response.error.message, statusCode: response.error.statusCode || null, name: response.error.name }]
        : undefined
    );
  }

  const messageId = response?.data?.id || null;
  logger.info(
    {
      messageId,
      recipients: redactEmailRecipient(recipients),
      subject,
    },
    'Email accepted by Resend'
  );

  return {
    accepted: true,
    messageId,
  };
}

/**
 * Retry-safe transactional email dispatcher for non-blocking notifications.
 * Uses idempotency keys to avoid duplicate deliveries on transient retries and
 * never crashes the caller if Resend is unavailable.
 */
async function sendTransactionalEmail({
  to,
  subject,
  html,
  text,
  from,
  replyTo,
  tags,
  idempotencyKey,
  retries = MAX_TRANSIENT_RETRIES,
}) {
  let attempt = 0;
  while (attempt <= retries) {
    try {
      return await sendEmail({
        to,
        subject,
        html,
        text,
        from,
        replyTo,
        tags,
        idempotencyKey,
      });
    } catch (err) {
      attempt += 1;
      if (attempt > retries || !isTransientResendError(err)) {
        logger.warn(
          {
            err: err.message,
            subject,
            attempts: attempt,
          },
          'Transactional email delivery skipped after failure'
        );
        return { accepted: false, error: err.message };
      }
      await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
    }
  }
  return { accepted: false };
}

async function sendOtpEmail({
  to,
  name,
  otp,
  purpose = 'email_verification',
  expiryMinutes = 5,
  idempotencyKey,
}) {
  const tpl = buildOtpEmailTemplate({
    recipientName: name,
    otp,
    purpose,
    expiryMinutes,
  });
  return sendEmail({
    to,
    ...tpl,
    tags: [{ name: 'category', value: `otp_${purpose}` }],
    idempotencyKey,
  });
}

async function sendWelcomeEmail({ to, name, role }) {
  const tpl = buildWelcomeEmailTemplate({
    recipientName: name,
    accountRole: role,
    portalUrl: env.APP_URL,
  });
  return sendTransactionalEmail({
    to,
    ...tpl,
    tags: [{ name: 'category', value: 'welcome' }],
  });
}

async function sendPasswordResetEmail({ to, name, resetUrl, otp, expiryMinutes = 5, idempotencyKey }) {
  const tpl = buildPasswordResetEmailTemplate({
    recipientName: name,
    resetUrl,
    otp,
    expiryMinutes,
  });
  return sendEmail({
    to,
    ...tpl,
    tags: [{ name: 'category', value: 'password_reset' }],
    idempotencyKey,
  });
}

async function sendPasswordChangedEmail({ to, name, changedAt = new Date() }) {
  const tpl = buildPasswordChangedEmailTemplate({
    recipientName: name,
    changedAt,
  });
  return sendTransactionalEmail({
    to,
    ...tpl,
    tags: [{ name: 'category', value: 'security_password_changed' }],
  });
}

async function sendInviteEmail({ to, name, role, inviteUrl, idempotencyKey }) {
  const tpl = buildNotificationEmailTemplate({
    recipientName: name,
    subject: 'Invitation to Lakshya Corporate Hub (LCH) Platform',
    heading: 'You Are Invited to Lakshya Corporate Hub',
    message: `You have been invited to join Lakshya Corporate Hub with the "${role}" role. Activate your account and set your password within 48 hours using the button below.`,
    actionText: 'Accept Invitation',
    actionUrl: inviteUrl,
    details: [
      { label: 'Assigned Role', value: role },
      { label: 'Link Expiry', value: '48 hours' },
    ],
  });
  return sendEmail({
    to,
    ...tpl,
    tags: [{ name: 'category', value: 'user_invite' }],
    idempotencyKey,
  });
}

async function sendNotificationEmail({
  to,
  name,
  subject,
  heading,
  message,
  actionText,
  actionUrl,
  details,
  idempotencyKey,
}) {
  const resolvedUrl =
    actionUrl && actionUrl.startsWith('/')
      ? `${env.APP_URL.replace(/\/+$/, '')}${actionUrl}`
      : actionUrl;

  const tpl = buildNotificationEmailTemplate({
    recipientName: name,
    subject,
    heading,
    message,
    actionText,
    actionUrl: resolvedUrl,
    details,
  });

  return sendTransactionalEmail({
    to,
    ...tpl,
    idempotencyKey,
  });
}

module.exports = {
  sendEmail,
  sendTransactionalEmail,
  sendOtpEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
  sendInviteEmail,
  sendNotificationEmail,
};
