const { z } = require('zod');
const {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  APPLICATION_STAGES,
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  INTERVIEW_RECOMMENDATIONS,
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

// Job Requisitions
const createJobSchema = {
  body: z.object({
    clientId: objectIdSchema,
    projectId: objectIdSchema.optional().nullable(),
    title: safeText(2, 180),
    department: optionalSafeText(120),
    jobDescription: safeText(10, 8000),
    selectionCriteria: z.array(safeText(2, 300)).min(1).max(30),
    skills: z.array(safeText(1, 80)).max(50).optional().default([]),
    experience: z
      .object({
        minYears: z.coerce.number().min(0).max(50).optional().default(0),
        maxYears: z.coerce.number().min(0).max(50).optional().default(0),
      })
      .optional(),
    location: safeText(2, 150),
    employmentType: z.enum(EMPLOYMENT_TYPES).optional().default('permanent'),
    compensation: z.object({
      min: z.coerce.number().min(0),
      max: z.coerce.number().min(0),
      currency: z.string().trim().toUpperCase().min(3).max(10).optional().default('INR'),
      period: z.enum(['annual', 'monthly', 'hourly']).optional().default('annual'),
    }),
    openings: z.coerce.number().int().min(1).max(1000).optional().default(1),
    targetCloseDate: z.coerce.date(),
    recruiter: objectIdSchema.optional().nullable(),
    status: z.enum(JOB_STATUSES).optional().default('draft'),
    clientVisible: z.boolean().optional().default(true),
  }),
};

const updateJobSchema = {
  params: idParamSchema,
  body: partialWithoutDefaults(createJobSchema.body.omit({ clientId: true })),
};

// Candidates
const createCandidateSchema = {
  body: z
    .object({
      name: safeText(2, 150),
      email: emailSchema.optional(),
      phone: optionalSafeText(30),
      currentLocation: optionalSafeText(150),
      currentCompany: optionalSafeText(180),
      currentTitle: optionalSafeText(150),
      totalExperienceYears: z.coerce.number().min(0).max(60).optional(),
      currentCTC: z.coerce.number().min(0).optional(),
      expectedCTC: z.coerce.number().min(0).optional(),
      noticePeriodDays: z.coerce.number().int().min(0).max(365).optional(),
      skills: z.array(safeText(1, 80)).max(50).optional().default([]),
      linkedinUrl: z.string().trim().url().max(300).optional().or(z.literal('')),
      source: z.enum(['portal', 'linkedin', 'referral', 'database', 'other']).optional().default('other'),
      consent: z.object({
        given: z.boolean(),
        at: z.coerce.date().optional(),
        method: optionalSafeText(120),
      }),
      tags: z.array(safeText(1, 60)).max(30).optional().default([]),
    })
    .refine((data) => Boolean(data.email || data.phone), {
      message: 'Either email or phone is required',
      path: ['email'],
    }),
};

const updateCandidateSchema = {
  params: idParamSchema,
  body: z.object({
    name: safeText(2, 150).optional(),
    email: emailSchema.optional(),
    phone: optionalSafeText(30),
    currentLocation: optionalSafeText(150),
    currentCompany: optionalSafeText(180),
    currentTitle: optionalSafeText(150),
    totalExperienceYears: z.coerce.number().min(0).max(60).optional(),
    currentCTC: z.coerce.number().min(0).optional(),
    expectedCTC: z.coerce.number().min(0).optional(),
    noticePeriodDays: z.coerce.number().int().min(0).max(365).optional(),
    skills: z.array(safeText(1, 80)).max(50).optional(),
    linkedinUrl: z.string().trim().url().max(300).optional().or(z.literal('')),
    consent: z
      .object({
        given: z.boolean(),
        at: z.coerce.date().optional(),
        method: optionalSafeText(120),
      })
      .optional(),
    tags: z.array(safeText(1, 60)).max(30).optional(),
  }),
};

// Applications
const createApplicationSchema = {
  body: z.object({
    requisitionId: objectIdSchema,
    candidateId: objectIdSchema,
    screeningNotes: optionalSafeText(3000),
    matchScore: z.coerce.number().min(0).max(100).optional(),
  }),
};

const updateApplicationStageSchema = {
  params: idParamSchema,
  body: z.object({
    stage: z.enum(APPLICATION_STAGES),
    note: optionalSafeText(1000),
    screeningNotes: optionalSafeText(3000),
    matchScore: z.coerce.number().min(0).max(100).optional(),
    sharedWithClient: z.boolean().optional(),
    rejectionReason: optionalSafeText(1000),
    offer: z
      .object({
        ctc: z.coerce.number().min(0).optional(),
        joiningDate: z.coerce.date().optional(),
        status: z.enum(['pending', 'accepted', 'declined']).optional(),
      })
      .optional(),
  }),
};

const applicationClientFeedbackSchema = {
  params: idParamSchema,
  body: z.object({
    clientFeedback: safeText(2, 2000),
  }),
};

// Interviews
const createInterviewSchema = {
  body: z.object({
    applicationId: objectIdSchema,
    round: z.coerce.number().int().min(1).max(20).optional().default(1),
    mode: z.enum(INTERVIEW_MODES).optional().default('video'),
    scheduledAt: z.coerce.date(),
    durationMinutes: z.coerce.number().int().min(10).max(480).optional().default(45),
    location: optionalSafeText(300),
    meetingLink: z.string().trim().url().max(500).optional().or(z.literal('')),
    interviewers: z
      .array(
        z.object({
          name: safeText(2, 120),
          email: emailSchema.optional(),
        })
      )
      .max(10)
      .optional()
      .default([]),
  }),
};

const updateInterviewSchema = {
  params: idParamSchema,
  body: z.object({
    status: z.enum(INTERVIEW_STATUSES).optional(),
    scheduledAt: z.coerce.date().optional(),
    durationMinutes: z.coerce.number().int().min(10).max(480).optional(),
    location: optionalSafeText(300),
    meetingLink: z.string().trim().url().max(500).optional().or(z.literal('')),
    feedback: z
      .object({
        rating: z.coerce.number().int().min(1).max(5).optional(),
        recommendation: z.enum(INTERVIEW_RECOMMENDATIONS).optional(),
        comments: optionalSafeText(3000),
      })
      .optional(),
  }),
};

const listJobsSchema = {
  query: paginationQuerySchema.extend({
    status: z.enum(JOB_STATUSES).optional(),
    clientId: objectIdSchema.optional(),
  }),
};

module.exports = {
  createJobSchema,
  updateJobSchema,
  listJobsSchema,
  createCandidateSchema,
  updateCandidateSchema,
  createApplicationSchema,
  updateApplicationStageSchema,
  applicationClientFeedbackSchema,
  createInterviewSchema,
  updateInterviewSchema,
};
