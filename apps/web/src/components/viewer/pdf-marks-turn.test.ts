import { describe, expect, it } from "vitest";
import { inMarksTurn } from "./pdf-marks-turn";

describe("inMarksTurn", () => {
  it("runs one page's marks at a time, in order, and goes on after a failure", async () => {
    const steps: string[] = [];
    let finishFirst: () => void = () => {};
    const first = inMarksTurn(async () => {
      steps.push("first starts");
      await new Promise<void>((resolve) => { finishFirst = resolve; });
      steps.push("first ends");
      throw new Error("no marks");
    });
    const second = inMarksTurn(async () => {
      steps.push("second starts");
      return 2;
    });
    const failed = expect(first).rejects.toThrow("no marks");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(steps).toEqual(["first starts"]);
    finishFirst();
    await failed;
    await expect(second).resolves.toBe(2);
    expect(steps).toEqual(["first starts", "first ends", "second starts"]);
  });
});
