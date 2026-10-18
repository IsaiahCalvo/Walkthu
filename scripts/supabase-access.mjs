#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { constants } from "node:fs";
import { chmod, mkdir, open, rename, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PROJECT_REF = "whykqvjslxprlyztwcbp";
const CLI_VERSION = "2.109.0";
const TOKEN_PATTERN = /^sbp_[A-Za-z0-9_-]{20,}$/;

export function credentialPaths(env = process.env, home = homedir()) {
  return {
    saved:
      env.WALKTHRU_SUPABASE_TOKEN_FILE ||
      (fileURLToPath(import.meta.url).startsWith("/workspace/")
        ? "/workspace/.credentials/supabase/access-token"
        : resolve(home, ".local/share/walkthru/supabase/access-token")),
    cli: resolve(home, ".supabase/access-token"),
  };
}

async function readToken(path) {
  let file;
  try {
    file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await file.stat();
    if (!stat.isFile() || (stat.mode & 0o077) !== 0)
      throw new Error("Supabase credential file must be private (mode 0600).");
    const token = (await file.readFile("utf8")).trim();
    if (!TOKEN_PATTERN.test(token))
      throw new Error(
        "Supabase credential file is not a management access token.",
      );
    return token;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    // Never include file contents or OS exception payloads in diagnostics.
    if (error.message.startsWith("Supabase credential")) throw error;
    throw new Error("Could not safely read the Supabase credential file.");
  } finally {
    await file?.close();
  }
}

export async function saveToken(path, token) {
  if (!TOKEN_PATTERN.test(token))
    throw new Error("Invalid management access token.");
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await chmod(dirname(path), 0o700);
  const temporary = `${path}.${process.pid}.${crypto.randomUUID()}.tmp`;
  let file;
  try {
    file = await open(temporary, "wx", 0o600);
    await file.writeFile(`${token}\n`);
    await file.sync();
    await file.close();
    file = null;
    await rename(temporary, path);
  } finally {
    await file?.close();
    await unlink(temporary).catch(() => {});
  }
}

export async function checkAccess(token, fetcher = fetch) {
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  for (const [suffix, options] of [
    ["", { method: "GET" }],
    [
      "/database/query",
      {
        method: "POST",
        body: JSON.stringify({
          query: "select 1 as access_ok",
          read_only: true,
        }),
      },
    ],
  ]) {
    let response;
    try {
      response = await fetcher(
        `https://api.supabase.com/v1/projects/${PROJECT_REF}${suffix}`,
        {
          ...options,
          headers,
          signal: AbortSignal.timeout(20_000),
        },
      );
    } catch {
      throw new Error(
        "Supabase could not be reached. Check connectivity before attempting another login.",
      );
    }
    if (response.status === 401 || response.status === 403) return false;
    if (!response.ok)
      throw new Error(
        `Supabase access check failed (HTTP ${response.status}); another login may not help.`,
      );
    await response.arrayBuffer();
  }
  return true;
}

export async function recoverAccess({
  env = process.env,
  home = homedir(),
  fetcher = fetch,
  readKeyring,
} = {}) {
  const paths = credentialPaths(env, home);
  const candidates = [
    ["environment", () => env.SUPABASE_ACCESS_TOKEN],
    ["persistent file", () => readToken(paths.saved)],
    ["CLI file", () => readToken(paths.cli)],
  ];
  const checked = new Set();
  for (const [source, read] of candidates) {
    const token = await read();
    if (!token || checked.has(token)) continue;
    checked.add(token);
    if (await checkAccess(token, fetcher)) return { source, token, paths };
  }
  if (readKeyring) {
    const token = await readKeyring();
    if (token && !checked.has(token)) {
      checked.add(token);
      if (await checkAccess(token, fetcher)) {
        await saveToken(paths.saved, token);
        await saveToken(paths.cli, token);
        return { source: "recovered keyring", token, paths };
      }
    }
  }
  throw new Error(
    checked.size
      ? "Saved Supabase credentials cannot access Walkthru. Check token expiry, revocation and project scope."
      : "No saved Supabase management credential was found. Check the configured secret and persistent credential file before starting login.",
  );
}

async function readNativeToken() {
  try {
    const { Entry } = await import("@napi-rs/keyring");
    let token = new Entry("Supabase CLI", "supabase").getPassword();
    if (token?.startsWith("go-keyring-base64:"))
      token = Buffer.from(
        token.slice("go-keyring-base64:".length),
        "base64",
      ).toString("utf8");
    return token;
  } catch {
    return null;
  }
}

async function main(args) {
  const [command, ...rest] = args;
  if (command === "remember") {
    const paths = credentialPaths();
    // Capture the fresh login even when this cloud's keyring ignores DBus.
    const token = (await readNativeToken()) || (await readToken(paths.cli));
    if (!token || !(await checkAccess(token)))
      throw new Error("The CLI credential cannot access Walkthru.");
    await saveToken(paths.saved, token);
    await saveToken(paths.cli, token);
    console.log(
      `Verified Walkthru access; private credential saved at ${paths.saved}.`,
    );
    return;
  }
  if (command !== "status" && command !== "cli")
    throw new Error(
      "Usage: npm run supabase:access -- status | remember | cli <Supabase arguments>",
    );
  const credential = await recoverAccess({ readKeyring: readNativeToken });
  if (command === "status") {
    console.log(
      `Walkthru management and database access verified using ${credential.source}.`,
    );
    return;
  }
  if (!rest.length || ["login", "logout"].includes(rest[0]))
    throw new Error(
      "Use this command for authenticated CLI work. Keep the persistent credential instead of starting login/logout.",
    );
  const result = spawnSync(
    "npx",
    ["--yes", `supabase@${CLI_VERSION}`, ...rest],
    {
      stdio: "inherit",
      env: { ...process.env, SUPABASE_ACCESS_TOKEN: credential.token },
    },
  );
  if (result.error) throw new Error("Could not start the Supabase CLI.");
  process.exitCode = result.status ?? 1;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
