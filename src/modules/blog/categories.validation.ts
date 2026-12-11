import Joi from 'joi';
import { slugSchema, uuidSchema } from '../../shared/validation/commonSchemas.js';

export const createBlogCategorySchema = Joi.object({
  nome: Joi.string().trim().min(1).max(120).required(),
  slug: slugSchema.optional(),
});

export const updateBlogCategorySchema = Joi.object({
  nome: Joi.string().trim().min(1).max(120).optional(),
  slug: slugSchema.optional(),
}).min(1);

export const blogCategoryParamsSchema = Joi.object({
  slugOrId: Joi.alternatives().try(slugSchema, uuidSchema).required(),
});
