// The password typed for a locked PDF, kept for this visit only, so the plan,
// the page thumbnails and Search text all open the file with one typing. It is
// never written to the device or sent anywhere.
const passwords = new Map<string, string>();

export function pdfPasswordFor(assetId: string | null | undefined): string | undefined {
  return assetId ? passwords.get(assetId) : undefined;
}

export function rememberPdfPassword(assetId: string, password: string) {
  passwords.set(assetId, password);
}

export function forgetPdfPassword(assetId: string) {
  passwords.delete(assetId);
}

/** pdf.js asks for a password (code 1) or refuses the one given (code 2). */
export function isPdfPasswordError(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === "PasswordException";
}
