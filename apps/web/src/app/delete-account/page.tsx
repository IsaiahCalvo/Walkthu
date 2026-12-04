import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocumentShell } from "@/components/legal/legal-document-shell";
import { LEGAL_CONTACT_EMAIL, WALKTHRU_APP_URL } from "@/lib/legal-info";

const title = "Delete your Walkthru account";
const description = "Request deletion of your Kal Voe account and Walkthru data.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${WALKTHRU_APP_URL}/delete-account` },
  openGraph: {
    title,
    description,
    url: `${WALKTHRU_APP_URL}/delete-account`,
  },
};

export default function DeleteAccountPage() {
  return (
    <LegalDocumentShell title={title} currentPath="/delete-account">
      <p>
        Walkthru and Survey use the same Kal Voe account. Deleting it is
        permanent and removes your sign-in for both apps.
      </p>

      <h2>Cancel a paid plan first</h2>
      <p>
        If you have a paid plan, cancel it in <strong>Settings → Subscription</strong>{" "}
        before deleting your account. Deletion removes your access to Settings.
        If you can’t sign in, ask us to help cancel your plan when you email us.
      </p>

      <h2>Request deletion by email</h2>
      <p>
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Delete%20my%20Walkthru%20account`}>
          Email us to request deletion
        </a>{" "}
        from the address you use to sign in. You can do this without the app.
        We’ll verify the request and confirm by email when deletion is complete.
        If you no longer have access to that email address, contact us for help
        verifying your account.
      </p>

      <h2>Delete your account in Walkthru</h2>
      <p>
        On your phone or tablet, open Settings and tap <strong>Delete account</strong>.
        On the web, open Settings, choose General and find <strong>Delete account</strong>{" "}
        under Danger zone. Type the email address you use to sign in, then confirm.
      </p>

      <h2>What gets removed</h2>
      <p>
        We remove your account, profile and personal Walkthru content, including
        personal walkthroughs, plans, notes and recordings. Shared company
        content passes to another company member when there is one. If there
        are no other members, the company is removed. Copies others already
        downloaded stay with them.
      </p>
      <p>
        Database backups can retain copies for up to 7 days and file backups
        for up to 6 weeks. We keep billing records as required by law. See
        our <Link href="/privacy">Privacy Policy</Link> for details.
      </p>
    </LegalDocumentShell>
  );
}
