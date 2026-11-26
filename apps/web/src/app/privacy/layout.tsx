import type { Viewport } from "next";

// Legal pages have no plan viewer, so allow text zoom.
export const viewport: Viewport = {
  maximumScale: 5,
  userScalable: true,
};

export default function PrivacyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
