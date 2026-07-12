import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

loadEnv(".env.local");
loadEnv("apps/web/.env.local");

const DEFAULT_BASE_URL = "http://127.0.0.1:3000";
const DEFAULT_WARMUPS = 3;
const DEFAULT_SAMPLES = 20;
const DEFAULT_TTFB_P95_MS = 50;
const DEFAULT_FULL_RESPONSE_P95_MS = 50;
const DEFAULT_TIMEOUT_MS = 10_000;

const publicRoutes = [
  { expectedStatus: 200, label: "anonymous home", path: "/" },
  { expectedStatus: 200, label: "sign in", path: "/auth" },
  { expectedStatus: 200, label: "create account", path: "/auth?view=create" },
  {
    expectedStatus: 200,
    label: "invite landing (synthetic fixture)",
    path: "/invites/benchmark-token",
  },
];

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] ||= value;
  }
}

function readFlag(name) {
  const value = process.env[name];
  if (value === undefined || value === "" || value === "0") return false;
  if (value === "1") return true;
  throw new Error(`${name} must be 0 or 1.`);
}

function readNumber(name, fallback, { minimum, integer = false }) {
  const rawValue = process.env[name];
  if (rawValue === undefined || rawValue === "") return fallback;

  const value = Number(rawValue);
  if (!Number.isFinite(value) || value < minimum || (integer && !Number.isInteger(value))) {
    throw new Error(`${name} must be ${integer ? "an integer" : "a number"} >= ${minimum}.`);
  }
  return value;
}

function loadConfiguration() {
  const baseUrl = new URL(process.env.PAGE_BENCHMARK_BASE_URL ?? DEFAULT_BASE_URL);
  if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") {
    throw new Error("PAGE_BENCHMARK_BASE_URL must use http: or https:.");
  }

  return {
    autoAuth: readFlag("PAGE_BENCHMARK_AUTO_AUTH"),
    baseUrl,
    warmups: readNumber("PAGE_BENCHMARK_WARMUPS", DEFAULT_WARMUPS, {
      minimum: 0,
      integer: true,
    }),
    samples: readNumber("PAGE_BENCHMARK_SAMPLES", DEFAULT_SAMPLES, {
      minimum: 1,
      integer: true,
    }),
    ttfbP95LimitMs: readNumber(
      "PAGE_BENCHMARK_TTFB_P95_MS",
      DEFAULT_TTFB_P95_MS,
      { minimum: 0 },
    ),
    fullResponseP95LimitMs: readNumber(
      "PAGE_BENCHMARK_FULL_RESPONSE_P95_MS",
      DEFAULT_FULL_RESPONSE_P95_MS,
      { minimum: 0 },
    ),
    timeoutMs: readNumber(
      "PAGE_BENCHMARK_TIMEOUT_MS",
      DEFAULT_TIMEOUT_MS,
      { minimum: 1, integer: true },
    ),
  };
}

function buildRoutePlan(authCookie) {
  const walkthroughId = process.env.PAGE_BENCHMARK_WALKTHROUGH_ID;
  const shareToken = process.env.PAGE_BENCHMARK_SHARE_TOKEN;
  const routes = [...publicRoutes];
  const skips = [];

  if (authCookie) {
    routes.push({
      expectedStatus: 200,
      headers: { cookie: authCookie },
      label: "authenticated home",
      path: "/",
    });
  } else {
    skips.push(
      "authenticated home — requires PAGE_BENCHMARK_AUTH_COOKIE.",
    );
  }

  if (authCookie && walkthroughId) {
    routes.push({
      expectedStatus: 200,
      headers: { cookie: authCookie },
      label: "authenticated walkthrough",
      path: `/walkthroughs/${encodeURIComponent(walkthroughId)}`,
    });
  } else {
    skips.push(
      "authenticated walkthrough — requires PAGE_BENCHMARK_AUTH_COOKIE and PAGE_BENCHMARK_WALKTHROUGH_ID.",
    );
  }

  if (shareToken) {
    routes.push({
      expectedStatus: 200,
      label: "valid public share",
      path: `/shared/${encodeURIComponent(shareToken)}`,
    });
  } else {
    skips.push(
      "valid public share — requires PAGE_BENCHMARK_SHARE_TOKEN.",
    );
  }

  return { routes, skips };
}

function firstDeveloperEmail() {
  return (process.env.WALKTHROUGH_DEVELOPER_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean)[0];
}

