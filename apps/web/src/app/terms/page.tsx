import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocumentShell } from "@/components/legal/legal-document-shell";
import {
  LEGAL_COMPANY_LOCATION,
  LEGAL_COMPANY_NAME,
  LEGAL_CONTACT_EMAIL,
  WALKTHRU_APP_URL,
} from "@/lib/legal-info";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: `Terms of Service for Walkthru, made by ${LEGAL_COMPANY_NAME}.`,
  openGraph: {
    title: "Terms of Service — Walkthru",
    description: `Terms of Service for Walkthru, made by ${LEGAL_COMPANY_NAME}.`,
    url: `${WALKTHRU_APP_URL}/terms`,
  },
};

export default function TermsPage() {
  return (
    <LegalDocumentShell title="Terms of Service" currentPath="/terms">
      <h2>Who you are agreeing with</h2>
      <p>
        Walkthru is run by {LEGAL_COMPANY_NAME}, a New Jersey limited liability
        company (&ldquo;we&rdquo;, &ldquo;us&rdquo;). These terms are an
        agreement between you and us. You agree to them when you create an
        account, continue with Google, Microsoft, or your company&rsquo;s
        sign-in, or use Walkthru. If you use Walkthru for a company, you confirm
        you may agree for that company. You must be at least 18.
      </p>

      <h2>The service</h2>
      <p>
        Walkthru lets you upload floor plans and PDFs, place nodes and
        annotations, capture photos, videos, audio recordings, transcripts, and
        notes, and collaborate with people you invite across the Kal Voe suite.
        We give you a personal, non-transferable right to use the Walkthru
        website and apps under these terms.
      </p>

      <h2>Check your results</h2>
      <p>
        Walkthru is a software tool. It is not a licensed surveyor, engineer,
        architect, or contractor, and it does not give professional advice.
        Marks, node placements, transcripts, AI summaries, and exported files
        can be wrong. Check them against the original drawings and the site
        before you use them for bids, orders, building, code compliance, or
        safety decisions.
      </p>

      <h2>Your content</h2>
      <p>
        You, or the people you work for, keep all rights in the plans, media,
        and data you upload. You let us, and the service providers listed in our{" "}
        <Link href="/privacy">Privacy Policy</Link>, store, copy, back up,
        process, send, and display that content only as needed to run Walkthru
        for you: for example to share it with people given access to a
        walkthrough, to transcribe recordings you ask us to transcribe, and to
        sync with files you connect. You must have the right to upload and share
        what you upload.
      </p>

      <h2>Subscriptions and billing</h2>
      <p>
        Paid plans are billed through Stripe. The price and billing period are
        shown before you pay, and paid plans renew automatically each period
        until you cancel. You can cancel any time in Settings &rarr;
        Subscription; you keep the plan until the end of the period you paid for
        and are not charged again.
      </p>
      <p>
        We also give refunds case by case; contact us. Nothing here takes away a
        refund or cancellation right the law gives you.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Don&rsquo;t use Walkthru to break the law, infringe others&rsquo;
        rights, probe or disrupt the service, or try to reach other users&rsquo;
        data. If you do, or if you don&rsquo;t pay, or your account puts the
        service or others at risk, we may suspend or close your account. Where
        we can, we will warn you first and give you time to export your data.
        You can stop using Walkthru and delete your account at any time.
      </p>

      <h2>Copyright complaints</h2>
      <p>
        If you think content on Walkthru infringes your copyright, email us a
        notice that meets the U.S. Digital Millennium Copyright Act. We act on
        valid notices and close the accounts of people who infringe again and
        again.
      </p>

      <h2>Availability and changes</h2>
      <p>
        We work to keep Walkthru reliable, and features may change as the
        product changes. Keep your own copies of anything critical. If we ever
        shut Walkthru down, we will give you at least 30 days&rsquo; notice to
        export your data.
      </p>
      <p>
        <strong>
          Walkthru is provided &ldquo;as is&rdquo; and &ldquo;as
          available&rdquo;. As far as the law allows, we give no warranties
          beyond those written in these terms, including any implied warranty of
          merchantability, fitness for a particular purpose, accuracy, or
          non-infringement. We do not promise that Walkthru will be
          uninterrupted or error-free, or that transcripts or AI summaries will
          be correct.
        </strong>
      </p>

      <h2>Liability</h2>
      <p>
        <strong>
          As far as the law allows, we are not liable for indirect or
          consequential losses, such as lost profits, lost bids, project delays,
          or lost data. Our total liability for all claims about Walkthru is
          limited to the greater of what you paid us in the twelve months before
          the claim arose or US $100.
        </strong>{" "}
        These limits do not apply where the law does not allow them, such as for
        fraud, or death or personal injury caused by negligence.
      </p>
      <p>
        If someone makes a claim against us because of content you uploaded or
        because you broke these terms, you agree to cover our reasonable costs
        of that claim, as far as the law allows.
      </p>

      <h2>Phone apps</h2>
      <p>
        If you got Walkthru from the Apple App Store or Google Play, these terms
        are between you and us, not Apple or Google. We, not Apple or Google,
        are responsible for the app, its support, and any claims about it, and
        Apple has no duty to provide support for it. Your use of the app must
        also follow the store&rsquo;s own terms. Apple and its subsidiaries may
        enforce these terms as third-party beneficiaries.
      </p>

      <h2>Law and disputes</h2>
      <p>
        These terms are governed by the laws of the State of New Jersey, USA,
        without regard to its conflict-of-law rules. Disputes go to the state
        courts in Bergen County, New Jersey, or the federal court for the
        District of New Jersey, unless the law where you live gives you the
        right to bring them at home.
      </p>

      <h2>General</h2>
      <p>
        These terms and our <Link href="/privacy">Privacy Policy</Link> are the
        whole agreement between us about Walkthru. If a part is found
        unenforceable, the rest still applies. Not enforcing a part right away
        does not waive it. You may not transfer these terms without our consent;
        we may transfer them to a buyer of Walkthru or to a company that takes
        over running it, and we will tell you if we do.
      </p>

      <h2>Contact</h2>
      <p>
        {LEGAL_COMPANY_NAME}, {LEGAL_COMPANY_LOCATION}. Questions:{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. We
        will send our postal address on request.
      </p>

      <p className="text-[14px] text-[var(--ink-muted)]">
        We may update these terms as the product changes. For a material change
        we will tell you by email or in the app at least 30 days before it takes
        effect. If you don&rsquo;t agree, you can export your data and close
        your account before then.
      </p>
    </LegalDocumentShell>
  );
}
