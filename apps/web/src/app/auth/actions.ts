"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  AUTH_AUX_TIMEOUT_MS,
  AUTH_REQUEST_TIMEOUT_MS,
  isAuthTimeoutError,
  isAuthTransientServiceError,
  SIGN_IN_INVALID_CREDENTIALS_MESSAGE,
  SIGN_IN_TIMEOUT_MESSAGE,
  signInErrorMessage,
  withAuthTimeout,
} from "@/lib/auth-errors";
import {
  authCallbackUrl,
  desktopReturn,
  enabledOAuthProviders,
  isOAuthProvider,
  requestOrigin,
  safeNextPath,
  secondStepPage,
} from "@/lib/auth-redirect";
import {
  companyDomainFrom,
  companySignInErrorMessage,
  companySignInPage,
  companySignInRequiredFor,
  companySignInRequiredMessage,
  sessionNeedsCompanySignIn,
} from "@/lib/company-sign-in";
import { termsAcceptance } from "@/lib/legal-info";
import { askToChangePassword } from "@/lib/password-change";
import { passwordMeetsRules } from "@/lib/password-rules";
import { sendResetLink, UPDATE_PASSWORD_PATH } from "@/lib/reset-link";
import {
  SIGN_IN_EMAIL_COOKIE,
  SIGN_IN_EMAIL_PAGE_DATA_COOKIE,
} from "@/lib/sign-in-email-cookie";
import { createClient } from "@/utils/supabase/server";
import { sessionNeedsSecondStep } from "@/vendor/survey-home/secondStep.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CAPTCHA_FAILED_MESSAGE = "The security check failed. Complete it again and retry.";
const INVALID_EMAIL_MESSAGE = "Enter a valid email address.";
const SIGN_IN_ERROR_MESSAGE = SIGN_IN_INVALID_CREDENTIALS_MESSAGE;
// Survey's "check your email" words, without naming the address: the reply is
// the same for a new and a known email.
const SIGN_UP_RESULT_MESSAGE =
  "Check your inbox for a confirmation link. Click it to verify your account, then sign in.";
const CONFIRMATION_SENT_MESSAGE =
  "If that email is waiting to be confirmed, a new link is on its way. Check your inbox.";
const CONFIRMATION_FAILED_MESSAGE = "Could not send the email right now. Try again in a minute.";
const RESET_REQUEST_MESSAGE =
  "If that email has an account, a reset link is on its way. Check your inbox.";
const OAUTH_FAILED_MESSAGE = "That sign-in option is not available right now.";
const PASSWORD_RULES_MESSAGE =
  "Pick a password that meets every rule under the box.";
// The sign-in server also turns down a password it finds too easy to guess
// or in a known leak. Saying so gives nothing away about who has an account.
const PASSWORD_REFUSED_MESSAGE =
  "That password is too easy to guess, or has shown up in a data leak. Pick another one.";
const PASSWORD_MISMATCH_MESSAGE = "The two passwords do not match.";
const PASSWORD_UPDATE_FAILED_MESSAGE =
  "Could not save the new password. Open the reset link again, or pick a different password.";
const RESET_LINK_DEAD_MESSAGE = "That reset link has expired. Ask for a new one.";
const COMPANY_DOMAIN_MISSING_MESSAGE = "Enter your work email or your company's domain.";

/** Where to go after signing in: a same-site path from the form, else Home. */
function nextFrom(formData: FormData): string {
  return safeNextPath(formData.get("next"));
}

/** Back to the sign-in page with a message, keeping where the person was going. */
function authPage(error: string, next: string, view?: "create" | "forgot"): string {
  const parts = [`error=${encodeURIComponent(error)}`];
  if (view) parts.unshift(`view=${view}`);
  if (next !== "/") parts.push(`next=${encodeURIComponent(next)}`);
  return `/auth?${parts.join("&")}`;
}

/**
 * Back to sign-in with a note that is not an error (#928): it shows neutral,
 * never in the red box. `step=confirm` is a sign-up waiting on its email.
 */
function authNotice(notice: string, next: string, step?: "confirm"): string {
  const parts = [`notice=${encodeURIComponent(notice)}`];
  if (step) parts.push(`step=${step}`);
  if (next !== "/") parts.push(`next=${encodeURIComponent(next)}`);
  return `/auth?${parts.join("&")}`;
}

