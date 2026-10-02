# Survey picker source bridge

The five component/helper files are copied unchanged from Survey-BetaSafeS2/src. The bridge mounts the shared picker as a compact desktop popover in both prototype frames, with eight preset colors, so it respects the approved compact size. Fill and Border use the same tab configuration and match-fill cell as Survey's annotation picker. The source hash record is `../notes-canvas-study/survey-picker-source-checks.json`.

Build with `npm install` here, then from the Walkthru root:

```
scratchpad/blocksuite-lab/node_modules/.bin/esbuild scratchpad/survey-picker-build/bridge.jsx --bundle --minify --jsx=automatic --define:process.env.NODE_ENV='"production"' --outfile=scratchpad/notes-canvas-study/survey-color-picker.js
```

The prototype's `survey-color-picker.css` contains Survey's swatches.css plus the used values from styles/tokens.css on the popover host. The host adds only positioning and max viewport bounds. Source stays outside the published site; the compiled component and CSS are published.
