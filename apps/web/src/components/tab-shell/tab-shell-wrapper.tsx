import type { CurrentUser } from "@/lib/auth";
import { isCloudAiEnabled } from "@/lib/paid-ai-guard";
import { localTranscriptionConfigured } from "@/lib/transcription-ready";
import { TranscriptionReadyProvider } from "@/components/transcription-ready-context";
import { TabShellRouteGate } from "./tab-shell-route-gate";

type Props = {
  user: CurrentUser;
  isNightly?: boolean;
  children: React.ReactNode;
};

export function TabShellWrapper({ user, isNightly, children }: Props) {
  // Transcription runs on this server, so only it knows whether it can.
  const transcriptionReady = {
    cloud: isCloudAiEnabled(process.env),
    local: localTranscriptionConfigured(process.env),
  };
  return (
    <TranscriptionReadyProvider value={transcriptionReady}>
      <TabShellRouteGate user={user} isNightly={isNightly}>
        {children}
      </TabShellRouteGate>
    </TranscriptionReadyProvider>
  );
}
