// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./tab-shell-route-gate", () => ({
  TabShellRouteGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { useTranscriptionReady } from "@/components/transcription-ready-context";
import type { CurrentUser } from "@/lib/auth";
import { TabShellWrapper } from "./tab-shell-wrapper";

function Probe() {
  const ready = useTranscriptionReady();
  return <span data-testid="ready">{JSON.stringify(ready)}</span>;
}

const user = { id: "u1", email: "person@example.com" } as unknown as CurrentUser;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

// #605: in the built web app the shell read the server's settings from the
// browser, found none, and turned Transcribe off.
describe("TabShellWrapper and Transcribe", () => {
  it("uses what the server said when it is given", () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "");
    render(
      <TabShellWrapper user={user} transcriptionReady={{ cloud: true, local: false }}>
        <Probe />
      </TabShellWrapper>,
    );
    expect(JSON.parse(screen.getByTestId("ready").textContent!)).toEqual({ cloud: true, local: false });
  });

  it("reads the server's own settings when rendered on the server", () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
    vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "");
    render(
      <TabShellWrapper user={user}>
        <Probe />
      </TabShellWrapper>,
    );
    expect(JSON.parse(screen.getByTestId("ready").textContent!)).toMatchObject({ cloud: true });
  });
});
