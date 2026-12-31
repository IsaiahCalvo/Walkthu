#!/usr/bin/env bash
# The Android walk, run by android-sim.yml once the emulator is up.
set -uo pipefail
APP=$APP_ID
# After the walk the emulator is told to shut down. Now and then it says yes and
# never does, and the job sits there until its time runs out, every walk passed.
trap 'setsid -f bash -c "sleep 60; pkill -9 -f qemu-system" < /dev/null > /dev/null 2>&1' EXIT
adb root > /dev/null; adb wait-for-device
# A slow phone's own "isn't responding" box must not cover the app. Android
# reads this setting again only when the screen's settings change.
adb shell settings put global hide_error_dialogs 1
# The test phone counts as having a stylus: Android then covers the app with its
# own "Try out your stylus" card, once, in place of the keyboard.
adb shell settings put secure stylus_handwriting_enabled 0
adb shell settings put secure show_ime_with_hard_keyboard 1
# One of the phones is set to large text, as many people have it: the app's
# words, and the words on a plan, must keep their size.
[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" = 35 ] && adb shell settings put system font_scale 1.3
adb shell cmd uimode night no > /dev/null; adb shell cmd uimode night yes > /dev/null
# The phone reaches the machine's servers at its own 127.0.0.1.
# A test phone that drops off for a second forgets this, so ask again each time.
join() { adb wait-for-device; adb reverse tcp:4173 tcp:4173; adb reverse tcp:8081 tcp:8081; }
# The phone's own photo or file screen outlives the app that opened it: Back
# shuts it, or it lies over every later step.
fresh() { adb shell input keyevent 4; sleep 1; adb shell input keyevent 4; adb shell am force-stop $APP; }
join
adb install -r "$RUNNER_TEMP/app.apk"
# Expo Go's own floating Tools button stands over the app's Sign in: off, and
# its first-time card counted as read.
if [ "$APP" = host.exp.exponent ]; then
prefs=/data/data/$APP/shared_prefs
printf '%s' '<?xml version="1.0" encoding="utf-8"?><map><boolean name="isOnboardingFinished" value="true" /><boolean name="showFab" value="false" /><boolean name="showsAtLaunch" value="false" /></map>' > "$RUNNER_TEMP/menu.xml"
adb push "$RUNNER_TEMP/menu.xml" /data/local/tmp/menu.xml
adb shell "mkdir -p $prefs && cp /data/local/tmp/menu.xml $prefs/expo.modules.devmenu.sharedpreferences.xml && chown -R \$(stat -c %u:%g /data/data/$APP) $prefs && chmod 771 $prefs && chmod 660 $prefs/*.xml && restorecon -R $prefs"
fi
# A plan and a photo to pick, as if they had been downloaded and taken.
adb push .github/ios-sim/plan.pdf "/sdcard/Download/Site plan.pdf"
adb push .github/ios-sim/plan-page.jpg /sdcard/DCIM/Camera/IMG_0001.jpg 2> /dev/null || { adb shell mkdir -p /sdcard/DCIM/Camera; adb push .github/ios-sim/plan-page.jpg /sdcard/DCIM/Camera/IMG_0001.jpg; }
for f in "/sdcard/Download/Site plan.pdf" /sdcard/DCIM/Camera/IMG_0001.jpg; do
  adb shell "am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d 'file://$f'" > /dev/null
done
# The photo as the phone keeps it and as it hands it over: the same bytes.
md5sum .github/ios-sim/plan-page.jpg; adb shell "ls -ln /sdcard/DCIM/Camera; md5sum /sdcard/DCIM/Camera/IMG_0001.jpg"
adb shell "content query --uri content://media/external/images/media --projection _id:_data:_size:mime_type:width:height"
# Some test phones start with no internet, and then none comes back in flow 4.
online() { adb shell dumpsys connectivity | grep -q "NetworkAgentInfo.*&VALIDATED"; }
for i in $(seq 1 20); do
  online && break
  [ $((i % 7)) -eq 0 ] && adb shell "svc wifi disable; svc wifi enable; cmd wifi connect-network AndroidWifi open" > /dev/null
  sleep 3
done
online && echo "phone online after $i looks" || echo "phone has no internet"
# The phone's own log from here on: it keeps only the last seconds itself.
adb logcat -G 8M; adb logcat '*:I' > "$OUT/logcat.txt" 2>&1 &
adb shell dumpsys webviewupdate | grep -i "current webview" | tee "$OUT/device.txt"

failed=""
flows=(.github/android-sim/flows/*.yaml)
# What Expo Go cannot do: record with the screen off, start with no signal.
[ "$APP" = host.exp.exponent ] || flows+=(.github/android-sim/installed/*.yaml)
for flow in "${flows[@]}"; do
  name=$(basename "$flow" .yaml); d="$OUT/$name"; mkdir -p "$d"
  [[ "$failed" == *1-sign-in* ]] && continue
  for try in 1 2; do
    rc=0; join
    maestro test -e APP_ID="$APP" -e LINK="$LINK" --test-output-dir "$d" --debug-output "$d/debug" --flatten-debug-output "$flow" > "$d/out.txt" 2>&1 || rc=$?
    [ $rc -eq 0 ] && break
    cp "$d/out.txt" "$d/out-$try.txt"; adb exec-out screencap -p > "$d/end-$try.png"
    adb shell svc wifi enable; adb shell svc data enable
    [ $try -eq 1 ] && fresh
  done
  echo "== $name: exit $rc"; tail -30 "$d/out.txt"
  adb exec-out screencap -p > "$d/end.png"
  [ $rc -ne 0 ] && failed="$failed $name"
done
# Flow 6 takes a photo and picks one: the phone hands both over. "picked" only tells whether the file still opens 4 s later.
grep -E '"kind":"(got|said|picked|photos)"' "$OUT/measure.jsonl" | head -20
if [ "$(grep -c '"kind":"got"' "$OUT/measure.jsonl")" -lt 2 ]; then failed="$failed 6-photos"; fi
# Android can refuse the first photo picked after it starts, whatever app asks,
# and hands the same one over when it is picked again (the page says so). Expo Go
# has two picks and no camera, so one photo is enough there. The installed app,
# which people get, has a photo taken and two picks: it must show at least two.
want=2; [ "$APP" = host.exp.exponent ] && want=1
on_page=$(grep -oE '"kind":"photos","count":[0-9]+' "$OUT/measure.jsonl" | grep -oE '[0-9]+$' | sort -n | tail -1)
echo "photos on the page: ${on_page:-0}, at least $want wanted"
if [ "${on_page:-0}" -lt $want ]; then failed="$failed 6-photos-on-page"; fi
# Every tool of the web app with a finger, on the plan the flows above left open.
# The page is the same one in Expo Go and in the installed app.
if [[ "$APP" = host.exp.exponent && "$failed" != *1-sign-in* ]]; then
  # Two tries, as each flow above: a phone that drops its line to this machine
  # says "Couldn't open Walkthru", and only join gives the line back.
  for try in 1 2; do
    join
    fresh
    maestro test -e APP_ID="$APP" -e LINK="$LINK" --test-output-dir "$OUT/7-tools" .github/android-sim/flows/parts/try.yaml > "$OUT/7-open.txt" 2>&1 && break
    cp "$OUT/7-open.txt" "$OUT/7-open-$try.txt"
  done
  # Maestro reads the screen as a screen reader does. The old web engine on these
  # phones can end the page while one reads it, so it leaves before the walk.
  adb shell am force-stop dev.mobile.maestro; adb shell am force-stop dev.mobile.maestro.test
  OUT="$OUT/7-tools" APP_ID=$APP timeout 1200 node survey/.github/ios-sim/tools/run.mjs android | tee "$OUT/7-tools.txt"
  [ "${PIPESTATUS[0]}" -ne 0 ] && failed="$failed 7-tools"
fi
kill %1 2> /dev/null
if [ -n "$failed" ]; then echo "::error title=Android phone check::Failed:$failed"; exit 1; fi
