import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { PATHNAME_HEADER } from "@/lib/pathname-header";
import {
  isNightlyPublicPath,
  nightlyTitle,
  webReleaseChannel,
} from "@/lib/release-channel";
import { TabShellWrapper } from "@/components/tab-shell/tab-shell-wrapper";
import DevLogger from "@/components/dev/dev-logger";
import { NightlyBrand } from "@/components/nightly/nightly-brand";
import { NightlyGate } from "@/components/nightly/nightly-gate";
import { canUseNightly } from "@walkthrough/shared";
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

export const metadata: Metadata = {
  title: isNightly ? nightlyTitle("Walkthrough") : "Walkthrough",
  description: "Capture site visits as spatial records, not scattered files.",
};

// Block native browser zoom (touch pinch on mobile, also a hint to desktop
// browsers). The viewer has its own zoom layer; native zoom breaks layout.
// Keyboard zoom and Ctrl+wheel are blocked in tab-shell.tsx.
export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  const pathname = (await headers()).get(PATHNAME_HEADER) ?? "";
  // Nightly shares the live database; signed-in people off the tester list
  // get the gate instead of the app. Signed-out pages (sign-in) and public
  // share/invite URLs still render.
  const blockedFromNightly =
    isNightly && user !== null && !canUseNightly(user, process.env);
  const onPublicPath = isNightlyPublicPath(pathname);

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
        {blockedFromNightly && !onPublicPath ? (
          <NightlyGate stableUrl={process.env.WALKTHROUGH_STABLE_URL ?? null} />
        ) : user && !blockedFromNightly ? (
          <TabShellWrapper user={user}>{children}</TabShellWrapper>
        ) : (
          children
        )}
        {isNightly ? <NightlyBrand /> : null}
        {process.env.NODE_ENV === "development" || user?.accountPlan === "developer" ? (
          <DevLogger />
        ) : null}
      </body>
    </html>
  );
}
