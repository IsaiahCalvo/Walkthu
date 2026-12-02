import { afterEach, describe, expect, it, vi } from "vitest";
import { handleServerRequest } from "./api-router";

// #605: the web app ran in the browser, which can't read the server's
// settings, so Transcribe was always off. The bootstrap now carries them.
async function bootstrap() {
  const res = await handleServerRequest(
    new Request("https://walkthru.kalvoe.com/api/_page-data/bootstrap"),
  );
  expect(res?.status).toBe(200);
  return (await res!.json()) as { transcriptionReady?: { cloud: boolean; local: boolean } };
}

describe("the web app's bootstrap", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("says when the server can transcribe in the cloud", async () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
    vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "");
    vi.stubEnv("WALKTHROUGH_WHISPER_BIN", "");
    vi.stubEnv("WHISPER_CPP_BIN", "");
    expect((await bootstrap()).transcriptionReady).toEqual({ cloud: true, local: false });
  });

  it("says when it can transcribe on its own machine", async () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "");
    vi.stubEnv("WALKTHROUGH_WHISPER_BIN", "/usr/bin/whisper");
    vi.stubEnv("WALKTHROUGH_WHISPER_MODEL", "/models/base.bin");
    expect((await bootstrap()).transcriptionReady).toEqual({ cloud: false, local: true });
  });
});
