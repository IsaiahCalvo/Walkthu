import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import test from "node:test";

const scriptPath = fileURLToPath(
  new URL("./benchmark-page-responses.mjs", import.meta.url),
);

const fixtureEnvironmentKeys = [
  "PAGE_BENCHMARK_AUTO_AUTH",
  "PAGE_BENCHMARK_AUTH_COOKIE",
  "PAGE_BENCHMARK_WALKTHROUGH_ID",
  "PAGE_BENCHMARK_SHARE_TOKEN",
];

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

async function runBenchmark(environment) {
  const childEnvironment = { ...process.env };
  for (const key of fixtureEnvironmentKeys) {
    delete childEnvironment[key];
  }
  Object.assign(childEnvironment, environment);

  const child = spawn(process.execPath, [scriptPath], {
    env: childEnvironment,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  const timeout = setTimeout(() => child.kill("SIGKILL"), 10_000);
  const [code, signal] = await once(child, "close");
  clearTimeout(timeout);
  return { code, signal, stdout, stderr };
}

test("benchmarks public routes sequentially over one keep-alive connection", async (t) => {
  const requestedPaths = [];
  const receivedCookies = [];
  const sockets = new Set();
  let activeRequests = 0;
  let maximumActiveRequests = 0;

  const server = createServer((request, response) => {
    requestedPaths.push(request.url);
    receivedCookies.push(request.headers.cookie);
    sockets.add(request.socket);
    activeRequests += 1;
    maximumActiveRequests = Math.max(maximumActiveRequests, activeRequests);

    setTimeout(() => {
      activeRequests -= 1;
      response.statusCode = 200;
      response.end("benchmark body");
    }, 2);
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  const baseUrl = await listen(server);
  const result = await runBenchmark({
    PAGE_BENCHMARK_BASE_URL: baseUrl,
    PAGE_BENCHMARK_WARMUPS: "1",
    PAGE_BENCHMARK_SAMPLES: "2",
    PAGE_BENCHMARK_TTFB_P95_MS: "1000",
  });

  assert.equal(result.signal, null);
  assert.equal(result.code, 0, result.stderr || result.stdout);
  assert.deepEqual(requestedPaths, [
    "/",
    "/",
    "/",
    "/auth",
    "/auth",
    "/auth",
    "/auth?view=create",
    "/auth?view=create",
    "/auth?view=create",
    "/invites/benchmark-token",
    "/invites/benchmark-token",
    "/invites/benchmark-token",
  ]);
  assert.equal(maximumActiveRequests, 1);
  assert.equal(sockets.size, 1);
  assert.ok(receivedCookies.every((cookie) => cookie === undefined));
  assert.match(result.stdout, /TTFB\s+p50=.*p95=.*max=/);
  assert.match(result.stdout, /full body\s+p50=.*p95=.*max=/);
  assert.match(
    result.stdout,
    /SKIP\s+authenticated home.*PAGE_BENCHMARK_AUTH_COOKIE/,
  );
  assert.match(
    result.stdout,
    /SKIP\s+authenticated walkthrough.*PAGE_BENCHMARK_AUTH_COOKIE.*PAGE_BENCHMARK_WALKTHROUGH_ID/,
  );
  assert.match(
    result.stdout,
    /SKIP\s+valid public share.*PAGE_BENCHMARK_SHARE_TOKEN/,
  );
  assert.match(result.stdout, /SKIP\s+\/dev\/\*\*.*non-production/i);
});

test("exits nonzero when a measured route breaches the p95 TTFB limit", async (t) => {
  const server = createServer((_request, response) => {
    response.statusCode = 200;
    response.end("benchmark body");
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  const baseUrl = await listen(server);
  const result = await runBenchmark({
    PAGE_BENCHMARK_BASE_URL: baseUrl,
    PAGE_BENCHMARK_WARMUPS: "0",
    PAGE_BENCHMARK_SAMPLES: "1",
    PAGE_BENCHMARK_TTFB_P95_MS: "0",
  });

  assert.equal(result.signal, null);
  assert.equal(result.code, 1, result.stderr || result.stdout);
  assert.match(
    result.stdout,
    /FAIL\s+anonymous home.*p95 TTFB.*limit/i,
  );
});

test("exits nonzero when the complete response breaches its p95 limit", async (t) => {
  const server = createServer((_request, response) => {
    response.writeHead(200);
    setTimeout(() => response.end("benchmark body"), 5);
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  const baseUrl = await listen(server);
  const result = await runBenchmark({
    PAGE_BENCHMARK_BASE_URL: baseUrl,
    PAGE_BENCHMARK_FULL_RESPONSE_P95_MS: "0",
    PAGE_BENCHMARK_TTFB_P95_MS: "1000",
    PAGE_BENCHMARK_WARMUPS: "0",
    PAGE_BENCHMARK_SAMPLES: "1",
  });

  assert.equal(result.signal, null);
  assert.equal(result.code, 1, result.stderr || result.stdout);
  assert.match(
    result.stdout,
    /FAIL\s+anonymous home.*p95 full response.*limit/i,
  );
});

test("uses explicit fixtures, rejects unexpected statuses, and never prints secrets", async (t) => {
  const authCookie = "sb-secret=super-sensitive-cookie-value";
  const walkthroughId = "sensitive-walkthrough-id";
  const shareToken = "super-sensitive-share-token";
  const requests = [];

  const server = createServer((request, response) => {
    requests.push({ cookie: request.headers.cookie, path: request.url });
    response.statusCode =
      request.url === `/walkthroughs/${walkthroughId}` ? 302 : 200;
    response.end("benchmark body");
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  const baseUrl = await listen(server);
  const result = await runBenchmark({
    PAGE_BENCHMARK_AUTH_COOKIE: authCookie,
    PAGE_BENCHMARK_BASE_URL: baseUrl,
    PAGE_BENCHMARK_SHARE_TOKEN: shareToken,
    PAGE_BENCHMARK_TTFB_P95_MS: "1000",
    PAGE_BENCHMARK_WALKTHROUGH_ID: walkthroughId,
    PAGE_BENCHMARK_WARMUPS: "0",
    PAGE_BENCHMARK_SAMPLES: "1",
  });

  assert.equal(result.signal, null);
  assert.equal(result.code, 1, result.stderr || result.stdout);
  assert.deepEqual(requests.slice(-3), [
    { cookie: authCookie, path: "/" },
    { cookie: authCookie, path: `/walkthroughs/${walkthroughId}` },
    { cookie: undefined, path: `/shared/${shareToken}` },
  ]);
  assert.match(result.stdout, /PASS\s+authenticated home/);
  assert.match(
    result.stdout,
    /FAIL\s+authenticated walkthrough.*expected HTTP 200.*received 302/,
  );
  assert.match(result.stdout, /PASS\s+valid public share/);
  assert.doesNotMatch(result.stdout, /SKIP\s+authenticated home/);
  assert.doesNotMatch(result.stdout, /SKIP\s+authenticated walkthrough/);
  assert.doesNotMatch(result.stdout, /SKIP\s+valid public share/);

  const output = result.stdout + result.stderr;
  assert.equal(output.includes(authCookie), false);
  assert.equal(output.includes("super-sensitive-cookie-value"), false);
  assert.equal(output.includes(walkthroughId), false);
  assert.equal(output.includes(shareToken), false);
});

test("keeps automatic-auth setup failures redacted", async (t) => {
  const server = createServer((_request, response) => {
    response.statusCode = 200;
    response.end("benchmark body");
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  const baseUrl = await listen(server);
  const serviceRole = "sb_secret_super-sensitive-service-role";
  const publishableKey = "sb_publishable_super-sensitive-publishable-key";
  const email = "sensitive-benchmark-account@example.com";
  const result = await runBenchmark({
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
    NEXT_PUBLIC_SUPABASE_URL: "invalid-supabase-url",
    PAGE_BENCHMARK_AUTO_AUTH: "1",
    PAGE_BENCHMARK_BASE_URL: baseUrl,
    SUPABASE_SERVICE_ROLE_KEY: serviceRole,
    WALKTHROUGH_DEVELOPER_EMAILS: email,
  });

  assert.equal(result.signal, null);
  assert.equal(result.code, 1, result.stderr || result.stdout);
  assert.match(
    result.stderr,
    /Automatic authentication failed during magic-link generation/,
  );
  const output = result.stdout + result.stderr;
  assert.equal(output.includes(serviceRole), false);
  assert.equal(output.includes(publishableKey), false);
  assert.equal(output.includes(email), false);
});
