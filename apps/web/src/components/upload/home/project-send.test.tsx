// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const upload = vi.hoisted(() => vi.fn());
const whole = vi.hoisted(() => vi.fn());
vi.mock("@/lib/suite/suite-transfer", () => ({ uploadSuiteTransfer: upload, suiteTransferUrl: () => "https://survey.test/import" }));
vi.mock("@/lib/suite/project-job-file", () => ({ makeProjectJobFile: whole }));
vi.mock("@/lib/suite/job-file", () => ({ fetchJobFile: async (id: string) => ({ blob: new Blob([id]), name: null, left: "", notSent: "" }) }));
vi.mock("./project-data", () => ({ readProjectWalks: async () => [{ id: "w1", name: "Level 1" }, { id: "w2", name: "Level 2" }] }));

import { SEND_TOAST, SendProjectDialog, sendWalkTo } from "./project-send";

const project = { id: "p1", name: "Maple School" } as Parameters<typeof SendProjectDialog>[0]["project"];

beforeEach(() => {
  upload.mockReset().mockResolvedValue("t1");
  whole.mockReset().mockResolvedValue({ blob: new Blob(["all"]), warning: "" });
  vi.spyOn(window, "open").mockReturnValue(null);
});
afterEach(cleanup);

it("sends the whole project unless one document is picked", async () => {
  const onClose = vi.fn();
  render(<SendProjectDialog project={project} app="survey" toast={vi.fn()} onClose={onClose} />);
  const all = await screen.findByRole("radio", { name: "The whole project" });
  expect((all as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(whole).toHaveBeenCalledWith(project, expect.any(Function));
  expect(upload).toHaveBeenCalledWith(expect.objectContaining({ projectId: "p1", sourceId: "p1", title: "Maple School" }));
});

it("sends one picked document by itself", async () => {
  render(<SendProjectDialog project={project} app="plot" toast={vi.fn()} onClose={vi.fn()} />);
  fireEvent.click(await screen.findByRole("radio", { name: "Level 2" }));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(upload).toHaveBeenCalledWith(expect.objectContaining({ sourceId: "w2", title: "Level 2", targetApp: "plot" })));
  expect(whole).not.toHaveBeenCalled();
});

it("says what came of it in the place of the message before", async () => {
  const toast = vi.fn();
  upload.mockRejectedValue(new Error("no"));
  await sendWalkTo("plot", "p1", { id: "w2", name: "Level 2" }, toast);
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error", replaces: SEND_TOAST }));
  toast.mockClear();
  upload.mockResolvedValue("t1");
  await sendWalkTo("plot", "p1", { id: "w2", name: "Level 2" }, toast);
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ kind: "ok", replaces: SEND_TOAST }));
});
