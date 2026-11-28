const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

function normalizeOriginEntry(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed === '*' || trimmed.includes('*')) {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch (_err) {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
}

function buildEnvSchema(rawEnv = process.env) {
  const isTest = rawEnv.NODE_ENV === 'test';

  return z
    .object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      PORT: z.coerce.number().int().positive().max(65535).default(5000),
      TRUST_PROXY: z.coerce.number().int().min(0).default(1),

      MONGO_URI: z
        .string()
        .min(1)
        .default(isTest ? 'mongodb://127.0.0.1:27017/lch_test' : ''),

      JWT_ACCESS_SECRET: z
        .string()
        .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters')
        .default(
          isTest ? 'test_access_secret_key_that_is_over_32_characters_long_12345' : ''
        ),
      JWT_REFRESH_SECRET: z
        .string()
        .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters')
        .default(
          isTest ? 'test_refresh_secret_key_that_is_over_32_characters_long_67890' : ''
        ),
      JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
      JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

      COOKIE_SECURE: z
        .enum(['true', 'false'])
        .optional()
        .transform((val) =>
          val !== undefined ? val === 'true' : rawEnv.NODE_ENV === 'production'
        ),
      COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
      COOKIE_DOMAIN: z.string().optional().default(''),

      CORS_ORIGINS: z
        .string()
        .default(
          'http://localhost:5173,http://localhost:5174,http://localhost:3000,http://localhost:3001,http://localhost:4173,http://127.0.0.1:5173,http://127.0.0.1:3000'
        )
        .transform((val) =>
          val
            .split(',')
            .map((s) => normalizeOriginEntry(s))
            .filter(Boolean)
        ),
      CORS_ALLOW_ALL: z
        .enum(['true', 'false'])
        .optional()
        .transform((val) => val === 'true'),
      FRONTEND_URL: z.string().trim().optional().default(''),
      APP_URL: z.string().url().default('http://localhost:5173'),
      API_URL: z.string().url().default('http://localhost:5000'),

      RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
      RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
      AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
      SIGNUP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
      INQUIRY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
      UPLOAD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),

      MAX_FILE_SIZE_MB: z.coerce.number().positive().max(25).default(5),

      // Required ImageKit Configuration (no silent fallback in development or production)
      IMAGEKIT_PUBLIC_KEY: isTest
        ? z.string().trim().min(1).default('public_test_key_lch')
        : z
            .string({ required_error: 'IMAGEKIT_PUBLIC_KEY is required' })
            .trim()
            .min(1, 'IMAGEKIT_PUBLIC_KEY is required'),
      IMAGEKIT_PRIVATE_KEY: isTest
        ? z.string().trim().min(1).default('private_test_key_lch')
        : z
            .string({ required_error: 'IMAGEKIT_PRIVATE_KEY is required' })
            .trim()
            .min(1, 'IMAGEKIT_PRIVATE_KEY is required'),
      IMAGEKIT_URL_ENDPOINT: isTest
        ? z.string().trim().url().default('https://ik.imagekit.io/lch_test')
        : z
            .string({ required_error: 'IMAGEKIT_URL_ENDPOINT is required' })
            .trim()
            .url('IMAGEKIT_URL_ENDPOINT must be a valid URL'),

      // Required Resend Email Configuration (accepts RESEND_API_KEY or RESEND_KEY)
      RESEND_API_KEY: isTest
        ? z.string().trim().min(1).default('re_test_key_placeholder')
        : z
            .string({ required_error: 'RESEND_API_KEY (or RESEND_KEY) is required' })
            .trim()
            .min(1, 'RESEND_API_KEY (or RESEND_KEY) is required'),
      EMAIL_FROM: isTest
        ? z.string().trim().min(3).default('Lakshya Corporate Hub <onboarding@resend.dev>')
        : z
            .string({ required_error: 'EMAIL_FROM is required (verified Resend sender address)' })
            .trim()
            .min(3, 'EMAIL_FROM is required (verified Resend sender address)'),

      // Bypass signup email verification OTP/delivery without removing OTP infrastructure
      BYPASS_EMAIL_VERIFICATION: z
        .enum(['true', 'false'])
        .optional()
        .transform((val) => (val !== undefined ? val === 'true' : !isTest)),

      ENABLE_CRON_JOBS: z
        .enum(['true', 'false'])
        .optional()
        .transform((val) => (val !== undefined ? val === 'true' : !isTest)),

      // Required admin credentials (no silent fallback in development or production)
      ADMIN_NAME: isTest
        ? z.string().trim().min(2).default('Super Admin')
        : z.string({ required_error: 'ADMIN_NAME is required' }).trim().min(2, 'ADMIN_NAME is required'),
      ADMIN_EMAIL: isTest
        ? z.string().trim().toLowerCase().email().default('superadmin@lch-test.local')
        : z
            .string({ required_error: 'ADMIN_EMAIL is required' })
            .trim()
            .toLowerCase()
            .email('ADMIN_EMAIL must be a valid email'),
      ADMIN_PASSWORD: isTest
        ? z.string().min(12).default('TestSuperAdmin!2026#Lch')
        : z
            .string({ required_error: 'ADMIN_PASSWORD is required' })
            .min(12, 'ADMIN_PASSWORD must be at least 12 characters'),
    })
    .superRefine((data, ctx) => {
      if (!data.MONGO_URI) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGO_URI'],
          message: 'MONGO_URI is required',
        });
      }
      if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be distinct from JWT_ACCESS_SECRET',
        });
      }
      if (data.NODE_ENV === 'production') {
        if (data.CORS_ORIGINS.includes('*')) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['CORS_ORIGINS'],
            message: 'Wildcard * is not allowed in CORS_ORIGINS in production',
          });
        }
        if (data.COOKIE_SAME_SITE === 'none' && !data.COOKIE_SECURE) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['COOKIE_SECURE'],
            message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE is none',
          });
        }
      }
    });
}

function normalizeRawEnv(rawEnv = process.env) {
  const normalized = { ...rawEnv };
  if (!normalized.RESEND_API_KEY && normalized.RESEND_KEY) {
    normalized.RESEND_API_KEY = normalized.RESEND_KEY;
  }
  return normalized;
}

function validateEnv(rawEnv = process.env) {
  const normalized = normalizeRawEnv(rawEnv);
  return buildEnvSchema(normalized).safeParse(normalized);
}

const parsed = validateEnv(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

module.exports = Object.freeze({
  ...parsed.data,
  validateEnv,
});
