// @vitest-environment jsdom
// KAL-1086: the sign-in server can ask whether a person is here. The card runs
// the check, then sends the same form again with the pass.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HUMAN_CHECK_FAILED, humanCheckWanted } from "@/lib/human-check";
import { answerHumanCheck } from "@/test/human-check";

const wanted = vi.hoisted(() => ({ passes: [] as unknown[], refuse: false }));
const actions = vi.hoisted(() => {
  const action = () => vi.fn();
  return {
    signInAction: action(), resendConfirmationAction: action(), signUpAction: action(),
    requestPasswordResetAction: action(), signInWithCompanyAction: action(), signInWithOAuthAction: action(),
  };
});
vi.mock("@/app/auth/actions", () => actions);

beforeEach(async () => {
  vi.resetModules();
  wanted.passes = [];
  wanted.refuse = false;
  for (const action of Object.values(actions)) {
    action.mockReset().mockImplementation(async (form: FormData) => {
      const pass = form.get("cf-turnstile-response");
      wanted.passes.push(pass);
      return pass && !wanted.refuse ? null : humanCheckWanted();
    });
  }
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open(view?: string) {
  // Fresh each time: once asked, a page brings a pass to every later sign-in.
  const { AuthForms } = await import("./auth-card");
  render(<AuthForms next="/" view={view} oauthProviders={["google"]} notice="Check your inbox." error="Please confirm your email" />);
}
const fill = (selector: string, value: string) => fireEvent.change(document.querySelector(selector)!, { target: { value } });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const check = () => document.querySelector("dialog[data-human-check]");

it.each([
  ["a password sign-in", undefined, "signInAction", "Sign in", () => { fill("input[name=email]", "a@example.com"); fill("input[name=password]", "x"); }],
  ["a reset link", "forgot", "requestPasswordResetAction", "Send reset link", () => fill("input[name=email]", "a@example.com")],
  ["company sign-in", "company", "signInWithCompanyAction", "Continue with SSO", () => fill("input[name=company]", "acme.example")],
] as const)("runs the check for %s only when the server asks, and sends the form again", async (_, view, name, button, type) => {
  await open(view);
  expect(check()).toBeNull();
  type();
  await press(button);
  expect(wanted.passes).toEqual([null]);
  await act(() => answerHumanCheck({ pass: "one" }));
  await waitFor(() => expect(wanted.passes).toEqual([null, "one"]));
  expect(actions[name]).toHaveBeenCalledTimes(2);
  expect(check()).toBeNull();
  expect(screen.queryByText(/check/i, { selector: "[role=alert]" })).toBeNull();
});

it("says so when the check did not finish, or the server turned its pass down, and lets the person try again", async () => {
  await open();
  fill("input[name=email]", "a@example.com");
  fill("input[name=password]", "x");
  await press("Sign in");
  await act(() => answerHumanCheck({ failed: true }));
  expect((await screen.findByRole("alert")).textContent).toBe("The check that you are a person did not finish. Try again.");
  expect(wanted.passes).toEqual([null]);

  // The server has asked once, so the next try brings a pass along.
  wanted.refuse = true;
  await press("Sign in");
  await act(() => answerHumanCheck({ pass: "two" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(HUMAN_CHECK_FAILED));
  expect(wanted.passes).toEqual([null, "two"]);
  expect((screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled).toBe(false);
});

it("leaves Google and Microsoft alone", async () => {
  await open();
  await press("Continue with Google");
  expect(actions.signInWithOAuthAction).toHaveBeenCalledTimes(1);
  expect(check()).toBeNull();
});
