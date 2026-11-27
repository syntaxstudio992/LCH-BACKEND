const { escapeHtml, renderEmailLayout } = require('./layout');

function buildPasswordResetEmailTemplate({
  recipientName = 'there',
  resetUrl = '',
  otp = '',
  expiryMinutes = 5,
}) {
  const safeName = escapeHtml(recipientName);
  const safeUrl = resetUrl ? escapeHtml(resetUrl) : '';
  const safeOtp = otp ? escapeHtml(otp) : '';
  const subject = 'Reset Your Password – Lakshya Corporate Hub';

  const otpBlock = safeOtp
    ? `
      <div style="margin:20px 0;padding:18px;background-color:#f1f5f9;border:1px dashed #2563eb;border-radius:10px;text-align:center;">
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;color:#475569;margin-bottom:6px;font-weight:600;">Password Reset OTP (Valid ${expiryMinutes} minutes)</div>
        <div style="font-size:30px;font-weight:800;letter-spacing:8px;color:#0f172a;font-family:'Courier New',Courier,monospace;">${safeOtp}</div>
      </div>`
    : '';

  const linkBlock = safeUrl
    ? `
      <p style="margin:0 0 12px 0;">Or reset directly using the secure link below (valid for 1 hour):</p>
      <div style="margin:16px 0 20px 0;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#1e3a8a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Reset Password</a>
      </div>
      <p style="margin:0 0 16px 0;font-size:12px;color:#64748b;word-break:break-all;">Direct link: ${safeUrl}</p>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">Hello <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 16px 0;">We received a request to reset the password for your Lakshya Corporate Hub account.</p>
    ${otpBlock}
    ${linkBlock}
    <div style="margin:16px 0 0 0;padding:14px 16px;background-color:#fff7ed;border-left:4px solid #f59e0b;border-radius:6px;font-size:13px;color:#9a3412;">
      <strong>Security Warning:</strong> Never share your password reset link or OTP with anyone.
    </div>
  `;

  const html = renderEmailLayout({
    preheader: 'Password reset instructions for your Lakshya Corporate Hub account.',
    heading: 'Password Reset Request',
    bodyHtml,
    footerNote:
      'If you did not request a password reset, please ignore this email and consider updating your password if you suspect unauthorized activity.',
  });

  const text = [
    `Hello ${recipientName},`,
    '',
    'We received a request to reset the password for your Lakshya Corporate Hub account.',
    otp ? `Password Reset OTP (valid for ${expiryMinutes} minutes): ${otp}` : '',
    resetUrl ? `Reset link (valid for 1 hour): ${resetUrl}` : '',
    '',
    'Never share this code or link with anyone. If you did not request this, safely ignore this email.',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

function buildPasswordChangedEmailTemplate({ recipientName = 'there', changedAt = new Date() }) {
  const safeName = escapeHtml(recipientName);
  const timestamp = new Date(changedAt).toUTCString();
  const subject = 'Password Changed Confirmation – Lakshya Corporate Hub';

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">Hello <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 16px 0;">This is a security confirmation that your Lakshya Corporate Hub account password was changed on <strong>${escapeHtml(timestamp)}</strong>.</p>
    <p style="margin:0 0 16px 0;">All previously active refresh sessions have been revoked for your security.</p>
    <div style="margin:16px 0 0 0;padding:14px 16px;background-color:#fef2f2;border-left:4px solid #dc2626;border-radius:6px;font-size:13px;color:#991b1b;">
      If you did not make this change, contact an LCH administrator immediately.
    </div>
  `;

  const html = renderEmailLayout({
    preheader: 'Security alert: your LCH password was recently updated.',
    heading: 'Password Updated',
    bodyHtml,
  });

  const text = [
    `Hello ${recipientName},`,
    '',
    `Your Lakshya Corporate Hub account password was changed on ${timestamp}.`,
    'All previous sessions have been signed out. If you did not perform this change, contact an administrator immediately.',
  ].join('\n');

  return { subject, html, text };
}

module.exports = {
  buildPasswordResetEmailTemplate,
  buildPasswordChangedEmailTemplate,
};
