import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocumentShell } from "@/components/legal/legal-document-shell";
import {
  LEGAL_COMPANY_LOCATION,
  LEGAL_COMPANY_NAME,
  LEGAL_CONTACT_EMAIL,
  PRIVACY_LAST_UPDATED,
  WALKTHRU_APP_URL,
} from "@/lib/legal-info";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${LEGAL_COMPANY_NAME} collects, uses, and protects your data in Walkthru.`,
  openGraph: {
    title: "Privacy Policy — Walkthru",
    description: `How ${LEGAL_COMPANY_NAME} collects, uses, and protects your data in Walkthru.`,
    url: `${WALKTHRU_APP_URL}/privacy`,
  },
};

export default function PrivacyPage() {
  return (
    <LegalDocumentShell
      title="Privacy Policy"
      currentPath="/privacy"
      lastUpdated={PRIVACY_LAST_UPDATED}
    >
      <h2>Who we are</h2>
      <p>
        Walkthru is run by {LEGAL_COMPANY_NAME}, a New Jersey limited liability
        company in Bergen County, {LEGAL_COMPANY_LOCATION} (&ldquo;we&rdquo;,
        &ldquo;us&rdquo;). This policy covers the Walkthru website and mobile
        apps. Contact details are at the end.
      </p>

      <h2>What we collect</h2>
      <p>
        When you create an account we collect your name, your email address, and
        your Kal Voe account settings. If you sign in with Google, Microsoft, or
        your company&rsquo;s single sign-on, we also get the name, email, and
        company details that service shares with us. If you join a shared link
        as a guest, we store the guest session and name you enter.
      </p>
      <p>
        When you use Walkthru we store the floor plans and PDFs you upload; the
        nodes, annotations, notes, photos, videos, audio recordings, and
        transcripts you add (photos can include where and when they were taken
        if your camera saves that); who you invite and their role; the templates
        and settings you choose; and the technical logs needed to run and secure
        the service, such as sign-in records and crash reports (crash reports
        have names, emails, and file names removed). If someone invites you to a
        company or walkthrough, we get your email address from them.
      </p>
      <p>
        We use only the cookies and browser storage needed to keep you signed
        in, cache your work offline, and remember your settings. On phones,
        Walkthru asks for the microphone only when you record audio, for the
        camera only when you capture photos or video, and reaches your files or
        share sheet only when you import or export.
      </p>

      <h2>Who can see your walkthroughs</h2>
      <p>
        A walkthrough&rsquo;s plans, nodes, marks, recordings, and notes are
        visible to the people who have access to that walkthrough, in the role
        they were given (owner, editor, or viewer). An owner can invite others
        or create a share link. Company members can see each other&rsquo;s names
        and email addresses. We look at your content only to keep the service
        running and secure, when you ask us for help, or when the law requires
        it.
      </p>

      <h2>Service providers we use</h2>
      <p>
        We do not sell your data or use it for advertising. We share it only
        with the companies that run parts of Walkthru for us, and only as much
        as each one needs:
      </p>
      <ul>
        <li>
          Supabase: database, sign-in, file storage, and server infrastructure
          (encrypted in transit and at rest).
        </li>
        <li>
          Cloudflare: website and app hosting, read copies of floor plans and
          files (R2), and the Turnstile check on sign-in where it is turned on.
        </li>
        <li>Vercel: hosting for some test and preview copies of the app.</li>
        <li>Stripe: subscription billing and payments.</li>
        <li>Brevo: invite and account notification emails.</li>
        <li>
          OpenAI, Google Gemini, Deepgram, and AssemblyAI: optional cloud audio
          transcription and meeting-note summaries when you use those features.
        </li>
        <li>
          Microsoft: only if you sign in with Microsoft or connect OneDrive or
          SharePoint files.
        </li>
        <li>Google: only if you sign in with Google.</li>
      </ul>
      <p>These providers process data mainly in the United States.</p>

      <h2>Audio transcription and AI summaries</h2>
      <p>
        Walkthru can transcribe your site walkthrough recordings and summarize
        notes. When cloud transcription or cloud note summaries run, we send the
        recording or transcript text needed to complete the request to our
        configured transcription or AI provider. Under their API terms, these
        providers process this data to fulfill your request and do not train
        their models on it. Transcripts and summaries can contain mistakes;
        check them against your drawings and recordings before relying on them.
      </p>

      <h2>Payments</h2>
      <p>
        Paid plans are processed by Stripe. Your card details go directly to
        Stripe and never touch our servers. We store your plan, its status, your
        billing period dates, and Stripe&rsquo;s customer and subscription
        references.
      </p>

      <h2>Connected Microsoft files</h2>
      <p>
        If you connect Microsoft OneDrive or SharePoint, we read and write only
        the files you choose so your plans and node lists stay in step. You can
        disconnect in Settings or remove Walkthru&rsquo;s access in your
        Microsoft account at any time.
      </p>

      <h2>Export and deletion</h2>
      <p>
        You can export your walkthroughs or delete your account yourself in
        Settings. When you delete your account and confirm, we remove your
        profile and the walkthroughs you own from live storage right away.
        Copies can stay in backups for up to 7 days for the database and up to 6
        weeks for stored files before expiring; we use backups only to recover
        from a failure. We keep billing records as long as tax and accounting
        law requires.
      </p>

      <h2>Your rights</h2>
      <p>
        Depending on where you live, you may have the right to see, copy,
        correct, or delete your personal data, to object to or limit some uses,
        and to withdraw any permission you gave. Most of this you can do in
        Settings; for the rest, email us and we will answer within 30 days. We
        will not treat you differently for using these rights.
      </p>
      <p>
        If you are in the EU or UK: we use your data to provide the service you
        signed up for, to meet legal duties such as tax records, and for our
        legitimate interest in keeping Walkthru secure and reliable. When your
        data leaves the EU or UK, we rely on the safeguards our providers offer,
        such as the European Commission&rsquo;s Standard Contractual Clauses.
        You can also complain to your local data protection authority.
      </p>

      <h2>What we don&rsquo;t do</h2>
      <p>
        We do not sell your personal information or share it for advertising,
        and we use no third-party advertising or cross-site tracking. Because we
        do not track you across other sites, we treat everyone the same whether
        or not their browser sends a &ldquo;Do Not Track&rdquo; or Global
        Privacy Control signal.
      </p>

      <h2>Children</h2>
      <p>
        Walkthru is for work use and is not meant for anyone under 18. We do not
        knowingly collect data from children; if you think a child has given us
        data, contact us and we will delete it.
      </p>

      <h2>Contact</h2>
      <p>
        {LEGAL_COMPANY_NAME}, {LEGAL_COMPANY_LOCATION}. Questions or requests:{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. We
        will send our postal address on request. See also our{" "}
        <Link href="/terms">Terms of Service</Link>.
      </p>

      <p className="text-[14px] text-[var(--ink-muted)]">
        We may update this policy as the product changes. For a material change
        we will tell you by email or in the app before it takes effect, and show
        the new date at the top.
      </p>
    </LegalDocumentShell>
  );
}
