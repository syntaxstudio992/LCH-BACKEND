const { escapeHtml, renderEmailLayout } = require('./layout');

function buildNotificationEmailTemplate({
  recipientName = 'there',
  subject,
  heading,
  message,
  actionText = 'View Details',
  actionUrl = '',
  details = [],
}) {
  const safeName = escapeHtml(recipientName);
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br/>');
  const safeHeading = heading || subject || 'Platform Notification';

  const detailsHtml =
    Array.isArray(details) && details.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          ${details
            .map(
              ({ label, value }) =>
                `<tr><td style="padding:10px 14px;font-size:13px;font-weight:600;color:#475569;border-bottom:1px solid #e2e8f0;width:36%;">${escapeHtml(label)}</td><td style="padding:10px 14px;font-size:13px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(value)}</td></tr>`
            )
            .join('')}
        </table>`
      : '';

  const actionHtml = actionUrl
    ? `<div style="margin:22px 0;"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 24px;background-color:#1e3a8a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">${escapeHtml(actionText)}</a></div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">Hello <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 16px 0;">${safeMessage}</p>
    ${detailsHtml}
    ${actionHtml}
  `;

  const html = renderEmailLayout({
    preheader: message,
    heading: safeHeading,
    bodyHtml,
  });

  const detailLines = (details || []).map((d) => `${d.label}: ${d.value}`);
  const text = [
    `Hello ${recipientName},`,
    '',
    message,
    ...(detailLines.length ? ['', ...detailLines] : []),
    actionUrl ? `\n${actionText}: ${actionUrl}` : '',
    '',
    'Lakshya Corporate Hub (LCH)',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return {
    subject: subject || safeHeading,
    html,
    text,
  };
}

module.exports = {
  buildNotificationEmailTemplate,
};
