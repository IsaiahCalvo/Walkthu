// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import type { TemplateRecord } from "@/lib/walkthroughs";

const navMocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
}));

const mockCreateTemplateAction = vi.fn(async (..._args: unknown[]) => ({
  ok: true as const,
  templateId: "tpl-new",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: navMocks.refresh,
    replace: navMocks.replace,
    push: navMocks.push,
  }),
  useSearchParams: () => new URLSearchParams("section=templates"),
}));

vi.mock("@/app/actions/template-actions", () => ({
  acceptTemplateLibraryShareAction: vi.fn(),
  copyTemplateNodeTypesAction: vi.fn(),
  createTemplateAction: (...args: unknown[]) => mockCreateTemplateAction(...args),
  createTemplateNodeTypeAction: vi.fn(),
  deleteTemplateNodeTypesAction: vi.fn(),
  deleteTemplatesAction: vi.fn(),
  duplicateTemplateNodeTypesAction: vi.fn(),
  duplicateTemplatesAction: vi.fn(),
  listTemplateLibrarySharesAction: vi.fn(async () => ({ ok: true, shares: [] })),
  moveTemplateNodeTypesAction: vi.fn(),
  reorderTemplateNodeTypesAction: vi.fn(),
  shareTemplateLibraryItemAction: vi.fn(),
  updateTemplateAction: vi.fn(),
  updateTemplateNodeTypeAction: vi.fn(),
}));

import { TemplatesPanel } from "./templates-panel";
import { HomeTabContent } from "./home-tab-content";

function makeTemplate(id: string, name: string): TemplateRecord {
  return {
    id,
    name,
    description: null,
    nodeTypes: [],
  };
}

describe("TemplatesPanel page head search, as Survey's (KAL-907)", () => {
  afterEach(() => {
    cleanup();
  });

  it("narrows the template list by name and says when none match", () => {
    render(
      <TemplatesPanel
        templates={[makeTemplate("t1", "Electrical"), makeTemplate("t2", "Lighting")]}
        accountPlan="pro"
      />,
    );
    const list = screen.getByRole("complementary", { name: "Template list" });
    expect(list.textContent).toContain("Electrical");
    fireEvent.change(screen.getByPlaceholderText("Search templates"), { target: { value: "light" } });
    expect(list.textContent).not.toContain("Electrical");
    expect(list.textContent).toContain("Lighting");
    fireEvent.change(screen.getByPlaceholderText("Search templates"), { target: { value: "zzz" } });
    expect(screen.getByText("No templates match your search.")).toBeTruthy();
  });
});

/** At the limit New template stays and says why it can't (KAL-1001). */
async function expectLimitToast() {
  fireEvent.click(screen.getAllByRole("button", { name: "New template" })[0]!);
  const toast = (await screen.findAllByTestId("home-toast")).at(-1)!;
  expect(toast.textContent).toBe(
    "You\u2019ve reached the limit of 1 template on the Free plan. Upgrade to Pro for unlimited templates.See plans",
  );
  expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
  return within(toast).getByRole("button", { name: "See plans" });
}

