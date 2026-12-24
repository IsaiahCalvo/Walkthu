/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MarkLibraryPanelSource from "@/vendor/survey-viewer/src/markLibrary/MarkLibraryPanel.jsx";
import { markLibraryStore } from "@/vendor/survey-viewer/src/markLibrary/markLibraryStore.js";
import { SurveyToasts } from "../survey-toasts";
import { useLibraryOwner } from "./library-context";
import type { ComponentType } from "react";

// The shared database's public.mark_library_items, as the signed-in person
// sees it: Survey's own table, reached through Walkthru's client.
type Row = Record<string, unknown> & { id: string; name: string };
const db = vi.hoisted(() => ({ rows: [] as Row[], schemas: [] as string[], fail: false, down: false }));

vi.mock("@/utils/supabase/client", () => {
  const query = () => {
    let run = () => db.rows;
    const only: Array<(row: Row) => boolean> = [];
    const picked = () => db.rows.filter((row) => only.every((test) => test(row)));
    const answer = () =>
      db.fail ? { data: null, error: { message: "failed to fetch" } } : { data: run(), error: null };
    const chain: Record<string, unknown> = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      eq: (key: string, value: unknown) => (only.push((row) => row[key] === value), chain),
      is: () => chain,
      in: (key: string, values: unknown[]) => (only.push((row) => values.includes(row[key])), chain),
      insert: (rows: Row[]) => {
        run = () => {
          const made = [rows].flat().map((row, index) => ({
            created_by: "me",
            created_at: "2026-12-24T10:00:00Z",
            updated_at: "2026-12-24T10:00:00Z",
            ...row,
            id: row.id ?? `new-${db.rows.length + index}`,
          })) as Row[];
          db.rows = [...db.rows, ...made];
          return made;
        };
        return chain;
      },
      update: (patch: Partial<Row>) => {
        run = () => {
          db.rows = db.rows.map((row) => (picked().includes(row) ? { ...row, ...patch } : row)) as Row[];
          return picked();
        };
        return chain;
      },
      delete: () => {
        run = () => {
          const gone = picked();
          db.rows = db.rows.filter((row) => !gone.includes(row));
          return gone;
        };
        return chain;
      },
      then: (done: (value: unknown) => unknown, failed: (reason: unknown) => unknown) =>
        Promise.resolve(answer()).then(done, failed),
    };
    run = picked;
    return chain;
  };
  const channel: Record<string, unknown> = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
  return {
    createClient: () => ({
      auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) },
      schema: (name: string) => {
        db.schemas.push(name);
        return { from: query, rpc: async () => ({ data: null, error: null }) };
      },
      channel: () => channel,
      removeChannel: () => {},
    }),
  };
});

const Panel = MarkLibraryPanelSource as ComponentType<{ phone?: boolean }>;
const me = { id: "me", email: "pat@example.com", displayName: "Pat Doe" };
const row = (id: string, name: string): Row => ({
  id,
  name,
  library: "personal",
  project_id: null,
  tags: [],
  kinds: [],
  created_by: "me",
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  payload: {
    version: 1,
    pageWidth: 612,
    pageHeight: 792,
    extent: { left: 0, top: 0, width: 50, height: 20 },
    items: [{ kind: "mark", object: { type: "rect", left: 0, top: 0, width: 50, height: 20, stroke: "#ff0000", strokeWidth: 1 } }],
  },
});

function Library({ person }: { person: typeof me | null }) {
  useLibraryOwner(true, person, "Collier");
  return (
    <>
      <Panel />
      <SurveyToasts />
    </>
  );
}

const menuOf = async (name: string) => {
  fireEvent.contextMenu(await screen.findByText(name));
  return (label: string) => screen.getByRole("menuitem", { name: label });
};

beforeEach(() => {
  db.rows = [row("a", "Door note"), row("b", "Riser cloud")];
  db.schemas = [];
  db.fail = false;
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  act(() => {
    (markLibraryStore.setContext as (owner: object) => void)({ userId: null, projectId: null });
  });
});

describe("the Library panel, signed in", () => {
  it("shows the marks the person saved in Survey and finds one by name", async () => {
    render(<Library person={me} />);
    await screen.findByText("Door note");
    expect(screen.getByText("Riser cloud")).toBeTruthy();
    expect(new Set(db.schemas)).toEqual(new Set(["public"]));
    fireEvent.change(screen.getByPlaceholderText("Search your library"), { target: { value: "riser" } });
    await waitFor(() => expect(screen.queryByText("Door note")).toBeNull());
    expect(screen.getByText("Riser cloud")).toBeTruthy();
  });

  it("renames an item", async () => {
    render(<Library person={me} />);
    const item = await menuOf("Door note");
    fireEvent.click(item("Rename"));
    const field = await screen.findByDisplayValue("Door note");
    fireEvent.change(field, { target: { value: "Door note 2" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await screen.findByText("Door note 2");
    expect(db.rows.map((saved) => saved.name)).toContain("Door note 2");
  });

  it("deletes an item, and Undo brings it back", async () => {
    render(<Library person={me} />);
    const item = await menuOf("Door note");
    fireEvent.click(item("Delete"));
    await waitFor(() => expect(db.rows.map((saved) => saved.name)).toEqual(["Riser cloud"]));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(db.rows.map((saved) => saved.name).sort()).toEqual(["Door note", "Riser cloud"]));
    await screen.findByText("Door note");
  });

  it("says so when the library can't be read", async () => {
    db.fail = true;
    render(<Library person={me} />);
    await screen.findByText(/Could not load the library/);
  });
});

describe("the Library panel, signed out", () => {
  it("starts empty, with how to save a mark, and reads nothing from the account", async () => {
    render(<Library person={null} />);
    await screen.findByText(/Nothing saved yet/);
    expect(db.schemas).toEqual([]);
  });
});
