const { z } = require('zod');
const { SEGMENTS, BUDGET_RANGES, INQUIRY_SOURCES } = require('../constants/statuses');
const {
  emailSchema,
  safeText,
  optionalSafeText,
} = require('./common.validator');

const emptyToUndefined = (val) => {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'string' && val.trim() === '') return undefined;
  return val;
};

const extractServiceRefs = (val) => {
  const arr = Array.isArray(val)
    ? val
    : typeof val === 'string'
      ? val.split(',').map((s) => s.trim())
      : val !== undefined && val !== null
        ? [val]
        : [];
  return arr
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') {
        return String(item._id || item.id || item.slug || item.vertical || '').trim();
      }
      return '';
    })
    .filter(Boolean);
};

const preprocessInquiryBody = (raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const normalized = { ...raw };

  if (normalized.name === undefined && normalized.fullName !== undefined) {
    normalized.name = normalized.fullName;
  }
  if (normalized.message === undefined) {
    normalized.message =
      normalized.description ?? normalized.requirement ?? normalized.requirements ?? normalized.notes;
  }
  if (normalized.budgetRange === undefined && normalized.budget !== undefined) {
    normalized.budgetRange = normalized.budget;
  }
  if (normalized.expectedTimeline === undefined && normalized.timeline !== undefined) {
    normalized.expectedTimeline = normalized.timeline;
  }
  if (normalized.services === undefined) {
    normalized.services =
      normalized.serviceIds ?? normalized.serviceId ?? normalized.service ?? undefined;
  }
  if (normalized.services !== undefined) {
    normalized.services = extractServiceRefs(normalized.services);
  }
  for (const key of ['companyName', 'segment', 'budgetRange', 'expectedTimeline', 'location', 'source']) {
    if (normalized[key] !== undefined) {
      normalized[key] = emptyToUndefined(normalized[key]);
    }
  }
  if (normalized.consent === 'true' || normalized.consent === 'on' || normalized.consent === 1 || normalized.consent === '1') {
    normalized.consent = true;
  } else if (normalized.consent === 'false' || normalized.consent === 0 || normalized.consent === '0') {
    normalized.consent = false;
  }
  return normalized;
};

const publicInquirySchema = {
  body: z.preprocess(
    preprocessInquiryBody,
    z.object({
      name: safeText(2, 120),
      email: emailSchema,
      phone: safeText(6, 30),
      companyName: optionalSafeText(180),
      segment: z.enum(SEGMENTS).optional().default('other'),
      services: z
        .array(safeText(1, 120))
        .min(1, 'Select at least one active service')
        .max(10),
      message: safeText(3, 2000),
      budgetRange: z.enum(BUDGET_RANGES).optional().default('undecided'),
      expectedTimeline: optionalSafeText(120),
      location: optionalSafeText(150),
      source: z.enum(INQUIRY_SOURCES).optional().default('website'),
      consent: z.literal(true, {
        message: 'Consent is required to submit an inquiry',
      }),
    })
  ),
};

module.exports = {
  publicInquirySchema,
};
