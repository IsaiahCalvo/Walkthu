import { useEffect, useRef, useState } from "react";
import { Linking, Share, Text } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTheme } from "@/appearance";
import { Button, SectionLabel } from "@/components/ui";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { documentShareState, listNodes, listNodeTypes, listNotes, type LocalWalkthrough } from "@/storage/localDatabase";
import { walkthroughWebLink } from "./walkthroughList";
import { nodeListText } from "./documentExport";

export function ShareExportActions({ walkthrough, userId }: { walkthrough: LocalWalkthrough; userId: string }) {
  const { type } = useTheme();
  const [status, setStatus] = useState<Awaited<ReturnType<typeof documentShareState>> | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const locked = useRef(false);
  const id = walkthrough.id;

  useEffect(() => {
    active.current = true;
    void documentShareState(userId, id).then(state => {
      if (active.current) setStatus(state);
    }).catch(() => {
      if (active.current) setMessage("Could not check sync. Reopen this menu to try again.");
    });
    return () => { active.current = false; };
  }, [id, userId]);

  async function run(action: "copy" | "share" | "web") {
    if (locked.current) return;
    locked.current = true;
    setMessage("");
    setBusy(true);
    try {
      if (action === "web") {
        const state = await documentShareState(userId, id);
        if (!active.current) return;
        setStatus(state);
        if (state.localOnly || (state.unsent && !status?.unsent)) return;
        const link = walkthroughWebLink(mobileAppUrl(), id, mobileReleaseChannel());
        await Linking.openURL(link + "?share=1");
        return;
      }
      const [nodes, types, notes] = await Promise.all([
        listNodes(id, userId), listNodeTypes(id, userId), listNotes(id, userId),
      ]);
      if (!active.current) return;
      const text = nodeListText(nodes, types, notes);
      if (!text) return setMessage("No nodes saved on this device yet.");
      if (action === "copy") {
        await Clipboard.setStringAsync(text);
        setMessage("Node list copied. Paste it into a spreadsheet.");
      } else {
        await Share.share({ message: text, title: walkthrough.name });
      }
    } catch {
      setMessage(action === "web" ? "Could not open Walkthru on the web." : "Could not export the node list. Try again.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <SectionLabel>On this device</SectionLabel>
      <Text style={type.body}>Includes locally saved tags, categories, locations and node notes. No photos or recordings.</Text>
      <Button label="Copy node list" disabled={busy} onPress={() => void run("copy")} />
      <Button label="Share node list" disabled={busy} onPress={() => void run("share")} />
      <SectionLabel>On the web</SectionLabel>
      <Text style={type.body}>Sign in to use the online copy for invites, marked PDFs, Excel, PowerPoint and cloud storage.</Text>
      {status?.localOnly ? (
        <Text accessibilityRole="alert" style={type.body}>This document is only on this device. Sync it to open online.</Text>
      ) : status?.unsent ? (
        <Text accessibilityRole="alert" style={type.body}>The web copy is missing changes from this device. Sync first for the latest version.</Text>
      ) : null}
      <Button label="Share or export on web" disabled={busy || !status || status.localOnly} onPress={() => void run("web")} />
      {message ? <Text accessibilityLiveRegion="polite" style={type.body}>{message}</Text> : null}
    </>
  );
}
