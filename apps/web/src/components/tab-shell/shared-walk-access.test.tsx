// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SharedWalkAccess } from "./shared-walk-access";

const db = vi.hoisted(() => ({
  sessionUserId: "me" as string | null,
  row: { id: "walk-1" } as { id: string } | null,
  error: null as { message: string } | null,
  from: vi.fn(),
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
    };
  },
}));

beforeEach(() => {
  db.sessionUserId = "me";
  db.row = { id: "walk-1" };
  db.error = null;
  db.from.mockClear();
});
afterEach(cleanup);

async function open(ownerId: string, isActive = true) {
  render(
    <SharedWalkAccess walkthroughId="walk-1" ownerId={ownerId} userId="me" isActive={isActive}>
      <div data-testid="viewer" />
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

it("never asks about your own walk or one in a tab behind", async () => {
  await open("me");
  cleanup();
  await open("someone-else", false);
  expect(db.from).not.toHaveBeenCalled();
});
