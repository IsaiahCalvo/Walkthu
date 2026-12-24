import Link from "next/link";
import {
  KAL_VOE_SUITE_URL,
  LEGAL_COMPANY_LOCATION,
  LEGAL_COMPANY_NAME,
  LEGAL_CONTACT_EMAIL,
} from "@/lib/legal-info";
import { purchaseUiHidden } from "@/lib/purchase-ui";

const FOOTER_LINK =
  "text-[var(--ink-soft)] underline underline-offset-2 transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--accent)]";

export function AuthTrustFooter({ suiteLinks = false }: { suiteLinks?: boolean } = {}) {
  return (
    <footer className="mt-6 border-t border-[var(--rule)] pt-4 text-center text-[12px] leading-[1.6] text-[var(--ink-muted)]">
      <nav
        aria-label="Legal and company"
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1"
      >
        <Link href={suiteLinks ? `${KAL_VOE_SUITE_URL}/privacy` : "/privacy"} className={FOOTER_LINK}>
          Privacy Policy
        </Link>
        <Link href={suiteLinks ? `${KAL_VOE_SUITE_URL}/terms` : "/terms"} className={FOOTER_LINK}>
          Terms of Service
        </Link>
        {purchaseUiHidden() ? null : (
          <a href={`${KAL_VOE_SUITE_URL}/pricing`} className={FOOTER_LINK}>
            Pricing
          </a>
        )}
        <a href={`${KAL_VOE_SUITE_URL}/docs/walkthru`} className={FOOTER_LINK}>
          Docs
        </a>
        <a
          href={KAL_VOE_SUITE_URL}
          target="_blank"
          rel="noreferrer"
          className={FOOTER_LINK}
        >
          About Kal Voe
        </a>
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className={FOOTER_LINK}>
          Contact
        </a>
      </nav>
      <p className="mt-2">
        Walkthru is made by {LEGAL_COMPANY_NAME}, {LEGAL_COMPANY_LOCATION}.
      </p>
    </footer>
  );
}

export function SuiteAuthTrustFooter() {
  return <AuthTrustFooter suiteLinks />;
}
