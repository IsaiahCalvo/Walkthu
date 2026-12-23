// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ people: { data: null as unknown, error: null as unknown } }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    schema: () => ({
      from: () => {
        const chain = {
          select: () => chain, eq: () => chain, order: () => chain,
          abortSignal: async () => ({
            data: [
              { id: "1", user_id: "u1", email: "a@example.test", role: "viewer" },
              { id: "2", user_id: "u2", email: null, role: "editor" },
              { id: "3", user_id: null, email: "c@example.test", role: "viewer" },
            ],
            error: null,
          }),
        };
        return chain;
      },
      rpc: () => ({ abortSignal: async () => db.people }),
    }),
  }),
}));

import { ProjectMembers } from "./manage-team-dialog";

afterEach(cleanup);

const rows = async () => {
  const list = await screen.findByRole("list", { name: "Project members" });
  return within(list).getAllByRole("listitem").map((row) => {
    const copy = row.cloneNode(true) as HTMLElement;
    copy.querySelector("[data-member-face]")?.remove();
    return copy.textContent;
  });
};

it("lists members by the names Survey shows, with the email under it (#1083)", async () => {
  db.people = { data: [
    { user_id: "u1", name: "Zoe Hall", email: "a@example.test" },
    { user_id: "u2", name: "Bea Long", email: "b@example.test" },
  ], error: null };
  render(<ProjectMembers projectId="p1" />);
  expect(await rows()).toEqual(["Bea Longb@example.testeditor", "c@example.testviewer", "Zoe Halla@example.testviewer"]);
});

it("still lists the emails when the names can't be read", async () => {
  db.people = { data: null, error: { message: "no such function" } };
  render(<ProjectMembers projectId="p1" />);
  expect(await rows()).toEqual(["Project membereditor", "a@example.testviewer", "c@example.testviewer"]);
});
