import * as Joi from 'joi';

// SKILL.md section 11.2. The app refuses to start when a required variable is missing.
const whenSupabase = (schema: Joi.Schema) =>
  Joi.when('STORAGE_DRIVER', {
    is: 'supabase',
    then: schema.required(),
    otherwise: schema.optional().allow(''), // blank lines in .env are fine when unused
  });
const whenLocal = (schema: Joi.Schema) =>
  Joi.when('STORAGE_DRIVER', {
    is: 'local',
    then: schema.required(),
    otherwise: schema.optional().allow(''), // blank lines in .env are fine when unused
  });

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').required(),
  PORT: Joi.number().port().default(3001),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .required(),
  DIRECT_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .optional(),
  // HS256 needs at least 256 bits of key; the README's generator gives 96 hex characters.
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().required(),
  CORS_ORIGINS: Joi.string().required(),
  STORAGE_DRIVER: Joi.string().valid('local', 'supabase').required(),
  PUBLIC_BASE_URL: whenLocal(Joi.string().uri()),
  UPLOAD_DIR: whenLocal(Joi.string()),
  SUPABASE_URL: whenSupabase(Joi.string().uri()),
  SUPABASE_SERVICE_ROLE_KEY: whenSupabase(Joi.string()),
  SUPABASE_BUCKET: whenSupabase(Joi.string()),
  ADMIN_EMAILS: Joi.string().required(),
  SEED_ADMIN_PASSWORD: Joi.string().optional(),
});
