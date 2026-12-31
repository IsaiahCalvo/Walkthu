import { expect, it, vi } from "vitest";
import { fetchFile } from "./fetch-file";

const LINK = "https://files.example/plan.png?sig=1";

it("asks past the browser's kept answer when that one may not be read", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(new Response("ok"));
  expect(await (await fetchFile(LINK, {}, fetcher)).text()).toBe("ok");
  expect(fetcher.mock.calls).toEqual([[LINK, {}], [LINK, { cache: "reload" }]]);
});

it("asks once when the file answers, a refusal included", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
  expect((await fetchFile(LINK, {}, fetcher)).status).toBe(404);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("does not ask again once stopped", async () => {
  const stop = new AbortController();
  const fetcher = vi.fn().mockImplementation(async () => {
    stop.abort();
    throw new DOMException("stopped", "AbortError");
  });
  await expect(fetchFile(LINK, { signal: stop.signal }, fetcher)).rejects.toThrow("stopped");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("takes a web filter's page for no answer, so nothing keeps it as the file", async () => {
  for (const status of [200, 403]) {
    const fetcher = vi.fn().mockImplementation(async () => new Response("<html>Blocked</html>", { status, headers: { "content-type": "text/html; charset=utf-8" } }));
    await expect(fetchFile(LINK, {}, fetcher)).rejects.toThrow("Failed to fetch");
    expect(fetcher).toHaveBeenCalledTimes(2);
  }
});
