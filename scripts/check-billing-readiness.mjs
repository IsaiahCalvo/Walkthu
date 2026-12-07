#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PREVIEW_BRANCH =
  process.env.WALKTHROUGH_PREVIEW_BRANCH ?? "codex/parallel-readiness-audit";

const STRIPE_PROFILES = [
  {
    profile: "default",
    displayName: "Survey",
    accountId: "acct_1SRsBCJrLcKBpjdD",
  },
  {
    profile: "walkthrough",
    displayName: "Walkthrough",
    accountId: "acct_1TT2jWAQE1eRUhu2",
    requireLiveKey: true,
  },
  {
    profile: "walkthrough-sandbox",
    displayName: "Walkthrough sandbox",
    accountId: "acct_1TT2jgPAwGbYA9d5",
  },
];

const SANDBOX_PRICE_CONTRACT = [
  {
    envName: "STRIPE_PRO_50_PRICE_ID",
    id: "price_1Tdu8BPAwGbYA9d5nY6yFHmV",
    productName: "Walkthrough Pro 50",
    billingPlanId: "pro_50",
    unitAmount: 999,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_PRO_75_PRICE_ID",
    id: "price_1TT5vAPAwGbYA9d5xGY95jOe",
    productName: "Walkthrough Pro 75",
    billingPlanId: "pro_75",
    unitAmount: 1499,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_PRO_100_PRICE_ID",
    id: "price_1TT5vAPAwGbYA9d5g2ZUsAMI",
    productName: "Walkthrough Pro 100",
    billingPlanId: "pro_100",
    unitAmount: 1999,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_PRO_150_PRICE_ID",
    id: "price_1TT5vBPAwGbYA9d5AY8ywOvM",
    productName: "Walkthrough Pro 150",
    billingPlanId: "pro_150",
    unitAmount: 2499,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_ENTERPRISE_PRICE_ID",
    id: "price_1TT4qLPAwGbYA9d5YiJfHs7J",
    productName: "Walkthrough Enterprise",
    billingPlanId: "enterprise",
    unitAmount: 2000,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID",
    id: "price_1TTAWLPAwGbYA9d556SweFAq",
    productName: "Walkthrough Enterprise Claude Usage",
    billingScope: "enterprise_dynamic_ai_usage",
    unitAmount: 1,
    usageType: "metered",
  },
];

const LIVE_PRICE_CONTRACT = [
  {
    envName: "STRIPE_PRO_50_PRICE_ID",
    id: "price_1TduqZAQE1eRUhu2NxFtrExu",
    productName: "Walkthrough Pro 50",
    billingPlanId: "pro_50",
    unitAmount: 999,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_PRO_75_PRICE_ID",
    id: "price_1TduqXAQE1eRUhu286SLG5w4",
    productName: "Walkthrough Pro 75",
    billingPlanId: "pro_75",
    unitAmount: 1499,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_PRO_100_PRICE_ID",
    id: "price_1TduqXAQE1eRUhu2r7J7D8T9",
    productName: "Walkthrough Pro 100",
    billingPlanId: "pro_100",
    unitAmount: 1999,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_PRO_150_PRICE_ID",
    id: "price_1TduqXAQE1eRUhu2b8oaudZM",
    productName: "Walkthrough Pro 150",
    billingPlanId: "pro_150",
    unitAmount: 2499,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_ENTERPRISE_PRICE_ID",
    id: "price_1TduqWAQE1eRUhu2qIsx42a1",
    productName: "Walkthrough Enterprise",
    billingPlanId: "enterprise",
    unitAmount: 2000,
    usageType: "licensed",
  },
  {
    envName: "STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID",
    id: "price_1TduqXAQE1eRUhu2TyECSz6M",
    productName: "Walkthrough Enterprise Claude Usage",
    billingScope: "enterprise_dynamic_ai_usage",
    unitAmount: 1,
    usageType: "metered",
  },
];

const LIVE_WEBHOOK_URL = "https://walkthru.kalvoe.com/api/stripe/webhook";
const LIVE_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
];

const LIVE_PUBLISHABLE_KEY_PREFIX = "pk_live_51TT2jWAQE1eRUhu2";
const LIVE_ENTERPRISE_AI_USAGE_EVENT_NAME =
  "walkthrough_enterprise_ai_usage_cents";

const VERCEL_STRIPE_ENV = [
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_PRO_PRICE_ID",
  ...SANDBOX_PRICE_CONTRACT.map((price) => price.envName),
  "STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME",
];

const PRODUCTION_STRIPE_ENV = [
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_PRO_PRICE_ID",
  ...SANDBOX_PRICE_CONTRACT.map((price) => price.envName),
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME",
];

const failures = [];
const warnings = [];

