const { z } = require('zod');
const { ALL_ROLES } = require('../constants/roles');
const {
  emailSchema,
  passwordSchema,
  safeText,
  optionalSafeText,
  objectIdSchema,
} = require('./common.validator');

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s\-()]{7,20}$/, 'Must be a valid phone number (7-15 digits)')
  .refine((val) => {
    const digits = val.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }, 'Phone number must contain between 7 and 15 digits');

const signupSchema = {
  body: z
    .object({
      fullName: safeText(2, 120),
      email: emailSchema,
      phone: phoneSchema,
      password: passwordSchema,
      confirmPassword: z.string().min(1, 'Confirm password is required').max(128),
      companyName: optionalSafeText(180),
      country: safeText(2, 100),
      state: safeText(2, 100),
      city: safeText(2, 100),
      address: optionalSafeText(350),
      accountType: z.enum(['client', 'user']).optional().default('client'),
      referralSource: optionalSafeText(150),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: 'Password and confirmPassword do not match',
      path: ['confirmPassword'],
    }),
};

const verifyEmailSchema = {
  body: z.object({
    email: emailSchema,
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code'),
    purpose: z
      .enum(['email_verification', 'account_verification'])
      .optional()
      .default('email_verification'),
  }),
};

const resendVerificationSchema = {
  body: z.object({
    email: emailSchema,
    purpose: z
      .enum(['email_verification', 'password_reset', 'account_verification'])
      .optional()
      .default('email_verification'),
  }),
};

const loginSchema = {
  body: z.object({
    email: emailSchema,
    password: z.string().min(1).max(128),
  }),
};

const inviteUserSchema = {
  body: z.object({
    name: safeText(2, 120),
    email: emailSchema,
    phone: optionalSafeText(30),
    role: z.enum(ALL_ROLES),
    clientId: objectIdSchema.optional().nullable(),
    specialistId: objectIdSchema.optional().nullable(),
  }),
};

const acceptInviteSchema = {
  body: z.object({
    token: z.string().trim().min(20).max(256),
    password: passwordSchema,
  }),
};

const forgotPasswordSchema = {
  body: z.object({
    email: emailSchema,
  }),
};

const resetPasswordSchema = {
  body: z.union([
    z.object({
      token: z.string().trim().min(20).max(256),
      password: passwordSchema,
    }),
    z.object({
      email: emailSchema,
      otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code'),
      password: passwordSchema,
    }),
  ]),
};

const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  }),
};

module.exports = {
  phoneSchema,
  signupSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  loginSchema,
  inviteUserSchema,
  acceptInviteSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
};
