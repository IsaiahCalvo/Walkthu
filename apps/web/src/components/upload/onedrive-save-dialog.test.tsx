// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const browseDrive = vi.fn();
const saveToOneDrive = vi.fn();
const connectMicrosoft = vi.fn();
let connected = true;
let codeDone: () => void = () => {};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("./microsoft-code-box", () => ({
  MicrosoftCodeBox: ({ onDone }: { onDone: () => void }) => {
    codeDone = onDone;
    return <p>Code</p>;
  },
}));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  microsoftStatus: async () => ({ connected, email: "someone@example.com" }),
  browseDrive: (...args: unknown[]) => browseDrive(...args),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
  connectMicrosoft: (...args: unknown[]) => connectMicrosoft(...args),
}));

import { OneDriveSaveDialog, saveTypes } from "./onedrive-save-dialog";

const bytes = new Uint8Array([1, 2, 3]);
const PDF = [{ value: "pdf", label: "PDF", name: "Plan.pdf" }];
const empty = { folders: [], places: [], files: [] };

function show(props: Partial<Parameters<typeof OneDriveSaveDialog>[0]> = {}) {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const view = render(
    <OneDriveSaveDialog heading="Save to OneDrive" formats={PDF} makeFile={async () => bytes} onSaved={onSaved} onClose={onClose} {...props} />,
  );
  return { onSaved, onClose, ...view };
}
const button = (name: string) => screen.findByRole("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
const ready = () => waitFor(() => expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false));
const way = () => document.querySelector(".save-drive__way")!.textContent;
const rows = () => within(screen.getByRole("list", { name: "Folders" })).queryAllByRole("button").map((row) => row.textContent);