function automaticAuthConfiguration() {
  const configuration = {
    email: firstDeveloperEmail(),
    publishableKey:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    serviceRole: process.env.SUPABASE_SERVICE_ROLE_KEY,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  };
  const missing = Object.entries(configuration)
    .filter(([, value]) => !value?.trim())
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(
      `Automatic authentication is missing configuration: ${missing.join(", ")}.`,
    );
  }
  return configuration;
}

function automaticAuthFailure(stage, error) {
  const code = safeErrorCode(error);
  return new Error(`Automatic authentication failed during ${stage}${code}.`);
}

async function createAutomaticAuthCookie() {
  const { email, publishableKey, serviceRole, supabaseUrl } =
    automaticAuthConfiguration();

  let link;
  try {
    const admin = createClient(supabaseUrl, serviceRole, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const result = await admin.auth.admin.generateLink({
      email,
      type: "magiclink",
    });
    if (result.error) throw result.error;
    link = result.data;
  } catch (error) {
    throw automaticAuthFailure("magic-link generation", error);
  }

  const hashedToken = link?.properties?.hashed_token;
  if (!hashedToken) {
    throw automaticAuthFailure("magic-link generation");
  }

  let session;
  try {
    const authClient = createClient(supabaseUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const result = await authClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });
    if (result.error) throw result.error;
    session = result.data.session;
  } catch (error) {
    throw automaticAuthFailure("magic-link verification", error);
  }

  if (!session?.access_token || !session.refresh_token) {
    throw automaticAuthFailure("magic-link verification");
  }

  try {
    const cookies = [];
    const browserClient = createBrowserClient(supabaseUrl, publishableKey, {
      cookies: {
        getAll() {
          return cookies;
        },
        setAll(items) {
          for (const item of items) {
            const index = cookies.findIndex(
              (cookie) => cookie.name === item.name,
            );
            if (index >= 0) cookies.splice(index, 1);
            if (item.options?.maxAge !== 0) {
              cookies.push({ name: item.name, value: item.value });
            }
          }
        },
      },
    });
    const { error } = await browserClient.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    if (error) throw error;
    if (cookies.length === 0) throw new Error("No session cookies were set.");
    return cookies
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join("; ");
  } catch (error) {
    throw automaticAuthFailure("session-cookie serialization", error);
  }
}

function elapsedMilliseconds(startedAt) {
  return Number(process.hrtime.bigint() - startedAt) / 1_000_000;
}

function requestPage({ agent, baseUrl, headers, path, timeoutMs }) {
  const url = new URL(path, baseUrl);
  const transport = url.protocol === "https:" ? https : http;

  return new Promise((resolve, reject) => {
    const startedAt = process.hrtime.bigint();
    const request = transport.request(
      url,
      {
        agent,
        headers: {
          accept: "text/html,application/xhtml+xml",
          "accept-encoding": "gzip, br",
          "user-agent": "walkthrough-page-response-benchmark/1",
          ...headers,
        },
        method: "GET",
      },
      (response) => {
        const ttfbMs = elapsedMilliseconds(startedAt);
        response.on("error", reject);
        response.on("data", () => {});
        response.on("end", () => {
          resolve({
            bodyMs: elapsedMilliseconds(startedAt),
            statusCode: response.statusCode ?? 0,
            ttfbMs,
          });
        });
      },
    );

    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error(`Request timed out after ${timeoutMs}ms.`));
    });
    request.on("error", reject);
    request.end();
  });
}

function percentile(sortedValues, percentileValue) {
  const index = Math.max(
    0,
    Math.ceil((percentileValue / 100) * sortedValues.length) - 1,
  );
  return sortedValues[index];
}

function summarize(values) {
  const sortedValues = [...values].sort((left, right) => left - right);
  return {
    p50: percentile(sortedValues, 50),
    p95: percentile(sortedValues, 95),
    max: sortedValues.at(-1),
  };
}

