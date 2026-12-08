import { expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import ImportPage from "./page";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));

const project = "00000000-0000-4000-8000-000000000001";
const transfer = "00000000-0000-4000-8000-000000000002";

it("keeps the transfer link across sign-in", async () => {
  vi.mocked(getCurrentUser).mockResolvedValueOnce(null);
  await expect(ImportPage({ searchParams: Promise.resolve({ project, transfer }) })).rejects.toMatchObject({
    url: `/auth?next=${encodeURIComponent(`/import?project=${project}&transfer=${transfer}`)}`,
  });
});

it("hands a signed-in user the exact project and transfer", async () => {
  vi.mocked(getCurrentUser).mockResolvedValueOnce({ id: "signed-in-user" } as never);
  await expect(ImportPage({ searchParams: Promise.resolve({ project, transfer }) })).resolves.toMatchObject({
    props: { projectId: project, transferId: transfer, userId: "signed-in-user" },
  });
});


it("keeps a Plot cloud job link across sign-in", async () => {
  vi.mocked(getCurrentUser).mockResolvedValueOnce(null);
  await expect(ImportPage({ searchParams: Promise.resolve({ project, plotJob: transfer }) })).rejects.toMatchObject({
    url: `/auth?next=${encodeURIComponent(`/import?project=${project}&plotJob=${transfer}`)}`,
  });
});
