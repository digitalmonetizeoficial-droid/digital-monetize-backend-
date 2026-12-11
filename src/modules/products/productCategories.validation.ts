import Joi from 'joi';
import { slugSchema } from '../../shared/validation/commonSchemas.js';

export const createProductCategorySchema = Joi.object({
  nome: Joi.string().trim().min(1).max(120).required(),
  slug: slugSchema.optional(),
  descricao: Joi.string().allow('').optional(),
  banner_image_url: Joi.string().uri().allow('').optional(),
});

export const updateProductCategorySchema = Joi.object({
  nome: Joi.string().trim().min(1).max(120).optional(),
  slug: slugSchema.optional(),
  descricao: Joi.string().allow('').optional(),
  banner_image_url: Joi.string().uri().allow('').optional(),
}).min(1);
