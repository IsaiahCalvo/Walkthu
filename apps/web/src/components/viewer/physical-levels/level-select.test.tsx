// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LevelSelect } from "./level-select";
import type { PhysicalLevelControls } from "./use-physical-levels";
afterEach(cleanup);
function controls(changes: Partial<PhysicalLevelControls> = {}): PhysicalLevelControls {
  return { levels: [{ id: "ground", label: "Ground" }], bindings: {}, status: "loaded", writable: true,
    createLevel: vi.fn(async () => "new"), bindSheet: vi.fn(async () => true), reload: vi.fn(), resetStale: vi.fn(async () => true), ...changes };
}
describe("compact optional level selector", () => {
  it("creates and binds in one transaction rather than dispatching a stale second callback", async () => {
    const catalog = controls(), onChange = vi.fn();
    render(<LevelSelect catalog={catalog} value="" onChange={onChange} createForSheet="doc:0" allowUnassigned />);
    fireEvent.click(screen.getByRole("button", { name: "New level" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Upper" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add" })); });
    expect(catalog.createLevel).toHaveBeenCalledWith("Upper", "doc:0"); expect(onChange).not.toHaveBeenCalled();
  });
  it("allows selecting saved physical identities when storage is full without claiming a new write", () => {
    const onChange = vi.fn(); render(<LevelSelect catalog={controls({ status: "quota", writable: false })} value="" onChange={onChange} />);
    expect(screen.getByRole("combobox")).toBeEnabled(); expect(screen.getByRole("button", { name: "New level" })).toBeDisabled();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "ground" } }); expect(onChange).toHaveBeenCalledWith("ground");
    expect(screen.getByRole("status")).toHaveTextContent("quota");
  });
});
