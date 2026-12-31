// The desktop app is one window on the live site, so sign-in, sharing and every
// server call work as they do on the web. What makes it work with no internet:
//  1. desktop-sw.js, a worker the site ships and only this app starts
//     (preload.cjs), keeps all of the site's files on this computer;
//  2. `site/`, a copy of the site inside the installer, for a computer that has
//     never been online with this app: it answers for the site's own address
//     until the worker has its files, then steps aside.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, screen, session, shell, systemPreferences } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const config = require("./app.config.cjs");
const { createBrowserSignIn, readAnswer } = require("./browserSignIn.cjs");
const { isAppUrl, windowMayShow, newWindow, browserUserAgent, isFinishPage, browserAddress, answeredPage, siteFile, fitScreen } = require("./policy.cjs");

// Tests point the packaged app at a site on their own machine.
const ORIGIN = process.env.KALVOE_DESKTOP_ORIGIN || config.origin;
const SITE_DIR = path.join(__dirname, "site");
const MAC = process.platform === "darwin";
const REACH_MS = 3000;

app.setName(config.name);
if (process.env.KALVOE_DESKTOP_PROFILE) app.setPath("userData", process.env.KALVOE_DESKTOP_PROFILE);
app.userAgentFallback = browserUserAgent(app.userAgentFallback, app.getName());

let win = null;

// ---- Window size and place, as it was left

const boundsFile = () => path.join(app.getPath("userData"), "window.json");
function savedBounds() {
  try {
    const saved = JSON.parse(fs.readFileSync(boundsFile(), "utf8"));
    const area = screen.getDisplayMatching(saved).workArea;
    // Left on a screen that is gone: start in the usual place.
    const seen = saved.x < area.x + area.width - 80 && saved.x + saved.width > area.x + 80
      && saved.y >= area.y - 20 && saved.y < area.y + area.height - 80;
    return { ...(seen ? { x: saved.x, y: saved.y } : {}), ...fitScreen(saved.width, saved.height, area), maximized: saved.maximized };
  } catch {
    return fitScreen(1440, 900, screen.getPrimaryDisplay().workArea);
  }
}
function saveBounds() {
  try {
    fs.writeFileSync(boundsFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
  } catch { /* it opens in the usual place next time */ }
}

// ---- The copy inside the installer

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json",
};
let servingCopy = false;

