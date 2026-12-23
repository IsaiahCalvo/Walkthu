// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MicrosoftConnectStep } from "./microsoft-connect-step";

afterEach(cleanup);

it("waits in the button itself and offers Microsoft's page again", () => {
  const onConnect = vi.fn();
  const step = (waiting: boolean) => (
    <MicrosoftConnectStep why="Why" label="Connect Microsoft" waiting={waiting} onConnect={onConnect} onDone={vi.fn()} />
  );
  const { rerender } = render(step(false));
  fireEvent.click(screen.getByRole("button", { name: "Connect Microsoft" }));
  expect(onConnect).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Open it again" })).toBeNull();

  rerender(step(true));
  const button = screen.getByRole("button", { name: "Waiting for Microsoft…" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(button.getAttribute("aria-busy")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Open it again" }));
  expect(onConnect).toHaveBeenCalledTimes(2);
});
