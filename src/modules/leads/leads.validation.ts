import Joi from 'joi';
import { paginationSchema } from '../../shared/validation/commonSchemas.js';

const optionalText = (max: number) =>
  Joi.string().trim().max(max).empty('').allow(null).optional();

export const createLeadSchema = Joi.object({
  nome: Joi.string().trim().min(2).max(150).required(),
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(254)
    .required(),
  whatsapp: optionalText(30),
  empresa: optionalText(200),
  mensagem: optionalText(5000),
  servico_interesse: optionalText(200),
  // Origem da captação (ex.: newsletter_home). Aceito e ignorado na persistência.
  origem: optionalText(100),
});

export const listLeadsQuerySchema = Joi.object({
  ...paginationSchema,
  status: Joi.string().trim().min(1).max(30).optional(),
});

export const updateLeadStatusSchema = Joi.object({
  status: Joi.string().trim().min(1).max(30).required(),
});
