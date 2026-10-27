import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getCurrentUser } from "@/lib/auth";
import { TabShellWrapper } from "@/components/tab-shell/tab-shell-wrapper";
import { SurveyScrollbars } from "@/components/viewer/survey/survey-scrollbars";
import { AgentToolsBridge } from "@/components/agents/agent-tools-bridge";
import DevLogger from "@/components/dev/dev-logger";
import { AppViewport } from "@/components/app-viewport";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Walkthrough",
  description: "Capture site visits as spatial records, not scattered files.",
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
        <AppViewport>
          <SurveyScrollbars />
          {user ? <AgentToolsBridge authenticated /> : null}
          {user ? (
            <TabShellWrapper user={user}>{children}</TabShellWrapper>
          ) : (
            children
          )}
          {process.env.NODE_ENV === "development" || user?.accountPlan === "developer" ? (
            <DevLogger />
          ) : null}
        </AppViewport>
      </body>
    </html>
  );
}
