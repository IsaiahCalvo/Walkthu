import { useEffect, useRef, useState } from "react";
import { Linking, Text } from "react-native";
import { useTheme } from "@/appearance";
import { Button, SectionLabel } from "@/components/ui";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";

const sources = [
  ["survey", "Survey"],
  ["plot", "Plot"],
  ["file", "File from this device"],
  ["drive", "Google Drive"],
  ["microsoft", "OneDrive / SharePoint"],
] as const;

type Source = (typeof sources)[number][0];

// Home imports validate the source before creating the document. Native
// floor upload only works after the parent document has already synced.
export function ImportDocumentOptions({ signal, onBlank, onOpened }: {
  signal: AbortSignal;
  onBlank: () => void;
  onOpened: () => void;
}) {
  const { type } = useTheme();
  const request = useRef<Source | null>(null);
  const [busy, setBusy] = useState<Source | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => () => { request.current = null; }, [signal]);

  async function start(source: Source) {
    if (signal.aborted || request.current) return;
    request.current = source;
    setBusy(source);
    setMessage("");
    const current = () => !signal.aborted && request.current === source;
    try {
      const network = await (await import("@react-native-community/netinfo")).default.fetch();
      if (!current()) return;
      if (network.isConnected === false || network.isInternetReachable === false) {
        setMessage("You’re offline. Reconnect and tap the source again, or create a blank document.");
        return;
      }
      const origin = mobileReleaseChannel() === "nightly" ? "https://walkthru-nightly.kalvoe.com" : mobileAppUrl();
      await Linking.openURL(new URL(`/?importSource=${source}`, origin).href);
      if (current()) onOpened();
    } catch {
      if (current()) setMessage("Couldn’t open Walkthru on the web. Check your connection and tap the source again.");
    } finally {
      if (current()) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  return <>
    <Button label="New document" kind="primary" onPress={onBlank} />
    <SectionLabel>Import on the web</SectionLabel>
    <Text style={type.body}>Sign in to Walkthru in your browser if asked. After importing, return to Documents and pull down to refresh.</Text>
    {message ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.body}>{message}</Text> : null}
    {sources.map(([source, label]) => (
      <Button key={source} label={busy === source ? "Opening…" : label}
        disabled={busy !== null} style={{ minHeight: 44 }} onPress={() => void start(source)} />
    ))}
  </>;
}
