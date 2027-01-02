// @vitest-environment jsdom
// Settings' window (KAL-1088): every section in view at once, a search that
// lands on the setting, and a row for every setting the search can find. The
// window is the suite's own (vendor/survey-home/settingsWindow.js), which
// Survey tests; these are Walkthru's half of it.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settingsEntries } from "@/vendor/survey-home/settingsSections.js";
import { openSettings, settingRow, settingsOn } from "@/test/open-settings";
import { settingsSectionFrom, type SettingsSection } from "./settings-section-from";

const company = vi.hoisted(() => vi.fn());
const keeps = vi.hoisted(() => ({ offline: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(async () => ({ ok: false, reason: "No." })), updateDisplayNameAction: vi.fn(), deleteAccountAction: vi.fn(),
  getAccountUsageAction: vi.fn(async () => null), getCloudTranscriptionQuotaAction: vi.fn(async () => null),
}));
vi.mock("@/app/actions/password-actions", () => ({ changePasswordAction: vi.fn(), sendOwnPasswordResetAction: vi.fn() }));
vi.mock("@/app/actions/floor-drive-actions", () => ({ myFloorDriveLinksAction: vi.fn(async () => ({ ok: true, links: [] })), floorDriveSettingsAction: vi.fn() }));
vi.mock("@/app/actions/node-sheet-actions", () => ({ myNodeSheetLinksAction: vi.fn(async () => ({ ok: true, links: [] })) }));
vi.mock("@/lib/use-cloud-files", () => ({ useCloudFilesOn: () => true }));
vi.mock("@/lib/desktop/desktop-app", async (original) => ({ ...(await original<object>()), canKeepOffline: () => keeps.offline }));
vi.mock("@/lib/desktop/offline-copies", () => ({ listOfflineCopies: vi.fn(async () => []), removeOfflineCopy: vi.fn(), useOfflineCopies: () => keeps }));
vi.mock("@/lib/waiting-here", () => ({ countWaitingWalks: vi.fn(async () => 0), sendWaitingNow: vi.fn() }));
vi.mock("@/lib/email-choices", async (original) => ({ ...(await original<object>()), readEmailsOff: vi.fn(async () => ["mentions"]), saveEmailsOff: vi.fn(async () => {}) }));
vi.mock("@/lib/company", async (original) => ({
  ...(await original<object>()), getMyCompany: company, listCompanyMembers: vi.fn(async () => []), listCompanyInvites: vi.fn(async () => []),
  listCompanyActivity: vi.fn(async () => []), myCompanyInvites: vi.fn(async () => []),
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }), getUser: async () => ({ data: { user: null }, error: null }) },
    functions: { invoke: async () => ({ data: { microsoft: { connected: false }, google: { connected: false } }, error: null }) },
    schema: () => ({ rpc: async () => ({ data: [], error: null }) }),
  }),
}));

const ACME = { id: "o", name: "Acme", my_role: "owner", member_count: 1, seat_limit: 3, seats_used: 1, storage_used_bytes: 0, storage_limit_bytes: 1, billing_status: "active" };
beforeEach(() => {
  window.localStorage.clear();
  keeps.offline = true;
  company.mockResolvedValue(null);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(String(url).endsWith("/user") ? { identities: [{ provider: "email" }], factors: [] } : String(url).endsWith("/settings") ? { passkeys_enabled: true } : [])));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => screen.getByRole("navigation", { name: "Settings sections" });
const rows = () => within(list()).getAllByRole("button");
const names = () => rows().map((one) => one.querySelector(".kvset-item__name")!.textContent);
const title = () => screen.getByRole("heading", { level: 2 }).textContent;
const inputSearch = (words: string) => {
  const box = screen.getByRole("combobox", { name: "Search settings" }) as HTMLInputElement;
  fireEvent.input(box, { target: { value: words } });
  return box;
};

