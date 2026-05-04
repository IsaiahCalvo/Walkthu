import { describe, expect, it } from "vitest";
import { shouldPulseAdjustIconButton } from "./templates-panel-behavior";

describe("templates panel behavior", () => {
  it("only pulses the adjust icon button after a rejected color dropdown", () => {
    expect(
      shouldPulseAdjustIconButton({
        iconOnlyMode: true,
        rejectedDropdownPulse: false,
      }),
    ).toBe(false);
    expect(
      shouldPulseAdjustIconButton({
        iconOnlyMode: false,
        rejectedDropdownPulse: true,
      }),
    ).toBe(false);
    expect(
      shouldPulseAdjustIconButton({
        iconOnlyMode: true,
        rejectedDropdownPulse: true,
      }),
    ).toBe(true);
  });
});