async function benchmarkRoute(route, configuration, agent) {
  for (let index = 0; index < configuration.warmups; index += 1) {
    const warmup = await requestPage({
      agent,
      baseUrl: configuration.baseUrl,
      headers: route.headers,
      path: route.path,
      timeoutMs: configuration.timeoutMs,
    });
    if (warmup.statusCode !== route.expectedStatus) {
      return { statusCode: warmup.statusCode, type: "unexpected-status" };
    }
  }

  const ttfbSamples = [];
  const bodySamples = [];
  for (let index = 0; index < configuration.samples; index += 1) {
    const sample = await requestPage({
      agent,
      baseUrl: configuration.baseUrl,
      headers: route.headers,
      path: route.path,
      timeoutMs: configuration.timeoutMs,
    });
    if (sample.statusCode !== route.expectedStatus) {
      return { statusCode: sample.statusCode, type: "unexpected-status" };
    }
    ttfbSamples.push(sample.ttfbMs);
    bodySamples.push(sample.bodyMs);
  }

  return {
    body: summarize(bodySamples),
    ttfb: summarize(ttfbSamples),
    type: "measurements",
  };
}

function formatMilliseconds(value) {
  return `${value.toFixed(2)}ms`;
}

function printRouteResult(
  route,
  result,
  ttfbP95LimitMs,
  fullResponseP95LimitMs,
) {
  if (result.type === "unexpected-status") {
    console.log(
      `FAIL  ${route.label} — expected HTTP ${route.expectedStatus}, received ${result.statusCode}.`,
    );
    return false;
  }

  const ttfbPassed = result.ttfb.p95 <= ttfbP95LimitMs;
  const fullResponsePassed = result.body.p95 <= fullResponseP95LimitMs;
  const passed = ttfbPassed && fullResponsePassed;
  if (passed) {
    console.log(`PASS  ${route.label}`);
  } else if (!ttfbPassed) {
    console.log(
      `FAIL  ${route.label} — p95 TTFB ${formatMilliseconds(result.ttfb.p95)} exceeds limit ${formatMilliseconds(ttfbP95LimitMs)}.`,
    );
  } else {
    console.log(
      `FAIL  ${route.label} — p95 full response ${formatMilliseconds(result.body.p95)} exceeds limit ${formatMilliseconds(fullResponseP95LimitMs)}.`,
    );
  }
  console.log(
    `      TTFB p50=${formatMilliseconds(result.ttfb.p50)} p95=${formatMilliseconds(result.ttfb.p95)} max=${formatMilliseconds(result.ttfb.max)}`,
  );
  console.log(
    `      full body p50=${formatMilliseconds(result.body.p50)} p95=${formatMilliseconds(result.body.p95)} max=${formatMilliseconds(result.body.max)}`,
  );
  return passed;
}

function safeErrorCode(error) {
  const code = error && typeof error === "object" ? error.code : undefined;
  return typeof code === "string" && /^[A-Z0-9_]+$/.test(code)
    ? ` (${code})`
    : "";
}

async function main() {
  const configuration = loadConfiguration();
  const explicitAuthCookie = process.env.PAGE_BENCHMARK_AUTH_COOKIE;
  const authCookie =
    explicitAuthCookie ??
    (configuration.autoAuth ? await createAutomaticAuthCookie() : undefined);
  const routePlan = buildRoutePlan(authCookie);
  const Agent = configuration.baseUrl.protocol === "https:" ? https.Agent : http.Agent;
  const agent = new Agent({ keepAlive: true, maxFreeSockets: 1, maxSockets: 1 });
  let failures = 0;

  console.log("Production page response benchmark");
  console.log(
    `Conditions: ${configuration.warmups} warmups, ${configuration.samples} samples, sequential keep-alive requests, p95 TTFB/full-response limits ${formatMilliseconds(configuration.ttfbP95LimitMs)}/${formatMilliseconds(configuration.fullResponseP95LimitMs)}`,
  );

  try {
    for (const route of routePlan.routes) {
      try {
        const result = await benchmarkRoute(route, configuration, agent);
        if (
          !printRouteResult(
            route,
            result,
            configuration.ttfbP95LimitMs,
            configuration.fullResponseP95LimitMs,
          )
        ) {
          failures += 1;
        }
      } catch (error) {
        console.log(
          `FAIL  ${route.label} — request failed${safeErrorCode(error)}.`,
        );
        failures += 1;
      }
    }
  } finally {
    agent.destroy();
  }

  for (const skip of routePlan.skips) {
    console.log(`SKIP  ${skip}`);
  }
  console.log(
    "SKIP  /dev/** — non-production diagnostic and prototype pages are excluded.",
  );

  if (failures > 0) {
    console.log(`Result: FAIL (${failures} route${failures === 1 ? "" : "s"}).`);
    process.exitCode = 1;
  } else {
    console.log(`Result: PASS (${routePlan.routes.length} routes).`);
  }
}

main().catch((error) => {
  console.error(`Benchmark failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