function captchaOptions(formData: FormData): { captchaToken?: string } {
  const token = formData.get("cf-turnstile-response");
  return typeof token === "string" && token.trim() ? { captchaToken: token.trim() } : {};
}

async function rememberSignInEmail(email: string) {
  if (!email) return;
  const store = await cookies();
  const options = {
    maxAge: 120,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
  store.set(SIGN_IN_EMAIL_COOKIE, email.slice(0, 320), { ...options, path: "/auth" });
  // The Vite /auth page (the one production serves) asks
  // /api/_page-data/auth-state for it, which the /auth cookie never reaches.
  store.set(SIGN_IN_EMAIL_PAGE_DATA_COOKIE, email.slice(0, 320), {
    ...options,
    path: "/api/_page-data",
  });
}

export async function signInAction(formData: FormData) {
  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();
  const password = String(formData.get("password") ?? "");
  const next = nextFrom(formData);

  if (!EMAIL_PATTERN.test(email)) {
    await rememberSignInEmail(email);
    redirect(authPage(SIGN_IN_ERROR_MESSAGE, next));
  }

  const supabase = await createClient({ timeoutMs: AUTH_REQUEST_TIMEOUT_MS });

  // A company that asks for its own sign-in for this email's domain: steer
  // to company sign-in instead of trying the password. Bound the optional
  // lookup so a Data API outage cannot stall password sign-in.
  const needsCompanySignIn = await withAuthTimeout(
    companySignInRequiredFor(supabase, email),
    AUTH_AUX_TIMEOUT_MS,
  ).catch(() => false);
  if (needsCompanySignIn) {
    const domain = companyDomainFrom(email);
    redirect(companySignInPage(domain, companySignInRequiredMessage(domain), next));
  }

  const captcha = captchaOptions(formData);
  let signInFailure: unknown = null;
  let codeNeeded = false;
  try {
    const { data, error } = await withAuthTimeout(
      supabase.auth.signInWithPassword({
        email, password, ...(captcha.captchaToken ? { options: captcha } : {}),
      }),
      AUTH_REQUEST_TIMEOUT_MS,
    );
    if (error) signInFailure = error;
    codeNeeded = sessionNeedsSecondStep(data?.session);
  } catch (thrown) {
    signInFailure = thrown;
  }

  if (signInFailure) {
    await rememberSignInEmail(email);
    const message = authErrorCode(signInFailure) === "captcha_failed"
      ? CAPTCHA_FAILED_MESSAGE
      : signInErrorMessage(signInFailure);
    redirect(authPage(message, next));
  }

  // The card asks for the code, then goes on to the same page (second-step-card.tsx).
  if (codeNeeded) redirect(secondStepPage(next));

  const sessionNeedsCompany = await withAuthTimeout(
    sessionNeedsCompanySignIn(supabase),
    AUTH_AUX_TIMEOUT_MS,
  ).catch(() => false);
  if (sessionNeedsCompany) {
    await supabase.auth.signOut({ scope: "local" });
    const domain = companyDomainFrom(email);
    redirect(companySignInPage(domain, companySignInRequiredMessage(domain), next));
  }

  redirect(next);
}

export async function signInWithCompanyAction(formData: FormData) {
  const typed = formData.get("company");
  const domain = companyDomainFrom(typed);
  const next = nextFrom(formData);
  if (!domain) {
    redirect(companySignInPage("", COMPANY_DOMAIN_MISSING_MESSAGE, next));
  }

  const supabase = await createClient({ timeoutMs: AUTH_REQUEST_TIMEOUT_MS });
  let url: string | null = null;
  let failure: unknown = null;
  try {
    const { data, error } = await withAuthTimeout(
      supabase.auth.signInWithSSO({
        domain,
        options: {
          // Without redirectTo Supabase sends everyone to the Site URL, which
          // drops Nightly and preview users on the wrong app.
          redirectTo: desktopReturn(formData) ?? authCallbackUrl(
            requestOrigin(await headers()),
            next === "/" ? undefined : next,
          ),
        },
      }),
      AUTH_REQUEST_TIMEOUT_MS,
    );
    if (error) failure = error;
    else url = data?.url ?? null;
  } catch (error) {
    failure = error;
  }

  if (!url) {
    const message = isAuthTimeoutError(failure)
      ? SIGN_IN_TIMEOUT_MESSAGE
      : companySignInErrorMessage(failure, domain);
    redirect(companySignInPage(domain, message, next));
  }

  redirect(url);
}

export async function signUpAction(formData: FormData) {
  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();
  const password = String(formData.get("password") ?? "");
  const confirm = formData.get("confirmPassword");
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const name = `${firstName} ${lastName}`.trim();
  const next = nextFrom(formData);

  if (!EMAIL_PATTERN.test(email)) {
    redirect(authPage(INVALID_EMAIL_MESSAGE, next, "create"));
  }
  if (!passwordMeetsRules(password, { email, name })) {
    redirect(authPage(PASSWORD_RULES_MESSAGE, next, "create"));
  }
  if (confirm !== null && String(confirm) !== password) {
    redirect(authPage(PASSWORD_MISMATCH_MESSAGE, next, "create"));
  }

  const supabase = await createClient();

  let rejectedCode: unknown;
  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        ...captchaOptions(formData),
        emailRedirectTo: authCallbackUrl(
          requestOrigin(await headers()),
          next === "/" ? undefined : next,
        ),
        data: {
          display_name: name || email.split("@")[0],
          ...(name ? { first_name: firstName, last_name: lastName, full_name: name } : {}),
          ...(formData.get("agreedToTerms") ? { terms_accepted: termsAcceptance() } : {}),
        },
      },
    });
    rejectedCode = authErrorCode(error);
    if (data.session) {
      await supabase.auth.signOut({ scope: "local" });
    }
  } catch {
    // Keep provider/network failures externally identical to accepted signup
    // requests so the action cannot be used to enumerate registered emails.
  }

  if (rejectedCode === "captcha_failed") {
    redirect(authPage(CAPTCHA_FAILED_MESSAGE, next, "create"));
  }
  if (rejectedCode === "weak_password") {
    redirect(authPage(PASSWORD_REFUSED_MESSAGE, next, "create"));
  }
  // The email they just typed waits in the sign-in box (a short cookie, never
  // the address, so the reply stays the same for a new and a known email).
  await rememberSignInEmail(email);
  redirect(authNotice(SIGN_UP_RESULT_MESSAGE, next, "confirm"));
}

