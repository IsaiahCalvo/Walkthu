import { describe, expect, it, vi } from "vitest";
import { deletePreparedSupabaseAccount } from "./account-deletion";

const USER_ID = "11111111-1111-4111-8111-111111111111";

type ManifestRow = { bucket_id: string; object_name: string };

function createAdmin(input?: {
  manifest?: ManifestRow[];
  verification?: ManifestRow[][];
  removeError?: { message: string } | null;
  deleteError?: { message: string } | null;
  completeError?: { message: string } | null;
}) {
  const manifest = input?.manifest ?? [];
  const verification = [...(input?.verification ?? [[]])];
  const calls: string[] = [];
  const remove = vi.fn(async (paths: string[]) => {
    calls.push(`remove:${paths.length}`);
    return { data: [], error: input?.removeError ?? null };
  });
  const rpc = vi.fn(async (name: string) => {
    calls.push(`rpc:${name}`);
    if (name === "prepare_account_deletion") {
      return { data: manifest, error: null };
    }
    if (name === "list_account_deletion_owned_storage") {
      return { data: verification.shift() ?? [], error: null };
    }
    if (name === "complete_account_deletion") {
      return { data: null, error: input?.completeError ?? null };
    }
    throw new Error(`Unexpected RPC ${name}`);
  });
  const deleteUser = vi.fn(async () => {
    calls.push("auth:deleteUser");
    return { data: null, error: input?.deleteError ?? null };
  });
  return {
    admin: {
      rpc,
      storage: { from: vi.fn(() => ({ remove })) },
      auth: { admin: { deleteUser } },
    },
    calls,
    remove,
    rpc,
    deleteUser,
  };
}

describe("prepared Supabase account deletion", () => {
  it("prepares, removes exact Storage objects in API-safe batches, verifies, then deletes Auth", async () => {
    const manifest = Array.from({ length: 1_001 }, (_, index) => ({
      bucket_id: "walkthrough-assets",
      object_name: `${USER_ID}/asset-${index}`,
    }));
    const fixture = createAdmin({ manifest });

    await expect(
      deletePreparedSupabaseAccount({
        admin: fixture.admin,
        userId: USER_ID,
      }),
    ).resolves.toEqual({ ok: true });

    expect(fixture.remove.mock.calls.map(([paths]) => paths.length)).toEqual([
      1_000, 1,
    ]);
    expect(fixture.calls).toEqual([
      "rpc:prepare_account_deletion",
      "remove:1000",
      "remove:1",
      "rpc:list_account_deletion_owned_storage",
      "auth:deleteUser",
      "rpc:complete_account_deletion",
    ]);
  });

  it("never calls Auth deletion when Storage removal fails", async () => {
    const fixture = createAdmin({
      manifest: [
        { bucket_id: "walkthrough-assets", object_name: `${USER_ID}/asset` },
      ],
      removeError: { message: "provider bucket details" },
    });

    await expect(
      deletePreparedSupabaseAccount({
        admin: fixture.admin,
        userId: USER_ID,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Couldn’t delete account. Try again or contact support.",
    });
    expect(fixture.deleteUser).not.toHaveBeenCalled();
  });

  it("fails closed when owned Storage objects remain after bounded retries", async () => {
    const residual = [
      { bucket_id: "walkthrough-assets", object_name: `${USER_ID}/raced` },
    ];
    const fixture = createAdmin({
      manifest: residual,
      verification: [residual, residual, residual],
    });

    await expect(
      deletePreparedSupabaseAccount({
        admin: fixture.admin,
        userId: USER_ID,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Couldn’t delete account. Try again or contact support.",
    });
    expect(fixture.remove).toHaveBeenCalledTimes(3);
    expect(fixture.deleteUser).not.toHaveBeenCalled();
  });

  it("fails safely when a post-manifest upload makes Auth deletion reject", async () => {
    const fixture = createAdmin({
      deleteError: {
        message: "storage ownership appeared after manifest verification",
      },
    });

    await expect(
      deletePreparedSupabaseAccount({
        admin: fixture.admin,
        userId: USER_ID,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Couldn’t delete account. Try again or contact support.",
    });
    expect(fixture.deleteUser).toHaveBeenCalledWith(USER_ID);
    expect(fixture.rpc).not.toHaveBeenCalledWith(
      "complete_account_deletion",
      expect.anything(),
    );
  });

  it("logs completion-marker failure without changing the already-deleted result", async () => {
    const fixture = createAdmin({
      completeError: { message: "raw provider completion details" },
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      deletePreparedSupabaseAccount({
        admin: fixture.admin,
        userId: USER_ID,
      }),
    ).resolves.toEqual({ ok: true });

    expect(log).toHaveBeenCalledWith(
      "[account-deletion] completion marker failed after Auth deletion",
      { userId: USER_ID },
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(
      "raw provider completion details",
    );
    log.mockRestore();
  });
});
