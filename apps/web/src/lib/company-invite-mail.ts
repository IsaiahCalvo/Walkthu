import "server-only";

import { sendOrganizationInviteEmail } from "@/lib/email-server";
import { sendSuiteMail } from "@/lib/suite-mail";
import { createClient } from "@/utils/supabase/server";

// Company invite email. Live Walkthru has no Brevo key of its own, so when
// none is set the invite goes out through Survey's sender as the signed-in
// admin; Survey checks the address has a pending invite to that Company.
export async function sendCompanyInviteEmail(input: {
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
  const supabase = await createClient();
  return sendSuiteMail(supabase, {
    to: input.to,
    subject: `${input.inviterName} invited you to ${input.organizationName} on Walkthru`,
    template: "walkthru-company-invite",
    data: {
      inviterName: input.inviterName,
      companyName: input.organizationName,
      role: input.role,
      inviteUrl: input.inviteUrl,
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
}
