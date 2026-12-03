import type { CurrentUser } from "@/lib/auth";
import { isCloudAiEnabled } from "@/lib/paid-ai-guard";
import {
  localTranscriptionConfigured,
  type TranscriptionReady,
} from "@/lib/transcription-ready";
import { TranscriptionReadyProvider } from "@/components/transcription-ready-context";
import { WebMcpMount } from "@/components/agent/webmcp-mount";
import { TabShellRouteGate } from "./tab-shell-route-gate";

type Props = {
  user: CurrentUser;
  isNightly?: boolean;
  /**
   * What the server can transcribe with. The web app passes the server's
   * answer from its bootstrap; in the browser `process.env` holds none of
   * these settings, so reading it there turned Transcribe off (#605).
   */
  transcriptionReady?: TranscriptionReady;
  children: React.ReactNode;
};

export function TabShellWrapper({ user, isNightly, transcriptionReady: given, children }: Props) {
  // Transcription runs on the server, so only it knows whether it can.
  const transcriptionReady = given ?? {
    cloud: isCloudAiEnabled(process.env),
    local: localTranscriptionConfigured(process.env),
  };
  return (
    <TranscriptionReadyProvider value={transcriptionReady}>
      {user.isGuest ? null : <WebMcpMount key={user.id} />}
      <TabShellRouteGate user={user} isNightly={isNightly}>
        {children}
      </TabShellRouteGate>
    </TranscriptionReadyProvider>
  );
}
