import type { ReactNode } from "react";
import Link from "next/link";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import {
  KAL_VOE_SUITE_URL,
  LEGAL_COMPANY_LOCATION,
  LEGAL_COMPANY_NAME,
  LEGAL_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
  WALKTHRU_APP_DOMAIN,
} from "@/lib/legal-info";

type LegalDocumentShellProps = {
  title: string;
  currentPath: "/privacy" | "/terms" | "/delete-account";
  children: ReactNode;
};

const NAV_LINK =
  "text-[13px] font-medium text-[var(--ink-soft)] underline underline-offset-2 transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--accent)]";

export function LegalDocumentShell({
  title,
  currentPath,
  children,
}: LegalDocumentShellProps) {
  return (
    <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas-deep)] text-[var(--ink)]">
      <div className="mx-auto w-full max-w-[720px] px-6 py-12 pb-24 max-sm:px-4 max-sm:py-8 max-sm:pb-16">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-5">
          <Link
            href="/"
            aria-label="Walkthru home"
            className="inline-flex items-center rounded-[6px] p-1 text-[var(--ink)]"
          >
            <WalkthroughLogo size={22} />
          </Link>
          <nav aria-label="Legal navigation" className="flex flex-wrap items-center gap-4">
            <Link href="/" className={NAV_LINK}>
              Back to Walkthru
            </Link>
            <Link
              href="/privacy"
              aria-current={currentPath === "/privacy" ? "page" : undefined}
              className={NAV_LINK}
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              aria-current={currentPath === "/terms" ? "page" : undefined}
              className={NAV_LINK}
            >
              Terms of Service
            </Link>
            <Link
              href="/delete-account"
              aria-current={currentPath === "/delete-account" ? "page" : undefined}
              className={NAV_LINK}
            >
              Delete account
            </Link>
          </nav>
        </header>

        <article className="space-y-4 text-[15px] leading-[1.65] text-[var(--ink-soft)] [&_a]:text-[var(--accent)] [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mt-9 [&_h2]:mb-3 [&_h2]:text-[19px] [&_h2]:font-semibold [&_h2]:leading-[1.3] [&_h2]:text-[var(--ink)] [&_strong]:font-semibold [&_strong]:text-[var(--ink)] [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6">
          <h1 className="text-[28px] font-bold leading-[1.2] text-[var(--ink)]">
            {title}
          </h1>
          {currentPath !== "/delete-account" && (
            <p className="text-[14px] text-[var(--ink-muted)]">
              Walkthru ({WALKTHRU_APP_DOMAIN}) &middot; Effective{" "}
              {LEGAL_EFFECTIVE_DATE} &middot; Last updated {LEGAL_EFFECTIVE_DATE}
            </p>
          )}
          {children}
        </article>

        <footer className="mt-14 border-t border-[var(--rule)] pt-6 text-[13px] leading-[1.6] text-[var(--ink-muted)]">
          <p>
            {LEGAL_COMPANY_NAME}, {LEGAL_COMPANY_LOCATION}. Questions:{" "}
            <a
              href={`mailto:${LEGAL_CONTACT_EMAIL}`}
              className="text-[var(--accent)] underline underline-offset-2"
            >
              {LEGAL_CONTACT_EMAIL}
            </a>
            . Learn more about the suite at{" "}
            <a
              href={KAL_VOE_SUITE_URL}
              target="_blank"
              rel="noreferrer"
              className="text-[var(--accent)] underline underline-offset-2"
            >
              Kal Voe
            </a>
            .
          </p>
        </footer>
      </div>
    </main>
  );
}
