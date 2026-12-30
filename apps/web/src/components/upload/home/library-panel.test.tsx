// @vitest-environment jsdom
// KAL-1001 (A95): Library is Survey's page on Survey's list.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], company: null as unknown, writes: [] as unknown[][], down: false }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    schema: () => ({
      rpc: async () => (db.down ? { data: null, error: { message: "Failed to fetch" } } : { data: db.company, error: null }),
      from: () => {
        let id = "";
        let patch: Record<string, unknown> | null = null;
        const answer = () => {
          if (db.down) return { data: null, error: { message: "Failed to fetch" } };
          if (!patch) return { data: db.rows, error: null };
          db.writes.push(["update", id, patch]);
          db.rows = db.rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
          return { data: db.rows.filter((row) => row.id === id), error: null };
        };
        const chain: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve(answer()).then(done) };
        for (const step of ["select", "order", "in", "limit", "maybeSingle"]) chain[step] = () => chain;
        chain.eq = (_: string, value: string) => { id = value; return chain; };
        chain.update = (value: Record<string, unknown>) => { patch = value; return chain; };
        chain.insert = async (row: Record<string, unknown>) => {
          if (db.down) return { error: { message: "Failed to fetch" } };
          db.writes.push(["insert", row]);
          db.rows = [...db.rows, row];
          return { error: null };
        };
        return chain;
      },
    }),
  }),
}));

import { LibraryPanel } from "./library-panel";

const entry = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id, name, kind: "category", parent_id: null, scope: "mine", company_id: null, created_by: "me",
  created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", removed_at: null, ...more,
});
let person = 0;
const titles: (string | null)[] = [];
const told = (title: string | null) => { titles.push(title); };
const open = async () => {
  // Each test is its own person: the list is kept once per person.
  const userId = `me-${person += 1}`;
  db.rows = db.rows.map((row) => ({ ...row, created_by: row.created_by === "me" ? userId : row.created_by }));
  titles.length = 0;
  render(<LibraryPanel userId={userId} onPhoneTitle={told} />);
  await act(async () => { await new Promise((done) => setTimeout(done, 60)); });
};

beforeEach(() => {
  db.rows = [];
  db.company = null;
  db.writes = [];
  db.down = false;
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("lists Categories with their Category Types under them", async () => {
  db.rows = [entry("a", "Camera"), entry("b", "PTZ", { kind: "categoryType", parent_id: "a" }), entry("c", "Gone", { removed_at: "2026-12-02T00:00:00Z" })];
  await open();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("My library");
  // The phone's header row shows the same title.
  expect(titles.at(-1)).toBe("My library");
  expect(screen.getByTestId("library-status").textContent).toBe("Up to date");
  expect(within(screen.getByRole("list", { name: "Camera Category Types" })).getByText("PTZ")).toBeTruthy();
  expect(screen.getByText("1 type")).toBeTruthy();
  expect(screen.queryByText("Gone")).toBeNull();
});

it("adds a Category, then renames and removes it", async () => {
  await open();
  expect(screen.getByText("Your library is empty")).toBeTruthy();
  const field = screen.getByRole("textbox", { name: "New Category in My library" });
  await act(async () => {
    fireEvent.change(field, { target: { value: "Speaker" } });
    fireEvent.submit(field.closest("form")!);
    await new Promise((done) => setTimeout(done, 60));
  });
  expect(db.writes[0]).toEqual(["insert", expect.objectContaining({ name: "Speaker", kind: "category", scope: "mine" })]);
  expect((field as HTMLInputElement).value).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "More actions for Speaker" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
  const name = within(screen.getByRole("dialog")).getByRole("textbox", { name: "Category" });
  await act(async () => {
    fireEvent.change(name, { target: { value: "Horn" } });
    fireEvent.submit(name.closest("form")!);
    await new Promise((done) => setTimeout(done, 60));
  });
  expect(screen.getByText("Horn")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "More actions for Horn" }));
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Remove" })); });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await new Promise((done) => setTimeout(done, 60));
  });
  expect(screen.getByTestId("library-card").textContent).not.toContain("Horn");
  expect(db.rows[0].removed_at).toBeTruthy();
});

it("keeps a change made with no connection and says it is waiting", async () => {
  db.down = true;
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await open();
  const field = screen.getByRole("textbox", { name: "New Category in My library" });
  await act(async () => {
    fireEvent.change(field, { target: { value: "Clock" } });
    fireEvent.submit(field.closest("form")!);
    await new Promise((done) => setTimeout(done, 60));
  });
  expect(screen.getByText("Clock")).toBeTruthy();
  expect(screen.getByTestId("library-status").textContent).toBe("Offline. 1 change waiting.");
});

it("shows the Company library to a member, who may add but not rename others' entries", async () => {
  db.company = { id: "org", name: "Eastern", my_role: "member" };
  db.rows = [entry("k", "Intercom", { scope: "company", company_id: "org", created_by: "someone" })];
  await open();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Library");
  expect(titles.at(-1)).toBe("Library");
  fireEvent.click(screen.getByRole("tab", { name: "Company library" }));
  fireEvent.click(screen.getByRole("button", { name: "More actions for Intercom" }));
  expect(screen.getByRole("menuitem", { name: "Add Category Type" }).getAttribute("aria-disabled")).not.toBe("true");
  expect(screen.getByRole("menuitem", { name: "Rename" }).getAttribute("aria-disabled")).toBe("true");
});

it("says a list that could not be read failed, not that it is empty, and reads it on Try again", async () => {
  db.rows = [entry("a", "Camera")];
  db.down = true;
  await open();
  expect(screen.getByText("Couldn’t load your library")).toBeTruthy();
  expect(screen.queryByText("Your library is empty")).toBeNull();
  expect(screen.getByRole("heading", { name: "Categories" })).toBeTruthy();
  db.down = false;
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await new Promise((done) => setTimeout(done, 60));
  });
  expect(screen.getByText("Camera")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Categories1" })).toBeTruthy();
});
