// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";
import { useGlobalWorkspaceAudioUrl } from "../viewer/pin-layer/use-global-workspace-audio-url";
import { DevelopmentRecordingUrlProvider } from "./recording-url-adapter";

vi.mock("@/app/actions/audio-actions", () => ({getSignedReadUrlForRecordingAction: vi.fn()}));
afterEach(() => {cleanup();vi.unstubAllEnvs();vi.clearAllMocks();});

it("uses the isolated recording fixture only outside production", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const resolve = vi.fn(async () => ({ok: true as const, signedReadUrl: "http://localhost:8766/audio.wav"}));
  const wrapper = ({children}: {children: ReactNode}) => <DevelopmentRecordingUrlProvider resolve={resolve}>{children}</DevelopmentRecordingUrlProvider>;
  const {result} = renderHook(() => useGlobalWorkspaceAudioUrl("fixture-recording"), {wrapper});
  await waitFor(() => expect(result.current.audioUrl).toBe("http://localhost:8766/audio.wav"));
  expect(getSignedReadUrlForRecordingAction).not.toHaveBeenCalled();
});

it("requires the ordinary authorized action in production even with a fixture provider", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.mocked(getSignedReadUrlForRecordingAction).mockResolvedValue({ok: false, reason: "Unauthorized"});
  const resolve = vi.fn(async () => ({ok: true as const, signedReadUrl: "http://localhost:8766/audio.wav"}));
  const wrapper = ({children}: {children: ReactNode}) => <DevelopmentRecordingUrlProvider resolve={resolve}>{children}</DevelopmentRecordingUrlProvider>;
  const {result} = renderHook(() => useGlobalWorkspaceAudioUrl("fixture-recording"), {wrapper});
  await waitFor(() => expect(result.current.audioError).toBe("Unauthorized"));
  expect(resolve).not.toHaveBeenCalled();
  expect(result.current.audioUrl).toBeNull();
});
