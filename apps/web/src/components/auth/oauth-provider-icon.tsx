import { BrandLogo } from "@/components/ui/brand-logo";
import type { OAuthProvider } from "@/lib/auth-redirect";
import { logoGoogle, logoMicrosoft } from "@/vendor/survey-look/brandLogos";

// The same Google and Microsoft logos Survey's sign-in shows, so the shared
// account looks like one account in both apps.
export function OAuthProviderIcon({ provider }: { provider: OAuthProvider }) {
  if (provider === "google") return <BrandLogo logo={logoGoogle} size={18} />;
  if (provider === "azure") return <BrandLogo logo={logoMicrosoft} size={18} />;
  return null;
}