beforeEach(() => {
  window.localStorage.clear();
  connected = true;
  browseDrive.mockImplementation(async (_client: unknown, request: { folder?: string; folderLink?: string }) => {
    if (request.folderLink) return { ...empty, folder: "site:b!x:01ABC", name: "Projects" };
    if (request.folder === "") {
      return {
        ...empty,
        folders: ["Walkthru", "Jobs"],
        places: [
          { name: "Team folder", folder: "site:b!t:01T", kind: "shared" },
          { name: "SharePoint Sites", folder: "sharepoint:", kind: "sites" },
        ],
      };
    }
    if (request.folder === "sharepoint:") return { ...empty, places: [{ name: "Engineering", folder: "sharepoint:/engineering", kind: "sites" }] };
    if (request.folder === "sharepoint:/engineering") return { ...empty, places: [{ name: "Documents", folder: "site:drive:library" }] };
    return empty;
  });
  saveToOneDrive.mockResolvedValue({ name: "Plan.pdf", webUrl: "https://od.example/p" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("saves in OneDrive › Walkthru, or a folder of yours, and starts there the next time", async () => {
  const { onSaved, onClose } = show();
  await ready();
  expect(way()).toBe("OneDrive › Walkthru");
  await press("Change folder");
  await press("OneDrive");
  await button("Jobs");
  // Shared folders stand after your own; the sites have a button of their own.
  expect(rows()).toEqual(["Walkthru", "Jobs", "Team folder"]);
  await press("Jobs");
  await press("Save");
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ name: "Plan.pdf", webUrl: "https://od.example/p", place: "Jobs" }));
  expect(saveToOneDrive.mock.calls[0]![1]).toMatchObject({ name: "Plan.pdf", folder: "Jobs", bytes });
  expect(onClose).toHaveBeenCalled();
  cleanup();

  show();
  await ready();
  expect(way()).toBe("OneDrive › Jobs");
});

it("goes from a SharePoint site to its library, and asks the server for a site by name", async () => {
  show();
  await ready();
  await press("Change folder");
  await press("SharePoint");
  await button("Engineering");
  // A list of sites can't take a file.
  expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.input(screen.getByLabelText("Find a folder"), { target: { value: "eng" } });
  await waitFor(() => expect(browseDrive).toHaveBeenCalledWith(expect.anything(), { folder: "sharepoint:", search: "eng" }));
  await press("Engineering");
  await press("Documents");
  await press("Save");
  await waitFor(() => expect(saveToOneDrive.mock.calls[0]?.[1]).toMatchObject({ folder: "site:drive:library" }));
});

it("opens a shared folder's link, and turns away a link to a file", async () => {
  show();
  await ready();
  await press("Change folder");
  await press("Shared link");
  const link = screen.getByLabelText("Shared folder link");
  browseDrive.mockResolvedValueOnce({ ...empty, file: { name: "Plan.pdf", driveId: "d", itemId: "i", size: 1 } });
  fireEvent.input(link, { target: { value: "https://contoso.sharepoint.com/x/Plan.pdf" } });
  await press("Open");
  expect((await screen.findByRole("alert")).textContent).toBe("That link is to a file. Paste a link to a folder.");
  fireEvent.input(link, { target: { value: "https://contoso.sharepoint.com/sites/x/Projects" } });
  await press("Open");
  await waitFor(() => expect(way()).toBe("Projects"));
  await press("Save");
  await waitFor(() => expect(saveToOneDrive.mock.calls[0]?.[1]).toMatchObject({ folder: "site:b!x:01ABC" }));
});

it("asks about a name that is taken: Save a copy, or Overwrite", async () => {
  saveToOneDrive.mockResolvedValue({ error: "That name is taken.", code: "taken" });
  show();
  await ready();
  await press("Save");
  expect(await screen.findByText("That name is taken.")).toBeTruthy();
  await press("Save a copy");
  await button("Save a copy");
  await press("Overwrite");
  await waitFor(() => expect(saveToOneDrive).toHaveBeenCalledTimes(3));
  expect(saveToOneDrive.mock.calls.map(([, ask]) => (ask as { taken: string }).taken)).toEqual(["ask", "copy", "replace"]);
});

it("goes back to Walkthru when the folder has gone (#566)", async () => {
  saveToOneDrive.mockResolvedValueOnce({ error: "The OneDrive folder was moved or deleted.", code: "gone" });
  show();
  await ready();
  await press("Change folder");
  await press("OneDrive");
  await press("Jobs");
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toBe("That folder is gone. Save again to use Walkthru.");
  await press("Save");
  await waitFor(() => expect(saveToOneDrive).toHaveBeenCalledTimes(2));
  expect(saveToOneDrive.mock.calls[1]![1]).toMatchObject({ folder: "Walkthru" });
});

it("connects Microsoft first, by its tab or by a code typed here", async () => {
  connected = false;
  connectMicrosoft.mockResolvedValue({ ok: true });
  show();
  await press("Connect Microsoft");
  await ready();
  expect(connectMicrosoft).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Code").closest("[hidden]")).toBeTruthy();
  cleanup();

  show();
  await button("Connect Microsoft");
  act(() => codeDone());
  await ready();
});

it("asks to connect again when the sign-in has ended", async () => {
  saveToOneDrive.mockResolvedValueOnce({ error: "Connect Microsoft again.", code: "reconnect" });
  show();
  await ready();
  await press("Save");
  expect(await button("Connect Microsoft")).toBeTruthy();
});

// #564: Cancel closed the window while "Saving…", but the PDF still uploaded.
it("Cancel stops a save under way and reports nothing", async () => {
  let finish: (value: unknown) => void = () => {};
  saveToOneDrive.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  const { onSaved, onClose, rerender } = show();
  await ready();
  await press("Save");
  await waitFor(() => expect(saveToOneDrive).toHaveBeenCalled());
  const { signal } = saveToOneDrive.mock.calls[0]![1] as { signal: AbortSignal };
  await press("Cancel");
  expect(onClose).toHaveBeenCalled();
  rerender(<></>);
  expect(signal.aborted).toBe(true);
  await act(async () => finish({ name: "Plan.pdf", webUrl: null }));
  expect(onSaved).not.toHaveBeenCalled();
});

it("can't be closed while the live workbook is being made", async () => {
  let finish: (value: unknown) => void = () => {};
  const saveFile = vi.fn(() => new Promise<{ name: string; webUrl: null }>((resolve) => (finish = resolve as never)));
  const { onSaved, onClose } = show({ makeFile: undefined, saveFile });
  await ready();
  await press("Save");
  await waitFor(() => expect(saveFile).toHaveBeenCalledWith({ name: "Plan.pdf", folder: "Walkthru" }));
  expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Close" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => finish({ name: "Plan.pdf", webUrl: null }));
  expect(onSaved).toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
});

it("shows each file type in one word, with its ending by the name", () => {
  expect(saveTypes([{ value: "pptx", label: "PowerPoint (.pptx)", name: "Collier 1.5.pptx" }]))
    .toEqual([{ id: "pptx", label: "PowerPoint", name: "Collier 1.5", ending: ".pptx" }]);
});
