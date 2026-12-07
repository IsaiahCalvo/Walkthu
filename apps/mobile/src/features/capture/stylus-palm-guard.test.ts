import { describe, expect, it } from "vitest";
import { createMarkupPointerGuard } from "./stylus-palm-guard";

const finger = (pointerId: number, width = 10, height = 10) => ({
  pointerId, pointerType: "touch", width, height,
});
const pencil = { ...finger(3), pointerType: "pen" };

describe("capture markup pointer guard", () => {
  it("rejects palms without interrupting finger ink", () => {
    const guard = createMarkupPointerGuard();
    expect(guard.down(finger(1, 31))).toBe("ignore");
    expect(guard.down(finger(2))).toBe("start");
    expect(guard.down(finger(4, 10, 31))).toBe("ignore");
    expect(guard.owns(2)).toBe(true);
    expect(guard.end(2)).toBe("commit");
  });

  it("drops a finger stroke when a second finger lands", () => {
    const guard = createMarkupPointerGuard();
    expect(guard.down(finger(1))).toBe("start");
    expect(guard.down(finger(2))).toBe("cancel");
    expect(guard.end(1)).toBe("ignore");
    expect(guard.end(2)).toBe("ignore");
    expect(guard.down(finger(4))).toBe("start");
  });

  it("lets Pencil take over from a finger and ignores new touches during the stroke", () => {
    const guard = createMarkupPointerGuard();
    expect(guard.down(finger(1))).toBe("start");
    expect(guard.down(pencil)).toBe("replace");
    expect(guard.down(finger(2))).toBe("ignore");
    expect(guard.end(1)).toBe("ignore");
    expect(guard.end(2)).toBe("ignore");
    expect(guard.owns(3)).toBe(true);
    expect(guard.end(3)).toBe("commit");
  });

  it("commits on pointer leave and discards on pointer cancel", () => {
    const guard = createMarkupPointerGuard();
    expect(guard.down(finger(1))).toBe("start");
    expect(guard.end(1, false)).toBe("commit");
    expect(guard.end(1)).toBe("ignore");
    expect(guard.down(finger(2))).toBe("start");
    expect(guard.end(2, true)).toBe("discard");
    expect(guard.end(2, false)).toBe("ignore");
  });

  it("cancels finger ink when navigation activates and gives Pencil priority", () => {
    const guard = createMarkupPointerGuard();
    expect(guard.down(finger(1))).toBe("start");
    expect(guard.cancelForNavigation()).toBe(true);
    expect(guard.end(1)).toBe("ignore");
    expect(guard.down(pencil)).toBe("start");
    expect(guard.cancelForNavigation()).toBe(false);
    expect(guard.end(3)).toBe("commit");
  });

  it("applies the 350 ms grace window after pen lift or a drawing reset", () => {
    let now = 100;
    const guard = createMarkupPointerGuard(() => now);
    expect(guard.down(pencil)).toBe("start");
    guard.reset();
    now += 349;
    expect(guard.down(finger(1))).toBe("ignore");
    guard.end(1);
    now++;
    expect(guard.down(finger(2))).toBe("start");
  });
});
