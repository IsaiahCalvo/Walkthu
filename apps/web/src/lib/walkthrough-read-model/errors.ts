export function pgrErrorFields(err: unknown): Record<string, unknown> | null {
  if (!err) return null;
  if (typeof err !== "object") return { value: String(err) };
  const e = err as Record<string, unknown>;
  return {
    message: e.message ?? null,
    code: e.code ?? null,
    details: e.details ?? null,
    hint: e.hint ?? null,
    name: e.name ?? null,
  };
}
