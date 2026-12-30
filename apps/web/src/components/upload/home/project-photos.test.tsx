// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { HomeToastProvider } from "./home-toast";
import { ProjectPhotos } from "./project-photos";

const photo = { id: "p1", project_id: "job", path: "job/p1.jpg", marked_path: null, width: 4, height: 3, uploaded_by: "me", created_at: "2026-12-27T12:00:00Z" };
let answer: (value: unknown) => void = () => {};
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const read = (table: string) => {
      const query = {
        select: () => query, eq: () => query, order: () => query, limit: () => query,
        abortSignal: () => table === "project_photos"
          ? new Promise((done) => { answer = done; }) : Promise.resolve({ data: [], error: null }),
      };
      return query;
    };
    return { schema: () => ({ from: read }), storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) } };
  },
}));

afterEach(cleanup);
const project = { id: "job", name: "Job", role: "owner" } as unknown as ProjectEntry;
const show = (userId: string) => render(<HomeToastProvider><ProjectPhotos project={project} team={null} userId={userId} /></HomeToastProvider>);

// The bar came only with the photos and pushed the page down by its height.
it("shows the photo bar while the photos load, with no count yet", async () => {
  show("me");
  expect(screen.getByRole("button", { name: "Add photo" })).toBeTruthy();
  expect(screen.getByText("Loading photos…")).toBeTruthy();
  expect(screen.queryByText(/ of /)).toBeNull();
  answer({ data: [photo], error: null });
  expect(await screen.findByText("1 of 1")).toBeTruthy();
});

it("opens again on the photos it last read, for that person only", () => {
  const { unmount } = show("me");
  expect(screen.getByText("1 of 1")).toBeTruthy();
  expect(screen.queryByText("Loading photos…")).toBeNull();
  unmount();
  show("someone else");
  expect(screen.getByText("Loading photos…")).toBeTruthy();
});
