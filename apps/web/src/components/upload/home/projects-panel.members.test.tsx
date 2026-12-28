// @vitest-environment jsdom
// KAL-1001 (A88): Manage team lists, changes and invites as Survey's does.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  people: { data: null as unknown, error: null as unknown },
  invites: [] as unknown[],
  writes: [] as unknown[][],
  sent: [] as unknown[][],
  /** What the database answers to a role change: no row means refused. */
  changed: [{ user_id: "u1" }] as unknown[],
}));
vi.mock("@/utils/supabase/client", () => {
  const tables: Record<string, () => unknown[]> = {
    projects: () => [{ id: "p1", user_id: "me" }],
    project_collaborators: () => [
      { project_id: "p1", user_id: "u1", email: "a@example.test", role: "viewer", created_at: "2026-12-02T00:00:00Z" },
      { project_id: "p1", user_id: "u2", email: null, role: "editor", created_at: "2026-12-01T00:00:00Z" },
    ],
    project_invites: () => db.invites,
    project_walkthroughs: () => [],
  };
  const from = (table: string) => {
    let answer: () => unknown[] = tables[table] ?? (() => []);
    const chain: Record<string, unknown> = {
      then: (done: (value: unknown) => unknown) => Promise.resolve({ data: answer(), error: null }).then(done),
    };
    for (const step of ["select", "eq", "in", "is", "or", "gt", "limit", "order", "abortSignal", "single"]) chain[step] = () => chain;
    for (const write of ["update", "delete", "insert"]) {
      chain[write] = (value: unknown) => {
        db.writes.push([table, write, value]);
        answer = () => db.changed;
        return chain;
      };
    }
    return chain;
  };
  return {
    createClient: () => ({
      from,
      schema: () => ({ from, rpc: () => ({ abortSignal: async () => db.people }) }),
      functions: { invoke: async (...args: unknown[]) => { db.sent.push(args); return { data: { sent: true }, error: null }; } },
    }),
  };
});

import { ManageTeamDialog } from "./manage-team-dialog";

const project = { id: "p1", name: "School", role: "owner", creator: true };
const me = { id: "me", name: "Kal Tester", email: "me@example.test" };
const open = (user = me, onClose = vi.fn()) => render(
  <ManageTeamDialog project={project} user={user} plan="pro" onClose={onClose} />,
);

beforeEach(() => {
  db.people = { data: [
    { user_id: "me", name: "Kal Tester", email: "me@example.test" },
    { user_id: "u1", name: "Zoe Hall", email: "a@example.test" },
    { user_id: "u2", name: "Bea Long", email: "b@example.test" },
  ], error: null };
  db.invites = [];
  db.writes = [];
  db.sent = [];
  db.changed = [{ user_id: "u1" }];
});
afterEach(cleanup);

const rows = async () => {
  const list = screen.getByRole("list", { name: "Project members" });
  await within(list).findAllByRole("listitem");
  return within(list).getAllByRole("listitem");
};

it("lists the maker first, then members by the names Survey shows, with the email under it (#1083)", async () => {
  open();
  const text = (await rows()).map((row) => row.textContent);
  expect(text[0]).toContain("Kal Tester · creatorme@example.testOwner");
  expect(text[1]).toContain("Bea Longb@example.testEditor");
  expect(text[2]).toContain("Zoe Halla@example.testViewer");
});

it("still lists people by email when the names can't be read", async () => {
  db.people = { data: null, error: { message: "no such function" } };
  open();
  const text = (await rows()).map((row) => row.textContent);
  expect(text[0]).toContain("Project owner · creator");
  expect(text[1]).toContain("Teammate");
  expect(text[2]).toContain("aa@example.testViewer");
});

async function changeZoe() {
  await rows();
  fireEvent.click(screen.getByRole("button", { name: "More actions for Zoe Hall" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Change role" }));
  await act(async () => { await new Promise((done) => setTimeout(done, 5)); });
  // The role they have now carries a tick (KAL-1017).
  expect(screen.getByRole("menuitemradio", { name: "Viewer" }).querySelector("svg")).toBeTruthy();
  expect(screen.getByRole("menuitemradio", { name: "Editor" }).querySelector("svg")).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("menuitemradio", { name: "Editor" })); });
}

