import { KAL_VOE_SUITE_URL } from "@/lib/legal-info";
import { SUITE_NAME } from "@walkthrough/shared";
import type { OAuthProvider } from "@/lib/auth-redirect";
import { AUTH_TEXT_LINK } from "./auth-look";

const PROVIDER_NAMES: Record<OAuthProvider, string> = {
  "custom:kalvoe": SUITE_NAME,
  google: "Google",
  azure: "Microsoft",
};

export function TermsLinks() {
  return (
    <>
      <a href={`${KAL_VOE_SUITE_URL}/terms`} target="_blank" rel="noreferrer" className={AUTH_TEXT_LINK}>
        Terms of Service
      </a>{" "}
      and{" "}
      <a href={`${KAL_VOE_SUITE_URL}/privacy`} target="_blank" rel="noreferrer" className={AUTH_TEXT_LINK}>
        Privacy Policy
      </a>
    </>
  );
}

/** Survey's line under a sign-in button: what you agree to by going on. */
export function AuthTermsNote({ providers = [] }: { /** The buttons it sits under, if any. */ providers?: OAuthProvider[] }) {
  const names = providers.map((provider) => PROVIDER_NAMES[provider]).join(" or ");
  return (
    <p className="mt-2 text-center text-[12px] leading-[1.45] text-[var(--ink-muted)]">
      By continuing{names ? ` with ${names}` : ""} you agree to the <TermsLinks />.
    </p>
  );
}
