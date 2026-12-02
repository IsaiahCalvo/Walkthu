import { describe, expect, it } from "vitest";
import { runRecordingStopOnce } from "./audioRecordingStartup";

// #602: a quick double tap on Stop queued two master recordings for one take.
describe("phone Stop guard", () => {
  function fakeTake() {
    let releaseStop!: () => void;
    const stopDone = new Promise<void>((resolve) => {
      releaseStop = resolve;
    });
    const kept: string[] = [];
    let recorderStops = 0;
    const stopAndKeep = async () => {
      recorderStops += 1;
      await stopDone;
      kept.push(`take-${kept.length + 1}`);
      return kept[kept.length - 1];
    };
    return { stopAndKeep, releaseStop, kept, stops: () => recorderStops };
  }

  it("keeps one recording when Stop is tapped twice quickly", async () => {
    const take = fakeTake();
    const inFlight = { current: false };
    const pending: boolean[] = [];

    const first = runRecordingStopOnce(inFlight, take.stopAndKeep, (p) => pending.push(p));
    const second = runRecordingStopOnce(inFlight, take.stopAndKeep, (p) => pending.push(p));
    take.releaseStop();

    await expect(second).resolves.toEqual({ executed: false });
    await expect(first).resolves.toEqual({ executed: true, result: "take-1" });
    expect(take.stops()).toBe(1);
    expect(take.kept).toEqual(["take-1"]);
    expect(pending).toEqual([true, false]);
  });

  it("lets the next take stop once the first stop has finished", async () => {
    const take = fakeTake();
    const inFlight = { current: false };
    take.releaseStop();

    await runRecordingStopOnce(inFlight, take.stopAndKeep, () => {});
    const again = await runRecordingStopOnce(inFlight, take.stopAndKeep, () => {});

    expect(again).toEqual({ executed: true, result: "take-2" });
    expect(take.stops()).toBe(2);
  });

  it("frees the button even when keeping the take fails", async () => {
    const inFlight = { current: false };
    const pending: boolean[] = [];
    await expect(
      runRecordingStopOnce(
        inFlight,
        async () => {
          throw new Error("disk full");
        },
        (p) => pending.push(p),
      ),
    ).rejects.toThrow("disk full");
    expect(inFlight.current).toBe(false);
    expect(pending).toEqual([true, false]);
  });
});
