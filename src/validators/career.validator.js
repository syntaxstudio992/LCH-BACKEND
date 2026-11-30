const { z } = require('zod');
const { CAREER_APPLICATION_STATUSES } = require('../models/CareerApplication');
const {
  idParamSchema,
  objectIdSchema,
  safeText,
  optionalSafeText,
  emailSchema,
  paginationQuerySchema,
} = require('./common.validator');

const emptyToUndefined = (val) => {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'string' && val.trim() === '') return undefined;
  return val;
};

const nonNegativeIntSchema = z.preprocess(
  (val) => {
    if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
      return Number(val.trim());
    }
    return val;
  },
  z
    .number({ message: 'Opening count must be a non-negative integer' })
    .int('Opening count must be a whole integer')
    .min(0, 'Opening count must be 0 or greater')
    .max(100000, 'Opening count is too large')
);

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s\-()]{7,20}$/, 'Must be a valid phone number (7-15 digits)')
  .refine((val) => {
    const digits = val.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }, 'Phone number must contain between 7 and 15 digits');

const httpUrlSchema = z
  .string()
  .trim()
  .url('Resume URL must be a valid URL')
  .max(500)
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (_err) {
      return false;
    }
  }, 'Resume URL must use http or https protocol');

const canonicalStatusSchema = z.preprocess((val) => {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim().toLowerCase();
  const match = CAREER_APPLICATION_STATUSES.find((s) => s.toLowerCase() === trimmed);
  return match || val;
}, z.enum(CAREER_APPLICATION_STATUSES));

const updateCareerDomainSchema = {
  params: idParamSchema,
  body: z
    .object({
      openingCount: nonNegativeIntSchema,
      customDomain: safeText(2, 120).optional(),
    })
    .strict(),
};

const createCustomDomainSchema = {
  body: z
    .object({
      name: safeText(2, 120),
      openingCount: nonNegativeIntSchema.optional().default(0),
    })
    .strict(),
};

const preprocessApplicationBody = (raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const normalized = { ...raw };

  if (normalized.fullName === undefined && normalized.name !== undefined) {
    normalized.fullName = normalized.name;
  }
  if (normalized.phone === undefined && normalized.phoneNumber !== undefined) {
    normalized.phone = normalized.phoneNumber;
  }
  if (normalized.domain === undefined) {
    normalized.domain = normalized.jobDomain ?? normalized.domainName;
  }
  if (normalized.resumeUrl !== undefined) {
    normalized.resumeUrl = emptyToUndefined(normalized.resumeUrl);
  }
  if (normalized.message !== undefined) {
    normalized.message = emptyToUndefined(normalized.message);
  }
  return normalized;
};

const applyCareerSchema = {
  body: z.preprocess(
    preprocessApplicationBody,
    z
      .object({
        fullName: safeText(2, 120),
        email: emailSchema,
        phone: phoneSchema,
        domainId: objectIdSchema.optional(),
        domain: safeText(1, 120).optional(),
        resumeUrl: httpUrlSchema.optional(),
        message: optionalSafeText(2000),
      })
      .refine((data) => Boolean(data.domainId || data.domain), {
        message: 'Selected job domain is required',
        path: ['domain'],
      })
  ),
};

const listCareerApplicationsSchema = {
  query: paginationQuerySchema.extend({
    domain: optionalSafeText(120),
    domainId: objectIdSchema.optional(),
    status: canonicalStatusSchema.optional(),
  }),
};

const updateCareerApplicationStatusSchema = {
  params: idParamSchema,
  body: z
    .object({
      status: canonicalStatusSchema,
    })
    .strict(),
};

module.exports = {
  updateCareerDomainSchema,
  createCustomDomainSchema,
  applyCareerSchema,
  listCareerApplicationsSchema,
  updateCareerApplicationStatusSchema,
};
