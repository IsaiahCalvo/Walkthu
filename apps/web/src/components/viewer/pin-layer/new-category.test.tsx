// @vitest-environment jsdom
// KAL-1005: during a walk there was no way to make a Category. The Node
// card's Category list ends with "New Category".
import { useEffect, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { NodeTypeRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { addNodeTypeToRegistry } from "@/components/tab-shell/tab-shell-payload";
import { ViewerModeProvider } from "../viewer-mode";
import { NodeTypePicker } from "./node-type-picker";
import { saveNodeChange } from "./node-change-outbox";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/template-actions", () => ({ createWalkthroughNodeTypeAction: create }));
vi.mock("./node-change-outbox", () => ({ saveNodeChange: vi.fn(async () => ({ ok: true, updatedAt: "" })) }));

const camera: NodeTypeRecord = {
  id: "camera", name: "Camera", walkthrough_id: null, template_id: "t",
  color: "#000000", fill_color: "#ffffff", glyph: null, text_color: null,
  icon_storage_path: null, icon_mode: "inset", icon_offset_x: 0, icon_offset_y: 0, icon_scale: 1,
};

/** The walk's list as the app keeps it, and the Node's Category as the plan does. */
function Card() {
  const [walks, setWalks] = useState(
    () => new Map([["w", { id: "w", nodeTypes: [camera] } as unknown as WalkthroughDetails]]),
  );
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(
    () =>
      addWalkthroughEventListener("walkthrough.nodeType.created", ({ detail }) =>
        setWalks((now) => addNodeTypeToRegistry(now, detail.walkthroughId, detail.nodeType)),
      ),
    [],
  );
  return (
    <NodeTypePicker
      walkthroughId="w"
      nodeId="n"
      nodeTypeId={picked}
      nodeTypes={walks.get("w")!.nodeTypes}
      dispatch={(action) => {
        if (action.type === "NODE_TYPE_OPTIMISTIC") setPicked(action.nodeTypeId);
      }}
    />
  );
}

const list = () => screen.getByTestId("node-type-select") as HTMLButtonElement;
function askForName() {
  fireEvent.click(list());
  const last = screen.getAllByRole("option").at(-1)!;
  expect(last.textContent).toBe("New Category");
  fireEvent.click(last);
  return screen.getByRole("textbox", { name: "New Category name" });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("makes the Category in this walk, once, and picks it for the Node", async () => {
  create.mockResolvedValue({ ok: true, nodeTypeId: "intercom" });
  render(<Card />);
  const field = askForName();
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: " Intercom " } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.blur(field);

  await waitFor(() => expect(list().textContent).toBe("Intercom"));
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ walkthroughId: "w", name: "Intercom" }));
  expect(saveNodeChange).toHaveBeenCalledWith("w", "n", { nodeTypeId: "intercom" });
});

it("refuses a name the walk already has, and keeps the words", async () => {
  render(<Card />);
  const field = askForName();
  fireEvent.change(field, { target: { value: "camera" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect((await screen.findByRole("alert")).textContent).toBe(
    'This walkthrough already has a Category named "camera".',
  );
  expect((field as HTMLInputElement).value).toBe("camera");
  expect(create).not.toHaveBeenCalled();
});

it("says why when it can't be saved, and keeps the name to try again", async () => {
  create.mockRejectedValue(new Error("offline"));
  render(<Card />);
  const field = askForName();
  fireEvent.change(field, { target: { value: "Intercom" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect((await screen.findByRole("alert")).textContent).toBeTruthy();
  expect((field as HTMLInputElement).value).toBe("Intercom");
  expect(saveNodeChange).not.toHaveBeenCalled();
});

it("drops the name on Escape and leaves the Node card open", () => {
  render(<Card />);
  const field = askForName();
  fireEvent.change(field, { target: { value: "Intercom" } });
  // False: Escape was used here, so the card doesn't close on it.
  expect(fireEvent.keyDown(field, { key: "Escape" })).toBe(false);
  expect(list().textContent).toBe("No category");
  expect(create).not.toHaveBeenCalled();
});

it("isn't offered to someone who can only view", () => {
  render(<ViewerModeProvider value={{ mode: "readonly" } as never}><Card /></ViewerModeProvider>);
  fireEvent.click(list());
  expect(list().disabled).toBe(true);
  expect(screen.queryByRole("option", { name: "New Category" })).toBeNull();
});