function authErrorCode(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}

/** Survey's "Resend confirmation email": the first one can be lost or run out. */
export async function resendConfirmationAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const next = nextFrom(formData);
  await rememberSignInEmail(email);
  if (!EMAIL_PATTERN.test(email)) {
    redirect(authPage(INVALID_EMAIL_MESSAGE, next));
  }

  let failure: unknown = null;
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: {
        ...captchaOptions(formData),
        emailRedirectTo: authCallbackUrl(
          requestOrigin(await headers()),
          next === "/" ? undefined : next,
        ),
      },
    });
    failure = error;
  } catch (error) {
    failure = error;
  }

  if (authErrorCode(failure) === "captcha_failed") {
    redirect(authPage(CAPTCHA_FAILED_MESSAGE, next));
  }
  // An outage says so; anything else answers the same for every email. "Too
  // soon after the last one" comes only for a real sign-up, so it stays quiet.
  if (
    failure &&
    authErrorCode(failure) !== "over_email_send_rate_limit" &&
    isAuthTransientServiceError(failure)
  ) {
    redirect(authPage(CONFIRMATION_FAILED_MESSAGE, next));
  }
  redirect(authNotice(CONFIRMATION_SENT_MESSAGE, next, "confirm"));
}

export async function requestPasswordResetAction(formData: FormData) {
  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();

  const next = nextFrom(formData);
  if (!EMAIL_PATTERN.test(email)) {
    redirect(authPage(INVALID_EMAIL_MESSAGE, next, "forgot"));
  }

  let rejectedCode: unknown;
  try {
    const result = await sendResetLink(email, requestOrigin(await headers()), captchaOptions(formData));
    rejectedCode = authErrorCode(result?.error);
  } catch {
    // Same answer whether or not the email has an account, so the form cannot
    // be used to find out who has signed up.
  }

  if (rejectedCode === "captcha_failed") {
    redirect(authPage(CAPTCHA_FAILED_MESSAGE, next, "forgot"));
  }
  // Keep the return path in this tab only, out of the reset email.
  redirect(authNotice(RESET_REQUEST_MESSAGE, next));
}

