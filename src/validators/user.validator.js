const { z } = require('zod');
const { safeText, optionalSafeText } = require('./common.validator');
const { phoneSchema } = require('./auth.validator');

const optionalUrlSchema = z.string().trim().url().max(300).optional().or(z.literal(''));

// Helper so multipart/form-data fields (which arrive as JSON strings) parse cleanly
const jsonOrValue = (schema) =>
  z.preprocess((val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
          return JSON.parse(trimmed);
        } catch (_err) {
          return val;
        }
      }
    }
    return val;
  }, schema);

const updateOwnProfileSchema = {
  body: z.object({
    name: safeText(2, 120).optional(),
    phone: phoneSchema.optional(),
    bio: optionalSafeText(1000),
    designation: optionalSafeText(120),
    dateOfBirth: z.coerce.date().nullable().optional(),
    gender: z.enum(['male', 'female', 'non_binary', 'prefer_not_to_say']).optional(),
    skills: jsonOrValue(z.array(safeText(1, 60)).max(30)).optional(),
    socialLinks: jsonOrValue(
      z.object({
        linkedin: optionalUrlSchema,
        github: optionalUrlSchema,
        portfolio: optionalUrlSchema,
        x: optionalUrlSchema,
      })
    ).optional(),
    emergencyContact: jsonOrValue(
      z.object({
        name: optionalSafeText(120),
        phone: optionalSafeText(30),
        relation: optionalSafeText(60),
      })
    ).optional(),
    companyName: optionalSafeText(180),
    country: safeText(2, 100).optional(),
    state: safeText(2, 100).optional(),
    city: safeText(2, 100).optional(),
    address: optionalSafeText(350),
    referralSource: optionalSafeText(150),
    website: optionalUrlSchema,
    gstin: optionalSafeText(20),
    industryNote: optionalSafeText(500),
    notificationPreferences: jsonOrValue(
      z.object({
        emailUpdates: z.boolean().optional(),
        marketingAlerts: z.boolean().optional(),
      })
    ).optional(),
    removeAvatar: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .optional()
      .transform((v) => v === true || v === 'true'),
  }),
};

module.exports = {
  updateOwnProfileSchema,
};
