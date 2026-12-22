// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("allows creating the first template on Free, then replaces New template and Create with Upgrade to Pro", async () => {
    const onUpgradeClick = vi.fn();
    render(
      <TemplatesPanel
        templates={[]}
        accountPlan="free"
        onUpgradeClick={onUpgradeClick}
      />,
    );

    expect(screen.queryByRole("button", { name: /Upgrade to Pro/i })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /New template/i })[0]!);
    fireEvent.change(screen.getByPlaceholderText(/Lighting plan/i), {
      target: { value: "Free T1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Upgrade to Pro/i })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /New template/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
    expect(screen.queryByPlaceholderText(/Lighting plan/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Upgrade to Pro/i }));
    expect(onUpgradeClick).toHaveBeenCalledTimes(1);
  });

  it("replaces New template with Upgrade to Pro when Free already has 1 template and never opens Create", () => {
    const onUpgradeClick = vi.fn();
    render(
      <TemplatesPanel
        templates={[makeTemplate("tpl-1", "Free T1")]}
        accountPlan="free"
        onUpgradeClick={onUpgradeClick}
      />,
    );

    expect(screen.queryByRole("button", { name: /New template/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
    expect(screen.getByText(/Free plan limit/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Upgrade to Pro/i }));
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

    expect(screen.getByRole("button", { name: /New template/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Upgrade to Pro/i })).toBeNull();
  });

  it("counts the person's own template toward the Free limit", () => {
    render(
      <TemplatesPanel
        templates={[{ ...makeTemplate("tpl-mine", "Mine"), owner_id: "me" }]}
        accountPlan="free"
        userId="me"
      />,
    );

    expect(screen.queryByRole("button", { name: /New template/i })).toBeNull();
    expect(screen.getByRole("button", { name: /Upgrade to Pro/i })).toBeTruthy();
  });

  it("closes the Create form and offers Upgrade to Pro if the server rejects with the Free limit", async () => {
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

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Free accounts are limited to 1 template");
    expect(screen.queryByRole("button", { name: "Create" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Upgrade to Pro/i }));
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

      expect(screen.queryByRole("button", { name: /Upgrade to Pro/i })).toBeNull();
      fireEvent.click(screen.getAllByRole("button", { name: /New template/i })[0]!);
      expect(screen.getByPlaceholderText(/Lighting plan/i)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Create" })).toBeTruthy();
    }
  });

  it("routes from Free Templates Upgrade to Pro directly to Settings Subscription in HomeTabContent", async () => {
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

    const upgradeButton = await screen.findByRole("button", { name: /Upgrade to Pro/i });
    expect(screen.queryByRole("button", { name: /New template/i })).toBeNull();

    fireEvent.click(upgradeButton);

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
