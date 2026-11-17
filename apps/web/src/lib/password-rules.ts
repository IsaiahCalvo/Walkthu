// The suite's one password policy, the same as Survey's
// src/components/authFlow.js (passwordRequirements). Walkthru and Survey share
// one sign-in server, which holds these rules too, so a password Walkthru lets
// through must pass there.
export const MIN_PASSWORD_LENGTH = 12;

export type PasswordRuleId =
  | "length"
  | "upper"
  | "lower"
  | "number"
  | "special"
  | "nospace"
  | "nopersonal";

export type PasswordRule = { id: PasswordRuleId; label: string; met: boolean };

/** Short labels, as Survey's checklist shows them (two columns fit a phone). */
export const PASSWORD_RULE_LABELS: Record<PasswordRuleId, string> = {
  length: `${MIN_PASSWORD_LENGTH}+ characters`,
  upper: "A capital letter",
  lower: "A small letter",
  number: "A number",
  special: "A symbol (! @ # …)",
  nospace: "No spaces",
  nopersonal: "Not your name or email",
};

export function passwordRules(
  password: string,
  personal: { email?: string; name?: string } = {},
): PasswordRule[] {
  const pw = String(password ?? "");
  const lower = pw.toLowerCase();
  const emailLocal = String(personal.email ?? "").toLowerCase().trim().split("@")[0] ?? "";
  // A name counts word by word, as Survey checks first and last name apart.
  const nameParts = String(personal.name ?? "").toLowerCase().trim().split(/\s+/);
  const words = [emailLocal, ...nameParts].filter((word) => word.length >= 3);
  const containsPersonal = pw.length > 0 && words.some((word) => lower.includes(word));
  const met: Record<PasswordRuleId, boolean> = {
    length: pw.length >= MIN_PASSWORD_LENGTH,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
    special: /[^A-Za-z0-9\s]/.test(pw),
    nospace: pw.length > 0 && !/\s/.test(pw),
    nopersonal: pw.length > 0 && !containsPersonal,
  };
  return (Object.keys(PASSWORD_RULE_LABELS) as PasswordRuleId[]).map((id) => ({
    id,
    label: PASSWORD_RULE_LABELS[id],
    met: met[id],
  }));
}

export function passwordMeetsRules(
  password: string,
  personal: { email?: string; name?: string } = {},
): boolean {
  return passwordRules(password, personal).every((rule) => rule.met);
}
