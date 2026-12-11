import type { RequestHandler } from 'express';
import type Joi from 'joi';
import { ValidationError } from '../errors/ValidationError.js';

// ÚNICO middleware de validação. Schema valida o body; o valor
// validado/padronizado substitui req.body antes do controller.
export function validateBody(schema: Joi.ObjectSchema): RequestHandler {
  return (req, _res, next) => {
    const { value, error } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });
    if (error) {
      const body = req.body;
      console.error('[validateBody] 400 - validação falhou:', {
        path: req.originalUrl,
        contentType: req.get('content-type') ?? null,
        bodyType: body === null ? 'null' : typeof body,
        bodyKeys:
          typeof body === 'object' && body !== null && !Array.isArray(body)
            ? Object.keys(body)
            : [],
        errors: error.details.map((d) => ({ field: d.path.join('.'), message: d.message })),
      });
      next(new ValidationError(error.details.map((d) => d.message).join('; ')));
      return;
    }
    req.body = value;
    next();
  };
}

export function validateQuery(schema: Joi.ObjectSchema): RequestHandler {
  return (req, _res, next) => {
    const { value, error } = schema.validate(req.query, {
      abortEarly: false,
      stripUnknown: true,
    });
    if (error) {
      console.error('[validateQuery] 400 - validação falhou:', {
        path: req.originalUrl,
        errors: error.details.map((d) => ({ field: d.path.join('.'), message: d.message })),
      });
      next(new ValidationError(error.details.map((d) => d.message).join('; ')));
      return;
    }
    Object.assign(req.query, value);
    next();
  };
}
