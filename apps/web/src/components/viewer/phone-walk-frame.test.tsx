// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/phone-layout", async (original) => ({
  ...(await original<typeof import("@/lib/phone-layout")>()),
  usePhoneLayout: () => phone.on,
}));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));
vi.mock("@/lib/sync-badge-target", () => ({ useSyncTracked: (id: string) => id !== "not-tracked" }));
const sync = vi.hoisted(() => ({
  status: { state: "synced", label: "Up to date", message: "Everything is saved.", dot: "green", signIn: false },
  retry: vi.fn(),
}));
vi.mock("./use-sync-status", () => ({ useSyncStatus: () => sync }));

import { PhoneBackBar, PhoneRailAccount, PhoneWalkFrameProvider } from "./phone-walk-frame";
import { PhoneMoreMenu } from "./phone-rail-foot";
import { ViewerModeProvider } from "./viewer-mode";
import { useMarkTextTyping, useTextTyping } from "./text-typing-store";

const onBack = vi.fn();
const onRename = vi.fn();
const user = { id: "u", email: "sam@example.com", displayName: "Sam Lee" };
const synced = { ...sync.status };

function held(children: React.ReactNode, person: typeof user | null = user) {
  return <PhoneWalkFrameProvider value={{ onBack, onRename, user: person }}>{children}</PhoneWalkFrameProvider>;
}

describe("a walk's frame on a phone, as Survey's (KAL-992)", () => {
  beforeEach(() => {
    phone.on = true;
    sync.status = { ...synced };
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("goes back from the header, on a phone only and only where something holds the walk", () => {
    const view = render(held(<PhoneBackBar />));
    fireEvent.click(screen.getByRole("button", { name: "Back to documents" }));
    expect(onBack).toHaveBeenCalledOnce();
    view.unmount();

    render(<PhoneBackBar />);
    expect(screen.queryByTestId("phone-back")).toBeNull();
    cleanup();
    phone.on = false;
    render(held(<PhoneBackBar />));
    expect(screen.queryByTestId("phone-back")).toBeNull();
  });

  it("offers no Back to a guest from a link, who has no Home", () => {
    render(
      <PhoneWalkFrameProvider value={{ onBack, onRename, user, noHome: true }}>
        <PhoneBackBar />
      </PhoneWalkFrameProvider>,
    );
    expect(screen.queryByTestId("phone-back")).toBeNull();
  });

  it("shows your picture with the save words behind it, out of the rail", async () => {
    render(held(<nav data-testid="rail"><PhoneRailAccount walkthroughId="w" /></nav>));
    fireEvent.click(screen.getByRole("button", { name: "Up to date. Your account" }));
    const sheet = await screen.findByTestId("phone-account-sheet");
    expect(sheet.textContent).toContain("Sam Lee");
    expect(sheet.textContent).toContain("Up to date");
    expect(screen.getByTestId("rail").contains(sheet)).toBe(false);
    expect(screen.queryByRole("button", { name: "Retry now" })).toBeNull();
  });

  it("offers Retry now when the save did not go through", async () => {
    sync.status = { ...synced, state: "failed", label: "Not saved", message: "The save failed." };
    render(held(<PhoneRailAccount walkthroughId="w" />));
    fireEvent.click(screen.getByTestId("phone-rail-account"));
    fireEvent.click(await screen.findByRole("button", { name: "Retry now" }));
    expect(sync.retry).toHaveBeenCalledOnce();
  });

  it("says why there is no save status for someone who may only look", async () => {
    render(held(
      <ViewerModeProvider value={{ mode: "readonly", invite: true }}><PhoneRailAccount walkthroughId="not-tracked" /></ViewerModeProvider>,
    ));
    fireEvent.click(screen.getByTestId("phone-rail-account"));
    expect((await screen.findByTestId("phone-account-sheet")).textContent).toContain("View only. Ask the owner if you need to edit.");
  });

  it("shows no picture for a file kept on this device", () => {
    render(held(<PhoneRailAccount walkthroughId="w" />, null));
    expect(screen.queryByTestId("phone-rail-account")).toBeNull();
  });

  it("renames from More, and leaves the row out where nobody can rename", () => {
    render(held(<PhoneMoreMenu walkthroughId="w" title="Lobby" />));
    fireEvent.click(screen.getByRole("button", { name: "More document options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename document…" }));
    expect(onRename).toHaveBeenCalledWith("w", "Lobby");
    cleanup();

    render(<PhoneMoreMenu walkthroughId="w" title="Lobby" />);
    fireEvent.click(screen.getByRole("button", { name: "More document options" }));
    expect(screen.queryByRole("menuitem", { name: /Rename/ })).toBeNull();
  });

  it("knows a text box is open for typing for as long as its cross and tick are", () => {
    const Pair = () => (useMarkTextTyping(), null);
    const Strip = () => <output>{String(useTextTyping())}</output>;
    const view = render(<><Strip /><Pair /></>);
    expect(screen.getByRole("status").textContent).toBe("true");
    act(() => view.rerender(<><Strip /></>));
    expect(screen.getByRole("status").textContent).toBe("false");
  });
});
