// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NewPasswordFields } from "./new-password-fields";

function renderInForm() {
  render(
    <form>
      <input name="displayName" aria-label="Name" defaultValue="" />
      <input name="email" aria-label="Email" defaultValue="" />
      <NewPasswordFields idPrefix="t" inputClassName="" labelClassName="" />
    </form>,
  );
  return {
    password: screen.getByLabelText("Password") as HTMLInputElement,
    confirm: screen.getByLabelText("Confirm password") as HTMLInputElement,
  };
}

const rule = (label: string) =>
  screen.getByText(label).closest("li")?.getAttribute("data-met");

afterEach(cleanup);

describe("new password fields", () => {
  it("tick each of Survey's rules as it is met, and hold the submit until all are", () => {
    const { password } = renderInForm();
    expect(rule("12+ characters")).toBe("false");
    expect(password.validationMessage).toContain("every rule");

    fireEvent.change(password, { target: { value: "tidy-ladder" } });
    expect(rule("A small letter")).toBe("true");
    expect(rule("A capital letter")).toBe("false");

    fireEvent.change(password, { target: { value: "Tidy-Ladder-42!" } });
    expect(screen.getAllByRole("listitem").every((li) => li.getAttribute("data-met") === "true")).toBe(true);
    expect(password.validationMessage).toBe("");
  });

  it("read the name and email from the form for the personal rule", () => {
    const { password } = renderInForm();
    fireEvent.change(password, { target: { value: "Jordan-Ladder-42!" } });
    expect(rule("Not your name or email")).toBe("true");
    const name = screen.getByLabelText("Name");
    fireEvent.input(name, { target: { value: "Jordan Reyes" } });
    expect(rule("Not your name or email")).toBe("false");
  });

  it("say when the two passwords differ", () => {
    const { password, confirm } = renderInForm();
    fireEvent.change(password, { target: { value: "Tidy-Ladder-42!" } });
    fireEvent.change(confirm, { target: { value: "Tidy-Ladder-42" } });
    expect(screen.getByText("The two passwords do not match.")).toBeTruthy();
    expect(confirm.validationMessage).toContain("do not match");
    fireEvent.change(confirm, { target: { value: "Tidy-Ladder-42!" } });
    expect(confirm.validationMessage).toBe("");
  });
});
