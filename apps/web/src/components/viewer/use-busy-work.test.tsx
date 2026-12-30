// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, expect, it } from "vitest";
import { useBusyWork } from "./use-busy-work";

afterEach(cleanup);

let start: (work: () => Promise<void>) => void = () => {};
function Stop() {
  const [busy, run] = useBusyWork();
  const [, tick] = useState(0);
  useEffect(() => {
    start = run;
    const id = setInterval(() => tick((n) => n + 1), 1);
    return () => clearInterval(id);
  }, [run]);
  return <button disabled={busy}>Stop</button>;
}

it("is over as soon as the work is, however often the screen is drawn", async () => {
  render(<Stop />);
  let done = () => {};
  await act(async () => start(() => new Promise<void>((resolve) => { done = resolve; })));
  expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(true);
  await act(async () => done());
  expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(false);
});

it("waits for every piece of work", async () => {
  render(<Stop />);
  const done: (() => void)[] = [];
  const work = () => new Promise<void>((resolve) => { done.push(resolve); });
  await act(async () => { start(work); start(work); });
  await act(async () => done[0]!());
  expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(true);
  await act(async () => done[1]!());
  expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(false);
});