describe("TemplatesPanel Free plan template limit (#609)", () => {
  beforeEach(() => {
    navMocks.refresh.mockClear();
    navMocks.replace.mockClear();
    navMocks.push.mockClear();
    mockCreateTemplateAction.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("allows creating the first template on Free, then New template says the limit with See plans", async () => {
    const onUpgradeClick = vi.fn();
    render(
      <TemplatesPanel
        templates={[]}
        accountPlan="free"
        onUpgradeClick={onUpgradeClick}
      />,
    );

    fireEvent.click(screen.getAllByRole("button", { name: /New template/i })[0]!);
    fireEvent.change(screen.getByPlaceholderText(/Lighting plan/i), {
      target: { value: "Free T1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(screen.getByText("More need Pro")).toBeTruthy());
    expect(screen.queryByPlaceholderText(/Lighting plan/i)).toBeNull();

    fireEvent.click(await expectLimitToast());
    expect(onUpgradeClick).toHaveBeenCalledTimes(1);
  });

  it("says the limit from New template when Free already has 1 template and never opens Create", async () => {
    const onUpgradeClick = vi.fn();
    render(
      <TemplatesPanel
        templates={[makeTemplate("tpl-1", "Free T1")]}
        accountPlan="free"
        onUpgradeClick={onUpgradeClick}
      />,
    );

    expect(screen.getByText("More need Pro")).toBeTruthy();
    fireEvent.click(await expectLimitToast());
    expect(onUpgradeClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
  });

  it("doesn't count a template someone else owns toward the Free limit", () => {
    render(
      <TemplatesPanel
        templates={[{ ...makeTemplate("tpl-co", "Company T"), owner_id: "someone-else" }]}
        accountPlan="free"
        userId="me"
      />,
    );

    expect(screen.queryByText("More need Pro")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /New template/i }));
    expect(screen.getByRole("button", { name: "Create" })).toBeTruthy();
  });

  it("counts the person's own template toward the Free limit", async () => {
    render(
      <TemplatesPanel
        templates={[{ ...makeTemplate("tpl-mine", "Mine"), owner_id: "me" }]}
        accountPlan="free"
        userId="me"
      />,
    );

    await expectLimitToast();
  });

  it("closes the Create form and offers See plans if the server rejects with the Free limit", async () => {
    const onUpgradeClick = vi.fn();
    mockCreateTemplateAction.mockResolvedValueOnce({
      ok: false as const,
      reason:
        "Free accounts are limited to 1 template. Upgrade to Pro for unlimited templates.",
    } as never);

    render(
      <TemplatesPanel
        templates={[]}
        accountPlan="free"
        onUpgradeClick={onUpgradeClick}
      />,
    );

    fireEvent.click(screen.getAllByRole("button", { name: /New template/i })[0]!);
    fireEvent.change(screen.getByPlaceholderText(/Lighting plan/i), {
      target: { value: "Free T2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    const seePlans = await screen.findByRole("button", { name: "See plans" });
    expect(screen.getAllByTestId("home-toast").at(-1)?.textContent).toContain("limit of 1 template on the Free plan");
    expect(screen.queryByRole("button", { name: "Create" })).toBeNull();

    fireEvent.click(seePlans);
    expect(onUpgradeClick).toHaveBeenCalledTimes(1);
  });

  it("keeps normal New template and Create for Pro and Company accounts with existing templates", () => {
    for (const plan of ["pro", "enterprise"] as const) {
      cleanup();
      render(
        <TemplatesPanel
          templates={[makeTemplate("tpl-1", "Existing Template")]}
          accountPlan={plan}
        />,
      );

      expect(screen.queryByText("More need Pro")).toBeNull();
      fireEvent.click(screen.getAllByRole("button", { name: /New template/i })[0]!);
      expect(screen.getByPlaceholderText(/Lighting plan/i)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Create" })).toBeTruthy();
    }
  });

  it("routes from Free Templates See plans directly to Settings Subscription in HomeTabContent", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith("/api/workspace")) {
          return new Response(JSON.stringify({ ok: true, workspace: null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ changed: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-12-01T12:00:00Z")}
        user={{
          id: "user-1",
          email: "free@example.com",
          verifiedDeletionEmail: "free@example.com",
          displayName: "Free User",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "free",
          billingPlanId: "free",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
        templates={[makeTemplate("tpl-1", "Free T1")]}
        initialWorkspace={null}
      />,
    );

    await screen.findByText("More need Pro");
    fireEvent.click(await expectLimitToast());

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 2, name: "Subscription" })).toBeTruthy();
    });
    expect(navMocks.replace).toHaveBeenCalledWith(
      "/?section=settings&tab=subscription",
      { scroll: false },
    );
    vi.unstubAllGlobals();
  });
});
