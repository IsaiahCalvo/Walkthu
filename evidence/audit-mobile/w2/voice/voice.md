# W2 probe 6 — voice / dictation

Local only. 390×844. **51392 ms**. Talk / live STT skipped (bills OpenAI; Survey `#2122` `#2195`). No dictation keyboard on this VM.

## What ran

| | Survey `/mobile` Audio note (`audio-note` flag) | Walkthru Expo web Record |
| --- | --- | --- |
| Mic granted | Insert → Audio note → Record. Bar **Recording 0:01**. | Dock **Record** → **0:01 Stop**. |
| Mic denied | Toast **Microphone access is off. Allow it for Survey in Settings to record audio.** | `Alert.alert("Microphone access is required…")` — **not painted** on Expo web. Record still there. Native copy is in `audioRecordingStartup.ts`. |
| Background (CDP `Page.setWebLifecycleState` frozen 900 ms) | Still **Recording 0:02**. No visibility handler. | Still **0:02 Stop**. `document.visibilityState` stayed `visible`. Native `AppState` stop-and-keep is `#634` (closed). iOS path sets `allowsBackgroundRecording` true. |
| Call sim (stop `getUserMedia` tracks) | Bar gone. Clip **0:02** ready to Insert. No “interrupted” copy. | No MediaStream in the expo-audio stub. Not simulated. |

Talk skipped. OS dictation not available in Chromium.
