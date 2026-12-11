import Joi from 'joi';
import { paginationSchema, slugSchema, uuidSchema } from '../../shared/validation/commonSchemas.js';

// Lista de UUIDs de produtos associados ao post. Opcional; aceita vazio (= limpar).
// Duplicatas são deduplicadas (a PK composta do vínculo as rejeitaria).
const productIdsSchema = Joi.array()
  .items(uuidSchema)
  .custom((value: string[]) => [...new Set(value)])
  .optional();

// SEO: strings opcionais. '' é convertido para null (limpa o campo no update).
const emptyToNull = (value: string) => (value === '' ? null : value);
const metaTitleSchema = Joi.string()
  .trim()
  .max(200)
  .allow(null, '')
  .custom(emptyToNull)
  .optional();
const metaDescriptionSchema = Joi.string()
  .trim()
  .max(500)
  .allow(null, '')
  .custom(emptyToNull)
  .optional();
const ogImageUrlSchema = Joi.string()
  .uri()
  .allow(null, '')
  .custom(emptyToNull)
  .optional();

export const createPostSchema = Joi.object({
  title: Joi.string().trim().min(1).max(200).required(),
  slug: slugSchema.optional(),
  excerpt: Joi.string().max(500).empty('').allow(null).optional(),
  content: Joi.string().min(1).required(),
  cover_image_url: Joi.string().uri().empty('').allow(null).optional(),
  status: Joi.string().valid('draft', 'published', 'archived').empty('').optional(),
  featured: Joi.boolean().default(false),
  category_id: uuidSchema.empty('').allow(null).optional(),
  product_ids: productIdsSchema,
  meta_title: metaTitleSchema,
  meta_description: metaDescriptionSchema,
  og_image_url: ogImageUrlSchema,
});

export const updatePostSchema = Joi.object({
  title: Joi.string().trim().min(1).max(200).optional(),
  slug: slugSchema.optional(),
  excerpt: Joi.string().max(500).empty('').allow(null).optional(),
  content: Joi.string().min(1).optional(),
  cover_image_url: Joi.string().uri().empty('').allow(null).optional(),
  status: Joi.string().valid('draft', 'published', 'archived').empty('').optional(),
  featured: Joi.boolean().optional(),
  category_id: uuidSchema.empty('').allow(null).optional(),
  product_ids: productIdsSchema,
  meta_title: metaTitleSchema,
  meta_description: metaDescriptionSchema,
  og_image_url: ogImageUrlSchema,
}).min(1);

export const listPostsQuerySchema = Joi.object({
  ...paginationSchema,
  // UUID ou slug de categoria (resolvido no service).
  category: Joi.string().trim().min(1).max(200).optional(),
  featured: Joi.boolean().optional(),
  status: Joi.string().valid('draft', 'published', 'archived').optional(),
});
