// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { HomeTabContent } from "../home-tab-content";
import { LinkedDocumentActions } from "./linked-document-actions";

const api = vi.hoisted(() => ({ duplicate: vi.fn(), remove: vi.fn(), claims: vi.fn(), read: vi.fn(), role: vi.fn(), onAction: vi.fn(), eq: vi.fn(), is: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: api.remove, renameWalkthroughAction: vi.fn() }));
vi.mock("@/app/actions/walkthrough-duplicate-actions", () => ({ duplicateWalkthroughAction: api.duplicate }));
vi.mock("../home/settings-view", () => ({ SettingsView: () => null }));
vi.mock("./use-suite-plan-sync", () => ({ useSuitePlanSync: () => {} }));
vi.mock("../templates-panel", () => ({ TemplatesPanel: () => null }));
vi.mock("../upload-progress-overlay", () => ({ UploadProgressOverlay: () => null }));
vi.mock("@/components/viewer/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getClaims: api.claims },
    from: (table: string) => ({
      select() { return this; }, eq: api.eq, is: api.is, maybeSingle: table === "walkthroughs" ? api.read : api.role,
    }),
  }),
}));
const id = "11111111-1111-4111-8111-111111111111";
const walk = { id, name: "Off-page plan", organization_id: null, owner_id: "me" };
function mount() { return render(<LinkedDocumentActions userId="me" onAction={api.onAction} />); }
beforeEach(() => {
  vi.resetAllMocks();
  api.claims.mockResolvedValue({ data: { claims: { sub: "me" } } });
  api.read.mockResolvedValue({ data: walk });
  api.eq.mockReturnThis();
  api.is.mockReturnThis();
  window.history.replaceState(null, "", "/?documentActions=" + id + "&keep=y#home");
});
afterEach(() => { window.history.replaceState(null, "", "/"); cleanup(); });

it.each([["Duplicate", "duplicate"], ["Delete…", "delete"], ["Send to Survey", "send-survey"], ["Send to Plot", "send-plot"]])(
  "routes %s only after the user chooses it, even outside the first page", async (label, action) => {
    mount();
    await screen.findByText(walk.name);
    expect(window.location.search + window.location.hash).toBe("?keep=y#home");
    expect(api.eq).toHaveBeenCalledWith("id", id);
    expect(api.is).toHaveBeenCalledWith("deleted_at", null);
    expect(api.is).toHaveBeenCalledWith("archived_at", null);
    expect(api.onAction).not.toHaveBeenCalled();
    const button = screen.getByText(label);
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(api.onAction).toHaveBeenCalledOnce());
    expect(api.onAction).toHaveBeenCalledWith(action, expect.objectContaining({ id, name: walk.name }));
    expect(screen.queryByText(walk.name)).toBeNull();
  },
);

it.each([["member", false], ["admin", true], ["owner", true], ["guest", false]])(
  "respects the active organization role %s even for the creator", async (role, allowed) => {
    api.read.mockResolvedValue({ data: { ...walk, organization_id: "org" } });
    api.role.mockResolvedValue({ data: { role } });
    mount();
    const button = await screen.findByRole<HTMLButtonElement>("button", { name: "Delete…" });
    expect(button.disabled).toBe(!allowed);
    expect(api.eq).toHaveBeenCalledWith("status", "active");
    expect(api.eq).toHaveBeenCalledWith("organization_id", "org");
    expect(api.eq).toHaveBeenCalledWith("user_id", "me");
    expect(api.onAction).not.toHaveBeenCalled();
  },
);

it("rechecks before asking to delete when ownership has changed", async () => {
  mount();
  const button = await screen.findByRole<HTMLButtonElement>("button", { name: "Delete…" });
  api.read.mockResolvedValue({ data: { ...walk, owner_id: "other" } });
  fireEvent.click(button);
  await screen.findByText(/Only the walkthrough/);
  expect(button.disabled).toBe(true);
  expect(api.onAction).not.toHaveBeenCalled();
});

it("does not act on a stale browser account or blindly trust a link", async () => {
  api.claims.mockResolvedValue({ data: { claims: { sub: "someone else" } } });
  mount();
  await screen.findByText(/Document unavailable/);
  expect(api.read).not.toHaveBeenCalled();
  expect(api.onAction).not.toHaveBeenCalled();
});

it("lets the user close while checking permissions, without executing a delayed action", async () => {
  let done!: (result: { data: typeof walk }) => void;
  mount();
  await screen.findByText(walk.name);
  api.read.mockReturnValueOnce(new Promise(resolve => { done = resolve; }));
  fireEvent.click(screen.getByText("Duplicate"));
  await waitFor(() => expect(api.read).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByText("Close"));
  await act(async () => done({ data: walk }));
  expect(api.onAction).not.toHaveBeenCalled();
});

function home() {
  render(<HomeTabContent initialUpdatedAtReferenceTimeMs={0}
    user={{ id: "me", email: null, verifiedDeletionEmail: null, displayName: null,
      preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free", billingPlanId: "free" }}
    walkthroughs={[]} initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
    templates={[]} initialWorkspace={null} />);
}

it.each(["Cancel", "Delete"])("keeps Home’s named delete confirmation and honors %s", async choice => {
  api.remove.mockResolvedValue({ ok: false, reason: "Permission denied" });
  home();
  fireEvent.click(await screen.findByRole("button", { name: "Delete…" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog.textContent).toContain(walk.name);
  expect(dialog.textContent).toContain("recordings");
  expect(api.remove).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: choice })));
  if (choice === "Cancel") expect(api.remove).not.toHaveBeenCalled();
  else {
    expect(api.remove).toHaveBeenCalledWith([id]);
    expect(await screen.findByText(/Permission denied/)).toBeTruthy();
  }
  expect(api.duplicate).not.toHaveBeenCalled();
});

it("passes the exact off-page ID to Home’s duplicate action and reports a refusal", async () => {
  api.duplicate.mockResolvedValue({ ok: false, reason: "Plan limit" });
  home();
  const button = await screen.findByRole("button", { name: "Duplicate" });
  expect(api.duplicate).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByText(/Plan limit/)).toBeTruthy();
  expect(api.duplicate).toHaveBeenCalledWith({ walkthroughId: id });
  expect(api.duplicate).toHaveBeenCalledOnce();
  expect(api.remove).not.toHaveBeenCalled();
});
