import { expect, it } from "vitest";
import { activitySentence, activityToCsv, companyFileSlug, inviteEmailSummary, minSeatsFor, seatsCost, type CompanyActivity } from "./company";

const row = (action: string, more: Partial<CompanyActivity> = {}): CompanyActivity => ({
  id: 1, actor_id: "u", actor_email: "olive@acme.test", action, target_type: null, target_label: "Roof", details: null, created_at: "2026-12-20T12:00:00Z", ...more,
});

it("says each logged step in plain words, as Survey's log does", () => {
  expect(activitySentence(row("document.edited"))).toBe("olive@acme.test marked up Roof");
  expect(activitySentence(row("member.role_changed", { target_label: "pat@acme.test", details: { from: "member", to: "admin" } })))
    .toBe("olive@acme.test changed the role of pat@acme.test from Member to Admin");
  expect(activitySentence(row("member.left"))).toBe("olive@acme.test left the company");
});

it("writes a log Excel can't run as a formula", () => {
  const csv = activityToCsv([row("document.uploaded", { target_label: "=HYPERLINK(1)" }), row("document.renamed", { details: { from: 'A, "B"' } })]);
  expect(csv.split("\r\n")[1]).toContain(",'=HYPERLINK(1),");
  expect(csv).toContain('"from A, ""B"""');
});

it("counts seats as the server does, and names files safely", () => {
  expect([minSeatsFor({ seats_used: 1 }), minSeatsFor({ seats_used: 7 })]).toEqual([3, 7]);
  expect(seatsCost(40)).toBe("$1,200 a month");
  expect(companyFileSlug("Ñandú & Sons!")).toBe("nandu-sons");
  expect(companyFileSlug("***")).toBe("company");
});

it("says which invites were emailed and which were not", () => {
  expect(inviteEmailSummary([{ address: "a@x.test", mail: "sent" }, { address: "b@x.test", mail: "needs-plan" }])).toBe(
    "Invited a@x.test. We emailed them; they join from Settings, Company. Invited b@x.test. Invite emails need Pro or a paid company plan, so tell them to sign in and open Settings, Company.",
  );
});