/**
 * A reset link opened in any browser comes back with its sign-in after the "#",
 * which only the page can read (lib/reset-link.ts). This sets the cookies.
 */
export async function openResetLinkAction(link: { accessToken: string; refreshToken: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.setSession({
    access_token: String(link?.accessToken ?? ""),
    refresh_token: String(link?.refreshToken ?? ""),
  });
  if (error) return { ok: false as const, to: authPage(RESET_LINK_DEAD_MESSAGE, "/", "forgot") };
  // A company that asks for its own sign-in, as the other links are held to.
  if (await sessionNeedsCompanySignIn(supabase)) {
    await supabase.auth.signOut({ scope: "local" });
    const domain = companyDomainFrom(data.user?.email ?? "");
    return { ok: false as const, to: companySignInPage(domain, companySignInRequiredMessage(domain), "/") };
  }
  return { ok: true as const, to: UPDATE_PASSWORD_PATH };
}

export async function updatePasswordAction(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!passwordMeetsRules(password, { email: userData?.user?.email ?? "" })) {
    redirect(
      `${UPDATE_PASSWORD_PATH}?error=${encodeURIComponent(PASSWORD_RULES_MESSAGE)}`,
    );
  }
  if (password !== confirm) {
    redirect(
      `${UPDATE_PASSWORD_PATH}?error=${encodeURIComponent(PASSWORD_MISMATCH_MESSAGE)}`,
    );
  }

  // The database refuses a new password unless the person's own session asked first.
  const error = (await askToChangePassword(supabase)) ?? (await supabase.auth.updateUser({ password })).error;
  if (error) {
    const message = authErrorCode(error) === "weak_password"
      ? PASSWORD_REFUSED_MESSAGE
      : PASSWORD_UPDATE_FAILED_MESSAGE;
    redirect(`${UPDATE_PASSWORD_PATH}?error=${encodeURIComponent(message)}`);
  }

  redirect("/");
}

export async function signInWithOAuthAction(formData: FormData) {
  const provider = formData.get("provider");
  const next = nextFrom(formData);
  if (!isOAuthProvider(provider) || !enabledOAuthProviders().includes(provider)) {
    redirect(authPage(OAUTH_FAILED_MESSAGE, next));
  }

  const supabase = await createClient({ timeoutMs: AUTH_REQUEST_TIMEOUT_MS });
  let url: string | null = null;
  let failure: unknown = null;
  try {
    const { data, error } = await withAuthTimeout(
      supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: desktopReturn(formData) ?? authCallbackUrl(
            requestOrigin(await headers()),
            next === "/" ? undefined : next,
          ),
          // Supabase needs Microsoft's email scope to make the account.
          ...(provider === "azure" ? { scopes: "email" } : {}),
          // Always let people pick which account, same as Survey.
          queryParams: { prompt: "select_account" },
        },
      }),
      AUTH_REQUEST_TIMEOUT_MS,
    );
    if (error) failure = error;
    else url = data?.url ?? null;
  } catch (thrown) {
    failure = thrown;
  }

  if (failure || !url) {
    const message = isAuthTimeoutError(failure)
      ? SIGN_IN_TIMEOUT_MESSAGE
      : OAUTH_FAILED_MESSAGE;
    redirect(authPage(message, next));
  }

  redirect(url);
}

export async function signOutAction(formData?: FormData) {
  const supabase = await createClient();
  // This device only: the default scope would also stop a walk on a phone.
  await supabase.auth.signOut({ scope: "local" });
  // "Sign out and switch" (a walk shared with another email) comes back to
  // the walk after the next sign-in.
  const next = formData ? nextFrom(formData) : "/";
  redirect(next === "/" ? "/auth" : `/auth?next=${encodeURIComponent(next)}`);
}