describe("the sections", () => {
  // Owner 2027-01-01: "see all settings tabs at once without scrolling vertically along the left".
  it("stands all twelve in the suite's words and order, and opens on your account", () => {
    openSettings(null);
    expect(names()).toEqual([
      "Account", "Sign-in and security", "Notifications", "Plan and billing", "General", "Annotations", "Photos and audio",
      "Connected services", "Sync and storage", "Company", "Privacy and data", "Help and about",
    ]);
    expect(title()).toBe("Account");
    expect(within(list()).getByRole("button", { current: "page" }).textContent).toContain("Account");
    // General and Plan say how they stand without being opened.
    expect(rows()[4]!.querySelector(".kvset-item__state")!.textContent).toBe("Dark");
  });

  it("moves with the arrows, Home and End, one stop for Tab", () => {
    openSettings(null);
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    act(() => rows()[0]!.focus());
    press("ArrowDown");
    expect(title()).toBe("Sign-in and security");
    press("End");
    expect(title()).toBe("Help and about");
    press("ArrowDown");
    expect(title()).toBe("Account");
    expect(rows().filter((one) => one.tabIndex === 0)).toEqual([document.activeElement]);
  });

  it("opens old links where the section went, and goes on when Home asks for another", () => {
    const { rerender } = openSettings("connected-services");
    expect(title()).toBe("Connected services");
    rerender(settingsOn("plan"));
    expect(title()).toBe("Plan and billing");
    for (const [old, now] of [["connected", "connected-services"], ["subscription", "plan"], ["nodes", "annotations"], ["capture", "media"], ["crash-reports", "help"], ["general", "general"]]) {
      expect(settingsSectionFrom(old)).toBe(now);
    }
    expect(settingsSectionFrom("billing")).toBeNull();
    expect(settingsSectionFrom(null)).toBeNull();
  });

  it("with no account shows what this device keeps, and the way in", () => {
    const signIn = vi.fn();
    openSettings("security", { user: null, onSignIn: signIn });
    expect(names()).toEqual(["Account", "General", "Annotations", "Connected services", "Privacy and data", "Help and about"]);
    expect(title()).toBe("Account");
    fireEvent.click(within(document.querySelector<HTMLElement>(".kvset-page")!).getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenCalledOnce();
  });
});

describe("the search", () => {
  it("knows plain words, says what a setting is set to, and lands on its row", async () => {
    const { container } = openSettings("general");
    const box = inputSearch("password");
    expect(container.ownerDocument.querySelector("[data-found]")!.getAttribute("data-found")).toBe("password");
    await act(async () => {}); // the emails turned off have been read
    inputSearch("email me mentions");
    expect(document.querySelector('[data-found="email-mentions"] .kvset-found__value')!.textContent).toBe("Off");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(title()).toBe("Notifications");
    await waitFor(() => expect(document.activeElement?.getAttribute("data-setting")).toBe("email-mentions"));
  });

  it("Escape clears the words before it closes Settings", () => {
    const onClose = vi.fn();
    openSettings(null, { onClose });
    const box = inputSearch("link");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box.value).toBe("");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("every setting the search finds has its row", () => {
  const wanted = (who: Parameters<typeof settingsEntries>[1]) => {
    const by = new Map<SettingsSection, string[]>();
    for (const one of settingsEntries("walkthru", who)) {
      if (one.kind !== "setting" || one.locked || !one.section) continue;
      by.set(one.section, [...(by.get(one.section) ?? []), one.id]);
    }
    return [...by];
  };
  // Starting a company is there until you have one; the rest of Company after.
  const drawn = async (section: SettingsSection, ids: string[], user?: null) => {
    openSettings(section, user === null ? { user } : {});
    for (const id of ids) await waitFor(() => expect(settingRow(id), id).toBeTruthy());
    cleanup();
  };

  it.each(wanted({ signedIn: true }))("%s", async (section, ids) => {
    if (section !== "company") return drawn(section, ids);
    await drawn(section, ["company-start"]);
    company.mockResolvedValue(ACME);
    await drawn(section, ids.filter((id) => id !== "company-start"));
  });

  it("with no account, but the one that needs a document of your own", async () => {
    for (const [section, ids] of wanted({ signedIn: false })) await drawn(section, ids.filter((id) => id !== "start"), null);
  });

  it("leaves out of the search what this browser has no row for", () => {
    keeps.offline = false;
    openSettings(null);
    inputSearch("offline copies");
    expect(document.querySelector('[data-found="kept-here"]')).toBeNull();
  });
});

it("keeps what was typed for one person from the next", () => {
  const { rerender } = render(settingsOn(null));
  inputSearch("link");
  rerender(settingsOn(null, { user: null }));
  expect((screen.getByRole("combobox", { name: "Search settings" }) as HTMLInputElement).value).toBe("");
});
