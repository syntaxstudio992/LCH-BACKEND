const { z } = require('zod');
const { stripHtmlTags } = require('../utils/sanitize');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const objectIdSchema = z
  .string()
  .trim()
  .regex(objectIdRegex, 'Must be a valid 24-character ObjectId');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const safeText = (min = 1, max = 500) =>
  z
    .string()
    .transform((val) => stripHtmlTags(val))
    .pipe(z.string().min(min).max(max));

const optionalSafeText = (max = 500) =>
  z
    .string()
    .transform((val) => stripHtmlTags(val))
    .pipe(z.string().max(max))
    .optional();

const emailSchema = z.string().trim().toLowerCase().email().max(180);

const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sort: z.string().trim().max(40).optional(),
  search: optionalSafeText(100),
});

/**
 * Builds a PATCH/update schema from a creation z.object(...) without inheriting
 * top-level `.default(...)` values, so omitted fields are not overwritten.
 */
function partialWithoutDefaults(objectSchema) {
  const nextShape = {};
  for (const [key, field] of Object.entries(objectSchema.shape)) {
    let current = field;
    while (
      current &&
      current.def &&
      (current.def.type === 'default' || current.def.type === 'optional') &&
      typeof current.unwrap === 'function'
    ) {
      current = current.unwrap();
    }
    nextShape[key] = current.optional();
  }
  return z.object(nextShape);
}

module.exports = {
  objectIdSchema,
  idParamSchema,
  safeText,
  optionalSafeText,
  emailSchema,
  passwordSchema,
  paginationQuerySchema,
  partialWithoutDefaults,
};
