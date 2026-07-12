import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import DevLogger from "@/components/dev/dev-logger";
import { isDevLoggerEnabled } from "@/components/dev/dev-logger-gate";
import { WebVitals } from "@/components/performance/web-vitals";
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
export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const devLoggerEnabled = isDevLoggerEnabled(
    process.env.WALKTHROUGH_DEV_LOGGER ??
      process.env.NEXT_PUBLIC_WALKTHROUGH_DEV_LOGGER,
  );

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
        <WebVitals />
        {children}
        {devLoggerEnabled ? <DevLogger /> : null}
      </body>
    </html>
  );
}
