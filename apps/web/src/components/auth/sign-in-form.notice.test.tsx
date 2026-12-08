// @vitest-environment jsdom
// #928: a note that is not an error shows neutral, and someone who just
// signed up is told to check their email, as Survey does, not "Welcome back".
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_ERROR, AUTH_NOTE } from "./auth-look";
import { SignInForm } from "./sign-in-form";

afterEach(cleanup);

describe("SignInForm notes", () => {
  it("shows a notice as a neutral status, not the red alert", () => {
    render(<SignInForm action={vi.fn()} next="/" typedEmail="new@example.com" serverNotice="Account request received." justSignedUp />);
    const note = screen.getByRole("status");
    expect(note.textContent).toBe("Account request received.");
    expect(note.className).toBe(AUTH_NOTE);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Check your email");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("new@example.com");
  });

  it("still greets a returning person with Welcome back", () => {
    render(<SignInForm action={vi.fn()} next="/" typedEmail="" serverNotice="A reset link is on its way." />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back");
  });

  it("an error still wins over a notice and shows red", () => {
    render(<SignInForm action={vi.fn()} next="/" typedEmail="" serverError="Wrong password." serverNotice="Note" />);
    expect(screen.getByRole("alert").className).toBe(AUTH_ERROR);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("the note never uses the red error colours", () => {
    expect(AUTH_NOTE).not.toMatch(/destructive|danger/);
  });
});
