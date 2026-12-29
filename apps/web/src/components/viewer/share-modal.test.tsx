// @vitest-environment jsdom

// Walkthru's Share is Survey's Document access and its Share document window
// (KAL-988): one list of people with every action in the row's More menu,
// guest links under it, and Invite for a link or an email.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  listWalkthroughInvitesAction: vi.fn(),
  inviteToWalkthroughAction: vi.fn(),
  resendWalkthroughInviteAction: vi.fn(),
  changeWalkthroughInviteRoleAction: vi.fn(),
  removeWalkthroughInviteAction: vi.fn(),
  listShareLinksAction: vi.fn(),
  createShareLinkAction: vi.fn(),
  revokeShareLinkAction: vi.fn(),
  listGuestEditLinksAction: vi.fn(),
  createGuestEditLinkAction: vi.fn(),
  revokeGuestEditLinkAction: vi.fn(),
}));
vi.mock("@/app/actions/walkthrough-invite-actions", () => actions);
vi.mock("@/app/actions/share-actions", () => actions);
vi.mock("@/app/actions/guest-link-actions", () => actions);
vi.mock("@/lib/guest-sign-in", () => ({ useGuestNeedsAccount: () => false }));
const flag = vi.hoisted(() => ({ guestEdit: true }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => flag.guestEdit }));

const account = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: account }) }));

import { setDefaultLinkExpiry } from "@/lib/user-preferences";
import { ShareModal } from "./share-modal";

const DAY = 864e5;
const later = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const invite = (over: Record<string, unknown> = {}) => ({
  id: "inv-1",
  email: "friend@example.com",
  role: "viewer",
  state: "invited",
  lastSentAt: new Date().toISOString(),
  sendCount: 1,
  joinedAt: null,
  expiresAt: later(5),
  createdAt: "2026-12-03T00:00:00Z",
  ...over,
});
const joined = (over: Record<string, unknown> = {}) =>
  invite({ id: "inv-2", email: "pal@example.com", state: "joined", role: "editor", lastOpenedAt: new Date().toISOString(), ...over });
const viewLink = (over: Record<string, unknown> = {}) => ({
  id: "v1", walkthroughId: "w-1", token: null, tokenPrefix: "abc", url: null, expiresAt: later(3),
  revokedAt: null, viewCount: 2, lastViewedAt: null, createdAt: later(-1), ...over,
});
const editLink = (over: Record<string, unknown> = {}) => ({
  id: "e1", createdAt: later(-2), expiresAt: later(5), revokedAt: null, lastUsedAt: null, useCount: 1, guests: ["Gus", "Ann"], ...over,
});
const owner = { id: "me", name: "Pat Lee", email: "pat@example.com", you: true, lastOpenedAt: null };
const clipboard = vi.fn(async () => {});

beforeEach(() => {
  flag.guestEdit = true;
  clipboard.mockReset().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText: clipboard } });
  for (const fn of Object.values(actions)) fn.mockReset();
  account.getUser.mockReset().mockRejectedValue(new Error("offline"));
  actions.listWalkthroughInvitesAction.mockResolvedValue({ ok: true, owner, invites: [invite(), joined()] });
  actions.listShareLinksAction.mockResolvedValue({ ok: true, active: [viewLink()], revoked: [] });
  actions.listGuestEditLinksAction.mockResolvedValue({ ok: true, links: [editLink(), editLink({ id: "e2", revokedAt: later(-1) })] });
});
afterEach(cleanup);

async function openShare(onClose = vi.fn()) {
  render(<ShareModal walkthroughId="w-1" name="Site plan" open onClose={onClose} />);
  await screen.findByText("friend@example.com");
  await screen.findAllByTestId("guest-link-row");
  return onClose;
}
const row = (text: string) => screen.getByText(text).closest<HTMLElement>("[data-testid=access-row]")!;
function rowMenu(name: string) {
  fireEvent.click(screen.getByRole("button", { name: `More actions for ${name}` }));
  return screen.getByRole("menu");
}

