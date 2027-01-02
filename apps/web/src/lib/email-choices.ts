import { createClient } from "@/utils/supabase/client";

/** The emails a person can turn off (Settings, Notifications). They are kept on
 * the account under `email_off`, so one choice holds in Survey and Walkthru;
 * the database leaves a person out of an email they turned off. */
export const EMAIL_KINDS = ["mentions", "assigned"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export function emailsOffIn(metadata: unknown): EmailKind[] {
  const off = (metadata as { email_off?: unknown } | null | undefined)?.email_off;
  return Array.isArray(off) ? EMAIL_KINDS.filter((kind) => off.includes(kind)) : [];
}

/** As the sign-in server has it now; with no answer, as this device last knew it. */
export async function readEmailsOff(): Promise<EmailKind[]> {
  const { auth } = createClient();
  const { data, error } = await auth.getUser();
  if (!error && data.user) return emailsOffIn(data.user.user_metadata);
  const kept = (await auth.getSession()).data.session?.user;
  if (!kept) throw error ?? new Error("Your sign-in has ended.");
  return emailsOffIn(kept.user_metadata);
}

export async function saveEmailsOff(off: readonly EmailKind[]): Promise<void> {
  const { error } = await createClient().auth.updateUser({ data: { email_off: [...off] } });
  if (error) throw error;
}
