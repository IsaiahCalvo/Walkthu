import { expect, it, vi } from "vitest";

const asked = vi.hoisted(() => ({ columns: "" }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    schema: () => ({
      from: () => ({
        select: (columns: string) => {
          asked.columns = columns;
          return { eq: () => ({ single: async () => ({ data: { id: "p" }, error: null }) }) };
        },
      }),
    }),
  }),
}));

// One column the table doesn't have makes the database refuse the whole read:
// Project settings never opened while this asked for organization_id.
it("asks for columns the projects table has", async () => {
  const { readProjectSettings } = await import("./project-data");
  await readProjectSettings("p");
  const table = ["id", "user_id", "name", "description", "cover_path", "company_access", "company_id"];
  expect(asked.columns.split(",").filter((name) => !table.includes(name))).toEqual([]);
});
