const { Resend } = require('resend');
const env = require('./env');

const resendClient = new Resend(env.RESEND_API_KEY);

module.exports = {
  resendClient,
  defaultFrom: env.EMAIL_FROM,
};
