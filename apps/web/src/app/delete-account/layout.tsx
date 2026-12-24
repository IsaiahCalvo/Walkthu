import type { Viewport } from "next";

// Legal pages have no plan viewer, so allow text zoom.
export const viewport: Viewport = {
  maximumScale: 5,
  userScalable: true,
};

export default function DeleteAccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
