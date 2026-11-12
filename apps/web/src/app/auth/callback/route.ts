import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth-redirect";
import { createClient } from "@/utils/supabase/server";

const CALLBACK_FAILED_MESSAGE =
  "That sign-in link did not work. It may have expired, so try again.";

// Every sign-in that leaves the app comes back here with a one-time code:
// password reset emails, email confirmation links, and Google, Microsoft or
// Kal Voe account sign-in. Swapping the code for a session sets the auth
// cookies, then the person continues to `next` (same-site paths only).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  const failed = new URL("/auth", origin);
  failed.searchParams.set("error", CALLBACK_FAILED_MESSAGE);
  return NextResponse.redirect(failed);
}
