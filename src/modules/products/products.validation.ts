import Joi from 'joi';
import { paginationSchema, slugSchema, uuidSchema } from '../../shared/validation/commonSchemas.js';

const imageSchema = Joi.object({
  url: Joi.string().uri().required(),
  alt: Joi.string().max(200).allow('', null).optional(),
  displayOrder: Joi.number().integer().min(0).default(0),
});

// Aceita string simples (['https://...']) ou objeto completo ({ url }).
// Strings são normalizadas para { url } no service.
const imageItemSchema = Joi.alternatives().try(Joi.string().uri(), imageSchema);

// JSONB livre: qualquer objeto. `unknown(true)` permite aninhamento.
const attributesSchema = Joi.object()
  .unknown(true)
  .empty('')
  .allow(null)
  .optional();

const priceSchema = Joi.number()
  .precision(2)
  .min(0)
  .empty('')
  .allow(null)
  .optional();

// SEO: strings opcionais. '' (ou só espaços) é normalizado para null no
// service, o que permite limpar o campo em um update.
const metaTitleSchema = Joi.string().trim().max(200).allow(null, '').optional();
const metaDescriptionSchema = Joi.string().trim().max(500).allow(null, '').optional();
const ogImageUrlSchema = Joi.string().uri().allow(null, '').optional();

export const createProductSchema = Joi.object({
  nome: Joi.string().trim().min(1).max(200).required(),
  slug: slugSchema.optional(),
  descricao: Joi.string().max(20000).empty('').allow(null).optional(),
  price: priceSchema,
  preco: priceSchema,
  category_id: uuidSchema.empty('').allow(null).optional(),
  kind: Joi.string().trim().max(60).empty('').optional(),
  attributes: attributesSchema.default({}),
  images: Joi.array().items(imageItemSchema).max(20).default([]).optional(),
  status: Joi.string().valid('draft', 'active', 'archived').empty('').optional(),
  featured: Joi.boolean().default(false),
  meta_title: metaTitleSchema,
  meta_description: metaDescriptionSchema,
  og_image_url: ogImageUrlSchema,
});

export const updateProductSchema = Joi.object({
  nome: Joi.string().trim().min(1).max(200).optional(),
  slug: slugSchema.optional(),
  descricao: Joi.string().max(20000).empty('').allow(null).optional(),
  price: priceSchema,
  preco: priceSchema,
  category_id: uuidSchema.empty('').allow(null).optional(),
  kind: Joi.string().trim().max(60).empty('').optional(),
  attributes: attributesSchema,
  images: Joi.array().items(imageItemSchema).max(20).optional(),
  status: Joi.string().valid('draft', 'active', 'archived').empty('').optional(),
  featured: Joi.boolean().optional(),
  meta_title: metaTitleSchema,
  meta_description: metaDescriptionSchema,
  og_image_url: ogImageUrlSchema,
}).min(1);

export const listProductsQuerySchema = Joi.object({
  ...paginationSchema,
  // UUID ou slug de categoria (resolvido no service).
  category: Joi.string().trim().min(1).max(200).optional(),
  category_slug: Joi.string().trim().min(1).max(200).optional(),
  status: Joi.string().valid('draft', 'active', 'archived').optional(),
  kind: Joi.string().trim().max(60).optional(),
  featured: Joi.boolean().optional(),
  min_price: Joi.number().min(0).optional(),
  max_price: Joi.number().min(0).optional(),
  sort: Joi.string()
    .valid(
      'newest',
      'oldest',
      'name_asc',
      'name_desc',
      'price_asc',
      'price_desc',
    )
    .optional(),
});
