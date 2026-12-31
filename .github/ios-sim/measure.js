// Put into the real web app's page by stand-in-server.mjs (WEB_DIST), for the
// checks only an iPhone's Safari can answer (flows 6 and 7). It opens a
// six-page PDF on /try, then reports what the phone did, one line per event:
//
//   field  where the field being typed in sits once the keyboard is up, and
//          whether the page behind it moved
//   glide  how a flick ran on after the finger left, frame by frame
//   page   where page 1 sits, and whether it has any ink (a page opened a
//          second time must show again, at the same height)
//   tap    how long a tap took to reach the app
//   picked what the phone handed over for a picked photo, and whether it opens
//   got    the same file, the moment it came
//   photos how many pictures stand on the pages
//   start  the page began
//   words  the words of the text boxes on the pages
(() => {
  const report = (kind, data) =>
    fetch("/measure", { method: "POST", keepalive: true, body: JSON.stringify({ kind, ...data }) }).catch(() => {});
  addEventListener("error", (event) => report("error", { message: event.message, at: `${event.filename}:${event.lineno}:${event.colno}`, stack: String(event.error?.stack ?? "").slice(0, 600) }));
  report("start", {});
  // What the app itself says about a picture it could not open.
  const warn = console.warn;
  console.warn = (...said) => {
    warn(...said);
    if (/picture|photo/.test(String(said[0]))) report("said", { message: said.map(String).join(" "), cause: String(said.at(-1)?.cause ?? "") });
  };

  // Six Letter pages, each with its number and a frame.
  const sixPages = () => {
    const objects = ["<</Type/Catalog/Pages 2 0 R>>", null, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
    const kids = [];
    for (let page = 1; page <= 6; page += 1) {
      const ink = `BT /F 48 Tf 80 690 Td (Page ${page}) Tj ET 40 40 532 712 re S`;
      objects.push(`<</Length ${ink.length}>>stream\n${ink}\nendstream`);
      objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F 3 0 R>>>>/Contents ${objects.length} 0 R>>`);
      kids.push(`${objects.length} 0 R`);
    }
    objects[1] = `<</Type/Pages/Count 6/Kids[${kids.join(" ")}]>>`;
    let pdf = "%PDF-1.4\n";
    const offsets = objects.map((object, i) => {
      const at = pdf.length;
      pdf += `${i + 1} 0 obj${object}endobj\n`;
      return String(at).padStart(10, "0");
    });
    const xref = pdf.length;
    return `${pdf}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${at} 00000 n \n`).join("")}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  };

  const open = async () => {
    for (let i = 0; i < 100; i += 1) {
      // On a phone the file field is in the New / Import card.
      if (i % 10 === 5) document.querySelector("[data-testid=home-upload-button]")?.click();
      const input = document.querySelector("input[type=file]");
      if (input) {
        const files = new DataTransfer();
        files.items.add(new File([sixPages()], "Stand-in plan.pdf", { type: "application/pdf" }));
        input.files = files.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return report("open", { after: i * 100 });
      }
      await new Promise((done) => setTimeout(done, 100));
    }
    report("error", { message: "no file field on /try" });
  };
  // The stand-in sign-in is only good for the phone app's own calls: given to
  // the real web app, the page would find it empty and sign the phone out.
  // With no account there is none to give: Home stays as it opens (flow 1).
  if (window.__walkthruNativeShell?.signIn) return;
  delete window.__walkthruNativeShell;
  window.ReactNativeWebView?.postMessage(JSON.stringify({ v: 1, type: "ready" }));
  // An address that names a file brings that one back by itself: a fresh plan
  // over it would hide what a restart kept.
  if (location.pathname === "/try" && !/[?&]file=/.test(location.search)) addEventListener("load", open);

  const round = (value) => Math.round(value * 10) / 10;
  const typing = "input:not([type=file]):not([type=range]):not([type=checkbox]), textarea, [contenteditable]:not([contenteditable=false])";
  // An older Android web engine says nothing of the keyboard: the phone app
  // tells the page how much of it is covered.
  let tallest = 0;
  const field = (el, when) => {
    if (!el.isConnected || document.activeElement !== el) return;
    const box = el.getBoundingClientRect();
    const view = visualViewport;
    const told = parseFloat(document.documentElement.style.getPropertyValue("--phone-keyboard-inset")) || 0;
    const keyboardTop = Math.min(view.height, innerHeight - told);
    report("field", {
      when,
      label: el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.tagName,
      top: round(box.top - view.offsetTop),
      bottom: round(box.bottom - view.offsetTop),
      keyboardTop: round(keyboardTop),
      keyboard: round(tallest - keyboardTop),
      told,
      seen: round(view.height),
      pageShrank: tallest - innerHeight,
      pageMoved: round(view.offsetTop + scrollY),
    });
  };
  addEventListener("focusin", ({ target }) => {
    if (!target.matches?.(typing)) return;
    tallest = Math.max(tallest, innerHeight);
    for (const ms of [100, 300, 1200, 5000]) setTimeout(() => field(target, ms), ms);
  });

  // Where the pages sit, frame by frame, from the touch until they rest.
  let glide = null;
  addEventListener("touchstart", (event) => {
    if (glide) glide.stop("touched");
    const surface = event.target.closest?.(".survey-pdfjs-mobile-surface");
    if (!surface) return;
    const pages = surface.querySelector("[data-pdfjs-content]");
    const samples = [];
    let lifted = 0;
    let moved = 0;
    let held = 0;
    let quiet = 0;
    let frame = 0;
    const end = (why) => {
      cancelAnimationFrame(frame);
      glide = null;
      if (!lifted) return;
      const at = samples.findIndex((s) => s[0] >= lifted);
      const after = samples.slice(Math.max(0, at));
      const moving = after.filter((s, i) => i && (s[1] !== after[i - 1][1] || s[2] !== after[i - 1][2]));
      const last = moving.at(-1);
      report("glide", {
        why,
        fingerPx: round(Math.hypot(samples[Math.max(0, at)]?.[1] - samples[0][1], samples[Math.max(0, at)]?.[2] - samples[0][2])),
        glidePx: last ? round(Math.hypot(last[1] - after[0][1], last[2] - after[0][2])) : 0,
        glideMs: last ? round(last[0] - lifted) : 0,
        heldMs: round(held),
        worstFrameMs: round(Math.max(0, ...after.slice(1).map((s, i) => s[0] - after[i][0]))),
        path: after.filter((_, i) => i % 4 === 0).slice(0, 60).map((s) => [round(s[0] - lifted), round(s[1]), round(s[2])]),
      });
    };
    const tick = (now) => {
      const previous = samples.at(-1);
      const { left, top } = pages.getBoundingClientRect();
      samples.push([now, left, top]);
      const still = previous && previous[1] === left && previous[2] === top;
      quiet = still ? quiet + 1 : 0;
      if ((lifted && quiet > 20) || samples.length > 600) return end("rested");
      frame = requestAnimationFrame(tick);
    };
    glide = { stop: end, move: (at) => { moved = at; }, lift: (at) => { held = at - moved; lifted = performance.now(); quiet = 0; } };
    frame = requestAnimationFrame(tick);
  }, { capture: true, passive: true });
  addEventListener("touchmove", (event) => glide?.move(event.timeStamp), { capture: true, passive: true });
  addEventListener("touchend", (event) => { if (!event.touches.length) glide?.lift(event.timeStamp); }, { capture: true, passive: true });

  let seen = "";
  setInterval(() => {
    const canvas = document.querySelector('[data-page-number="1"] .survey-pdfjs-page-canvas');
    // Not while the app still lays the page out behind its "Opening" cover.
    if (!canvas?.width || !canvas.height || !canvas.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    const small = new OffscreenCanvas(64, 64).getContext("2d");
    small.drawImage(canvas, 0, 0, 64, 64);
    const pixels = small.getImageData(0, 0, 64, 64).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 128 && pixels[i] < 200) ink += 1;
    // Bare space between the plan's own area and the bottom bar.
    const room = document.querySelector("[data-phone-dock-room]");
    const bar = document.querySelector(".phone-viewer-dock");
    const gap = room && bar ? round(bar.getBoundingClientRect().top - (room.getBoundingClientRect().bottom - parseFloat(getComputedStyle(room).paddingBottom))) : 0;
    const now = { gap, file: new URLSearchParams(location.search).get("file"), top: Math.round(canvas.getBoundingClientRect().top), ink };
    if (JSON.stringify(now) !== seen) report("page", now);
    seen = JSON.stringify(now);
  }, 1000);

  document.addEventListener("click", ({ target }) => {
    if (target instanceof HTMLInputElement && target.type === "file") target.addEventListener("change", () => {
      // First as it came: a file with no size or kind is the phone's doing. The
      // app reads it now; this page looks only after, so the two never ask at once.
      for (const file of target.files ?? []) {
        void report("got", { name: file.name, type: file.type, size: file.size, age: Date.now() - file.lastModified });
        setTimeout(() => {
          void createImageBitmap(file).then(({ width, height }) => `${width}x${height}`, String)
            .then((opens) => report("picked", { name: file.name, type: file.type, size: file.size, age: Date.now() - file.lastModified, opens }));
        }, 4000);
      }
    }, { once: true, capture: true });
  }, true);
  let photos = 0;
  setInterval(() => {
    const now = document.querySelectorAll("svg[data-stroke-layer-page] image").length;
    if (now !== photos) report("photos", { count: now });
    photos = now;
  }, 500);
  let words = "";
  setInterval(() => {
    const now = [...document.querySelectorAll("svg[data-stroke-layer-page] foreignObject")].map((box) => box.textContent.trim()).filter(Boolean).join(" | ");
    if (now !== words) report("words", { now });
    words = now;
  }, 500);

  let down = 0;
  addEventListener("pointerdown", () => { down = performance.now(); }, true);
  addEventListener("click", ({ target }) => {
    const control = target.closest?.("button, [role=button], a, [role=radio], [role=tab]");
    if (control && down) report("tap", { label: control.getAttribute("aria-label") || control.textContent.trim().slice(0, 40), ms: round(performance.now() - down) });
  }, true);
})();
