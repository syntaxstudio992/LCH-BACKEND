const { z } = require('zod');
const {
  PROJECT_STATUSES,
  PROJECT_HEALTH,
  MILESTONE_STATUSES,
  TASK_TYPES,
  TASK_STATUSES,
  PRIORITIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  VERTICALS,
  SPECIALIST_TYPES,
  EVALUATION_METHODS,
  EVALUATION_RESULTS,
  VERIFICATION_STATUSES,
  AVAILABILITY_STATUSES,
  INVOICE_STATUSES,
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

// Projects
const listProjectsSchema = {
  query: paginationQuerySchema.extend({
    status: z.enum(PROJECT_STATUSES).optional(),
    vertical: z.enum(VERTICALS).optional(),
    health: z.enum(PROJECT_HEALTH).optional(),
    clientId: objectIdSchema.optional(),
  }),
};

const createProjectSchema = {
  body: z.object({
    clientId: objectIdSchema,
    proposalId: objectIdSchema.optional().nullable(),
    title: safeText(3, 200),
    vertical: z.enum(VERTICALS),
    description: optionalSafeText(3000),
    manager: objectIdSchema.optional(),
    milestones: z
      .array(
        z.object({
          title: safeText(2, 200),
          description: optionalSafeText(1500),
          acceptanceCriteria: optionalSafeText(1000),
          dueDate: z.coerce.date().nullable().optional(),
          amount: z.coerce.number().min(0).optional().default(0),
        })
      )
      .min(1)
      .max(50),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().nullable().optional(),
    supportTerms: optionalSafeText(1500),
  }),
};

const updateProjectSchema = {
  params: idParamSchema,
  body: z.object({
    title: safeText(3, 200).optional(),
    description: optionalSafeText(3000),
    manager: objectIdSchema.optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().nullable().optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    health: z.enum(PROJECT_HEALTH).optional(),
    supportTerms: optionalSafeText(1500),
    marketing: z
      .object({
        goals: optionalSafeText(1000),
        audience: optionalSafeText(1000),
        successMeasures: optionalSafeText(1000),
        monthlyBudget: z.coerce.number().min(0).optional(),
        platforms: z.array(safeText(1, 80)).max(20).optional(),
      })
      .optional(),
  }),
};

const assignProjectTeamSchema = {
  params: idParamSchema,
  body: z.object({
    userId: objectIdSchema,
    specialistId: objectIdSchema.optional().nullable(),
    roleOnProject: safeText(2, 120),
    overrideReason: optionalSafeText(500),
  }),
};

const milestoneUpdateSchema = {
  params: z.object({
    id: objectIdSchema,
    milestoneId: objectIdSchema,
  }),
  body: z.object({
    status: z.enum(MILESTONE_STATUSES),
    clientFeedback: optionalSafeText(2000),
  }),
};

const addProjectUpdateSchema = {
  params: idParamSchema,
  body: z.object({
    text: safeText(2, 3000),
    visibleToClient: z.boolean().optional().default(true),
    attachments: z.array(safeText(1, 300)).max(10).optional().default([]),
  }),
};

const handoverProjectSchema = {
  params: idParamSchema,
  body: z.object({
    notes: safeText(2, 2000),
  }),
};

const projectFeedbackSchema = {
  params: idParamSchema,
  body: z.object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: optionalSafeText(2000),
    acceptHandover: z.boolean().optional(),
  }),
};

// Tasks
const createTaskSchema = {
  body: z.object({
    projectId: objectIdSchema,
    milestoneId: objectIdSchema.optional().nullable(),
    title: safeText(2, 200),
    description: optionalSafeText(3000),
    type: z.enum(TASK_TYPES).optional().default('other'),
    assignee: objectIdSchema.optional().nullable(),
    priority: z.enum(PRIORITIES).optional().default('medium'),
    dueDate: z.coerce.date().optional().nullable(),
  }),
};