it("closes only the row's menu on Escape, not the window under it (KAL-1017)", async () => {
  const onClose = vi.fn();
  open(me, onClose);
  await rows();
  fireEvent.click(screen.getByRole("button", { name: "More actions for Zoe Hall" }));
  fireEvent.keyDown(screen.getByRole("menuitem", { name: "Change role" }), { key: "Escape" });
  expect(screen.queryByRole("menuitem", { name: "Change role" })).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("changes a role, says so, and tells the person by email", async () => {
  open();
  await changeZoe();
  expect(db.writes).toEqual([["project_collaborators", "update", { role: "editor" }]]);
  expect(await screen.findByText("Updated a@example.test to Editor.")).toBeTruthy();
  expect(db.sent).toEqual([["send-email", { body: expect.objectContaining({ to: "a@example.test", template: "permission-changed" }) }]]);
});

it("says so when the database refuses the change, and sends no email", async () => {
  db.changed = [];
  open();
  await changeZoe();
  expect(screen.getByRole("alert").textContent).toContain("Only a project owner can change or remove people.");
  expect(db.sent).toEqual([]);
});

it("offers no change, and no Invite, to someone who isn't an owner", async () => {
  open({ id: "u2", name: "Bea Long", email: "b@example.test" });
  await rows();
  expect(await screen.findByText("Only the owner can invite")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "More actions for Zoe Hall" }));
  expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Copy email"]);
});

it("shows an open invite as Pending, and never one that was used or taken back", async () => {
  const invite = { token: "t", role: "viewer", intended_role: "viewer", expires_at: "2099-01-01T00:00:00Z", revoked_at: null, accepted_at: null };
  db.invites = [
    { ...invite, id: "i1", target_email: "new@example.test" },
    { ...invite, id: "i2", target_email: "gone@example.test", revoked_at: "2026-12-01T00:00:00Z" },
  ];
  open();
  await rows();
  expect(screen.getByText("new@example.test").closest("[role=listitem]")!.textContent).toContain("Pending");
  expect(screen.queryByText("gone@example.test")).toBeNull();
});

it("invites everyone in a CSV file, each with their own role, and puts the note in the email", async () => {
  db.changed = { id: "i9", token: "t9", target_email: "x", expires_at: "2099-01-01T00:00:00Z" } as never;
  open();
  await rows();
  fireEvent.click(screen.getByRole("button", { name: "Invite" }));
  const box = within(await screen.findByTestId("project-invite-dialog"));
  const file = new File(["Email,Role\nann@example.test,Viewer\nbob@example.test,Editor\nnot an address,Editor\n"], "people.csv", { type: "text/csv" });
  await act(async () => { fireEvent.change(box.getByLabelText("CSV file of people to invite"), { target: { files: [file] } }); });
  expect((await box.findByTestId("invite-csv")).textContent).toContain("2 people from people.csv: 1 Editor and 1 Viewer.");
  expect(box.getByTestId("invite-csv").textContent).toContain("is not an email address");
  fireEvent.change(box.getByLabelText("Note in the invite email"), { target: { value: " See you Monday " } });
  await act(async () => { fireEvent.click(box.getByRole("button", { name: "Send 2 invites" })); });
  expect(db.writes.filter(([, write]) => write === "insert").map(([, , row]) => (row as { target_email: string; role: string })).map((row) => [row.target_email, row.role]))
    .toEqual([["ann@example.test", "viewer"], ["bob@example.test", "editor"]]);
  expect(db.sent.map(([name, options]) => [name, (options as { body: { message?: string } }).body.message]))
    .toEqual([["send-invite-email", "See you Monday"], ["send-invite-email", "See you Monday"]]);
  expect(box.queryByTestId("invite-csv")).toBeNull();
  // A Viewer and an Editor went out: no one role is named (KAL-1017).
  expect(box.getByText("Sent 2 invites.")).toBeTruthy();
});

it("saves the team list as a CSV file", async () => {
  const make = vi.fn((_blob: Blob) => "blob:list");
  Object.assign(URL, { createObjectURL: make, revokeObjectURL: vi.fn() });
  open();
  await rows();
  fireEvent.click(screen.getByRole("button", { name: "Download team list" }));
  const text = await make.mock.calls[0][0].text();
  expect(text.split("\r\n")[0]).toBe("Name,Email,Role,Status,Access,Added");
  expect(text).toContain("Kal Tester,me@example.test,Owner,Active,Owner,");
  expect(text).toContain("Zoe Hall,a@example.test,Viewer,Active,Invited,\"Dec ");
});
