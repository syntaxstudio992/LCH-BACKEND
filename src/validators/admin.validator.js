const { z } = require('zod');
const { ALL_ROLES, ACCOUNT_STATUSES } = require('../constants/roles');
const {
  idParamSchema,
  objectIdSchema,
  safeText,
  optionalSafeText,
  emailSchema,
  paginationQuerySchema,
} = require('./common.validator');

const listAdminUsersSchema = {
  query: paginationQuerySchema.extend({
    role: z.enum(ALL_ROLES).optional(),
    accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
    accountType: z.enum(['client', 'user', 'staff']).optional(),
    emailVerified: z.enum(['true', 'false']).optional(),
  }),
};

const updateUserSchema = {
  params: idParamSchema,
  body: z.object({
    name: safeText(2, 120).optional(),
    role: z.enum(ALL_ROLES).optional(),
    accountType: z.enum(['client', 'user', 'staff']).optional(),
    clientId: objectIdSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
    phone: optionalSafeText(30),
    bio: optionalSafeText(1000),
    designation: optionalSafeText(120),
    dateOfBirth: z.coerce.date().nullable().optional(),
    gender: z.enum(['male', 'female', 'non_binary', 'prefer_not_to_say']).optional(),
    skills: z.array(safeText(1, 60)).max(30).optional(),
    socialLinks: z
      .object({
        linkedin: z.string().trim().url().max(300).optional().or(z.literal('')),
        github: z.string().trim().url().max(300).optional().or(z.literal('')),
        portfolio: z.string().trim().url().max(300).optional().or(z.literal('')),
        x: z.string().trim().url().max(300).optional().or(z.literal('')),
      })
      .optional(),
    emergencyContact: z
      .object({
        name: optionalSafeText(120),
        phone: optionalSafeText(30),
        relation: optionalSafeText(60),
      })
      .optional(),
    companyName: optionalSafeText(180),
    country: optionalSafeText(100),
    state: optionalSafeText(100),
    city: optionalSafeText(100),
    address: optionalSafeText(350),
  }),
};

const uploadWebsiteContentMediaSchema = {
  body: z.object({
    section: z.enum(['hero', 'about', 'portfolio', 'testimonial']),
    itemId: objectIdSchema.optional(),
    mode: z.enum(['replace', 'thumbnail', 'gallery']).optional().default('replace'),
  }),
};

const userLifecycleActionSchema = {
  params: idParamSchema,
  body: z.object({
    action: z.enum(['activate', 'deactivate', 'suspend', 'restore']),
    reason: optionalSafeText(500),
  }),
};

const updateSiteSettingsSchema = {
  body: z.object({
    companyName: safeText(2, 150).optional(),
    tagline: safeText(2, 200).optional(),
    profileStatus: safeText(2, 200).optional(),
    founderName: safeText(2, 120).optional(),
    partnerStatusNote: optionalSafeText(500),
    publicContact: z
      .object({
        email: emailSchema.nullable().optional(),
        phone: optionalSafeText(30).nullable(),
        inquiryOnlyMode: z.boolean().optional(),
      })
      .optional(),
    disclaimers: z
      .object({
        marketing: optionalSafeText(1000),
        hr: optionalSafeText(1000),
        ecommerce: optionalSafeText(1000),
        general: optionalSafeText(1000),
      })
      .optional(),
    seo: z
      .object({
        siteTitle: safeText(5, 160).optional(),
        metaDescription: safeText(10, 320).optional(),
        canonicalBaseUrl: z.string().trim().url().max(250).optional().or(z.literal('')),
      })
      .optional(),
  }),
};

const optionalUrlSchema = z.string().trim().url().max(300).optional().or(z.literal(''));

const updateWebsiteContentSchema = {
  body: z.object({
    hero: z
      .object({
        headline: safeText(3, 200).optional(),
        subheadline: safeText(5, 600).optional(),
        ctaText: safeText(2, 80).optional(),
        ctaLink: safeText(1, 200).optional(),
        announcementBanner: optionalSafeText(300),
      })
      .optional(),
    about: z
      .object({
        purpose: safeText(5, 600).optional(),
        approach: safeText(5, 600).optional(),
        vision: safeText(5, 800).optional(),
        mission: safeText(5, 800).optional(),
        objectives: z.array(safeText(3, 300)).max(15).optional(),
      })
      .optional(),
    socialLinks: z
      .object({
        linkedin: optionalUrlSchema,
        instagram: optionalUrlSchema,
        facebook: optionalUrlSchema,
        x: optionalUrlSchema,
        youtube: optionalUrlSchema,
      })
      .optional(),
    faqs: z
      .array(
        z.object({
          question: safeText(3, 300),
          answer: safeText(3, 2000),
          category: optionalSafeText(80),
          displayOrder: z.coerce.number().int().min(0).optional().default(0),
          isPublished: z.boolean().optional().default(true),
        })
      )
      .max(100)
      .optional(),
    testimonials: z
      .array(
        z.object({
          authorName: safeText(2, 120),
          roleOrCompany: optionalSafeText(180),
          quote: safeText(5, 1200),
          rating: z.coerce.number().int().min(1).max(5).optional().default(5),
          isPublished: z.boolean().optional().default(false),
        })
      )
      .max(100)
      .optional(),
    portfolio: z
      .array(
        z.object({
          title: safeText(3, 180),
          vertical: optionalSafeText(60),
          clientSegment: optionalSafeText(100),
          summary: safeText(5, 2000),
          outcomes: z.array(safeText(2, 300)).max(15).optional().default([]),
          isPublished: z.boolean().optional().default(false),
        })
      )
      .max(100)
      .optional(),
  }),
};

const sendAdminNotificationSchema = {
  body: z
    .object({
      userIds: z.array(objectIdSchema).max(200).optional(),
      clientId: objectIdSchema.optional(),
      role: z.enum(ALL_ROLES).optional(),
      type: safeText(2, 80).optional().default('admin_announcement'),
      title: safeText(2, 200),
      message: safeText(2, 1000),
      link: optionalSafeText(300),
      sendEmail: z.boolean().optional().default(false),
    })
    .refine((d) => Boolean((d.userIds && d.userIds.length > 0) || d.clientId || d.role), {
      message: 'Specify at least one target: userIds, clientId, or role',
      path: ['userIds'],
    }),
};

module.exports = {
  listAdminUsersSchema,
  updateUserSchema,
  userLifecycleActionSchema,
  updateSiteSettingsSchema,
  updateWebsiteContentSchema,
  uploadWebsiteContentMediaSchema,
  sendAdminNotificationSchema,
};