describe("Document access", () => {
  it("sorts by who opened it last, and says so when it couldn't be read", async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    actions.listWalkthroughInvitesAction.mockResolvedValue({
      ok: true,
      owner,
      invites: [
        invite(),
        joined({ id: "a", email: "ann@example.com", lastOpenedAt: ago(9) }),
        joined({ id: "b", email: "bob@example.com", lastOpenedAt: ago(2) }),
        joined({ id: "c", email: "cat@example.com", lastOpenedAt: undefined }),
      ],
    });
    await openShare();
    expect(screen.getByText("Last opened")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Sort people by/ }));
    fireEvent.click(screen.getByText("Activity"));
    const rows = screen.getAllByTestId("access-row").map((el) => el.textContent);
    expect(rows[1]).toContain("bob@example.comEditorOpened 2 days ago");
    expect(rows[2]).toContain("ann@example.comEditorOpened 9 days ago");
    expect(rows[3]).toContain("cat@example.comEditorCouldn't check");
    expect(rows[4]).toContain("Pending");
  });

  it("lists the owner first, then who joined, then who is still invited", async () => {
    await openShare();
    expect(screen.getByRole("dialog", { name: "Document access: Site plan" })).toBeTruthy();
    const rows = screen.getAllByTestId("access-row").map((el) => el.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("Pat Lee (you)");
    expect(rows[0]).toContain("pat@example.com");
    expect(rows[0]).toContain("OwnerNot opened yet");
    expect(rows[1]).toContain("pal@example.comEditorOpened just now");
    expect(rows[2]).toContain("ViewerPending");
    expect(rows[2]).toContain("Expires");
    expect(screen.getByText("People (2)")).toBeTruthy();
    // A pending person is not a member yet; ended links don't count.
    // The links tell the header their count just after their rows show.
    expect(await screen.findByText("2 members · 1 pending · 2 share links")).toBeTruthy();
  });

  it("sorts people by role or by name, the owner always first", async () => {
    actions.listWalkthroughInvitesAction.mockResolvedValue({
      ok: true, owner, invites: [joined({ id: "a", email: "ann@example.com", role: "viewer" }), joined({ id: "z", email: "zed@example.com" }), invite()],
    });
    await openShare();
    const order = () => screen.getAllByTestId("access-row").map((el) => el.textContent?.match(/(pat|ann|zed|friend)@/)?.[1]);
    expect(order()).toEqual(["pat", "zed", "ann", "friend"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort people by" }));
    fireEvent.click(screen.getByRole("option", { name: "Name" }));
    expect(order()).toEqual(["pat", "ann", "zed", "friend"]);
  });

  it("changes a role and removes a person from the row's menu, and says so", async () => {
    actions.changeWalkthroughInviteRoleAction.mockResolvedValue({ ok: true, invite: joined({ role: "viewer" }) });
    actions.removeWalkthroughInviteAction.mockResolvedValue({ ok: true });
    await openShare();
    fireEvent.click(within(rowMenu("pal@example.com")).getByRole("menuitem", { name: "Make viewer" }));
    await screen.findByText("Updated pal@example.com to Viewer.");
    expect(actions.changeWalkthroughInviteRoleAction).toHaveBeenCalledWith({ inviteId: "inv-2", role: "viewer" });
    expect(row("pal@example.com").textContent).toContain("Viewer");
    fireEvent.click(within(rowMenu("pal@example.com")).getByRole("menuitem", { name: "Remove access" }));
    await screen.findByText("Removed pal@example.com.");
    expect(screen.getAllByTestId("access-row")).toHaveLength(2);
  });

  it("resends or revokes a waiting invite", async () => {
    actions.resendWalkthroughInviteAction.mockResolvedValue({ ok: false, reason: "Sent a moment ago. You can resend in 40 seconds." });
    actions.removeWalkthroughInviteAction.mockResolvedValue({ ok: true });
    await openShare();
    fireEvent.click(within(rowMenu("friend@example.com")).getByRole("menuitem", { name: "Resend invite" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Sent a moment ago.");
    fireEvent.click(within(rowMenu("friend@example.com")).getByRole("menuitem", { name: "Revoke invite" }));
    await screen.findByText("Invite revoked.");
    expect(screen.queryByText("friend@example.com")).toBeNull();
  });

  it("Escape shuts an open row menu first, then the window", async () => {
    const onClose = await openShare();
    rowMenu("pal@example.com");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("says why when the list can't load, with no Loading line left behind", async () => {
    actions.listWalkthroughInvitesAction.mockResolvedValue({ ok: false, reason: "Couldn't load invites. Try again." });
    render(<ShareModal walkthroughId="w-1" name="Site plan" open onClose={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't load invites. Try again.");
    expect(screen.queryByText("Loading people…")).toBeNull();
  });

  it("with no answer, says what didn't load and lets you try each again", async () => {
    const people = actions.listWalkthroughInvitesAction.getMockImplementation();
    const links = actions.listShareLinksAction.getMockImplementation();
    actions.listWalkthroughInvitesAction.mockRejectedValue(new TypeError("Failed to fetch"));
    actions.listShareLinksAction.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<ShareModal walkthroughId="w-1" name="Site plan" open onClose={vi.fn()} />);
    const said = (await screen.findAllByRole("alert")).map((line) => line.textContent);
    expect(said).toEqual([
      "Could not load who has access. We can’t reach the server. Check your connection and try again.",
      "Could not load the guest links. We can’t reach the server. Check your connection and try again.",
    ]);
    actions.listWalkthroughInvitesAction.mockImplementation(people!);
    actions.listShareLinksAction.mockImplementation(links!);
    for (const button of screen.getAllByRole("button", { name: "Try again" })) fireEvent.click(button);
    expect(await screen.findByRole("list", { name: "People with access" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("gives focus to the menu's button when the row that opened it is gone", async () => {
    function Opener() {
      const trigger = useRef<HTMLButtonElement>(null);
      const [step, setStep] = useState<"menu" | "open" | "shut">("menu");
      return (
        <>
          <button ref={trigger} type="button">Share or export</button>
          {step === "menu" ? <button type="button" autoFocus onClick={() => setStep("open")}>Share…</button> : null}
          <ShareModal walkthroughId="w-1" name="Site plan" open={step === "open"} onClose={() => setStep("shut")} returnFocusRef={trigger} />
        </>
      );
    }
    render(<Opener />);
    const item = screen.getByRole("button", { name: "Share…" });
    item.focus();
    fireEvent.click(item);
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Share or export" })));
  });
});

describe("Guest links", () => {
  it("lists live links of both kinds, and turns each off where it lives", async () => {
    actions.revokeShareLinkAction.mockResolvedValue({ ok: true });
    actions.revokeGuestEditLinkAction.mockResolvedValue({ ok: true });
    await openShare();
    const rows = screen.getAllByTestId("guest-link-row");
    expect(rows.map((el) => el.textContent)).toEqual([
      "ViewEnds in 3 days2 viewsTurn off",
      "EditEnds in 5 daysGus, AnnTurn off",
    ]);
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(screen.getAllByTestId("guest-link-row")).toHaveLength(1));
    expect(actions.revokeShareLinkAction).toHaveBeenCalledWith({ shareLinkId: "v1" });
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(screen.queryAllByTestId("guest-link-row")).toHaveLength(0));
    expect(actions.revokeGuestEditLinkAction).toHaveBeenCalledWith({ linkId: "e1" });
  });

  it("makes a view link for the picked time, copies it and shows it once", async () => {
    actions.createShareLinkAction.mockResolvedValue({ ok: true, link: viewLink({ id: "v2", url: "https://x.test/shared/t", viewCount: 0 }) });
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: "Make link" }));
    const field = (await screen.findByRole("textbox", { name: "Guest link" })) as HTMLInputElement;
    expect(actions.createShareLinkAction).toHaveBeenCalledWith({ walkthroughId: "w-1", expiryPolicy: "7d" });
    expect(field.value).toBe("https://x.test/shared/t");
    expect(clipboard).toHaveBeenCalledWith("https://x.test/shared/t");
    expect(screen.getByText("Copied. This is the only time it shows.")).toBeTruthy();
    expect(screen.getAllByTestId("guest-link-row")).toHaveLength(3);
  });

  it("locks a link with a password, and says to send it separately", async () => {
    actions.createShareLinkAction.mockResolvedValue({ ok: true, link: viewLink({ id: "v2", url: "https://x.test/shared/t", viewCount: 0, hasPassword: true }) });
    await openShare();
    const field = screen.getByLabelText<HTMLInputElement>("Password for the link (optional)");
    fireEvent.change(field, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Make link" }));
    expect(screen.getByRole("alert").textContent).toBe("Use a password of at least 4 characters, or leave it empty.");
    expect(actions.createShareLinkAction).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "open sesame" } });
    fireEvent.click(screen.getByRole("button", { name: "Make link" }));
    expect(await screen.findByText("Copied. This is the only time it shows. Send the password separately.")).toBeTruthy();
    expect(actions.createShareLinkAction).toHaveBeenCalledWith({ walkthroughId: "w-1", expiryPolicy: "7d", password: "open sesame" });
    expect(field.value).toBe("");
    expect(screen.getByText("View, password")).toBeTruthy();
  });

  it("offers an edit link longer times, and drops back to a month for a view link", async () => {
    await openShare();
    const times = () => {
      fireEvent.click(screen.getByRole("button", { name: "Link works" }));
      return screen.getAllByRole("option").map((el) => el.textContent);
    };
    fireEvent.click(screen.getByRole("button", { name: "Guests" }));
    fireEvent.click(screen.getByRole("option", { name: "Can edit" }));
    expect(times()).toContain("For 6 months");
    fireEvent.click(screen.getByRole("option", { name: "For 6 months" }));
    fireEvent.click(screen.getByRole("button", { name: "Guests" }));
    fireEvent.click(screen.getByRole("option", { name: "Can view" }));
    expect(screen.getByRole("button", { name: "Link works" }).textContent).toBe("For 1 month");
  });

  it("starts a new link from the time picked in Settings, as Survey", async () => {
    setDefaultLinkExpiry("2 months");
    try {
      await openShare();
      const time = () => screen.getByRole("button", { name: "Link works" }).textContent;
      expect(time()).toBe("For 1 month");
      fireEvent.click(screen.getByRole("button", { name: "Guests" }));
      fireEvent.click(screen.getByRole("option", { name: "Can edit" }));
      expect(time()).toBe("For 2 months");
    } finally {
      setDefaultLinkExpiry("1 week");
    }
  });

  it("asks the account for that time, so an old sign-in token cannot bring back the last one", async () => {
    account.getUser.mockResolvedValue({ data: { user: { user_metadata: { guest_link_expiry: "1 day" } } }, error: null });
    actions.createShareLinkAction.mockResolvedValue({ ok: true, link: viewLink({ id: "v9", url: "https://walkthru.test/s/v9" }) });
    try {
      await openShare();
      await waitFor(() => expect(screen.getByRole("button", { name: "Link works" }).textContent).toBe("For 1 day"));
      fireEvent.click(screen.getByRole("button", { name: "Invite" }));
      expect(await screen.findByText(/can view the document for 1 day/)).toBeTruthy();
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));
      const { expiryPolicy } = actions.createShareLinkAction.mock.calls[0]![0];
      expect(Math.round((Date.parse(expiryPolicy.customExpiresAt) - Date.now()) / DAY)).toBe(1);
    } finally {
      setDefaultLinkExpiry("1 week");
    }
  });

  it("offers only view links while edit links are off", async () => {
    flag.guestEdit = false;
    render(<ShareModal walkthroughId="w-1" name="Site plan" open onClose={vi.fn()} />);
    await screen.findAllByTestId("guest-link-row");
    expect(actions.listGuestEditLinksAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Guests" }));
    expect(screen.getAllByRole("option").map((el) => el.textContent)).toEqual(["Can view"]);
  });
});

describe("Share document (Invite)", () => {
  async function openInvite() {
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    return screen.getByRole("dialog", { name: "Site plan" });
  }

  it("sends one invite per address with the permission and the note", async () => {
    actions.inviteToWalkthroughAction.mockImplementation(async ({ email }: { email: string }) => ({
      ok: true, invite: invite({ id: email, email, role: "editor" }), emailSent: true, emailNote: null,
    }));
    const dialog = within(await openInvite());
    const sendButton = dialog.getByRole("button", { name: "Send viewer invite" }) as HTMLButtonElement;
    expect(sendButton.disabled).toBe(true);
    fireEvent.click(dialog.getByRole("button", { name: "Permission" }));
    fireEvent.click(screen.getByRole("option", { name: "Editor" }));
    fireEvent.change(dialog.getByLabelText("Invite by email"), { target: { value: "A@x.test, b@x.test; a@x.test" } });
    fireEvent.change(dialog.getByLabelText("Message"), { target: { value: "See you Monday." } });
    fireEvent.click(dialog.getByRole("button", { name: "Send editor invite" }));
    await dialog.findByText("Sent 2 editor invites.");
    expect(actions.inviteToWalkthroughAction.mock.calls.map(([input]) => input)).toEqual([
      { walkthroughId: "w-1", email: "a@x.test", role: "editor", message: "See you Monday." },
      { walkthroughId: "w-1", email: "b@x.test", role: "editor", message: "See you Monday." },
    ]);
    expect((dialog.getByLabelText("Invite by email") as HTMLTextAreaElement).value).toBe("");
    // The people list reads again when the window shuts.
    const before = actions.listWalkthroughInvitesAction.mock.calls.length;
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(actions.listWalkthroughInvitesAction.mock.calls.length).toBe(before + 1));
  });

  it("asks for a real address, and sends on Shift+Enter", async () => {
    const dialog = within(await openInvite());
    const field = dialog.getByLabelText("Invite by email");
    fireEvent.change(field, { target: { value: "not an address" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(dialog.queryByRole("alert")).toBeNull();
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    expect((await dialog.findByRole("alert")).textContent).toBe(
      "\"not\", \"an\" and \"address\" are not email addresses. Fix or remove them.",
    );
    expect(actions.inviteToWalkthroughAction).not.toHaveBeenCalled();
  });

  it("tries an unsent email again without making a second invite", async () => {
    actions.inviteToWalkthroughAction.mockResolvedValue({ ok: true, invite: invite(), emailSent: false, emailNote: "no" });
    actions.resendWalkthroughInviteAction.mockResolvedValue({ ok: true, invite: invite() });
    const dialog = within(await openInvite());
    fireEvent.change(dialog.getByLabelText("Invite by email"), { target: { value: "friend@example.com" } });
    fireEvent.change(dialog.getByLabelText("Message"), { target: { value: "Hi" } });
    fireEvent.click(dialog.getByRole("button", { name: "Send viewer invite" }));
    await dialog.findByText(/the invite email didn’t send/);
    fireEvent.click(dialog.getByRole("button", { name: "Try again" }));
    await dialog.findByText("Sent viewer invite to friend@example.com.");
    expect(actions.inviteToWalkthroughAction).toHaveBeenCalledOnce();
    expect(actions.resendWalkthroughInviteAction).toHaveBeenCalledWith({ inviteId: "inv-1", message: "Hi" });
  });

  it("copies a link for the picked permission", async () => {
    actions.createShareLinkAction.mockResolvedValue({ ok: true, link: viewLink({ url: "https://x.test/shared/t" }) });
    actions.createGuestEditLinkAction.mockResolvedValue({ ok: true, token: "a".repeat(64), link: editLink() });
    const dialog = within(await openInvite());
    await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Copy link" })); });
    expect(dialog.getByTestId("invite-link").textContent).toBe("https://x.test/shared/t");
    fireEvent.click(dialog.getByRole("button", { name: "Permission" }));
    fireEvent.click(screen.getByRole("option", { name: "Editor" }));
    // The view link is not an editor's link.
    expect(dialog.getByTestId("invite-link").textContent).toBe("No link yet");
    await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Copied" })); });
    expect(actions.createGuestEditLinkAction).toHaveBeenCalledWith({ walkthroughId: "w-1", expiresIn: "1 week" });
    expect(dialog.getByTestId("invite-link").textContent).toContain("/guest#token=");
  });
});
