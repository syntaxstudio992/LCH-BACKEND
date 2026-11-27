const { escapeHtml, renderEmailLayout } = require('./layout');

function buildWelcomeEmailTemplate({ recipientName = 'there', accountRole = 'client', portalUrl = '' }) {
  const safeName = escapeHtml(recipientName);
  const safeRole = escapeHtml(accountRole);
  const safePortalUrl = portalUrl ? escapeHtml(portalUrl) : '';
  const subject = 'Welcome to Lakshya Corporate Hub (LCH)';

  const ctaHtml = safePortalUrl
    ? `<div style="margin:24px 0;"><a href="${safePortalUrl}" style="display:inline-block;padding:12px 24px;background-color:#1e3a8a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Access LCH Portal</a></div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">Hello <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 16px 0;">Your Lakshya Corporate Hub account (role: <strong>${safeRole}</strong>) is now active and verified.</p>
    <p style="margin:0 0 16px 0;">You can now track inquiries, review proposals, monitor active projects, download invoices, and manage your profile cleanly from the platform.</p>
    ${ctaHtml}
    <p style="margin:0;color:#475569;">We look forward to working with you.</p>
  `;

  const html = renderEmailLayout({
    preheader: 'Your Lakshya Corporate Hub account is verified and ready.',
    heading: 'Welcome to Lakshya Corporate Hub',
    bodyHtml,
  });

  const text = [
    `Hello ${recipientName},`,
    '',
    `Your Lakshya Corporate Hub account (role: ${accountRole}) is now active and verified.`,
    portalUrl ? `Portal URL: ${portalUrl}` : '',
    '',
    'Lakshya Corporate Hub (LCH)',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

module.exports = {
  buildWelcomeEmailTemplate,
};
