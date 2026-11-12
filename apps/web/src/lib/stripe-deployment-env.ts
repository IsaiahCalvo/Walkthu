type EnvInput = Record<string, string | undefined>;

const REQUIRED_PRODUCTION_STRIPE_ENV = [
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_PRO_50_PRICE_ID",
  "STRIPE_PRO_75_PRICE_ID",
  "STRIPE_PRO_100_PRICE_ID",
  "STRIPE_PRO_150_PRICE_ID",
  "STRIPE_ENTERPRISE_PRICE_ID",
  "STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID",
  "STRIPE_WEBHOOK_SECRET",
] as const;

export function validateStripeDeploymentEnv(
  input: EnvInput = process.env,
): void {
  if (input.VERCEL_ENV !== "production") return;
  // Walkthrough Nightly (docs/release-channels.md) is a test copy with billing
  // left off, so it ships without the live Stripe keys.
  if (input.NEXT_PUBLIC_RELEASE_CHANNEL?.trim().toLowerCase() === "nightly") {
    return;
  }

  const missing = REQUIRED_PRODUCTION_STRIPE_ENV.filter(
    (envName) => !optionalTrim(input[envName]),
  );
  if (missing.length > 0) {
    throw new Error(
      `Missing production Stripe billing env: ${missing.join(", ")}.`,
    );
  }

  requirePrefix(
    "STRIPE_SECRET_KEY",
    input.STRIPE_SECRET_KEY,
    ["sk_live_", "rk_live_"],
    "live Stripe server key",
  );
  requirePrefix(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    input.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    ["pk_live_"],
    "live Stripe publishable key",
  );
  requirePrefix(
    "STRIPE_WEBHOOK_SECRET",
    input.STRIPE_WEBHOOK_SECRET,
    ["whsec_"],
    "Stripe webhook secret",
  );

  for (const envName of REQUIRED_PRODUCTION_STRIPE_ENV) {
    if (envName.endsWith("_PRICE_ID")) {
      requirePrefix(envName, input[envName], ["price_"], "Stripe price ID");
    }
  }
}

function requirePrefix(
  envName: string,
  value: string | undefined,
  prefixes: string[],
  description: string,
) {
  const trimmed = optionalTrim(value);
  if (!trimmed) return;
  if (prefixes.some((prefix) => trimmed.startsWith(prefix))) return;
  throw new Error(`${envName} must be a ${description}.`);
}

function optionalTrim(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
