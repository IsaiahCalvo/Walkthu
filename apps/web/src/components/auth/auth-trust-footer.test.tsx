// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthTrustFooter } from "./auth-trust-footer";
import DeleteAccountPage, { metadata as deleteMetadata } from "@/app/delete-account/page";
import PrivacyPage, { metadata as privacyMetadata } from "@/app/privacy/page";
import TermsPage, { metadata as termsMetadata } from "@/app/terms/page";
import {
  KAL_VOE_SUITE_URL,
  LEGAL_COMPANY_LOCATION,
  LEGAL_COMPANY_NAME,
  LEGAL_CONTACT_EMAIL,
  WALKTHRU_APP_URL,
} from "@/lib/legal-info";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "--font-geist-sans" }),
  Geist_Mono: () => ({ variable: "--font-geist-mono" }),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => undefined })),
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => null),
  getCurrentUserResult: vi.fn(async () => ({ user: null, transientError: false })),
  getCurrentUserProfile: vi.fn(async () => null),
}));

vi.mock("@/lib/walkthroughs", () => ({
  getWalkthroughsPage: vi.fn(async () => ({
    walkthroughs: [],
    pageInfo: { hasNextPage: false, nextCursor: null },
  })),
  getTemplates: vi.fn(async () => []),
}));

vi.mock("@/components/device-cache-reset", () => ({
  DeviceCacheReset: () => null,
}));

vi.mock("@/app/auth/actions", () => ({
  requestPasswordResetAction: vi.fn(),
  signInAction: vi.fn(),
  signInWithCompanyAction: vi.fn(),
  signInWithOAuthAction: vi.fn(),
  signUpAction: vi.fn(),
}));

describe("Walkthru landing and auth trust links (#365)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders Privacy Policy, Terms of Service, Kal Voe suite link, contact, and company info in AuthTrustFooter", () => {
    render(<AuthTrustFooter />);

    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(screen.getByRole("link", { name: "Delete account" })).toHaveAttribute(
      "href",
      "/delete-account",
    );
    expect(screen.getByRole("link", { name: "About Kal Voe" })).toHaveAttribute(
      "href",
      KAL_VOE_SUITE_URL,
    );
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      `mailto:${LEGAL_CONTACT_EMAIL}`,
    );
    expect(
      screen.getByText(
        `Walkthru is made by ${LEGAL_COMPANY_NAME}, ${LEGAL_COMPANY_LOCATION}.`,
      ),
    ).toBeInTheDocument();
  });

  it("renders the /privacy page with Kal Voe LLC wording and metadata", () => {
    render(<PrivacyPage />);

    expect(privacyMetadata.title).toBe("Privacy Policy");
    expect(privacyMetadata.openGraph?.url).toBe(`${WALKTHRU_APP_URL}/privacy`);
    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy Policy" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Bergen County/)).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: LEGAL_CONTACT_EMAIL }).length,
    ).toBeGreaterThan(0);
  });

  it("lets a signed-out visitor request deletion without the app", () => {
    render(<DeleteAccountPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Delete your Walkthru account" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cancel a paid plan first" })).toBeInTheDocument();
    expect(screen.getByText("Settings → Subscription")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Email us to request deletion" })).toHaveAttribute(
      "href",
      `mailto:${LEGAL_CONTACT_EMAIL}?subject=Delete%20my%20Walkthru%20account`,
    );
    expect(deleteMetadata.openGraph?.url).toBe(`${WALKTHRU_APP_URL}/delete-account`);
  });

  it("renders the /terms page with Kal Voe LLC wording and metadata", () => {
    render(<TermsPage />);

    expect(termsMetadata.title).toBe("Terms of Service");
    expect(termsMetadata.openGraph?.url).toBe(`${WALKTHRU_APP_URL}/terms`);
    expect(
      screen.getByRole("heading", { level: 1, name: "Terms of Service" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/laws of the State of New Jersey/),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Privacy Policy" }).length,
    ).toBeGreaterThan(0);
  });

  it("exports OpenGraph, Twitter, and company metadata from root layout", async () => {
    const { metadata } = await import("@/app/layout");

    expect(metadata.metadataBase?.toString()).toBe(`${WALKTHRU_APP_URL}/`);
    expect(metadata.publisher).toBe(LEGAL_COMPANY_NAME);
    expect(metadata.creator).toBe(LEGAL_COMPANY_NAME);
    expect(metadata.openGraph?.siteName).toBe("Walkthru");
    expect(metadata.openGraph?.url).toBe(WALKTHRU_APP_URL);
    expect(metadata.twitter).toBeDefined();
  });

  it("renders trust footer and preserves Try it with no account on signed-out Home", async () => {
    const { default: Home } = await import("@/app/page");
    const element = await Home();
    render(element);

    expect(
      screen.getByRole("link", { name: "Try it with no account" }),
    ).toHaveAttribute("href", "/try");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(
      screen.getByText(new RegExp(LEGAL_COMPANY_NAME)),
    ).toBeInTheDocument();
  });

  it("exports metadata and renders trust footer and legal links on /auth", async () => {
    const { default: AuthPage, metadata } = await import("@/app/auth/page");

    expect(metadata.title).toBe("Sign in");
    expect(metadata.openGraph?.url).toBe(`${WALKTHRU_APP_URL}/auth`);

    const element = await AuthPage({
      searchParams: Promise.resolve({}),
    });
    render(element);

    expect(
      screen.getAllByRole("link", { name: "Privacy Policy" }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByRole("link", { name: "Terms of Service" }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("link", { name: "Delete account" })).toHaveAttribute(
      "href",
      "/delete-account",
    );
    expect(screen.getByRole("link", { name: "About Kal Voe" })).toHaveAttribute(
      "href",
      KAL_VOE_SUITE_URL,
    );
  });
});
