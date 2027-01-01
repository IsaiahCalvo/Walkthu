// The check that a person is signing in (KAL-1086). Survey's humanCheck.js runs
// it in a frame on a page; the phone app has no page, so the same address opens
// in a web view here. It stays out of sight until Cloudflare wants a press.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Pressable, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { makeStyles, useTheme } from "@/appearance";
import { fonts, radius } from "@/theme";
import { HUMAN_CHECK_PAGE, type AskHuman } from "../../../../web/src/vendor/survey-home/humanCheck.js";

/** As on the web: no press asked for and no answer, then the time for a press. */
const QUIET_MS = 25_000;
const PRESS_MS = 3 * 60_000;

/** What to draw while a check runs, and the `ask` for withHumanCheck(). */
export function useHumanCheck(): [ReactNode, AskHuman] {
  const [asked, setAsked] = useState<{ action: string; end: (pass: string) => void } | null>(null);
  const ask = useCallback<AskHuman>(({ action = "sign-in" }) => new Promise((resolve) => {
    setAsked({ action, end: (pass) => { setAsked(null); resolve(pass); } });
  }), []);
  return [asked ? <HumanCheck action={asked.action} onEnd={asked.end} /> : null, ask];
}

const isCheckPage = (url: string) => url.startsWith(HUMAN_CHECK_PAGE);
/** Android names the sender by its address alone, without the page. */
const CHECK_ORIGIN = HUMAN_CHECK_PAGE.slice(0, HUMAN_CHECK_PAGE.lastIndexOf("/"));
const fromCheckPage = (url: string) => url === CHECK_ORIGIN || url.startsWith(`${CHECK_ORIGIN}/`);

function HumanCheck({ action, onEnd }: { action: string; onEnd: (pass: string) => void }) {
  const { theme } = useTheme();
  const styles = useStyles();
  const [shown, setShown] = useState(false);
  const end = useRef(onEnd);
  end.current = onEnd;

  useEffect(() => {
    const timer = setTimeout(() => end.current(""), shown ? PRESS_MS : QUIET_MS);
    if (!shown) return () => clearTimeout(timer);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      end.current("");
      return true;
    });
    return () => {
      clearTimeout(timer);
      back.remove();
    };
  }, [shown]);

  function hear(text: string) {
    let said: { kalvoe?: unknown; pass?: unknown; failed?: unknown; show?: unknown } | null = null;
    try {
      said = JSON.parse(text);
    } catch {
      return;
    }
    if (said?.kalvoe !== "human-check") return;
    if (said.pass) onEnd(String(said.pass));
    else if (said.failed) onEnd("");
    else if (said.show) setShown(true);
  }

  // One tree, hidden or shown: a web view that moves starts its page again.
  return (
    <View
      style={[styles.ground, !shown && styles.hidden]}
      pointerEvents={shown ? "auto" : "none"}
      accessibilityViewIsModal={shown}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "yes" : "no-hide-descendants"}
    >
      <View style={styles.card}>
        <Text style={styles.words}>One quick check that you are a person.</Text>
        <WebView<object>
          source={{ uri: `${HUMAN_CHECK_PAGE}?action=${encodeURIComponent(action)}&theme=${theme}` }}
          textZoom={100}
          style={styles.page}
          containerStyle={styles.pageBox}
          scrollEnabled={false}
          setSupportMultipleWindows={false}
          // Cloudflare's own frame may load; nothing else takes the page's place.
          onShouldStartLoadWithRequest={(request) => request.isTopFrame === false
            || isCheckPage(request.url) || /^(about:|https:\/\/challenges\.cloudflare\.com\/)/.test(request.url)}
          onMessage={({ nativeEvent }) => { if (fromCheckPage(nativeEvent.url)) hear(nativeEvent.data); }}
          onError={() => onEnd("")}
          onHttpError={({ nativeEvent }) => { if (isCheckPage(nativeEvent.url)) onEnd(""); }}
          onContentProcessDidTerminate={() => onEnd("")}
          onRenderProcessGone={() => onEnd("")}
        />
        <Pressable accessibilityRole="button" onPress={() => onEnd("")} style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  ground: {
    position: "absolute" as const, top: 0, right: 0, bottom: 0, left: 0, zIndex: 2, padding: 12,
    alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: colors.dialogScrim,
  },
  hidden: { opacity: 0 },
  card: {
    width: "100%" as const, maxWidth: 334, padding: 16, gap: 12, borderRadius: 10, borderWidth: 1,
    borderColor: colors.rule, backgroundColor: colors.paper,
  },
  words: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: colors.ink },
  pageBox: { flex: 0, height: 65, width: "100%" as const },
  page: { backgroundColor: "transparent" },
  cancel: {
    alignSelf: "flex-start" as const, minHeight: 44, paddingHorizontal: 14, justifyContent: "center" as const,
    borderWidth: 1, borderColor: colors.edge, borderRadius: radius,
  },
  cancelText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  pressed: { backgroundColor: colors.pressed },
}));
