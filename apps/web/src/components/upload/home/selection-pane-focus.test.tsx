// @vitest-environment jsdom
// KAL-931 D16: when an action from the "N selected" pane takes the pane away,
// focus goes back to the list instead of falling to the page body.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectionPane } from "./selection-pane";

afterEach(cleanup);

function Harness({ onLeaveFocus }: { onLeaveFocus: () => void }) {
  const [shown, setShown] = useState(true);
  return shown ? (
    <SelectionPane
      docs={[{ id: "1", name: "Level 1" }, { id: "2", name: "Level 2" }] as never}
      actions={[{ key: "delete", verb: "Delete", label: "Delete", icon: null, can: true, run: () => setShown(false) }] as never}
      onClear={() => setShown(false)}
      onLeaveFocus={onLeaveFocus}
    />
  ) : (
    <p>list</p>
  );
}

describe("SelectionPane focus", () => {
  it("hands focus back when an action takes the pane away", async () => {
    const onLeaveFocus = vi.fn();
    render(<Harness onLeaveFocus={onLeaveFocus} />);
    const action = screen.getByRole("button", { name: "Delete" });
    act(() => action.focus());
    fireEvent.click(action);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onLeaveFocus).toHaveBeenCalledTimes(1);
  });

  it("leaves focus alone when it was never in the pane", async () => {
    const onLeaveFocus = vi.fn();
    render(<Harness onLeaveFocus={onLeaveFocus} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(onLeaveFocus).not.toHaveBeenCalled();
  });
});
