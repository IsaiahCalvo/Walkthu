// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { downloadWalkthroughs, type DownloadNotice } from "./home-download";
import { useHomeToast, type HomeToast } from "./home-toast";

const saveBlob = vi.hoisted(() => vi.fn());
vi.mock("@/components/viewer/export-download", async (load) => ({
  ...(await load<typeof import("@/components/viewer/export-download")>()),
  saveBlob,
}));

const file = (name: string) =>
  new Response("x", { headers: { "content-disposition": `attachment; filename="${name}"` } });

let toast: HomeToast;
function Host() {
  const own = useHomeToast();
  useEffect(() => { toast = own; });
  return own.node;
}

describe("Home Download (E43)", () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); saveBlob.mockReset(); });

  it("says it is making the PDF, then that it is downloaded, in one toast", async () => {
    vi.useFakeTimers();
    render(<Host />);
    let answer: (response: Response) => void = () => {};
    const run = downloadWalkthroughs([{ id: "1", name: "Level 1.pdf" }], (notice) => toast.show(notice),
      () => new Promise((resolve) => { answer = resolve; }));
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(screen.getByRole("status").textContent).toBe("Making Level 1’s PDF…");
    await act(async () => { answer(file("Level 1.pdf")); await run; });
    expect(screen.getByRole("status").textContent).toBe("Downloaded the PDF");
    expect(saveBlob).toHaveBeenCalledWith(expect.anything(), "Level 1.pdf");
    await act(async () => { await vi.advanceTimersByTimeAsync(3_500); });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("counts several, names a picture a file, and says what failed", async () => {
    const said: string[] = [];
    const notify: DownloadNotice = (notice) => said.push(notice.text);
    const docs = [{ id: "1", name: "A" }, { id: "2", name: "B" }];
    await downloadWalkthroughs(docs, notify, async () => file("x.pdf"));
    expect(said).toEqual(["Making A’s PDF (1 of 2)…", "Making B’s PDF (2 of 2)…", "Downloaded 2 PDFs"]);
    said.length = 0;
    await downloadWalkthroughs([docs[0]], notify, async () => file("photo.jpg"));
    expect(said.at(-1)).toBe("Downloaded the file");
    await downloadWalkthroughs([docs[0]], notify, async () => new Response("", { status: 500 }));
    expect(said.at(-1)).toBe("Couldn’t download A. Try again.");
  });
});
