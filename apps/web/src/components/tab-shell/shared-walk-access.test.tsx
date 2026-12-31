// @vitest-environment jsdom

import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setNewWalks } from "@/lib/desktop/new-walk-list";
import { useWalksNotMine } from "@/lib/walks-not-mine";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { lockNow } from "@/lib/walkthrough-lock-changes";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { SharedWalkAccess } from "./shared-walk-access";

const db = vi.hoisted(() => ({
  sessionUserId: "me" as string | null,
  row: { id: "walk-1" } as { id: string; locked_at?: string; archived_at?: string } | null,
  error: null as { message: string } | null,
  role: "editor" as string | null,
  from: vi.fn(),
  note: null as (() => void) | null,
}));

vi.mock("@/lib/row-notes", () => ({
  listenToRowNotes: (_client: unknown, { onNote }: { onNote: () => void }) => {
    db.note = onNote;
    return () => { db.note = null; };
  },
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const query = {
      select: () => query,
      eq: () => query,
      is: () => query,
      maybeSingle: async () => ({ data: db.row, error: db.error }),
    };
    return {
      auth: {
        getSession: async () => ({
          data: { session: db.sessionUserId ? { user: { id: db.sessionUserId } } : null },
        }),
      },
      from: (table: string) => {
        db.from(table);
        return query;
      },
      rpc: async () => ({ data: db.role, error: null }),
    };
  },
}));

beforeEach(() => {
  db.sessionUserId = "me";
  db.row = { id: "walk-1" };
  db.error = null;
  db.role = "editor";
  db.from.mockClear();
});
afterEach(cleanup);

async function open(ownerId: string, isActive = true) {
  render(
    <SharedWalkAccess details={{ id: "walk-1", owner_id: ownerId, viewerAccess: "edit" } as WalkthroughDetails} userId="me" isActive={isActive}>
      {(details) => <div data-testid="viewer" data-access={details.viewerAccess} />}
    </SharedWalkAccess>,
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

it("keeps a shared walk open while the share stands", async () => {
  await open("someone-else");
  expect(db.from).toHaveBeenCalledWith("walkthroughs");
  expect(screen.getByTestId("viewer")).toBeTruthy();
});

it("takes the walk off the screen once the share is gone (#1017)", async () => {
  db.row = null;
  await open("someone-else");
  expect(screen.queryByTestId("viewer")).toBeNull();
  expect(screen.getByRole("heading", { name: "Walkthrough not found" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go to Home" })).toBeTruthy();
});

it("keeps the walk when the database can't answer or the session ended", async () => {
  db.row = null;
  db.error = { message: "timeout" };
  await open("someone-else");
  expect(screen.getByTestId("viewer")).toBeTruthy();
  cleanup();
  db.error = null;
  db.sessionUserId = null;
  await open("someone-else");
  expect(screen.getByTestId("viewer")).toBeTruthy();
});

it("tells the tab when a walk can't be renamed: view only, and back when its owner lets this person edit", async () => {
  const { result } = renderHook(() => useWalksNotMine());
  db.role = "viewer";
  await open("someone-else");
  expect(result.current.has("walk-1")).toBe(true);
  db.role = "editor";
  await act(async () => {
    window.dispatchEvent(new Event("online"));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(result.current.has("walk-1")).toBe(false);
});

it("never asks about a walk in a tab behind", async () => {
  await open("me", false);
  cleanup();
  await open("someone-else", false);
  expect(db.from).not.toHaveBeenCalled();
});

it.each(["me", "someone-else"])("tells the tab when the walk of %s went to Archive on another computer", async (owner) => {
  const archived = vi.fn();
  const stop = addWalkthroughEventListener("walkthrough.archived", ({ detail }) => archived(detail.walkthroughId));
  await open(owner);
  expect(archived).not.toHaveBeenCalled();
  db.row = { id: "walk-1", archived_at: "2026-12-29T01:00:00Z" };
  await act(async () => {
    window.dispatchEvent(new Event("online"));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  stop();
  expect(archived).toHaveBeenCalledWith("walk-1");
});

it("asks at once when another tab of this browser locks a walk (KAL-1048)", async () => {
  await open("me");
  const asked = db.from.mock.calls.length;
  const otherTab = new BroadcastChannel("walkthru:lock-changed");
  await act(async () => {
    otherTab.postMessage("walk-1");
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  otherTab.close();
  expect(db.from.mock.calls.length).toBeGreaterThan(asked);
});

it("leaves a walk started here with no internet open until the server has it", async () => {
  db.row = null;
  setNewWalks([{ id: "walk-1" } as never]);
  await open("me");
  setNewWalks([]);
  expect(screen.getByTestId("viewer")).toBeTruthy();
});

it("follows the owner's change of role on the open walk, there and back", async () => {
  await open("someone-else");
  expect(screen.getByTestId("viewer").dataset.access).toBe("edit");
  const told = (role: string) => act(async () => {
    db.role = role;
    db.note?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await told("viewer");
  expect(screen.getByTestId("viewer").dataset.access).toBe("view");
  await told("editor");
  expect(screen.getByTestId("viewer").dataset.access).toBe("edit");
});

it("follows a lock the owner puts on it", async () => {
  db.row = { id: "walk-1", locked_at: "2026-12-28T10:00:00Z" };
  await open("someone-else");
  expect(lockNow("walk-1", null)?.lockedAt).toBe("2026-12-28T10:00:00Z");
});
