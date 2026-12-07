// Nightly only ("you-are-here" flag). Pairs a WT-1 worn tracker, and starts and stops it
// with the walk recording. Simulated until the app has a development build with Bluetooth.
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  SimulatedTrackerTransport,
  TrackerPairing,
  TrackerSession,
  type PairingState,
  type TrackerTransport,
} from "@walkthrough/shared";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { openTrackerLog, type TrackerLogWriter } from "./trackerLogFile";
import { trackerSavedText } from "./trackerLogPayload";

type Props = {
  walkthroughId: string;
  /** True while the walk's master audio is recording; the tracker follows it. */
  recording: boolean;
  /** Real Bluetooth later (BlePlxTrackerTransport); simulated by default. */
  transport?: TrackerTransport;
};

function signalBars(rssi: number) {
  return rssi > -55 ? "▂▄▆█" : rssi > -65 ? "▂▄▆" : rssi > -75 ? "▂▄" : "▂";
}

export function TrackerCard({ walkthroughId, recording, transport: given }: Props) {
  const styles = useStyles();
  const transport = useMemo(() => given ?? new SimulatedTrackerTransport(), [given]);
  const pairing = useMemo(() => new TrackerPairing(transport), [transport]);
  const [state, setState] = useState<PairingState>(pairing.state);
  const sessionRef = useRef<TrackerSession | null>(null);
  const writerRef = useRef<TrackerLogWriter | null>(null);
  const stopping = useRef(false);
  const [, rerender] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    const off = pairing.subscribe(setState);
    return () => {
      off();
      void pairing.cancel();
    };
  }, [pairing]);

  useEffect(() => {
    if (state.step !== "paired" || sessionRef.current || !pairing.connection) return;
    // Records wait here until the walk's file is open, then go to it as they come. The file is
    // added to every few seconds, so a crash mid-walk loses seconds, not the walk.
    let held: Uint8Array[] | null = [];
    const s = new TrackerSession(transport, state.tracker.id, undefined, {
      keepAudio: false,
      // the tracker keeps its own copy of everything until told it is in the file
      ackSaved: true,
      onRaw: (record) => (held ? held.push(record) : writerRef.current?.push(record)),
    });
    sessionRef.current = s;
    // the session already holds these back to a few a second
    s.onChange(() => rerender((x) => x + 1));
    void openTrackerLog(walkthroughId, state.tracker.id, new Date(), {
      mark: () => s.lastDataSeq,
      onSaved: (seq) => void s.ack(seq).catch(() => {}),
    })
      .then(({ writer }) => {
        writerRef.current = writer;
        for (const r of held ?? []) writer.push(r);
      })
      .catch(() => {})
      .finally(() => (held = null));
    void s.connect(pairing.connection);
  }, [state, pairing, transport, walkthroughId]);

  useEffect(
    () => () => {
      void sessionRef.current?.close();
      void writerRef.current?.close();
    },
    [],
  );

  const session = sessionRef.current;

  // Follow the walk recording: start with it, stop and save with it.
  useEffect(() => {
    if (!session) return;
    if (recording && (session.state === "ready" || session.state === "stopped")) void session.start();
    if (!recording && !stopping.current && (session.state === "tracking" || session.state === "reconnecting")) {
      stopping.current = true;
      void session.stop().finally(() => (stopping.current = false)).then(async () => {
        const writer = writerRef.current;
        await writer?.flush();
        setSaved(trackerSavedText(session.counts.imu, !!writer?.allSaved));
      });
    }
  }, [recording, session, session?.state]);

  const battery = session?.status?.batteryPct ?? (state.step === "paired" ? state.tracker.batteryPct : null);

  return (
    <View style={styles.panel} testID="tracker-card">
      {/* Idle, it is one short row, so the plan keeps its room until a tracker is wanted. */}
      {state.step === "idle" ? (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={styles.title}>Worn tracker</Text>
            <Text style={styles.caption}>Switch it on and hold it near this device.</Text>
          </View>
          <Pressable style={({ pressed }) => [styles.small, pressed && styles.greyPressed]} onPress={() => pairing.startScan()}>
            <Text style={styles.primaryText}>Find tracker</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.title}>Worn tracker</Text>
      )}

      {state.step === "scanning" ? (
        <>
          <Text style={styles.body}>Looking… the closest one is on top.</Text>
          {state.found.map((t) => (
            <View key={t.id} style={styles.row}>
              <Text style={styles.bars}>{signalBars(t.rssi)}</Text>
              <Text style={styles.rowText}>
                {t.name}
                {t.batteryPct !== null ? ` · ${t.batteryPct}%` : ""}
              </Text>
              <Pressable style={({ pressed }) => [styles.small, pressed && styles.greyPressed]} onPress={() => void pairing.identify(t)}>
                <Text style={styles.primaryText}>Use this one</Text>
              </Pressable>
            </View>
          ))}
        </>
      ) : null}

      {state.step === "identifying" ? (
        <>
          <Text style={styles.body}>Are the lights on {state.tracker.name} blinking?</Text>
          <View style={styles.buttons}>
            <Pressable style={({ pressed }) => [styles.primary, pressed && styles.greyPressed]} onPress={() => void pairing.confirm()}>
              <Text style={styles.primaryText}>Yes, pair it</Text>
            </Pressable>
            <Pressable style={({ pressed }) => [styles.secondary, pressed && styles.secondaryPressed]} onPress={() => void pairing.cancel().then(() => pairing.startScan())}>
              <Text style={styles.secondaryText}>No</Text>
            </Pressable>
          </View>
        </>
      ) : null}

      {state.step === "pairing" ? <Text style={styles.body}>Pairing… your phone may ask you to confirm.</Text> : null}

      {state.step === "failed" ? (
        <>
          <Text style={styles.body}>Couldn&apos;t pair: {state.reason}</Text>
          <Pressable style={({ pressed }) => [styles.primary, pressed && styles.greyPressed]} onPress={() => pairing.startScan()}>
            <Text style={styles.primaryText}>Try again</Text>
          </Pressable>
        </>
      ) : null}

      {state.step === "paired" ? (
        <>
          <Text style={styles.body}>
            {state.tracker.name}
            {battery !== null ? ` · battery ${battery}%` : ""}
          </Text>
          <Text style={styles.caption}>
            {session?.state === "tracking"
              ? `Tracking · ${session.counts.imu} motion samples`
              : session?.state === "reconnecting"
                ? "Out of reach. The tracker keeps recording and catches up when it's back."
                : saved ?? "Ready. It starts and stops with the walk recording."}
          </Text>
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  panel: {
    backgroundColor: colors.paper,
    borderRadius: radius,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ruleStrong,
  },
  title: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkSoft },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.inkMuted },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  bars: { width: 40, color: colors.ink },
  rowText: { flex: 1, fontFamily: fonts.regular, color: colors.inkSoft },
  buttons: { flexDirection: "row", gap: 8 },
  grow: { flex: 1, gap: 2 },
  // Grey buttons, as Survey's phone uses for a step that isn't the main one on the screen.
  primary: {
    backgroundColor: colors.paperRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignSelf: "flex-start",
  },
  small: {
    backgroundColor: colors.paperRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  primaryText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  secondary: { borderWidth: 1, borderColor: colors.ruleStrong, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 10 },
  secondaryText: { fontFamily: fonts.medium, color: colors.ink },
  greyPressed: { backgroundColor: colors.pressedOnRaised },
  secondaryPressed: { backgroundColor: colors.pressed },
}));
