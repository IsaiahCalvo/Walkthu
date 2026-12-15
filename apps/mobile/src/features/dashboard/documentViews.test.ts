import { expect, it, vi } from "vitest";
import { sharedDocumentIds } from "./documentViews";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { from: query } }));

function table(ids: string[], error = false) {
  return {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    range: vi.fn(async (start: number, end: number) => ({
      data: ids.slice(start, end + 1).map(walkthrough_id => ({ walkthrough_id })), error,
    })),
  };
}

it("reads every page of live invites and links, scoped to the owner without reading names or tokens", async () => {
  const invites = table([...Array(200).fill("a"), "b"]);
  const links = table(["b", "c"]);
  const guests = table(["d"]);
  query.mockImplementation(name => name === "walkthrough_shares" ? invites : name === "share_links" ? links : guests);
  expect(await sharedDocumentIds("me")).toEqual(new Set(["a", "b", "c", "d"]));
  expect(invites.range).toHaveBeenCalledWith(200, 399);
  for (const q of [invites, links, guests]) {
    expect(q.select).toHaveBeenCalledWith("walkthrough_id");
    expect(q.eq).toHaveBeenCalledWith(q === guests ? "created_by" : "owner_id", "me");
    expect(q.is).toHaveBeenCalledWith("revoked_at", null);
  }
  expect(invites.or).toHaveBeenCalledWith(expect.stringMatching(/^invitee_user_id.not.is.null,expires_at.gt.\d{4}-/));
  expect(links.or).toHaveBeenCalledWith(expect.stringMatching(/^expires_at.is.null,expires_at.gt.\d{4}-/));
  expect(guests.or).toHaveBeenCalledWith(expect.stringMatching(/^expires_at.gt.\d{4}-/));
});

it("doesn't present an incomplete list as an empty one", async () => {
  query.mockReturnValueOnce(table(["a"])).mockReturnValueOnce(table([], true)).mockReturnValueOnce(table([]));
  await expect(sharedDocumentIds("me")).rejects.toThrow("Sharing details unavailable");
});
