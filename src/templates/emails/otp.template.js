const { escapeHtml, renderEmailLayout } = require('./layout');

const PURPOSE_COPY = {
  email_verification: {
    heading: 'Email Address Verification',
    instruction:
      'Use the verification code below to verify your email address and activate your Lakshya Corporate Hub account.',
  },
  password_reset: {
    heading: 'Password Reset Verification',
    instruction:
      'Use the verification code below to confirm your password reset request on Lakshya Corporate Hub.',
  },
  account_verification: {
    heading: 'Account Verification Code',
    instruction:
      'Use the verification code below to complete your Lakshya Corporate Hub account security verification.',
  },
};

function buildOtpEmailTemplate({
  recipientName = 'there',
  otp,
  purpose = 'email_verification',
  expiryMinutes = 5,
}) {
  const copy = PURPOSE_COPY[purpose] || PURPOSE_COPY.email_verification;
  const safeName = escapeHtml(recipientName);
  const safeOtp = escapeHtml(otp);
  const subject = 'Your Verification Code – Lakshya Corporate Hub';

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">Hello <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 20px 0;">${escapeHtml(copy.instruction)}</p>
    <div style="margin:24px 0;padding:20px;background-color:#f1f5f9;border:1px dashed #2563eb;border-radius:10px;text-align:center;">
      <div style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;color:#475569;margin-bottom:8px;font-weight:600;">One-Time Verification Code</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#0f172a;font-family:'Courier New',Courier,monospace;">${safeOtp}</div>
    </div>
    <p style="margin:0 0 12px 0;"><strong>This code expires in ${expiryMinutes} minutes.</strong></p>
    <div style="margin:20px 0 0 0;padding:14px 16px;background-color:#fff7ed;border-left:4px solid #f59e0b;border-radius:6px;font-size:13px;color:#9a3412;">
      <strong>Security Notice:</strong> Never share this OTP with anyone. Lakshya Corporate Hub representatives will never ask you for this code.
    </div>
    <p style="margin:18px 0 0 0;font-size:13px;color:#64748b;">If you did not initiate this request, you can safely ignore this message and your account will remain unchanged.</p>
  `;

  const html = renderEmailLayout({
    preheader: `Your LCH verification code is ${otp} (valid for ${expiryMinutes} minutes).`,
    heading: copy.heading,
    bodyHtml,
    footerNote:
      'If you did not request this verification code, please disregard this email or secure your account password.',
  });

  const text = [
    `Hello ${recipientName},`,
    '',
    copy.instruction,
    '',
    `Verification Code: ${otp}`,
    `Expires in: ${expiryMinutes} minutes`,
    '',
    'Security Notice: Never share this verification code with anyone. LCH staff will never ask you for this OTP.',
    'If you did not request this, you can safely ignore this email.',
    '',
    'Lakshya Corporate Hub (LCH)',
  ].join('\n');

  return { subject, html, text };
}

module.exports = {
  buildOtpEmailTemplate,
};
