// Normaliza campos de SEO opcionais vindo do Dashboard.
// - `undefined` => campo ausente (update preserva o valor atual)
// - `null`, '' ou só espaços => null (limpa o campo)
// - texto => string com trim
export function normalizeSeoText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
