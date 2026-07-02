import { describe, expect, it } from "vitest";
import { createPdfRenderQueue } from "./pdf-render-queue";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function flushQueue() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

describe("pdf render queue", () => {
  it("runs queued renders one at a time in order", async () => {
    const queue = createPdfRenderQueue({ concurrency: 1, now: () => 0 });
    const first = deferred();
    const second = deferred();
    const events: string[] = [];

    queue.enqueue("first", async () => {
      events.push("first:start");
      await first.promise;
      events.push("first:end");
    });
    queue.enqueue("second", async () => {
      events.push("second:start");
      await second.promise;
      events.push("second:end");
    });

    expect(events).toEqual(["first:start"]);
    first.resolve();
    await flushQueue();
    expect(events).toEqual(["first:start", "first:end", "second:start"]);
    second.resolve();
    await flushQueue();
    expect(events).toEqual([
      "first:start",
      "first:end",
      "second:start",
      "second:end",
    ]);
  });

  it("cancels a render before it starts", async () => {
    const queue = createPdfRenderQueue({ concurrency: 1, now: () => 0 });
    const first = deferred();
    const events: string[] = [];

    queue.enqueue("first", async () => {
      events.push("first");
      await first.promise;
    });
    const secondTicket = queue.enqueue("second", async () => {
      events.push("second");
    });
    secondTicket.cancel("stale");

    first.resolve();
    await flushQueue();

    expect(events).toEqual(["first"]);
  });

  it("overlaps renders up to the concurrency limit and keeps queue order", async () => {
    const queue = createPdfRenderQueue({ concurrency: 2, now: () => 0 });
    const first = deferred();
    const second = deferred();
    const events: string[] = [];

    queue.enqueue("first", async () => {
      events.push("first:start");
      await first.promise;
      events.push("first:end");
    });
    queue.enqueue("second", async () => {
      events.push("second:start");
      await second.promise;
      events.push("second:end");
    });
    queue.enqueue("third", async () => {
      events.push("third:start");
    });

    // Both slots fill immediately; the third waits for a free slot.
    expect(events).toEqual(["first:start", "second:start"]);

    second.resolve();
    await flushQueue();
    expect(events).toEqual([
      "first:start",
      "second:start",
      "second:end",
      "third:start",
    ]);

    first.resolve();
    await flushQueue();
    expect(events).toContain("first:end");
  });

  it("cancels a queued render before it starts at concurrency above one", async () => {
    const queue = createPdfRenderQueue({ concurrency: 2, now: () => 0 });
    const first = deferred();
    const second = deferred();
    const events: string[] = [];

    queue.enqueue("first", async () => {
      events.push("first");
      await first.promise;
    });
    queue.enqueue("second", async () => {
      events.push("second");
      await second.promise;
    });
    const thirdTicket = queue.enqueue("third", async () => {
      events.push("third");
    });
    thirdTicket.cancel("stale");

    first.resolve();
    second.resolve();
    await flushQueue();

    expect(events).toEqual(["first", "second"]);
  });

  it("continues after a render rejects", async () => {
    const queue = createPdfRenderQueue({ concurrency: 1, now: () => 0 });
    const events: string[] = [];

    queue.enqueue("broken", async () => {
      events.push("broken:start");
      throw new Error("boom");
    });
    queue.enqueue("next", async () => {
      events.push("next:start");
    });

    await flushQueue();

    expect(events).toEqual(["broken:start", "next:start"]);
  });
});
