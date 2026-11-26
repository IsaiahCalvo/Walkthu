import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getCurrentUser } from "@/lib/auth";
import { WALKTHRU_TAGLINE } from "@/lib/walkthru-words";
import { TabShellWrapper } from "@/components/tab-shell/tab-shell-wrapper";
import { AppViewport } from "@/components/app-viewport";
import DevLogger from "@/components/dev/dev-logger";
import { CrashReporter } from "@/components/crash/crash-reporter";
import { FocusRingSource } from "@/components/focus-ring-source";
import { KeepOnScreen } from "@/components/keep-on-screen";
import { TooltipHost } from "@/components/tooltip-host";
import { NightlyBrand } from "@/components/nightly/nightly-brand";
import { NightlyGate } from "@/components/nightly/nightly-gate";
import { isBlockedFromNightly, nightlyTitle, webReleaseChannel } from "@/lib/release-channel";
import { LEGAL_COMPANY_NAME, WALKTHRU_APP_URL } from "@/lib/legal-info";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const isNightly = webReleaseChannel() === "nightly";
const appTitle = isNightly ? nightlyTitle("Walkthru") : "Walkthru";

export const metadata: Metadata = {
  metadataBase: new URL(WALKTHRU_APP_URL),
  title: {
    default: appTitle,
    template: isNightly ? "%s — Walkthru (Nightly)" : "%s — Walkthru",
  },
  description: WALKTHRU_TAGLINE,
  applicationName: "Walkthru",
  authors: [{ name: LEGAL_COMPANY_NAME }],
  creator: LEGAL_COMPANY_NAME,
  publisher: LEGAL_COMPANY_NAME,
  openGraph: {
    type: "website",
    siteName: "Walkthru",
    title: appTitle,
    description: WALKTHRU_TAGLINE,
    url: WALKTHRU_APP_URL,
  },
  twitter: {
    card: "summary",
    title: appTitle,
    description: WALKTHRU_TAGLINE,
  },
};

// Block native browser zoom (touch pinch on mobile, also a hint to desktop
// browsers). The viewer has its own zoom layer; native zoom breaks layout.
// Keyboard zoom and Ctrl+wheel are blocked in tab-shell.tsx.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  // Nightly shares the live database; signed-in people off the tester list
  // get the gate instead of the app.
  const blockedFromNightly = isBlockedFromNightly(user, process.env);

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body
        suppressHydrationWarning
        className="h-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      >
        {blockedFromNightly ? (
          <NightlyGate stableUrl={process.env.WALKTHROUGH_STABLE_URL ?? null} />
        ) : user ? (
          <AppViewport>
            <TabShellWrapper user={user}>{children}</TabShellWrapper>
          </AppViewport>
        ) : (
          // Signed-out pages (sign-in, invites, share links, Try) need the
          // same notch and home-bar edges: viewportFit is "cover".
          <AppViewport>{children}</AppViewport>
        )}
        <CrashReporter />
        <FocusRingSource />
        <KeepOnScreen />
        <TooltipHost />
        {isNightly ? <NightlyBrand /> : null}
        {process.env.NODE_ENV === "development" || user?.accountPlan === "developer" ? (
          <DevLogger />
        ) : null}
      </body>
    </html>
  );
}
