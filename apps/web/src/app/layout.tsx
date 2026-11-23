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
import { AppearanceSync } from "@/components/appearance-sync";
import { appearanceBootScript } from "@/lib/appearance";
import { isBlockedFromNightly, nightlyTitle, webReleaseChannel } from "@/lib/release-channel";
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
// Sets the light or dark mode before the first paint. Empty in the stable build.
const appearanceScript = appearanceBootScript();

export const metadata: Metadata = {
  title: isNightly ? nightlyTitle("Walkthru") : "Walkthru",
  description: WALKTHRU_TAGLINE,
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
      {appearanceScript ? (
        <head>
          <script dangerouslySetInnerHTML={{ __html: appearanceScript }} />
        </head>
      ) : null}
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
        {appearanceScript ? <AppearanceSync /> : null}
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