const updateTaskSchema = {
  params: idParamSchema,
  body: z.object({
    title: safeText(2, 200).optional(),
    description: optionalSafeText(3000),
    type: z.enum(TASK_TYPES).optional(),
    assignee: objectIdSchema.nullable().optional(),
    priority: z.enum(PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    dueDate: z.coerce.date().nullable().optional(),
  }),
};

const addTaskCommentSchema = {
  params: idParamSchema,
  body: z.object({
    text: safeText(1, 2000),
  }),
};

// Tickets
const createTicketSchema = {
  body: z.object({
    projectId: objectIdSchema,
    subject: safeText(3, 200),
    description: safeText(10, 4000),
    priority: z.enum(TICKET_PRIORITIES).optional().default('medium'),
  }),
};

const updateTicketSchema = {
  params: idParamSchema,
  body: z.object({
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    assignedTo: objectIdSchema.nullable().optional(),
  }),
};

const replyTicketSchema = {
  params: idParamSchema,
  body: z.object({
    text: safeText(1, 3000),
    internal: z.boolean().optional().default(false),
  }),
};

// Specialists
const createSpecialistSchema = {
  body: z.object({
    name: safeText(2, 150),
    email: emailSchema,
    phone: optionalSafeText(30),
    type: z.enum(SPECIALIST_TYPES).optional().default('freelancer'),
    verticals: z.array(z.enum(VERTICALS)).min(1),
    skills: z.array(safeText(1, 80)).min(1).max(50),
    portfolioLinks: z.array(z.string().trim().url().max(300)).max(20).optional().default([]),
    workSamples: z.array(safeText(2, 300)).max(20).optional().default([]),
    rateInfo: z
      .object({
        model: optionalSafeText(50),
        amount: z.coerce.number().min(0).optional(),
        currency: z.string().trim().toUpperCase().max(10).optional().default('INR'),
      })
      .optional(),
    agreementSigned: z.boolean().optional().default(false),
    notes: optionalSafeText(2000),
  }),
};

const updateSpecialistSchema = {
  params: idParamSchema,
  body: partialWithoutDefaults(createSpecialistSchema.body).extend({
    availability: z.enum(AVAILABILITY_STATUSES).optional(),
  }),
};

const evaluateSpecialistSchema = {
  params: idParamSchema,
  body: z.object({
    method: z.enum(EVALUATION_METHODS),
    result: z.enum(EVALUATION_RESULTS),
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    notes: optionalSafeText(2000),
  }),
};

// Invoices
const createInvoiceSchema = {
  body: z.object({
    clientId: objectIdSchema,
    projectId: objectIdSchema,
    milestoneId: objectIdSchema.optional().nullable(),
    items: z
      .array(
        z.object({
          description: safeText(2, 300),
          quantity: z.coerce.number().positive(),
          rate: z.coerce.number().min(0),
        })
      )
      .min(1)
      .max(50),
    taxPercent: z.coerce.number().min(0).max(100).optional().default(18),
    currency: z.string().trim().toUpperCase().min(3).max(10).optional().default('INR'),
    issueDate: z.coerce.date().optional(),
    dueDate: z.coerce.date(),
    notes: optionalSafeText(1000),
  }),
};

const updateInvoiceStatusSchema = {
  params: idParamSchema,
  body: z.object({
    status: z.enum(INVOICE_STATUSES),
    paymentRef: optionalSafeText(150),
  }),
};

const updateInvoiceSchema = {
  params: idParamSchema,
  body: z.object({
    items: z
      .array(
        z.object({
          description: safeText(2, 300),
          quantity: z.coerce.number().positive(),
          rate: z.coerce.number().min(0),
        })
      )
      .min(1)
      .max(50)
      .optional(),
    taxPercent: z.coerce.number().min(0).max(100).optional(),
    dueDate: z.coerce.date().optional(),
    notes: optionalSafeText(1000),
  }),
};

const recordInvoicePaymentSchema = {
  params: idParamSchema,
  body: z.object({
    amount: z.coerce.number().positive(),
    method: safeText(2, 80),
    reference: safeText(2, 150),
  }),
};

const updateSpecialistPerformanceSchema = {
  params: idParamSchema,
  body: z.object({
    projectsCompleted: z.coerce.number().int().min(0).optional(),
    avgRating: z.coerce.number().min(0).max(5).optional(),
    onTimePercent: z.coerce.number().min(0).max(100).optional(),
  }),
};

const projectAttachmentParamSchema = {
  params: z.object({
    id: objectIdSchema,
    attachmentId: objectIdSchema,
  }),
};

const createContentItemSchema = {
  params: idParamSchema,
  body: z.object({
    title: safeText(2, 200),
    platform: safeText(2, 80),
    contentType: z
      .enum(['post', 'reel', 'article', 'ad', 'email', 'landing_page', 'other'])
      .optional()
      .default('post'),
    scheduledFor: z.coerce.date(),
    status: z
      .enum(['planned', 'in_review', 'approved', 'changes_requested', 'published'])
      .optional()
      .default('planned'),
    captionOrBrief: optionalSafeText(3000),
    creativeUrl: z.string().trim().url().max(500).optional().or(z.literal('')),
  }),
};

const updateContentItemSchema = {
  params: z.object({
    id: objectIdSchema,
    itemId: objectIdSchema,
  }),
  body: z.object({
    title: safeText(2, 200).optional(),
    platform: safeText(2, 80).optional(),
    contentType: z
      .enum(['post', 'reel', 'article', 'ad', 'email', 'landing_page', 'other'])
      .optional(),
    scheduledFor: z.coerce.date().optional(),
    status: z
      .enum(['planned', 'in_review', 'approved', 'changes_requested', 'published'])
      .optional(),
    captionOrBrief: optionalSafeText(3000),
    creativeUrl: z.string().trim().url().max(500).optional().or(z.literal('')),
    clientFeedback: optionalSafeText(2000),
  }),
};

const contentItemParamSchema = {
  params: z.object({
    id: objectIdSchema,
    itemId: objectIdSchema,
  }),
};

const createOpsSummarySchema = {
  params: idParamSchema,
  body: z.object({
    category: z.enum([
      'marketing_campaign',
      'ecommerce_catalogue',
      'ecommerce_orders',
      'hr_pipeline',
    ]),
    periodLabel: safeText(2, 120),
    summaryText: safeText(5, 4000),
    metrics: z.record(z.string().max(60), z.union([z.number(), z.string().max(120)])).optional().default({}),
    visibleToClient: z.boolean().optional().default(true),
  }),
};

module.exports = {
  listProjectsSchema,
  createProjectSchema,
  updateProjectSchema,
  assignProjectTeamSchema,
  milestoneUpdateSchema,
  addProjectUpdateSchema,
  handoverProjectSchema,
  projectFeedbackSchema,
  createTaskSchema,
  updateTaskSchema,
  addTaskCommentSchema,
  createTicketSchema,
  updateTicketSchema,
  replyTicketSchema,
  createSpecialistSchema,
  updateSpecialistSchema,
  evaluateSpecialistSchema,
  updateSpecialistPerformanceSchema,
  createInvoiceSchema,
  updateInvoiceSchema,
  recordInvoicePaymentSchema,
  updateInvoiceStatusSchema,
  projectAttachmentParamSchema,
  createContentItemSchema,
  updateContentItemSchema,
  contentItemParamSchema,
  createOpsSummarySchema,
};
