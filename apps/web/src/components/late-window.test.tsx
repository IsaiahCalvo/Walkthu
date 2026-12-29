// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { lateWindow } from "./late-window";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast }));
afterEach(cleanup);

it("closes and says why when its code can't load, and opens once it can", async () => {
  const load = vi.fn<() => Promise<(props: { onClose: () => void }) => React.ReactNode>>();
  load.mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"));
  load.mockResolvedValueOnce(() => <p>The window</p>);
  const Late = lateWindow(load, "Couldn’t open OneDrive");
  const onClose = vi.fn();
  const first = render(<Late onClose={onClose} />);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/^Couldn’t open OneDrive\. /), "error");
  first.unmount();
  render(<Late onClose={onClose} />);
  expect(await screen.findByText("The window")).toBeTruthy();
  expect(onClose).toHaveBeenCalledOnce();
});
