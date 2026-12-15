import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { createProject, loadProjectPage } from "./projectPage";

const mocks = vi.hoisted(() => ({ schema: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { schema: mocks.schema, auth: { getSession: mocks.getSession } } }));

const requests: URL[] = [];

beforeEach(() => {
  requests.length = 0;
  const client = createClient("https://walkthru.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url);
        if (url.pathname.endsWith("/documents")) return new Response(null, { headers: { "content-range": "*/4" } });
        return Response.json(Array.from({ length: 51 }, (_, i) => ({ id: String(i), name: "School [A] 10%*_" + i })));
      },
    },
  });
  mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "user-1" } } } });
  mocks.schema.mockReturnValue(client.schema("public"));
});

it("requests literal matches with the archived filter and one extra row for next-page detection", async () => {
  const page = await loadProjectPage(0, "[a] 10%*_", new AbortController().signal);
  expect(requests).toHaveLength(2);
  expect(requests[0].searchParams.get("user_id")).toBe("eq.user-1");
  const params = requests[1].searchParams;
  expect(params.get("name")).toBe("imatch.\\[a\\] 10%\\*_");
  expect(params.get("user_archived_at")).toBe("is.null");
  expect(params.get("order")).toBe("name.asc,id.asc");
  expect(params.get("offset")).toBe("0");
  expect(params.get("limit")).toBe("51");
  expect(page.entries).toHaveLength(50);
  expect(page.hasNext).toBe(true);
  expect(page.looseSurveyCount).toBe(4);
});

it("clears the name filter and omits the Survey group on later pages", async () => {
  const page = await loadProjectPage(50, "", new AbortController().signal);
  expect(requests).toHaveLength(1);
  expect(requests[0].searchParams.has("name")).toBe(false);
  expect(requests[0].searchParams.get("offset")).toBe("50");
  expect(page.looseSurveyCount).toBe(0);
});

it("rejects blank projects and changed sessions before any writes", async () => {
  await expect(createProject("user-1", "   ")).rejects.toThrow(/name/);
  await expect(createProject("user-1", "a".repeat(201))).rejects.toThrow(/200/);
  await expect(createProject("user-2", "School")).rejects.toThrow(/Sign in/);
  expect(requests).toHaveLength(0);
});

it("creates only a project for the signed-in owner using the trimmed name", async () => {
  const db = {
    from: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "p1", name: "School" } }),
  };
  mocks.schema.mockReturnValue(db);
  expect(await createProject("user-1", " School ")).toEqual({ id: "p1", name: "School" });
  expect(db.from).toHaveBeenCalledWith("projects");
  expect(db.insert).toHaveBeenCalledWith({ name: "School", user_id: "user-1" });
});
