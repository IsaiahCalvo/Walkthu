import { beforeEach, expect, it, vi } from "vitest";

// KAL-1046: projects are shared by the three apps. Someone on Walkthru Free
// who pays for Survey may make any number, and was told to upgrade first.
const db = vi.hoisted(() => ({ owned: 0, limit: { data: 1 as unknown, error: null as unknown }, asked: 0 }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    schema: () => ({
      from: () => ({ select: () => ({ eq: async () => ({ count: db.owned, error: null }) }) }),
      rpc: async (name: string) => {
        expect(name).toBe("get_project_limit");
        db.asked += 1;
        return db.limit;
      },
    }),
  }),
}));

import { paysInAnotherApp, projectLimitFor } from "./project-data";

beforeEach(() => {
  db.owned = 1;
  db.limit = { data: 1, error: null };
  db.asked = 0;
});

it("holds a Free account at one project", async () => {
  expect(await projectLimitFor("free", "me")).toMatch(/limit of 1 project on the Free plan/);
  db.owned = 0;
  expect(await projectLimitFor("free", "me")).toBeNull();
});

it("lets someone who pays in another app make more, and invite", async () => {
  db.limit = { data: 999999, error: null };
  expect(await projectLimitFor("free", "me")).toBeNull();
  expect(await paysInAnotherApp("me")).toBe(true);
});

it("keeps the Free words when the database can't say", async () => {
  db.limit = { data: null, error: { message: "gone" } };
  expect(await paysInAnotherApp("me")).toBe(false);
  expect(await projectLimitFor("free", "me")).not.toBeNull();
});

it("asks nothing on a paid Walkthru plan", async () => {
  expect(await projectLimitFor("pro", "me")).toBeNull();
  expect(db.asked).toBe(0);
});
