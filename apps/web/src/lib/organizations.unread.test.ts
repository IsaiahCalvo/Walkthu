import { describe, expect, it } from "vitest";
import { getActiveOrganizationWorkspace } from "./organizations";

const COMPANY = { id: "o", name: "Kal Voe", slug: "kv", billing_status: "active", seat_count: 5, stripe_customer_id: null };

/** `failing`: the read that does not answer. */
function client(failing: "company" | "members" | "invites" | null) {
  const answer = (part: string, data: unknown) =>
    Promise.resolve(part === failing ? { data: null, error: { message: "timeout" } } : { data, error: null });
  return {
    from: (table: string) => ({
      select: () => {
        const builder: Record<string, unknown> = {};
        for (const name of ["eq", "limit", "is", "in", "neq"]) builder[name] = () => builder;
        builder.maybeSingle = () => answer("company", { id: "m", organization_id: "o", role: "owner", organizations: COMPANY });
        builder.order = () =>
          table === "organization_members"
            ? answer("members", [{ id: "m", user_id: "u", email: null, role: "owner", status: "active", joined_at: null }])
            : answer("invites", []);
        return builder;
      },
    }),
  } as never;
}

// KAL-1054: Company vanished from Settings, or stood with nobody in it, when
// the database did not answer.
describe("a company that could not be read", () => {
  it("is read whole when everything answers", async () => {
    expect(await getActiveOrganizationWorkspace({ supabase: client(null), userId: "u" })).toMatchObject({ name: "Kal Voe", activeMembers: 1 });
  });

  it.each(["company", "members", "invites"] as const)("fails, and is not empty, without its %s", async (part) => {
    await expect(getActiveOrganizationWorkspace({ supabase: client(part), userId: "u" })).rejects.toThrow("Couldn’t load the company");
  });
});
