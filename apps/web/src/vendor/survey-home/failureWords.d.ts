export function isRawWords(message: unknown): boolean;
export function isOwnSentence(message: unknown): boolean;
export function failureReason(err: unknown, options?: { isOnline?: boolean }): string;
export function failureWords(
  what: string,
  err: unknown,
  options?: { alwaysSay?: boolean; isOnline?: boolean },
): string;
