import { useLayoutEffect, useRef, useState } from "react";
import { Linking, Text } from "react-native";
import { useTheme } from "@/appearance";
import { Button } from "@/components/ui";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { readyForDocumentActions } from "@/storage/localDatabase";
import { walkthroughWebLink } from "../dashboard/walkthroughList";
import { activeAudioCapture } from "./activeAudioCapture";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type SheetTarget = { floorId: string; name?: string; assetId?: string | null; pageIndex: number; number: number; count: number };

// Display positions can differ between the phone's floor and the web's
// document-wide rail. The stable key also distinguishes copies and blanks.
function sheetQuery(target?: SheetTarget) {
  if (!target || !uuid.test(target.floorId) || !Number.isSafeInteger(target.pageIndex) ||
      target.pageIndex < 0 || target.pageIndex > 2147483647 || (target.assetId && !uuid.test(target.assetId))) return "";
  return `?sheet=${target.floorId}:${target.pageIndex}${target.assetId ? ":" + target.assetId : ""}`;
}

export function WebToolsActions({ userId, walkthroughId, waitForWrites, saving, target }: {
  target?: SheetTarget;
  userId: string;
  walkthroughId: string;
  waitForWrites: () => Promise<void>;
  saving: boolean;
}) {
  const { type } = useTheme();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<symbol | null>(null);
  const query = sheetQuery(target);
  useLayoutEffect(() => () => { request.current = null; }, []);

  async function open() {
    if (request.current || saving) return;
    const attempt = Symbol();
    request.current = attempt;
    setBusy(true);
    setMessage("");
    try {
      await waitForWrites();
      const ready = await readyForDocumentActions(userId, walkthroughId);
      if (request.current !== attempt) return;
      const audio = activeAudioCapture.getSnapshot();
      if (audio.active || audio.starting || audio.stopping) {
        setMessage("Finish recording before opening the web app.");
        return;
      }
      if (!ready) {
        setMessage("Sync all changes to this document before opening the web app. Close this panel, tap your picture at the foot of the rail, tap Retry now, then try again.");
        return;
      }
      await Linking.openURL(walkthroughWebLink(mobileAppUrl(), walkthroughId, mobileReleaseChannel()) + query);
    } catch {
      if (request.current === attempt) setMessage("Couldn’t open the web app. Check your saved changes and connection, then try again.");
    } finally {
      if (request.current === attempt) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <>
      {target ? <Text style={type.label}>{target.name ? target.name + " · " : ""}Page {target.number} of {target.count}</Text> : null}
      <Text style={type.body}>Sign in with the same account. {query
        ? "The browser opens this sheet if it’s still available. Select the mark again there."
        : "The browser opens the synced document. Choose your page there."}</Text>
      <Button label="Open document on web" disabled={saving || busy} onPress={() => void open()} />
      {saving || message ? <Text accessibilityLiveRegion="polite" style={type.body}>
        {saving ? "Finish saving your changes first." : message}
      </Text> : null}
      <Text style={type.label}>In the app</Text>
      <Text style={type.body}>Choose PDF text and shapes in Capture to copy text or arrange shapes across sheets in the same PDF. Tap a saved markup to comment.</Text>
      <Text style={type.label}>On the web</Text>
      <Text style={type.body}>Edit formatted text, add stamps and measurements, or change line display and scrolling in View.</Text>
    </>
  );
}
