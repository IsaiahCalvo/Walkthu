export function isDevLoggerEnabled(value: string | undefined): boolean {
  return value === "1" || value?.toLowerCase() === "true";
}
