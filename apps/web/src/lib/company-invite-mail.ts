import "server-only";

import { sendOrganizationInviteEmail } from "@/lib/email-server";
import { sendSuiteMail } from "@/lib/suite-mail";
import { createClient } from "@/utils/supabase/server";

// Company invite email. Live Walkthru has no Brevo key of its own, so when
// none is set the invite goes out through Survey's sender as the signed-in
// admin. Survey builds that email from the invite itself (address, Company,
// link) and only for an owner or admin of the Company; it needs the invite id.
export async function sendCompanyInviteEmail(input: {
  inviteId: string | null;
  to: string;
  organizationName: string;
  inviteUrl: string;
  inviterName: string;
  role: string;
}): Promise<{ sent: true } | { sent: false; reason: string }> {
  const direct = await sendOrganizationInviteEmail({
    to: input.to,
    organizationName: input.organizationName,
    inviteUrl: input.inviteUrl,
  });
  if (direct.sent || !/is not configured/.test(direct.reason)) return direct;
  if (!input.inviteId) return { sent: false, reason: "The email couldn't be sent." };
  const supabase = await createClient();
  return sendSuiteMail(supabase, {
    to: input.to,
    subject: `${input.inviterName} invited you to ${input.organizationName} on Walkthru`,
    template: "walkthru-company-invite",
    data: {
      inviteId: input.inviteId,
      inviterName: input.inviterName,
      companyName: input.organizationName,
      role: input.role,
      inviteUrl: input.inviteUrl,
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
}