async function answerFromCopy(request) {
  if (!isAppUrl(request.url, ORIGIN) || request.method !== "GET" || new URL(request.url).pathname.startsWith("/api/")) {
    return net.fetch(request, { bypassCustomProtocolHandlers: true });
  }
  const file = siteFile(request.url);
  try {
    const bytes = await fs.promises.readFile(path.join(SITE_DIR, file));
    return new Response(bytes, { headers: { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" } });
  } catch {
    return new Response("", { status: 404 });
  }
}
const scheme = () => new URL(ORIGIN).protocol.slice(0, -1);
function serveCopy() {
  if (servingCopy || !fs.existsSync(path.join(SITE_DIR, "index.html"))) return false;
  servingCopy = true;
  protocol.handle(scheme(), answerFromCopy);
  return true;
}
function stopServingCopy() {
  if (!servingCopy) return;
  servingCopy = false;
  protocol.unhandle(scheme());
}

/** Does the site answer at all? A Wi-Fi with no internet can hang for minutes. */
async function siteAnswers() {
  if (!net.isOnline()) return false;
  try {
    const answer = await net.fetch(`${ORIGIN}/favicon.svg`, { cache: "no-store", signal: AbortSignal.timeout(REACH_MS) });
    return answer.ok;
  } catch {
    return false;
  }
}
const keptFlag = () => path.join(app.getPath("userData"), "files-kept");

// ---- The window

function openInBrowser(url) {
  void shell.openExternal(url).catch(() => {});
}

function guard(contents) {
  contents.on("will-navigate", (event) => {
    if (contents === win?.webContents && event.isMainFrame !== false && leavesForSignIn(event)) return;
    if (event.isMainFrame === false || windowMayShow(event.url, ORIGIN) || contents !== win?.webContents) return;
    event.preventDefault();
    if (newWindow(event.url, ORIGIN) === "browser") openInBrowser(event.url);
  });
  contents.setWindowOpenHandler(({ url }) => {
    const where = newWindow(url, ORIGIN);
    if (where === "browser") openInBrowser(url);
    if (where !== "popup") return { action: "deny" };
    return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { preload: undefined, sandbox: true } } };
  });
  contents.on("context-menu", (_event, params) => {
    if (!params.isEditable && !params.selectionText) return;
    const words = params.dictionarySuggestions.map((word) => ({ label: word, click: () => contents.replaceMisspelling(word) }));
    if (params.misspelledWord) words.push({ label: "Add to dictionary", click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
    Menu.buildFromTemplate([
      ...words, ...(words.length ? [{ type: "separator" }] : []),
      ...(params.isEditable ? [{ role: "cut" }] : []), { role: "copy" }, ...(params.isEditable ? [{ role: "paste" }] : []),
    ]).popup();
  });
}

// ---- Sign-in, in the person's own browser (KAL-1078)
// Google signs nobody in inside an app's window. The page asks for a way back to
// this computer (preload.cjs signInReturn) and leaves as it does on the web.
// That one step opens in the browser instead, while waiting.html stands in the
// window. The answer opens the page's own way back, with the secret it kept.

const WAITING = path.join(__dirname, "waiting.html");
const LEAVE_MS = 60_000;
/** The sign-in the page is about to leave for, then the one in the browser. */
let leaving = null;
let outside = null;

const signIn = createBrowserSignIn({
  appName: config.name,
  isFinishPage: (url) => isFinishPage(url, ORIGIN),
  openExternal: (url) => shell.openExternal(url),
  onAnswer: () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    app.focus({ steal: true });
    win.focus();
  },
});

/** Takes over a step the page makes for a sign-in, and the two buttons of waiting.html. */
function leavesForSignIn(event) {
  if (outside) {
    const to = new URL(event.url);
    if (to.protocol !== "file:") return false;
    event.preventDefault();
    if (to.searchParams.get("do") === "again") openInBrowser(outside.url);
    if (to.searchParams.get("do") === "cancel") signIn.cancel();
    return true;
  }
  const { backPage, until } = leaving ?? {};
  if (!backPage || Date.now() > until || isAppUrl(event.url, ORIGIN)) return false;
  leaving = null;
  event.preventDefault();
  void signInOutside(browserAddress(event.url), backPage);
  return true;
}

async function signInOutside(url, backPage) {
  const { webContents } = win;
  const from = webContents.getURL();
  const mine = { url };
  outside = mine;
  const look = await webContents.executeJavaScript("document.documentElement.dataset.theme").catch(() => "");
  await webContents.loadFile(WAITING, { query: { look: look || "", app: config.name } }).catch(() => {});
  // The person chose to stay with work that is not saved yet.
  const stayed = webContents.isDestroyed() || isAppUrl(webContents.getURL(), ORIGIN);
  if (stayed) signIn.cancel();
  const { url: answer } = stayed ? {} : await signIn.open(url).catch(() => ({}));
  if (outside === mine) outside = null;
  if (!stayed && !webContents.isDestroyed()) await webContents.loadURL(answer ? answeredPage(backPage, answer) : from).catch(() => {});
}

function listenForSignIns() {
  const fromApp = (event) => event.sender === win?.webContents && isAppUrl(event.senderFrame?.url ?? "", ORIGIN);
  const only = (channel, answer) => ipcMain.handle(channel, (event, value) => {
    if (!fromApp(event)) throw new Error("not the app");
    return answer(value);
  });
  only("sign-in-return", async (backPage) => {
    if (!isAppUrl(backPage, ORIGIN)) throw new Error("not the app's page");
    const { returnTo } = await signIn.start();
    leaving = { backPage, until: Date.now() + LEAVE_MS };
    return returnTo;
  });
  only("drive-start", async () => (await signIn.start()).back);
  only("drive-open", async (url) => {
    if (!windowMayShow(url, ORIGIN)) throw new Error("not a sign-in page");
    const { url: answer } = await signIn.open(url);
    return answer ? readAnswer(new URL(answer).searchParams)?.consent ?? null : null;
  });
  ipcMain.on("drive-cancel", (event) => { if (fromApp(event)) signIn.cancel(); });
}

async function createWindow() {
  const { maximized, ...bounds } = savedBounds();
  // The smallest window fits the largest screen, so its foot is never out of reach.
  const areas = screen.getAllDisplays().map((each) => each.workArea);
  const least = fitScreen(900, 600, { width: Math.max(...areas.map((each) => each.width)), height: Math.max(...areas.map((each) => each.height)) });
  win = new BrowserWindow({
    ...bounds,
    minWidth: least.width,
    minHeight: least.height,
    show: false,
    title: config.name,
    backgroundColor: "#131315",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      additionalArguments: [`--app-origin=${ORIGIN}`],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  if (maximized) win.maximize();
  win.once("ready-to-show", () => win?.show());
  // On a Wi-Fi with no internet the first page takes seconds: the empty window says the app is starting.
  setTimeout(() => { if (win && !win.isVisible()) win.show(); }, 1000);
  win.on("close", saveBounds);
  win.on("closed", () => {
    win = null;
    signIn.cancel();
    // A sign-in or print window left open would keep the app running with no window to come back to.
    for (const other of BrowserWindow.getAllWindows()) other.destroy();
  });

  const contents = win.webContents;
  // The site asks before it is closed with work it has not saved.
  contents.on("will-prevent-unload", (event) => {
    const leave = dialog.showMessageBoxSync(win, {
      type: "question", buttons: ["Leave", "Stay"], defaultId: 1, cancelId: 1,
      message: "Leave now?", detail: "Some of your changes may not be saved yet.",
    }) === 0;
    if (leave) event.preventDefault();
  });
  // Nothing kept and no answer: open the copy that came with the installer.
  contents.on("did-fail-load", (_event, code, _text, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || !win) return;
    if (serveCopy()) void contents.loadURL(isAppUrl(url, ORIGIN) ? url : `${ORIGIN}/`).catch(() => {});
    else win.show();
  });

  if (!fs.existsSync(keptFlag()) && !(await siteAnswers())) serveCopy();
  if (win) await contents.loadURL(`${ORIGIN}/`).catch(() => {});
}

// ---- Menu

function buildMenu() {
  const help = {
    role: "help",
    submenu: [
      { label: `${config.name} on the web`, click: () => openInBrowser(config.origin) },
      { label: "Check for updates", click: () => void checkForUpdate({ asked: true }) },
    ],
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(MAC ? [{ role: "appMenu" }] : [{ label: "File", submenu: [{ role: "quit" }] }]),
    { role: "editMenu" },
    { label: "View", submenu: [{ label: "Reload", click: () => win?.webContents.reload() }, { role: "togglefullscreen" }] },
    { role: "windowMenu" },
    help,
  ]));
}

// ---- Updates of this shell. The app inside it updates itself with the site.

async function checkForUpdate({ asked = false } = {}) {
  if (!app.isPackaged) return;
  const tell = (message, detail, buttons = ["OK"]) => dialog.showMessageBox(win ?? undefined, { type: "info", message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1 });
  try {
    const { autoUpdater } = require("electron-updater");
    // Windows installs it when the app is closed. macOS only lets a signed app
    // replace itself, so there the person downloads the new one.
    autoUpdater.autoDownload = !MAC;
    autoUpdater.autoInstallOnAppQuit = !MAC;
    const found = await autoUpdater.checkForUpdates();
    if (!found?.isUpdateAvailable) {
      if (asked) await tell(`${config.name} is up to date`);
      return;
    }
    if (!MAC) {
      if (asked) await tell(`${config.name} ${found.updateInfo.version} is downloading`, `It installs when you close ${config.name}.`);
      return;
    }
    const { response } = await tell(`${config.name} ${found.updateInfo.version} is ready`, `Download it, then drag it to Applications in place of this one.`, ["Download", "Later"]);
    if (response === 0) openInBrowser(config.releases);
  } catch (error) {
    console.warn("[desktop] update check failed:", error?.message || error);
    if (asked) await tell("Couldn’t check for updates", "Check your connection and try again.");
  }
}

// ---- Start

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return void createWindow();
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on("web-contents-created", (_event, contents) => guard(contents));
  ipcMain.on("files-kept", (event) => {
    if (!isAppUrl(event.senderFrame?.url ?? "", ORIGIN)) return;
    stopServingCopy();
    try { fs.writeFileSync(keptFlag(), ""); } catch { /* asked again next time */ }
  });
  listenForSignIns();
  app.whenReady().then(() => {
    // Chromium writes cookies up to 30 seconds late: a computer that switches off before that signs the person out.
    const { cookies } = session.defaultSession;
    let writing;
    cookies.on("changed", () => {
      clearTimeout(writing);
      writing = setTimeout(() => void cookies.flushStore().catch(() => {}), 300);
    });
    // The same for what the page keeps in localStorage, where work done with no internet waits to be sent.
    // Chromium writes that 5 to 60 seconds late; with nothing new this does nothing.
    setInterval(() => session.defaultSession.flushStorageData(), 2000);
    const allowed = new Set(["media", "clipboard-read", "clipboard-sanitized-write", "fullscreen", "fileSystem", "geolocation", "storage-access", "persistent-storage", "window-management"]);
    session.defaultSession.setPermissionRequestHandler(async (contents, permission, done, details) => {
      const url = details.requestingUrl || contents?.getURL() || "";
      if (!allowed.has(permission) || !windowMayShow(url, ORIGIN)) return done(false);
      if (permission === "media" && MAC) {
        for (const kind of details.mediaTypes ?? []) {
          if (!(await systemPreferences.askForMediaAccess(kind === "video" ? "camera" : "microphone"))) return done(false);
        }
      }
      return done(true);
    });
    buildMenu();
    void createWindow();
    setTimeout(() => void checkForUpdate(), 15_000);
    setInterval(() => void checkForUpdate(), 24 * 60 * 60 * 1000);
    app.on("activate", () => { if (!win) void createWindow(); });
  });
  app.on("window-all-closed", () => { if (!MAC) app.quit(); });
}
