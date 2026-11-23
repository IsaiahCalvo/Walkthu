import type { Viewport } from "next";

// The root layout turns pinch zoom off for the plan viewer. The sign-in
// pages have no plan, so a person who needs bigger text can zoom here.
export const viewport: Viewport = {
  maximumScale: 5,
  userScalable: true,
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
