import { describe, expect, it, vi } from "vitest";
import {
  loadWalkthroughDeletePermissions,
  walkthroughCanDelete,
} from "./delete-permissions";

const me = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const company = "00000000-0000-4000-8000-0000000000c0";

describe("walkthroughCanDelete (KAL-187 rule)", () => {
  it("lets the owner delete a personal walkthrough, and nobody else", () => {
    expect(walkthroughCanDelete({ owner_id: me, organization_id: null }, me, new Set())).toBe(true);
    expect(walkthroughCanDelete({ owner_id: other, organization_id: null }, me, new Set())).toBe(false);
  });

  it("lets only a company owner or admin delete a company walkthrough, even one they made", () => {
    expect(walkthroughCanDelete({ owner_id: me, organization_id: company }, me, new Set())).toBe(false);
    expect(walkthroughCanDelete({ owner_id: other, organization_id: company }, me, new Set([company]))).toBe(true);
  });
});

function fakeClient(opts: {
  walks: Array<{ id: string; organization_id: string | null }>;
  members: Array<{ organization_id: string; role: string }>;
  claimsError?: boolean;
}) {
  const query = (data: unknown) => {
    const q = {
      select: vi.fn(() => q),
      in: vi.fn(async () => ({ data, error: null })),
      eq: vi.fn(() => q),
      then: (resolve: (v: unknown) => unknown) => resolve({ data, error: null }),
    };
    return q;
  };
  return {
    auth: {
      getClaims: vi.fn(async () =>
        opts.claimsError
          ? { data: null, error: new Error("no session") }
          : { data: { claims: { sub: me } }, error: null },
      ),
    },
    from: vi.fn((table: string) =>
      query(table === "walkthroughs" ? opts.walks : opts.members),
    ),
  } as never;
}

describe("loadWalkthroughDeletePermissions", () => {
  const rows = [
    { id: "w-own", owner_id: me },
    { id: "w-company", owner_id: me },
    { id: "w-admin", owner_id: other },
  ];

  it("marks the company walkthrough a member made as not deletable", async () => {
    const result = await loadWalkthroughDeletePermissions(
      fakeClient({
        walks: [
          { id: "w-own", organization_id: null },
          { id: "w-company", organization_id: company },
          { id: "w-admin", organization_id: "org-admin" },
        ],
        members: [
          { organization_id: company, role: "member" },
          { organization_id: "org-admin", role: "admin" },
        ],
      }),
      rows,
    );
    expect(Object.fromEntries(result!)).toEqual({
      "w-own": true,
      "w-company": false,
      "w-admin": true,
    });
  });

  it("answers null when it can't tell, so the server still decides", async () => {
    await expect(
      loadWalkthroughDeletePermissions(fakeClient({ walks: [], members: [], claimsError: true }), rows),
    ).resolves.toBeNull();
  });
});