function run(command, args) {
  try {
    return execFileSync(command, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    const stderr = error.stderr ? String(error.stderr).trim() : "";
    const detail = stderr || error.message;
    throw new Error(`${command} ${args.join(" ")} failed: ${detail}`);
  }
}

function readJson(command, args) {
  return JSON.parse(run(command, args));
}

function pass(message) {
  console.log(`ok - ${message}`);
}

function warn(message) {
  warnings.push(message);
  console.warn(`warn - ${message}`);
}

function fail(message) {
  failures.push(message);
  console.error(`fail - ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) fail(`${message}: expected ${expected}, got ${actual}`);
}

function assertStartsWith(actual, expectedPrefix, message) {
  if (!actual?.startsWith(expectedPrefix)) {
    fail(`${message}: expected ${expectedPrefix}...`);
  }
}

function parseEnvFile(contents) {
  const values = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith("#")) continue;
    const separatorIndex = rawLine.indexOf("=");
    if (separatorIndex === -1) continue;

    const key = rawLine.slice(0, separatorIndex).trim();
    let value = rawLine.slice(separatorIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function readVercelProductionEnvValues() {
  const directory = mkdtempSync(join(tmpdir(), "walkthrough-vercel-prod-env-"));
  const filename = join(directory, ".env.production.local");
  try {
    run("vercel", ["env", "pull", filename, "--environment=production", "--yes"]);
    return parseEnvFile(readFileSync(filename, "utf8"));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function checkStripeProfiles() {
  for (const expected of STRIPE_PROFILES) {
    const whoami = readJson("stripe", [
      "--project-name",
      expected.profile,
      "whoami",
      "--format",
      "json",
    ]);

    assertEqual(whoami.authenticated, true, `${expected.profile} authenticated`);
    assertEqual(whoami.account_id, expected.accountId, `${expected.profile} account id`);
    assertEqual(
      whoami.display_name,
      expected.displayName,
      `${expected.profile} display name`,
    );

    if (!whoami.test_mode_key?.available) {
      fail(`${expected.profile} test key is unavailable`);
    }

    if (expected.requireLiveKey && !whoami.live_mode_key?.available) {
      fail(`${expected.profile} live key is unavailable; live Stripe checks are blocked`);
    }

    pass(`${expected.profile} points at ${expected.displayName}`);
  }

  const orgProfiles = run("stripe-org", ["profiles"]);
  for (const expected of STRIPE_PROFILES) {
    if (!orgProfiles.includes(expected.profile)) {
      fail(`stripe-org profiles is missing ${expected.profile}`);
    }
  }
  pass("stripe-org profiles lists configured Stripe accounts");
}

function readStripeList(profile, resource, { live = false, expand = [] } = {}) {
  const payload = readJson("stripe", [
    "--project-name",
    profile,
    resource,
    "list",
    ...(live ? ["--live"] : []),
    "--limit",
    "100",
    ...expand.flatMap((value) => ["--expand", value]),
  ]);
  if (payload.error) {
    fail(
      `${profile} ${live ? "live " : ""}${resource} list failed: ${payload.error.message}`,
    );
    return [];
  }
  return payload.data ?? [];
}

function checkPriceContract({ profile, label, contract, live = false }) {
  const prices = readJson("stripe", [
    "--project-name",
    profile,
    "prices",
    "list",
    ...(live ? ["--live"] : []),
    "--limit",
    "100",
    "--expand",
    "data.product",
  ]);
  if (prices.error) {
    fail(`${label} prices list failed: ${prices.error.message}`);
    return;
  }

  for (const expected of contract) {
    const price = prices.data.find((candidate) => candidate.id === expected.id);
    if (!price) {
      fail(`${label} ${expected.envName} price ${expected.id} is missing`);
      continue;
    }

    assertEqual(price.active, true, `${label} ${expected.envName} active`);
    assertEqual(price.currency, "usd", `${label} ${expected.envName} currency`);
    assertEqual(price.unit_amount, expected.unitAmount, `${label} ${expected.envName} amount`);
    assertEqual(
      price.recurring?.interval,
      "month",
      `${label} ${expected.envName} billing interval`,
    );
    assertEqual(
      price.recurring?.usage_type,
      expected.usageType,
      `${label} ${expected.envName} usage type`,
    );
    assertEqual(
      price.product?.name,
      expected.productName,
      `${label} ${expected.envName} product name`,
    );

    if (expected.billingPlanId) {
      assertEqual(
        price.metadata?.billing_plan_id,
        expected.billingPlanId,
        `${label} ${expected.envName} billing plan metadata`,
      );
    }

    if (expected.billingScope) {
      assertEqual(
        price.metadata?.billing_scope,
        expected.billingScope,
        `${label} ${expected.envName} billing scope metadata`,
      );
    }

    if (expected.usageType === "metered" && !price.recurring?.meter) {
      fail(`${label} ${expected.envName} is metered but has no Stripe meter`);
    }

    if (
      expected.usageType === "metered" &&
      price.metadata?.meter_id &&
      price.recurring?.meter &&
      price.metadata.meter_id !== price.recurring.meter
    ) {
      warn(
        `${label} ${expected.envName} metadata meter_id does not match the live recurring meter`,
      );
    }

    if (live && price.product?.default_price !== price.id) {
      warn(`${label} ${expected.envName} product default price is not set to this price`);
    }

    pass(`${label} ${expected.envName} matches Stripe contract`);
  }
}

function checkSandboxPrices() {
  checkPriceContract({
    profile: "walkthrough-sandbox",
    label: "Walkthrough sandbox",
    contract: SANDBOX_PRICE_CONTRACT,
  });
}

function checkLivePrices() {
  checkPriceContract({
    profile: "walkthrough",
    label: "Walkthrough live",
    contract: LIVE_PRICE_CONTRACT,
    live: true,
  });

  const products = readStripeList("walkthrough", "products", { live: true });
  const legacyProduct = products.find((product) => product.name === "Walkthrough Pro");
  if (legacyProduct?.active) {
    warn("Walkthrough live still has the copied legacy Walkthrough Pro product active");
  }
}

function checkLiveWebhook() {
  const endpoints = readStripeList("walkthrough", "webhook_endpoints", { live: true });
  const endpoint = endpoints.find(
    (candidate) => candidate.url === LIVE_WEBHOOK_URL && candidate.status === "enabled",
  );
  if (!endpoint) {
    fail(`Walkthrough live is missing enabled Stripe webhook endpoint ${LIVE_WEBHOOK_URL}`);
    return;
  }

  for (const eventName of LIVE_WEBHOOK_EVENTS) {
    if (!endpoint.enabled_events?.includes(eventName)) {
      fail(`Walkthrough live webhook is missing event ${eventName}`);
    }
  }

  pass("Walkthrough live webhook endpoint is configured");
}

function findEnv(envs, key, target, gitBranch = null) {
  return envs.find((entry) => {
    const targetMatches = Array.isArray(entry.target) && entry.target.includes(target);
    const branchMatches = gitBranch ? entry.gitBranch === gitBranch : !entry.gitBranch;
    return entry.key === key && targetMatches && branchMatches;
  });
}

function hasEnv(envs, key, target, gitBranch = null) {
  return Boolean(findEnv(envs, key, target, gitBranch));
}

function productionEnvIsProtected(envs, key) {
  const entry = findEnv(envs, key, "production");
  return entry?.type === "sensitive";
}

function requireProtectedProductionEnv(envs, key) {
  if (!productionEnvIsProtected(envs, key)) {
    fail(`Vercel Production ${key} should be protected as a sensitive value`);
    return;
  }
  pass(`Vercel Production ${key} is protected as write-only sensitive env`);
}

function checkVercelProductionEnvValues(envs) {
  const productionValues = readVercelProductionEnvValues();
  const expectedLivePrices = Object.fromEntries(
    LIVE_PRICE_CONTRACT.map((price) => [price.envName, price.id]),
  );
  expectedLivePrices.STRIPE_PRO_PRICE_ID = expectedLivePrices.STRIPE_PRO_50_PRICE_ID;

  assertStartsWith(
    productionValues.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    LIVE_PUBLISHABLE_KEY_PREFIX,
    "Vercel Production NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is Walkthrough live",
  );
  pass("Vercel Production publishable key is readable and live Walkthrough-scoped");

  assertEqual(
    productionValues.STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME,
    LIVE_ENTERPRISE_AI_USAGE_EVENT_NAME,
    "Vercel Production enterprise AI usage event name",
  );
  pass("Vercel Production enterprise AI usage event name matches Stripe meter metadata");

  for (const [key, expectedValue] of Object.entries(expectedLivePrices)) {
    const actualValue = productionValues[key];
    if (actualValue) {
      assertEqual(actualValue, expectedValue, `Vercel Production ${key}`);
    } else {
      requireProtectedProductionEnv(envs, key);
    }
  }

  requireProtectedProductionEnv(envs, "STRIPE_SECRET_KEY");
  requireProtectedProductionEnv(envs, "STRIPE_WEBHOOK_SECRET");
}

function checkVercelEnv() {
  const envs = readJson("vercel", ["env", "ls", "--format", "json"]).envs ?? [];

  for (const key of VERCEL_STRIPE_ENV) {
    if (!hasEnv(envs, key, "development")) {
      fail(`Vercel Development is missing ${key}`);
    }
    if (!hasEnv(envs, key, "preview", PREVIEW_BRANCH)) {
      fail(`Vercel Preview ${PREVIEW_BRANCH} is missing ${key}`);
    }
  }

  pass(`Vercel Development and Preview ${PREVIEW_BRANCH} have sandbox Stripe envs`);

  for (const key of PRODUCTION_STRIPE_ENV) {
    if (!hasEnv(envs, key, "production")) {
      fail(`Vercel Production is missing ${key}`);
    }
  }

  checkVercelProductionEnvValues(envs);
}

try {
  checkStripeProfiles();
  checkSandboxPrices();
  checkLivePrices();
  checkLiveWebhook();
  checkVercelEnv();
} catch (error) {
  fail(error.message);
}

if (warnings.length > 0) {
  console.warn(`\n${warnings.length} warning(s).`);
}

if (failures.length > 0) {
  console.error(`\n${failures.length} billing readiness failure(s).`);
  process.exit(1);
}

console.log("\nBilling readiness check passed.");
