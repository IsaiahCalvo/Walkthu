// @vitest-environment jsdom
import { useRef } from "react";
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useMediaDrop } from "./use-media-drop";

afterEach(cleanup);

const behind = vi.fn();
function Panel({ enabled = true, onPicked }: { enabled?: boolean; onPicked: (names: string[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { dropProps, veil } = useMediaDrop({ inputRef, enabled, label: "Drop to add to this Node" });
  return (
    <div onDrop={(event) => behind(event.nativeEvent.defaultPrevented)}>
      <div {...dropProps} data-testid="panel">
        <input
          ref={(input) => {
            inputRef.current = input;
            // jsdom keeps an input's files its own; a browser takes these.
            if (input) Object.defineProperty(input, "files", { writable: true, configurable: true, value: [] });
          }}
          type="file"
          multiple
          onChange={(event) => onPicked(Array.from(event.target.files ?? []).map((file) => file.name))}
        />
        <div data-testid="notes" onDragOver={(event) => event.preventDefault()} />
        {veil}
      </div>
    </div>
  );
}
const drag = { dataTransfer: { types: ["Files"], files: [new File(["x"], "a.jpg"), new File(["y"], "b.heic")], dropEffect: "" } };

it("adds photos dropped on a Node to it, and the walk behind does not open them", () => {
  const onPicked = vi.fn();
  render(<Panel onPicked={onPicked} />);
  const panel = screen.getByTestId("panel");
  fireEvent.dragOver(panel, drag);
  expect(screen.getByTestId("file-drop-veil").textContent).toContain("Drop to add to this Node");
  // The notes take a picture themselves: no card while it is held over them.
  const overNotes = createEvent.dragOver(screen.getByTestId("notes"), drag);
  overNotes.preventDefault();
  fireEvent(screen.getByTestId("notes"), overNotes);
  expect(screen.queryByTestId("file-drop-veil")).toBeNull();
  fireEvent.drop(panel, drag);
  expect(onPicked).toHaveBeenCalledExactlyOnceWith(["a.jpg", "b.heic"]);
  expect(behind).toHaveBeenLastCalledWith(true);
});

it("takes nothing from someone who can only look", () => {
  const onPicked = vi.fn();
  render(<Panel enabled={false} onPicked={onPicked} />);
  fireEvent.dragOver(screen.getByTestId("panel"), drag);
  expect(screen.queryByTestId("file-drop-veil")).toBeNull();
  fireEvent.drop(screen.getByTestId("panel"), drag);
  expect(onPicked).not.toHaveBeenCalled();
  expect(behind).toHaveBeenLastCalledWith(false);
});
