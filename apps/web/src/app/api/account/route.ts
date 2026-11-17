import { deletePreparedSupabaseAccount } from "@/lib/account-deletion";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

// The phone app's "Delete account" (Apple requires one in the app). It runs the
// same deletion as the web's deleteAccountAction, but the phone signs in with a
// bearer token instead of cookies. The person must type their own email.
export async function DELETE(request: Request) {
  const accessToken = bearerToken(request.headers.get("authorization"));
  if (!accessToken) return unauthorizedResponse();

  const admin = createSupabaseAdminClient();
  const { data: auth, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !auth.user) return unauthorizedResponse();

  const body = (await request.json().catch(() => null)) as { confirmation?: unknown } | null;
  const confirmation =
    typeof body?.confirmation === "string" ? body.confirmation.trim().toLowerCase() : "";
  const email = auth.user.email?.trim().toLowerCase() ?? "";
  if (!email || confirmation !== email) {
    return Response.json(
      {
        ok: false,
        code: "confirmation_mismatch",
        reason: "Confirm account deletion with your full email address.",
      },
      { status: 400 },
    );
  }

  const result = await deletePreparedSupabaseAccount({ admin, userId: auth.user.id });
  return Response.json(result, { status: result.ok ? 200 : 503 });
}

function bearerToken(value: string | null) {
  const match = /^Bearer ([^\s]{1,4096})$/.exec(value ?? "");
  return match?.[1] ?? null;
}

function unauthorizedResponse() {
  return Response.json(
    { ok: false, code: "unauthorized", reason: "Authentication required." },
    { status: 401 },
  );
}
