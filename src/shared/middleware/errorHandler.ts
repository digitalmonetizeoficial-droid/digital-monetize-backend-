import type { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { AppError } from '../errors/AppError.js';
import { fail } from '../http/HttpResponse.js';
import { logger } from '../logger.js';
import { env } from '../../config/env.js';
import { serializeError } from '../errors/serializeError.js';

// ÚLTIMO middleware do app. Express 5 encaminha aqui qualquer throw
// em handlers async — controllers não precisam de try/catch.
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      fail(res, 400, `Arquivo maior que ${env.maxUploadSizeMb} MB`);
      return;
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      fail(res, 400, 'Campo de arquivo inválido. Use "file".');
      return;
    }
    fail(res, 400, `Erro no upload: ${err.message}`);
    return;
  }

  if (err instanceof AppError) {
    fail(res, err.statusCode, err.message);
    return;
  }

  // Serializa o erro completo (message, code, detail do Postgres etc.) — nunca "[object Object]".
  const serialized = serializeError(err);
  logger.error('Unhandled error', { error: serialized });
  // DEBUG (produção temporário): expõe a mensagem real no 500 para diagnóstico
  // no Easypanel. Reverter para 'Internal server error' após identificar a causa.
  const debugMessage =
    typeof serialized === 'object' && serialized !== null && 'message' in serialized
      ? String((serialized as { message: unknown }).message)
      : 'Internal server error';
  fail(res, 500, debugMessage);
}
