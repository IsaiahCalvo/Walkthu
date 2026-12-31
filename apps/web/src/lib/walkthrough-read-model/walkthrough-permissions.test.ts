import { describe, expect, it, vi } from "vitest";
import {
  loadWalkthroughPermissions,
  walkthroughCanDelete,
} from "./walkthrough-permissions";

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
  editorOf?: string[];
  guestOf?: string[];
  sharesFail?: boolean;
}) {
  const linked = (ids: string[] = []) => ids.map((walkthrough_id) => ({ walkthrough_id }));
  const query = (data: unknown, error: unknown = null) => {
    const q = {
      select: vi.fn(() => q),
      in: vi.fn(() => q),
      is: vi.fn(() => q),
      eq: vi.fn(() => q),
      then: (resolve: (v: unknown) => unknown) => resolve({ data, error }),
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
      table === "walkthrough_shares" ? query(linked(opts.editorOf), opts.sharesFail ? new Error("down") : null)
      : table === "walkthrough_guests" ? query(linked(opts.guestOf))
      : query(table === "walkthroughs" ? opts.walks : opts.members),
    ),
  } as never;
}

describe("loadWalkthroughPermissions", () => {
  const rows = [
    { id: "w-own", owner_id: me },
    { id: "w-company", owner_id: me },
    { id: "w-admin", owner_id: other },
  ];

  it("marks the company walkthrough a member made as not deletable", async () => {
    const result = await loadWalkthroughPermissions(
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
      "w-own": { canDelete: true, canEdit: true },
      "w-company": { canDelete: false, canEdit: true },
      "w-admin": { canDelete: true, canEdit: true },
    });
  });

  const theirs = ["w-look", "w-edit", "w-guest"].map((id) => ({ id, owner_id: other }));
  const theirWalks = theirs.map(({ id }) => ({ id, organization_id: null }));

  it("tells a viewer from someone who may edit another person's walkthrough", async () => {
    const result = await loadWalkthroughPermissions(
      fakeClient({ walks: theirWalks, members: [], editorOf: ["w-edit"], guestOf: ["w-guest"] }),
      theirs,
    );
    expect(Object.fromEntries(result!)).toEqual({
      "w-look": { canDelete: false, canEdit: false },
      "w-edit": { canDelete: false, canEdit: true },
      "w-guest": { canDelete: false, canEdit: true },
    });
  });

  it("says nothing about editing when the invites can't be read", async () => {
    const result = await loadWalkthroughPermissions(
      fakeClient({ walks: theirWalks, members: [], sharesFail: true }),
      theirs,
    );
    expect(result!.get("w-look")).toEqual({ canDelete: false });
  });

  it("answers null when it can't tell, so the server still decides", async () => {
    await expect(
      loadWalkthroughPermissions(fakeClient({ walks: [], members: [], claimsError: true }), rows),
    ).resolves.toBeNull();
  });
});
