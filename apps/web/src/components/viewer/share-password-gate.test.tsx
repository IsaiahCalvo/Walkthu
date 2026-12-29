// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SharePasswordGate } from "./share-password-gate";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mounted = vi.fn();
function Walk() {
  useEffect(() => mounted(), []);
  return <p>The walk</p>;
}
const answer = (status: string | null) => (status ? Response.json({ status }) : Response.json({}, { status: 503 }));

describe("a view link with a password", () => {
  it("shows the walk for a link with none, and when the question fails", async () => {
    for (const status of ["ok", null]) {
      vi.stubGlobal("fetch", vi.fn(async () => answer(status)));
      render(<SharePasswordGate token="t"><Walk /></SharePasswordGate>);
      expect(screen.getByText("The walk").parentElement!.style.visibility).toBe("hidden");
      await vi.waitFor(() => expect(screen.getByText("The walk").parentElement!.style.visibility).toBe(""));
      cleanup();
    }
  });

  it("asks first, says when it is wrong, then loads the walk again", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return answer("password");
      return answer(JSON.parse(String(init.body)).password === "open sesame" ? "ok" : "wrong");
    });
    vi.stubGlobal("fetch", fetchMock);
    mounted.mockClear();
    render(<SharePasswordGate token="a/b"><Walk /></SharePasswordGate>);
    const field = await screen.findByLabelText("Password");
    expect(document.activeElement).toBe(field);
    expect(screen.queryByText("The walk")).toBeNull();
    fireEvent.change(field, { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That password is not right. Try again.");
    fireEvent.change(field, { target: { value: "open sesame" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByText("The walk");
    // The effect runs just after the words are drawn.
    await vi.waitFor(() => expect(mounted).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls.every(([url]) => url === "/api/shared/a%2Fb/password")).toBe(true);
  });
});
