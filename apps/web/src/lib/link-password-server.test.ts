import { describe, expect, it, vi } from "vitest";
import { linksWithPassword, lockNewLink } from "./link-password-server";

const client = (answer: object) => ({ rpc: vi.fn(async () => answer) }) as never;

describe("putting a password on a new link", () => {
  it("keeps the link when the password is set", async () => {
    const turnOff = vi.fn(async () => null);
    expect(await lockNewLink(client({ error: null }), "l1", "open sesame", turnOff)).toEqual({ ok: true });
    expect(turnOff).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "PGRST202", message: "x" }, "Passwords on links are not ready yet. No link was made."],
    [{ code: "22023", message: "Use a password of 4 to 128 characters" }, "Use a password of 4 to 128 characters."],
    [{ code: "57014", message: "x" }, "Could not set the password. No link was made."],
  ])("turns the link off when it can't be set (%o)", async (error, reason) => {
    const turnOff = vi.fn(async () => null);
    expect(await lockNewLink(client({ error }), "l1", "abc", turnOff)).toEqual({ ok: false, reason });
    expect(turnOff).toHaveBeenCalledTimes(1);
  });

  it("lists which links have one, and none when it can't tell", async () => {
    expect([...(await linksWithPassword(client({ data: ["l1"], error: null }), "w"))]).toEqual(["l1"]);
    expect((await linksWithPassword(client({ data: null, error: { code: "PGRST202" } }), "w")).size).toBe(0);
  });
});
