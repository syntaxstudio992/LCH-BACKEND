const { z } = require('zod');
const { SEGMENTS, BUDGET_RANGES, INQUIRY_SOURCES } = require('../constants/statuses');
const {
  emailSchema,
  objectIdSchema,
  safeText,
  optionalSafeText,
} = require('./common.validator');

const publicInquirySchema = {
  body: z.object({
    name: safeText(2, 120),
    email: emailSchema,
    phone: safeText(6, 30),
    companyName: optionalSafeText(180),
    segment: z.enum(SEGMENTS).optional().default('other'),
    services: z.array(objectIdSchema).min(1, 'Select at least one active service').max(10),
    message: safeText(10, 2000),
    budgetRange: z.enum(BUDGET_RANGES).optional().default('undecided'),
    expectedTimeline: optionalSafeText(120),
    location: optionalSafeText(150),
    source: z.enum(INQUIRY_SOURCES).optional().default('website'),
    consent: z.literal(true, {
      errorMap: () => ({ message: 'Consent is required to submit an inquiry' }),
    }),
  }),
};

module.exports = {
  publicInquirySchema,
};
