import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  chmod,
  readFile,
  rm,
  stat,
  symlink,
  unlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  credentialPaths,
  recoverAccess,
  saveToken,
  PROJECT_REF,
} from "./supabase-access.mjs";

const valid = `sbp_${"a".repeat(40)}`;
const stale = `sbp_${"b".repeat(40)}`;

test("recovers an existing keyring login to disk before requesting authentication", async () =>
  fixture(async ({ env, home, paths }) => {
    const result = await recoverAccess({
      env,
      home,
      fetcher: authorizedFetch(),
      readKeyring: async () => valid,
    });
    assert.equal(result.source, "recovered keyring");
    assert.equal((await readFile(paths.saved, "utf8")).trim(), valid);
    assert.equal((await readFile(paths.cli, "utf8")).trim(), valid);
  }));

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "walkthru-supabase-access-"));
  const env = {
    WALKTHRU_SUPABASE_TOKEN_FILE: join(root, "persistent", "access-token"),
  };
  const home = join(root, "home");
  await mkdir(home);
  try {
    await run({ root, env, home, paths: credentialPaths(env, home) });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
function authorizedFetch(seen = []) {
  return async (url, options) => {
    seen.push({ url, options });
    return new Response("{}", {
      status: options.headers.Authorization === `Bearer ${valid}` ? 200 : 401,
    });
  };
}

test("recovers after the CLI file disappears and keeps credentials private", async () =>
  fixture(async ({ env, home, paths }) => {
    await saveToken(paths.saved, valid);
    await saveToken(paths.cli, valid);
    await unlink(paths.cli);
    const result = await recoverAccess({
      env,
      home,
      fetcher: authorizedFetch(),
    });
    assert.equal(result.source, "persistent file");
    assert.equal(result.token, valid);
    assert.equal((await stat(paths.saved)).mode & 0o777, 0o600);
    assert.equal((await stat(join(paths.saved, ".."))).mode & 0o777, 0o700);
  }));
test("tries a second saved credential when the first no longer works", async () =>
  fixture(async ({ env, home, paths }) => {
    await saveToken(paths.saved, stale);
    await saveToken(paths.cli, valid);
    const result = await recoverAccess({
      env,
      home,
      fetcher: authorizedFetch(),
    });
    assert.equal(result.source, "CLI file");
  }));
test("honors environment credentials and verifies the intended project and database", async () =>
  fixture(async ({ env, home, paths }) => {
    await saveToken(paths.saved, stale);
    await chmod(paths.saved, 0o644);
    const seen = [];
    const result = await recoverAccess({
      env: { ...env, SUPABASE_ACCESS_TOKEN: valid },
      home,
      fetcher: authorizedFetch(seen),
    });
    assert.equal(result.source, "environment");
    assert.deepEqual(
      seen.map((item) => item.url),
      [
        `https://api.supabase.com/v1/projects/${PROJECT_REF}`,
        `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`,
      ],
    );
    assert.deepEqual(JSON.parse(seen[1].options.body), {
      query: "select 1 as access_ok",
      read_only: true,
    });
  }));
test("connectivity failures do not demand login or leak credentials", async () =>
  fixture(async ({ env, home, paths }) => {
    await saveToken(paths.saved, valid);
    await assert.rejects(
      recoverAccess({
        env,
        home,
        fetcher: async () => {
          throw Error(valid);
        },
      }),
      (error) => {
        assert.match(
          error.message,
          /connectivity before attempting another login/,
        );
        assert.ok(!error.message.includes(valid));
        return true;
      },
    );
  }));
test("rejects readable credential files and symbolic links", async () =>
  fixture(async ({ env, home, paths, root }) => {
    await saveToken(paths.saved, valid);
    await chmod(paths.saved, 0o644);
    await assert.rejects(
      recoverAccess({ env, home, fetcher: authorizedFetch() }),
      /private/,
    );
    await chmod(paths.saved, 0o600);
    const other = join(root, "link");
    await symlink(paths.saved, other);
    await assert.rejects(
      recoverAccess({
        env: { ...env, WALKTHRU_SUPABASE_TOKEN_FILE: other },
        home,
        fetcher: authorizedFetch(),
      }),
      /safely read/,
    );
  }));
test("atomic saves retain the previous credential if the replacement is invalid", async () =>
  fixture(async ({ paths }) => {
    await saveToken(paths.saved, valid);
    await assert.rejects(
      saveToken(paths.saved, "not-a-management-token"),
      /Invalid/,
    );
    assert.equal((await readFile(paths.saved, "utf8")).trim(), valid);
  }));
