const { z } = require('zod');
const {
  VERTICALS,
  SEGMENTS,
  INQUIRY_STATUSES,
  COMMERCIAL_MODELS,
  BUDGET_RANGES,
  INQUIRY_SOURCES,
} = require('../constants/statuses');
const {
  objectIdSchema,
  idParamSchema,
  safeText,
  optionalSafeText,
  emailSchema,
  paginationQuerySchema,
  partialWithoutDefaults,
} = require('./common.validator');

// Services
const createServiceSchema = {
  body: z.object({
    vertical: z.enum(VERTICALS),
    name: safeText(2, 120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
      .min(2)
      .max(120),
    shortDescription: safeText(10, 300),
    description: optionalSafeText(3000),
    deliverables: z.array(safeText(2, 300)).max(30).optional().default([]),
    defaultExclusions: z.array(safeText(2, 300)).max(30).optional().default([]),
    disclaimer: optionalSafeText(1000),
    isActive: z.boolean().optional().default(false),
    displayOrder: z.coerce.number().int().min(0).max(1000).optional().default(0),
    icon: optionalSafeText(80),
  }),
};

const updateServiceSchema = {
  params: idParamSchema,
  body: partialWithoutDefaults(createServiceSchema.body),
};

const toggleServiceSchema = {
  params: idParamSchema,
  body: z.object({
    isActive: z.boolean(),
  }),
};

// Inquiries
const listInquiriesSchema = {
  query: paginationQuerySchema.extend({
    status: z.enum(INQUIRY_STATUSES).optional(),
    assignedTo: objectIdSchema.optional(),
    segment: z.enum(SEGMENTS).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
  }),
};

const createInternalInquirySchema = {
  body: z.object({
    name: safeText(2, 120),
    email: emailSchema,
    phone: safeText(6, 30),
    companyName: optionalSafeText(180),
    segment: z.enum(SEGMENTS).optional().default('other'),
    services: z.array(objectIdSchema).min(1).max(10),
    message: safeText(5, 2000),
    budgetRange: z.enum(BUDGET_RANGES).optional().default('undecided'),
    expectedTimeline: optionalSafeText(120),
    location: optionalSafeText(150),
    source: z.enum(INQUIRY_SOURCES).optional().default('direct'),
    consent: z.boolean().optional().default(true),
  }),
};

const updateInquirySchema = {
  params: idParamSchema,
  body: z.object({
    status: z.enum(INQUIRY_STATUSES).optional(),
    lostReason: optionalSafeText(500),
    assignedTo: objectIdSchema.nullable().optional(),
    budgetRange: z.enum(BUDGET_RANGES).optional(),
    expectedTimeline: optionalSafeText(120),
    followUpAt: z.coerce.date().nullable().optional(),
    isArchived: z.boolean().optional(),
  }),
};

const addInquiryNoteSchema = {
  params: idParamSchema,
  body: z.object({
    text: safeText(1, 2000),
  }),
};

const convertInquirySchema = {
  params: idParamSchema,
  body: z.object({
    companyName: optionalSafeText(180),
    segment: z.enum(SEGMENTS).optional(),
    gstin: optionalSafeText(20),
    website: z.string().trim().url().max(250).optional().or(z.literal('')),
    accountOwner: objectIdSchema.optional(),
  }),
};

// Clients
const contactItemSchema = z.object({
  name: safeText(2, 120),
  email: emailSchema,
  phone: optionalSafeText(30),
  designation: optionalSafeText(100),
  isPrimary: z.boolean().optional().default(false),
});

const createClientSchema = {
  body: z.object({
    companyName: safeText(2, 180),
    segment: z.enum(SEGMENTS).optional().default('other'),
    industryNote: optionalSafeText(500),
    contacts: z.array(contactItemSchema).min(1).max(20),
    address: z
      .object({
        line1: optionalSafeText(250),
        city: optionalSafeText(100),
        state: optionalSafeText(100),
        pincode: optionalSafeText(20),
      })
      .optional(),
    website: z.string().trim().url().max(250).optional().or(z.literal('')),
    gstin: optionalSafeText(20),
    accountOwner: objectIdSchema.optional().nullable(),
    notes: optionalSafeText(2000),
  }),
};

const updateClientSchema = {
  params: idParamSchema,
  body: partialWithoutDefaults(createClientSchema.body).extend({
    status: z.enum(['active', 'inactive']).optional(),
  }),
};

// Proposals
const deliverableSchema = z.object({
  title: safeText(2, 200),
  description: optionalSafeText(1500),
  acceptanceCriteria: optionalSafeText(1000),
});

const paymentMilestoneSchema = z.object({
  title: safeText(2, 150),
  percent: z.coerce.number().min(0).max(100).optional(),
  amount: z.coerce.number().min(0).optional(),
  dueOn: optionalSafeText(150),
});

const createProposalSchema = {
  body: z.object({
    clientId: objectIdSchema,
    inquiryId: objectIdSchema.optional().nullable(),
    title: safeText(3, 200),
    services: z.array(objectIdSchema).min(1).max(20),
    brief: safeText(10, 5000),
    scope: z.array(safeText(2, 500)).min(1).max(50),
    exclusions: z.array(safeText(2, 500)).max(50).optional(),
    deliverables: z.array(deliverableSchema).min(1).max(50),
    timelineDays: z.coerce.number().int().min(1).max(1095).optional(),
    commercials: z.object({
      model: z.enum(COMMERCIAL_MODELS),
      currency: z.string().trim().toUpperCase().min(3).max(10).optional().default('INR'),
      amount: z.coerce.number().min(0),
      taxPercent: z.coerce.number().min(0).max(100).optional().default(18),
      notes: optionalSafeText(1000),
    }),
    paymentMilestones: z.array(paymentMilestoneSchema).max(20).optional().default([]),
    pointOfContact: objectIdSchema.optional(),
    disclaimers: z.array(safeText(2, 1000)).max(20).optional(),
  }),
};

const updateProposalSchema = {
  params: idParamSchema,
  body: partialWithoutDefaults(createProposalSchema.body.omit({ clientId: true })),
};

const respondProposalSchema = {
  params: idParamSchema,
  body: z.object({
    decision: z.enum(['approve', 'reject', 'revision_requested']),
    note: optionalSafeText(2000),
  }),
};

module.exports = {
  createServiceSchema,
  updateServiceSchema,
  toggleServiceSchema,
  listInquiriesSchema,
  createInternalInquirySchema,
  updateInquirySchema,
  addInquiryNoteSchema,
  convertInquirySchema,
  createClientSchema,
  updateClientSchema,
  createProposalSchema,
  updateProposalSchema,
  respondProposalSchema,
};
