// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const createProjectInvite = vi.hoisted(() => vi.fn());
vi.mock("@/lib/own-account", () => ({ ownEmail: async () => "me@example.com" }));
vi.mock("./project-invites", () => ({
  createProjectInvite,
  resendProjectInvite: vi.fn(),
  inviteUrl: () => "https://example.com/invite/1",
}));

import { ProjectInviteDialog } from "./project-invite-dialog";

const context = { projectId: "p1", projectName: "Oak", userId: "u1", inviterName: "Me" };
const type = (text: string) => fireEvent.change(screen.getByLabelText("Email addresses"), { target: { value: text } });
const send = () => fireEvent.click(screen.getByRole("button", { name: /^Send / }));

beforeEach(() => {
  createProjectInvite.mockReset().mockResolvedValue({ success: true, emailSent: true });
  render(<ProjectInviteDialog context={context} canInvite onChanged={() => {}} onClose={() => {}} />);
});
afterEach(cleanup);

it("names a mistyped address and sends nothing", async () => {
  type("ana@example.com, bob@example");
  send();
  expect((await screen.findByRole("alert")).textContent).toBe("\"bob@example\" is not an email address. Fix or remove it.");
  expect(createProjectInvite).not.toHaveBeenCalled();
});

it("refuses the sender's own address", async () => {
  type("Me@example.com");
  send();
  expect((await screen.findByRole("alert")).textContent).toBe("me@example.com is your own address. Take it out.");
  expect(createProjectInvite).not.toHaveBeenCalled();
});

it("sends to a file's people and the typed ones together, each once", async () => {
  type("ana@example.com cy@example.com");
  const file = new File(["email,role\nana@example.com,Viewer\nbo@example.com,Editor\n"], "team.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file of people to invite"), { target: { files: [file] } });
  await screen.findByRole("button", { name: "Send 3 invites" });
  send();
  await waitFor(() => expect(createProjectInvite).toHaveBeenCalledTimes(3));
  expect(createProjectInvite.mock.calls.map(([, role, email]) => [email, role])).toEqual([
    ["ana@example.com", "viewer"], ["bo@example.com", "editor"], ["cy@example.com", "editor"],
  ]);
});

it("reads Excel's Unicode Text, parted by tabs, two bytes a letter", async () => {
  const words = "\uFEFFEmail\tRole\r\nana@example.com\tViewer\r\nbo@example.com\tEditor\r\n";
  const file = new File([Uint16Array.from([...words].map((letter) => letter.charCodeAt(0)))], "team.txt", { type: "text/plain" });
  fireEvent.change(screen.getByLabelText("CSV file of people to invite"), { target: { files: [file] } });
  expect(await screen.findByRole("button", { name: "Send 2 invites" })).toBeTruthy();
});

it("reads a list from Excel in Europe: sep=; first, and one byte for a letter with an accent", async () => {
  const words = "sep=;\r\nEmail;Role;Note\r\nana@example.com;Viewer;Caf\u00E9\r\n";
  const file = new File([Uint8Array.from([...words].map((letter) => letter.charCodeAt(0)))], "team.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file of people to invite"), { target: { files: [file] } });
  expect(await screen.findByRole("button", { name: "Send 1 invite" })).toBeTruthy();
  expect(screen.getByTestId("invite-csv").textContent).not.toContain("sep");
});

it("on the Free plan, gives the way to a plan beside the words", () => {
  cleanup();
  render(<ProjectInviteDialog context={context} canInvite={false} onChanged={() => {}} onClose={() => {}} />);
  expect(screen.getByRole("alert").textContent).toBe("Free plan accounts cannot create invite links. Upgrade to Pro or higher to share. See plans");
  const plans = screen.getByRole("link", { name: "See plans" });
  expect(plans.getAttribute("href")).toBe("/?section=settings&tab=subscription");
  expect(plans.getAttribute("target")).toBe("_blank");
});
