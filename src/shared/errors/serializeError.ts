// Serializa qualquer unknown em algo legível em JSON (evita "[object Object]").
// Error → inclui message/name/stack; objeto → props próprias enumeráveis; senão → String().
export function serializeError(error: unknown): unknown {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
      // Propriedades extras (ex.: code/detail/hint de erros do Postgres via Supabase)
      ...JSON.parse(JSON.stringify(error, Object.getOwnPropertyNames(error))),
    };
  }
  if (typeof error === 'object' && error !== null) {
    return JSON.parse(JSON.stringify(error, Object.getOwnPropertyNames(error)));
  }
  return String(error);
}
