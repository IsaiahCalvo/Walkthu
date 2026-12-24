import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocumentShell } from "@/components/legal/legal-document-shell";
import { LEGAL_CONTACT_EMAIL, WALKTHRU_APP_URL } from "@/lib/legal-info";

const title = "Delete your account";
const description = "How to delete your Kal Voe account and the walks it holds.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title: `${title} — Walkthru`,
    description,
    url: `${WALKTHRU_APP_URL}/delete-account`,
  },
};

/**
 * The public page both app stores ask for: how to delete an account without
 * the app. The steps must match Settings (settings-account-section.tsx) and
 * what the suite's one deletion removes (lib/account-deletion.ts).
 */
export default function DeleteAccountPage() {
  return (
    <LegalDocumentShell title={title} currentPath="/delete-account">
      <p>
        You can delete your account yourself, in the app or on the web. It
        takes a minute. Walkthru, Survey and Plot share one Kal Voe account, so
        deleting it removes your sign-in and your work in all three.
      </p>

      <h2>In the app or on the web</h2>
      <ol className="list-decimal space-y-2 pl-6">
        <li>
          Sign in, open your picture and pick <strong>Settings</strong>.
        </li>
        <li>
          In <strong>General</strong>, go to the bottom and pick{" "}
          <strong>Delete account</strong>.
        </li>
        <li>Type your email address, then confirm.</li>
      </ol>
      <p>This can&rsquo;t be undone.</p>

      <h2>If you can&rsquo;t sign in</h2>
      <p>
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Delete%20my%20Walkthru%20account`}>
          Email us
        </a>{" "}
        from the address on the account and ask us to delete it. You don&rsquo;t
        need the app. We delete it and write back to confirm.
      </p>

      <h2>If you have a paid plan</h2>
      <p>Deleting the account ends the plan, so you are not charged again.</p>

      <h2>What gets deleted</h2>
      <ul>
        <li>Your sign-in, name and email address</li>
        <li>Your walks, plans, Nodes, annotations and notes</li>
        <li>Your photos, videos, audio recordings and transcripts</li>
        <li>Your projects, documents and drawings in Survey and Plot</li>
      </ul>
      <p>
        Work you share with a Company passes to another member. A Company with
        no other member is deleted. Copies other people downloaded stay with
        them.
      </p>

      <h2>What we keep, and for how long</h2>
      <p>
        Backups can hold copies for up to 7 days for the database and up to 6
        weeks for files, then they expire. We keep billing records only as long
        as tax and accounting law requires. Our{" "}
        <Link href="/privacy">Privacy Policy</Link> has the details.
      </p>
    </LegalDocumentShell>
  );
}
