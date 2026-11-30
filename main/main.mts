// The app: the agent inbox. Electron shell around a keyboard-first renderer, a
// file-derived store, and a supervisor of headless sessions.

import { app, BrowserWindow, Menu, Notification, clipboard, crashReporter, dialog, ipcMain, nativeImage, net, powerMonitor, protocol, screen as electronScreen, shell, session, safeStorage, systemPreferences } from 'electron';
import './no-default-menu.mts';
import type { ContextMenuParams, MenuItemConstructorOptions, WebContents } from 'electron';
import { WEBSITE_PARTITION } from '../shared/websites.mts';
import { isAppWindow, onlyTheAppsOwnPagesAsk, websitesAskForLittle } from './page-permissions.mts';
import * as workItemsDisk from './store/work-items.mts';
import { createTeamService, teamStateFile } from './team/index.mts';
import type { TeamSession } from './team/index.mts';
import { startConnections } from './connections/start.mts';
import { roomsSetup } from './team/room-setup.mts';
import { matesForTheTeam } from './teammate-reach.mts';
import { alphaFeatures, multiplayerWasOff } from './settings.mts';
import { loadCloudConfig, supabaseSession } from './team/session.mts';
import { liveAddress } from './team/live-room.mts';
// MY WORKSPACE IS NOT A TEAM FEATURE ANY MORE (w-f8d123be62), even though it
// still lives in the team folder next to the sharing rules it has to obey.
import { ensurePersonalProject } from './team/projects.mts';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { configDir, loadConfig, saveConfig } from './config.mts';
import { installMenu, applyZoom, announceZoom, requestFind, sizeTheAppWindowWith } from './menu.mts';
import { keepTheAppSizedForItsScreen, openingSize } from './app-size.mts';
import { zoomDeltaFor } from './zoom-keys.mts';
import { copySelection } from './copy-selection.mts';
import { screenDetailFor } from './screen-detail.mts';
import { Store } from './store.mts';
import { carryMovedStoreMachinery, storeRootEnv } from './store/home.mts';
import { keepAnswerModesIn } from './answer-modes.mts';
import { Supervisor } from './supervisor.mts';
import { SHIP_SETTINGS_ENV, shipSettingsFile } from './ship-queue.mts';
import { gitHubPushSignIn } from './github-push-sign-in.mts';
import { runHostWorksOn } from './run-host.mts';
import { startCodexWatch } from './codex-watch.mts';
import { followChatsFor } from './chat-follow.mts';
import { watchNewChatsFor } from './new-chats-watch.mts';
import { readCodexThreadsOffThread } from './chat-reader.mts';
import { appSessionFolders } from './agent-homes.mts';
import { registerIpc } from './ipc.mts';
import { stallWatch } from './stall-watch.mts';
import { windowLagCollector } from './window-lag.mts';
import { ownUseReader } from './own-use.mts';
import { sendLastDaysHealth } from './health-day.mts';
import { setupFreezeCounter } from './setup-freezes.mts';
import { startFreezeRecorder } from './freeze-recorder.mts';
import { startMemoryRecorder } from './memory-recorder.mts';
import { threadHeaps } from './thread-heaps.mts';
import { FreezeWatch } from './freeze-watch.mts';
import { applyThrough, phoneDevice } from './phone-inbox.mts';
import type { PhoneChannel } from './phone-inbox.mts';
import { answerWhatOnlyTheWindowAnswered } from './serve.mts';
import type { CollectingIpcMain, IpcHandler } from './serve.mts';
import { carryHerBriefsAcross, joinMessageRules, setAsideShippedMessageRules, unifyAgentInstructions } from './instruction-settings.mts';
import * as approvals from './approvals.mts';
import { recoveryToast } from '../shared/recovery.mts';
import { CHORD_ANSWERS, chordLands } from '../shared/card-settles.mts';
import { phoneWaitsOf } from '../shared/phone-snapshot.mts';
import { teammatesOn } from '../shared/teammates.mts';
import { dataFolderName, isNewUserBuild } from '../shared/side-build.mts';
import { runningAsAFreshUser } from '../shared/fresh-user-home.mts';
import { runningAsADemo } from '../shared/demo-world.mts';
import { newUserTitle, newUserWindow } from './new-user-window.mts';
import { tintWindowButtons, windowFrame } from './window-buttons.mts';
import { openFreshUser } from './fresh-user.mts';
import { installCrashReports, report as reportCrash, reportFromRenderer, pending as pendingCrashes, setTransport } from './crash-report.mts';
import { keepThePageAlive } from './when-the-page-stops.mts';
import { recordBlankPages } from './blank-page.mts';
import { createAnalytics, createDailyCount } from './analytics.mts';
import { createUpdater } from './updater.mts';
import { quitStep, flushBeforeQuit, quitThenExit } from './quit-sequence.mts';
import { askBeforeClosingWhileWorking } from './close-while-working.mts';
import { createPlace } from '../shared/where-it-runs-from.mts';
import { createSourceUpdater } from './source-updater.mts';
import { learnShellDataDirs, recoverShellPath } from './shell-path.mts';
import { openForThePerson } from './opens-a-program.mts';
import { installNotifier } from './notify.mts';
import { createCornerTag } from './corner-tag.mts';
import { loadLiquidGlass } from './liquid-glass.mts';
import { DOC_SCHEMES, DocGrants, docPath, servedApart } from './doc-scheme.mts';
import { quietTheFramesScrollbars } from './frame-scrollbars.mts';
import { letLocalAppsShowInThePane } from './local-app-frames.mts';
import { hardenAttachedWebview } from './webview-guard.mts';
import { leavesTheApp } from './app-window-stays.mts';
import { IMG_SCHEMES, imgPath, mediaResponse, mediaType, servable } from './img-scheme.mts';
import { hotWindowVerdict, storeHasWork } from './dev-window.mts';
import { writeHeldThenReload } from './write-before-reload.mts';
import { answerDraftCopy } from './draft-copy.mts';
import { IS_SHE_TYPING_IN_THE_PAGE, theAppKeepsThisInput, theAppKeepsThisLetterInAPage } from '../shared/artifact-keys.mts';
import { NAME, Name, WAS } from '../shared/product-name.mjs';
import { APP_USER_MODEL_ID } from '../shared/app-user-model-id.mts';
import { JOIN_SCHEME, ourLink, threadFromAppLink, tokenFromLink } from '../shared/room-links.mts';
import { fileLinkToken } from './bring-shared-file.mts';
import { getMic } from './mic.mts';
import { openInBrowser } from './open-in-browser.mts';
import type { IpcConfig } from './ipc.mts';
import type { CornerTagConfig } from './corner-tag.mts';
import type { AnalyticsConfig } from './analytics.mts';

type AppConfig = IpcConfig & CornerTagConfig & AnalyticsConfig;

// HOW LONG TO WAIT AFTER THE LID OPENS, and the wait is for the network rather
// than for the wake. `powerMonitor`'s resume event fires while wifi is still
// coming back, and a session resumed into a dead network dies in about a
// second, which the supervisor reads as a fast exit: three of those strike the
// subscription and arm a fleet-wide spawn cooldown of up to thirty minutes. So
// the repair would take the fleet down with it.
const WAKE_SETTLE_MS = Number(process.env.ZERO_WAKE_SETTLE_MS ?? 8000);

// THE DOCUMENT PANE'S OWN ORIGIN. This has to be said before the app is ready
// or the scheme is not a standard one, and a page served under a non-standard
// scheme has no origin for its own pictures to be same-origin with. `secure`
// keeps it out of the mixed-content rules; the grants in doc-scheme.mts are
// what decide the pane may read a given file.
//
// THE SECOND ONE IS WHERE THE APP'S OWN PICTURES COME FROM: a pasted thumbnail
// and every screenshot in a message. They used to be file:// urls, which a
// dev-served window may not load, so the app she uses all day drew a broken
// image for every one of them.
//
// EVERY SPELLING THIS APP HAS USED IS REGISTERED, not only today's. A url on
// either scheme is stored: a product's logo is kept in the store as one, and
// every picture in a message she was sent months ago is one. An unregistered
// scheme does not degrade, it fails to load, so the old names stay served.
protocol.registerSchemesAsPrivileged([...DOC_SCHEMES.map((scheme) => ({
  scheme,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
})), ...IMG_SCHEMES.map((scheme) => ({
  // `corsEnabled` IS WHAT LETS A COPIED MESSAGE CARRY THE PICTURE ITSELF.: a
  // picture on this scheme taints a canvas like any other cross-origin image,
  // so the copy handler in the window could not read one back to put on the
  // clipboard, and a message copied into an email arrived with a dead url
  // where the screenshot was. With this flag, the header the handler sends and
  // `crossOrigin` on the <img>, a canvas reads it cleanly. MEASURED, all three
  // needed: without the flag the same <img> never loads at all, and without
  // `crossOrigin` the canvas throws SecurityError.
  scheme,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
}))]);

// A local file answered so the window asks again next time instead of reusing
// what it drew before. Why, measured, is at the page scheme's handler below.
function noStore(res: Response, extra: Record<string, string> = {}) {
  const headers = new Headers(res.headers);
  headers.set('cache-control', 'no-store');
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

// Which folders that scheme may read from. Filled in when the pane resolves a
// document (main/ipc.mts) and empty until then, so nothing is readable until
// she opens something.
const docGrants = new DocGrants();

// The picture scheme's roots, as a function so it reads the live store. Nothing
// is servable until the window has been built, which is the same shape as the
// grants above: an empty list is a closed door, never an open one.
let imageRoots: () => string[] = () => [];
// A picture or film kept in the cloud, brought back to where it was (main/files-cloud.mts).
let comeBackAt: ((file: string) => Promise<boolean>) | null = null;
const COME_BACK_WAIT_MS = 60_000;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(__dirname, '..');

// A SIDE BUILD IS STILL AGENTBOX, AND IT HAS TO BE, OR TWO SUPERVISORS RUN.
// `scripts/pack-side.mjs` packs this branch as its own bundle, "the app Rest",
// so a build she is trying out for a few days sits beside the real one in
// Finder instead of overwriting it. The bundle is separate; the DATA FOLDER
// must not be, and shared/side-build.mts is where that rule and its reasons
// live. This has to happen before ANYTHING reads a path, because everything
// downstream keys off app.getName, the single-instance lock at the foot of
// this file included.
// THE TEAM VERSION RUNS BESIDE THE ONE IN USE TODAY (2026-10-01). Run from
// source, this checkout is named exactly like the solo app, so it would read
// her data folder, take her single-instance lock and quit on the spot. A
// profile (`AGENTBOX_PROFILE=team npx electron .`) gives it a name of its own,
// and with the name a data folder and a lock of its own. Letters, digits and
// dashes only, and never a space: "agentbox team" reads as a side build, and
// side builds share the real data folder on purpose.
const PROFILE = String(process.env.AGENTBOX_PROFILE ?? '').trim().replace(/[^a-z0-9-]/gi, '');
if (PROFILE) app.setName(`${NAME}-${PROFILE}`);
if (dataFolderName(app.getName()) !== app.getName()) app.setName(dataFolderName(app.getName()));
// Before any window or notification: Windows groups and names both by this id.
if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID);

// "ASTRAL NEW USER" IS A STRANGER EVERY TIME IT OPENS.
//
// So this build does to itself what the ⌘K row does to the real one: it opens a
// second copy inside a brand new throwaway home, with Claude Code and its login
// linked through and nothing else of hers, then gets out of the way. Every
// launch is a person who has never opened Agentbox, on a bundle whose
// permission history is its own (`ac.agentbox.newuser`), which is what makes
// the first-run permission panels testable at all. Quitting it and opening it
// again starts over from zero on purpose.
//
// BEFORE ANY PATH IS READ, like the rename above: the copy that hands over must
// never take a lock, write a crash folder or read a config in her real home.
if (isNewUserBuild(app.getName()) && !runningAsAFreshUser()) {
  const opened = openFreshUser({ withAgents: true, packaged: app.isPackaged });
  if (!opened.ok) dialog.showErrorBox(`${Name} new user could not start`, opened.error ?? 'No reason was given.');
  app.exit(0);
}

// THE APP IS CALLED POWERUP NOW, AND CHROMIUM NAMES ITS DATA FOLDER AFTER THE
// APP. So the rename alone would have pointed this machine at an empty
// ~/Library/Application Support/Powerup and lost every renderer setting she has
// ever chosen: her look (theme and skin), her zoom, her project order. Nothing
// is moved here, because moving 1.3 GB of somebody's folder is a way to lose
// it. A copy that already has an older folder and no the app one keeps reading
// the older one, forever; a fresh install has neither and gets Powerup.
//
// THE LIST IS NEWEST FIRST AND IT GREW BY ONE ON 2026-09-04. This was written
// for the app -> the app and would have silently failed the second rename: every
// existing user's folder is called the app, not the app, so a bare the app check would
// have found nothing and handed them an empty Powerup. Whoever renames this app
// a third time adds one entry here and nothing else.
// A profile never falls back to an older folder: an older folder is hers.
if (!PROFILE) try {
  const named = path.join(app.getPath('appData'), app.getName());
  if (!fs.existsSync(named)) {
    // THESE ARE HISTORY AND NOT COPY. They are the folder names this app has
    // had, and a rename sweep that "helpfully" moves one of them to the current
    // name deletes the only reason this loop exists. scripts/rename-to-powerup
    // protects this line by name for exactly that reason; it rewrote it once.
    for (const was of WAS) {
      const legacy = path.join(app.getPath('appData'), was);
      if (legacy !== named && fs.existsSync(legacy)) { app.setPath('userData', legacy); break; }
    }
  }
} catch {}

// WHERE THE APP'S OWN WRITABLE STATE LIVES. Running from source it is the
// checkout, which is what every session and every test already assumes. Inside
// a packaged .app it cannot be: the bundle is signed, read-only in practice,
// and a write into it breaks the signature that notarisation just bought. So
// zero.config.json moves to the user's data folder when packaged, and nothing
// else does — the briefs we ship, the worker permissions and the renderer are
// read-only and stay in the bundle.
//
// AND A THROWAWAY COPY GETS THE USER DATA FOLDER WHATEVER IT WAS STARTED FROM,
// because a throwaway home moves that folder and does not move the checkout.
// `configDir` in main/config.mts is the whole rule and says what she saw when
// it was missing.
const dataDir: string = configDir({ appDir, userData: app.getPath('userData'), packaged: app.isPackaged } as Parameters<typeof configDir>[0]);

// AND WHERE WHAT SHE TYPES LIVES, WHICH IS NEVER THE CHECKOUT (w-3dc46f3a67,
// 2026-09-21). Her standing instructions and her writing rules used to be
// `dataDir/briefs`, so on her own machine, running from source, they were files
// in the git repository the whole fleet works in. Her report: ⌘K could not find
// the box by the word she types, and when we went looking the file's entire
// history was four agent commits with nothing of hers in any of them. A rules
// file inside the folder every worker may `git checkout` is a rules file an
// agent can undo by accident, silently, and she has no way to see it happen.
//
// This is the same folder a packaged build already used, so there is now ONE
// place her instructions live whichever way the app was started, and the copy
// below carries the text there once. What we SHIP still comes from appDir: the
// worker brief and the finishing rules are read from her folder first and the
// bundle second, so a release's new default still reaches her unless she has
// written over it herself.
const userDir = app.getPath('userData');
try {
  const carried = carryHerBriefsAcross(appDir, userDir);
  if (carried.length) console.log(`zero: carried ${carried.join(', ')} into ${userDir}`);
  // AND THE TWO OLD MESSAGE FILES BECOME ONE, ONCE (w-3dc46f3a67). It runs
  // after the carry above, so it finds whatever that just moved, and before the
  // supervisor exists, so nothing has read the new name yet.
  const joined = joinMessageRules(appDir, userDir);
  if (joined) console.log(`zero: joined the message rules into one file, ${joined.total} characters`);
  // AND A BOX THAT AN OLDER JOIN FILLED WITH ONLY OUR TEXT IS EMPTIED, ONCE
  // (w-3ec9f07978). Kept as a restore point; our rules ride from the checkout.
  if (setAsideShippedMessageRules(appDir, userDir)) console.log('zero: the message rules box held only the shipped rules; set aside as a restore point');
  // Both kinds of user rules now live in founder.md. Only user content is
  // appended; the app's message defaults continue to come from the bundle.
  if (unifyAgentInstructions(appDir, userDir)) console.log('zero: combined the general and writing instructions');
} catch (err) {
  console.warn(`zero: could not carry her instructions into ${userDir}: ${(err as Error).message}`);
}

// Before anything else can throw. A crash during boot is the one a stranger
// actually meets, and a reporter installed after the store and the supervisor
// have loaded is a reporter that cannot see it. It writes to disk here and
// NOTHING leaves yet: the transport is handed to it inside createWindow, once
// her config has been read and only if diagnostics are on and a key exists.
const crashDir = path.join(app.getPath('userData'), 'crash-reports');
installCrashReports({
  app,
  appDir,
  crashReporter,
  version: app.getVersion(),
  dir: crashDir,
});

let window: BrowserWindow | null = null;
let askingQuit: () => void = () => app.quit();
// A ROOM INVITE LINK THAT OPENED THE APP (Rooms, alpha): agentbox://join/<token>.
// Held until the window takes it ('zero:take-join'); a window that is up is
// told to come and take it, and one still starting takes it as it mounts.
let pendingJoin = tokenFromLink(process.argv.find((a) => a.startsWith(`${JOIN_SCHEME}://`)) ?? '');
function showWindow() {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.focus();
}
// And a thread's link (agentbox://t/<owner>/<thread>), which its web page opens: held the same way.
let pendingThread = threadFromAppLink(process.argv.find((a) => a.startsWith(`${JOIN_SCHEME}://`)) ?? '');
// A SHARED FILE'S APP LINK (agentbox://f/<token>), from the link page's
// "Open in Agentbox", held the same way until the window takes it.
let pendingSharedFile = fileLinkToken(process.argv.find((a) => a.startsWith(`${JOIN_SCHEME}://`)) ?? '');
function tellWindow(channel: string) {
  if (window && !window.isDestroyed()) { window.webContents.send(channel); showWindow(); }
}
function openJoinLink(url: string) {
  const thread = threadFromAppLink(url);
  if (thread) { pendingThread = thread; tellWindow('zero:thread-link'); return; }
  const file = fileLinkToken(url);
  if (file) { pendingSharedFile = file; tellWindow('zero:shared-file'); return; }
  const token = tokenFromLink(url);
  if (!token) return;
  pendingJoin = token;
  tellWindow('zero:join-room');
}
// Set by ⌘R and read once by the renderer as it comes back up, so a reload can
// say so. A reload that lands on an identical screen and a chord that did
// nothing at all look exactly alike, and telling them apart is the whole
// complaint (2026-08-06). The build time comes with it: if it has not moved,
// nobody rebuilt the renderer, which is the other way ⌘R "does nothing".
let reloadRequested = false;

function builtAt() {
  try {
    return fs.statSync(path.join(appDir, 'renderer', 'dist', 'index.html')).mtimeMs;
  } catch {
    return 0;
  }
}

let lastReloadAt = 0;
// The wake sweep's one line, and whether there is a page to say it to yet.
let pendingRecovery: string | null = null;
let pageReady = false;
// The line the page shows after this process reloaded it from a crash or a freeze.
let pendingRevived: string | null = null;

function reloadRenderer() {
  // The chord can now arrive twice, from the menu accelerator and from
  // before-input-event, depending on what holds focus. Reloading twice is
  // harmless but reads as a flicker, so the second one is dropped.
  const now = Date.now();
  if (now - lastReloadAt < 500) return;
  lastReloadAt = now;
  // Logged because "⌘R does nothing" has now been reported twice, and a chord
  // that never arrived is indistinguishable from one that reloaded an
  // identical build unless something records that it arrived at all.
  console.log(`zero: reload requested, renderer built ${new Date(builtAt()).toLocaleTimeString()}`);
  if (!window || window.isDestroyed()) return;
  // The page may be holding something she did in the last three seconds (a
  // close, an answer, a reply) for Z to take back. It is written first, or the
  // reload throws it away and the thread comes back to her inbox
  // (w-47218417a5). See write-before-reload.mts.
  void writeHeldThenReload({
    webContents: window.webContents,
    ipcMain,
    reload: () => {
      reloadRequested = true;
      window!.webContents.reloadIgnoringCache();
    },
  });
}

async function createWindow() {
  // Where the shell says Claude Code and Codex keep their logins and sessions,
  // never put into this environment (main/shell-path.mts). WAITED FOR, beside
  // the PATH read so it costs no extra time: the folders it names are where
  // workers sign in now (w-6d8c543a43), and a task resumed at launch before
  // the answer landed ran on ~/.claude signed out.
  const [shellPath] = await Promise.all([recoverShellPath(), learnShellDataDirs()]);
  process.env.PATH = shellPath.path;
  if (shellPath.error) console.warn('agentbox: could not load your shell PATH; using the inherited PATH:', shellPath.error);
  const config = loadConfig(dataDir) as AppConfig;
  // The store modules read the app's own home variable at call time; setting it
  // here points auth session files, sync, and every store path at its root.
  // Written under every name this app has had, because a store server or a
  // script from before a rename is still out there reading the old one.
  Object.assign(process.env, storeRootEnv(config.storeRoot));
  // Named to every agent this app starts, so `npm run ship` in a task folder
  // the app ships says to add the label (scripts/lib/ship-rules.mjs).
  process.env[SHIP_SETTINGS_ENV] = shipSettingsFile(userDir);
  carryMovedStoreMachinery(config.storeRoot);
  // What a reply may do is kept in her own folder, not that home, which every
  // worker is granted (main/answer-modes.mts).
  keepAnswerModesIn({ userDir, storeRoot: config.storeRoot });
  // THE CARDS THE LAST RUN LEFT ARE NOT CARDS. Quitting takes every worker with
  // it, so an approval still in the spool at this moment has nothing waiting on
  // it and no way to be answered: the key that makes an answer the user's is
  // made fresh at every start. Before the supervisor, so nothing of this run's
  // can be caught by it.
  approvals.dropCardsFromTheLastRun(config.storeRoot);

  // Menu needs the config (approval hotkeys answer the oldest pending card),
  // so it installs here rather than at whenReady. The spool watcher in ipc
  // pushes the change to the renderer; no direct renderer wiring needed.
  //
  // AND ITS ANSWER GOES THROUGH THE IPC LAYER'S ONE DOOR, LATE-BOUND.
  //
  // `installMenu` needs only the config, so it runs here; `registerIpc` needs
  // the window, the store and the supervisor, so it runs two hundred lines
  // below. That ordering is why these menu items used to write the answer FILE
  // themselves with `approvals.answer`, and on a Codex card a file is not an
  // answer at all: the thing waiting is Agentbox itself, in this process, so
  // nothing on that path ever reads one. Her click on Allow landed as a
  // FORGERY -- the file appeared for a request still waiting, the card's own
  // poll deleted it inside two seconds, the log said "an answer file appeared
  // for approval <id> that the founder did not write", and her card came back
  // with the worker still parked on it. It also spent the one warning that is
  // supposed to mean a worker attacked the spool.
  //
  // The variable is filled in the moment `registerIpc` returns, a few hundred
  // lines down. Until then there is nothing to answer with and nothing that
  // could have been pressed, and the stub says so rather than pretending.
  let answerApproval: (id: string, allow: boolean, note?: string) => boolean = (id, allow) => {
    console.warn(`zero: an approval (${id}) was answered ${allow ? 'yes' : 'no'} before the app had finished starting; nothing was decided`);
    return false;
  };
  // THE CARD IN FRONT, which is the open thread's own and not simply the oldest
  // (shared/which-card-is-in-front.mts). Late-bound beside the door above,
  // because only the IPC surface knows which thread is on screen, and before it
  // exists the spool's own order is the whole of what is known.
  let cardInFront: () => { id: string } | null = () => approvals.listPending(config.storeRoot, { drawn: false })[0] ?? null;
  installMenu({
    onApproval: (allow) => {
      const front = cardInFront();
      if (front) answerApproval(front.id, allow);
    },
    onReload: reloadRenderer,
    // A click in the View menu names the window it was chosen from, so it zooms
    // the inbox rather than whatever happens to hold focus. If the click ever
    // arrives without one, this window is the answer, never nothing.
    onZoom: (delta, target) => applyZoom(delta, target ?? window?.webContents ?? null),
    onQuit: () => askingQuit(),
  });
  // ANALYTICS, AND EVERYTHING IT NEEDS TO BE HONEST. Off unless her switch is
  // on AND a key is configured, so a copy built from source sends nothing. The
  // crash reporter has been writing to disk since the top of this file; this is
  // where it is given a way out, and where the reports from the launch that
  // died are finally sent, because a report is written while the process is
  // dying and delivery cannot be synchronous.
  const analytics = createAnalytics({ config, version: app.getVersion(), dir: crashDir });
  // "Used today", once a day, at launch and whenever the window comes forward,
  // and with it how heavy the app was on the last day it was open.
  const usedToday = createDailyCount((name) => {
    analytics.track(name);
    try { sendLastDaysHealth({ dir: path.join(userDir, 'memory-log'), track: (n, props) => analytics.track(n, props) }); }
    catch (err) { console.warn(`zero: could not count how heavy the app was: ${(err as Error).message}`); }
  });
  const froze = setupFreezeCounter({ track: (n, props) => analytics.track(n, props) });
  // The seam is filled whenever there is somewhere to send to. Whether anything
  // actually goes is asked again inside, at every send, so her switch stops it
  // from the moment she moves it rather than at the next launch.
  if (analytics.hasDestination) setTransport((payload) => analytics.crashTransport(payload));
  if (analytics.enabled) {
    const drained = analytics.drainCrashes(pendingCrashes());
    if (drained) console.log(`zero: sent ${drained} crash report(s) from a previous launch`);
    analytics.track('app_opened');
    usedToday(Date.now());
  } else {
    console.log(`zero: diagnostics ${analytics.reason}, nothing is sent`);
  }

  // EVERYBODY HAS SOMEWHERE TO SEND A THREAD (w-f8d123be62, approved
  // 2026-10-05). My Workspace used to be made inside `signedIn()`, so the
  // single-person app — a Mac with no team cloud, which never builds the team
  // service at all — opened on no projects whatsoever: the chip read "No
  // project", Send was off, and nothing said why. It is made HERE, before the
  // store reads the account root, so the first list of projects already has it
  // and no second pass is needed. Made once and never remade; a Mac that cannot
  // write it still starts, and the card now says so out loud rather than
  // leaving a dead button (renderer/src/compose-says.ts noProjectYet).
  try {
    ensurePersonalProject(config.accountRoot);
  } catch (err) { console.warn(`zero: could not make My Workspace: ${(err as Error).message}`); }
  const store = await new Store(config).init();
  try {
    const closed = store.closeShippedThreads();
    if (closed) console.log(`zero: closed ${closed} shipped thread(s) that only offered closing`);
  } catch (err) { console.warn(`zero: could not close shipped threads: ${(err as Error).message}`); }
  // Where the window's own pictures may come from (main/img-scheme.mts). The
  // account root holds every product's docs, attachments, designs and the
  // `.staging` folder a pasted screenshot lands in; a product's repo is where a
  // worker writes `shots/…` and then names it on a card. Read fresh on every
  // request so a project made after launch is not a folder of broken images.
  imageRoots = () => [config.accountRoot, ...store.listProducts().map((p) => p.repoPath).filter(Boolean) as string[]];
  const supervisor = new Supervisor(config, store, appDir, dataDir, userDir);
  // Local runs outlive a quit or a restart of the app (main/run-host.mts).
  supervisor.hostRuns = runHostWorksOn();
  // And their store tools come from one shared process (main/tool-host.mts).
  supervisor.shareTools = true;
  // The next thread's folder is made ahead, on a Mac, where the copy shares
  // its blocks with the checkout. Elsewhere it would be a second full copy.
  supervisor.spareFolders = process.platform === 'darwin';
  // THAT agents start and stop work (main/analytics.mts checks the switch).
  supervisor.count = (name, props) => analytics.track(name, props);
  // Whether anyone has touched the Mac since a wake (Supervisor#asleep).
  supervisor.idleMs = () => powerMonitor.getSystemIdleTime() * 1000;
  const stalls = stallWatch();
  supervisor.stalls = stalls;
  supervisor.windowLag = windowLagCollector();
  supervisor.ownUse = ownUseReader(() => app.getAppMetrics());
  // AND WHICH OF OUR FUNCTIONS HELD THE THREAD, each time it froze.
  const freezes = startFreezeRecorder({
    dir: path.join(userDir, 'memory-log'),
    appDir,
    onFreeze: (f) => {
      stalls.noteFreeze(f);
      console.warn(`zero: the app froze for ${f.ms} ms in ${f.where}`);
      froze.held({ ms: f.ms, where: f.where, part: 'main' });
    },
  });
  powerMonitor.on('suspend', () => freezes.asleep());
  powerMonitor.on('resume', () => freezes.awake());
  quitStep(app, 'before-quit', 'freezes.stop', () => freezes.stop());
  const memory = startMemoryRecorder({
    dir: path.join(userDir, 'memory-log'),
    processes: () => app.getAppMetrics().map((m) => ({ type: m.type, mb: Math.round(m.memory.workingSetSize / 1024) })),
    windowSnapshot: (file) => (window && !window.isDestroyed() ? window.webContents.takeHeapSnapshot(file) : Promise.reject(new Error('no window'))),
    threads: () => threadHeaps(),
  });
  quitStep(app, 'before-quit', 'memory.stop', () => memory.stop());
  const freezeWatch = new FreezeWatch({ store, userDir, appDir });
  const checkFreezes = () => { try { freezeWatch.check(); } catch (err) { console.warn(`zero: could not read yesterday's freezes: ${(err as Error).message}`); } };
  const freezeFirst = setTimeout(checkFreezes, 60_000);
  const freezeHourly = setInterval(checkFreezes, 60 * 60_000);
  freezeFirst.unref?.();
  freezeHourly.unref?.();
  quitStep(app, 'before-quit', 'freezeWatch.stop', () => { clearTimeout(freezeFirst); clearInterval(freezeHourly); });
  quitStep(app, 'before-quit', 'supervisor.killAll', () => supervisor.killAll());
  // THE TEAM. Off entirely on a build with no team cloud (the single-person
  // app). Otherwise it restores whoever was signed in, and from then on every
  // line this Mac writes says who wrote it and shared projects stay in sync.
  // Its session file sits beside the store, encrypted with the Mac's own
  // keychain-backed key, so each store root is its own signed-in person.
  // THE KEYCHAIN IS ONLY ASKED WHEN THERE IS A TEAM (2026-10-06): asking it at
  // every launch put a "Agentbox Safe Storage" password prompt in front of the
  // single-person app, which has no sign-in to keep
  // (tests/the-installed-app-is-the-single-person-app.test.mts).
  const cloudConfig = loadCloudConfig(appDir, { packaged: app.isPackaged });
  let phoneApply: ReturnType<typeof applyThrough> | null = null;
  let phoneSettings: (() => unknown) | null = null;
  // Every installed build has a cloud now, so the keychain is asked only once
  // a sign-in is read or kept, not at launch.
  let retitle = () => {};
  const team = cloudConfig ? createTeamService({
    session: supabaseSession({
      cloudConfig,
      sessionFile: path.join(config.storeRoot, '.team-session'),
      encrypt: (text: string) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : Buffer.from(text, 'utf8')),
      decrypt: (buf: Buffer) => (safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')),
      packaged: app.isPackaged,
      openExternal: (url: string) => shell.openExternal(url),
    }) as TeamSession,
    store,
    disk: workItemsDisk,
    accountRoot: config.accountRoot,
    stateFile: teamStateFile(config.storeRoot),
    // The window's push is declared further down and wired once the window
    // exists; until then a change has nobody to tell.
    onChange: () => { try { pushUpdate(); retitle(); } catch { /* no window yet */ } },
    log: (line) => console.log(line),
    runningIds: () => supervisor.runsGoing().map((s) => s.itemId),
    wontStart: () => supervisor.status(),
    ownMates: () => matesForTheTeam(store, config),
    sharing: () => alphaFeatures(config).multiplayer,
    sharedFromNow: () => multiplayerWasOff(config),
    tellThread: (slug, id, o) => supervisor.tellThread(slug, id, o),
    // HER PHONE WITH THE MAC SHUT (main/phone-inbox.mts). What it left is done
    // through the window's own handlers, filed below once the window exists.
    phone: {
      // Her yes, with her id on it (shared/phone-snapshot.mts phoneProjectsOf).
      projects: () => config.phoneProducts ?? null,
      ready: () => !!phoneApply,
      apply: (cmd) => phoneApply!(cmd),
      // The Settings pages' model, read through the window's own handler.
      readSettings: () => phoneSettings?.() ?? null,
      pins: () => supervisor.threadPins,
      onMac: () => supervisor.threadOnMac,
      repeats: () => store.listRepeats(),
      teammates: () => (teammatesOn(config) ? store.teammatesView() : null),
      version: app.getVersion(),
      live: (slug, id) => supervisor.liveFor(slug, id),
      // Why each thread nothing runs on is waiting, so the phone does not read it as "Nothing running".
      waits: () => phoneWaitsOf(supervisor.status()),
      // The cards waiting on her, each with the fingerprint her answer must carry back.
      approvals: () => approvals.listPending(config.storeRoot, { on: 'phone' }).map((r) => ({ ...r, card: approvals.cardShown(config.storeRoot, r.id, 'phone') })),
      stateFile: path.join(config.storeRoot, '.phone-inbox.json'),
      // This installation and this store together (main/phone-inbox.mts).
      device: () => phoneDevice(userDir, config.storeRoot),
      // Where her phone reads it, once the site is up (cloud/team.config.json).
      site: typeof cloudConfig.phoneSite === 'string' ? cloudConfig.phoneSite : null,
      // No alert on her phone while she is at this Mac (main/phone-alerts.mts).
      idleMs: () => powerMonitor.getSystemIdleTime() * 1000,
      // A reply she sends with the lid shut carries on in the cloud (shared/cloud-kit.mts).
      carrying: (c) => supervisor.phoneCarrying(c),
      kitsFor: (slug) => supervisor.leavesKitsFor(slug),
      adopt: ({ project, item, ...rest }) => supervisor.adoptCloudRun({ product: project, itemId: item, ...rest }),
      cloudReplies: ({ project, item, replies }) => supervisor.cloudRunReplies({ product: project, itemId: item, replies }),
      runHome: ({ project, item, runId }) => supervisor.cloudRunHome({ product: project, itemId: item, runId }),
      // And a new thread she starts with the lid shut.
      newThreadKits: (c) => supervisor.leaveNewThreadKits(c),
      adoptNew: ({ project, item, ...rest }) => supervisor.adoptCloudNewThread({ product: project, itemId: item, ...rest }),
      // And this Mac's own waiting rows, handed over in its dark wakes (shared/cloud-carry.mts).
      asleep: () => supervisor.asleep(),
      toCarry: () => supervisor.carryWhileAsleep(),
      handedOver: (c) => supervisor.handedOver(c),
      takenBack: (c) => supervisor.takenBack(c),
      carriedFinished: (commands) => supervisor.carriedFinished(commands),
    },
    // ROOMS, for anyone on a team (docs/team/ROOMS-PLAN.md).
    rooms: roomsSetup({ config, store, supervisor, userDir }),
    memories: { configDirs: () => appSessionFolders({ config, supervisor }).dirs, stateFile: path.join(config.storeRoot, '.agent-memories.json') },
  }) : null;
  if (team) {
    store.teammates?.bindTeam(team);
    team.start().then(() => supervisor.wake?.()).catch((err) => console.warn(`team: ${err.message}`));
    quitStep(app, 'before-quit', 'team.stop', () => team.stop());
  }
  // HER CODEX CONVERSATIONS ASK TO COME IN. Once a minute: a new one in a
  // folder a project points at gets a row asking yes or no, and the ones she
  // said yes to follow Codex's latest answer.
  // AND IT IS WHERE A CODEX AGENT IS COUNTED, because it is the one thing that
  // already reads them (main/codex-watch.mts). The switch is checked by
  // `analytics.track` itself, so this hands it over unconditionally.
  // Every Codex folder on the machine, read fresh each minute so a login made
  // while the app is open is followed too (main/agent-homes.mts).
  // A chat brought in follows where it started (main/chat-follow.mts).
  const chatFollow = followChatsFor({ store, config, supervisor });
  quitStep(app, 'before-quit', 'chatFollow.stop', () => chatFollow.stop());
  const codexWatch = startCodexWatch({
    store,
    count: (name, props) => analytics.track(name, props),
    readThreads: (opts) => readCodexThreadsOffThread({ ...opts, codexDirs: appSessionFolders({ config, supervisor }).codexDirs }),
    follow: (threads) => chatFollow.followCodex(threads),
  });
  quitStep(app, 'before-quit', 'codexWatch.stop', () => codexWatch.stop());
  // New chats from Claude Code and Codex, once asked for on setup's last
  // screen or in Settings. The watch checks the switch every pass.
  const newChatsWatch = watchNewChatsFor({ store, config, supervisor });
  quitStep(app, 'before-quit', 'newChatsWatch.stop', () => newChatsWatch.stop());
  // Whatever is still queued goes with the app rather than dying in memory,
  // and the quit WAITS for it (main/quit-sequence.mts). It did not: the
  // process went as soon as this returned, so the last batch was a POST that
  // never left, which on an install that opens the app once is everything we
  // would ever have heard from it (w-60c8ddbab6).
  quitStep(app, 'before-quit', 'count the quit', () => analytics.track('app_quit', { seconds: Math.round(process.uptime()) }));
  flushBeforeQuit(app, () => analytics.flush());

  // Right-click. Electron ships no context menu at all, so links could not be
  // copied or opened by hand anywhere in the app. Built per click from what is
  // actually under the cursor. MUST register before the window exists:
  // web-contents-created only fires for contents created after it (the first
  // fix missed the main window for exactly that reason, 2026-08-04).
  const openLink = (url: string) => {
    if (url.startsWith('file://')) void openForThePerson(shell, decodeURIComponent(url.replace('file://', '')));
    else void openInBrowser(url, { shell });
  };

  // A PICTURE GOES ON THE CLIPBOARD AS A PICTURE AND AS NOTHING ELSE.
  //
  // What her email showed was a raw `file:///Users/you/Zero/accounts/...` line
  // where the picture should be.
  //
  // MEASURED, scripts/measure-copy-and-link-colour.mjs. `copyImageAt` alone
  // leaves TWO flavours on the clipboard:
  //
  //   formats  ["text/html", "image/png"]
  //   text/html  <img src="astral-img://file/tmp/one.png" alt="pasted-48629.png"/>
  //
  // Agentbox pastes the html and resolves that scheme, so inside the app it looks
  // perfect. Gmail also prefers the html, and `astral-img://` means nothing
  // outside this window, so it lands as a dead url. One copy, two answers, and
  // that is the whole of the inconsistency she is describing.
  //
  // So the picture is read off disk and written as the only thing on the
  // clipboard. `writeImage` clears what was there, which is what drops the html
  // flavour and leaves every app one unambiguous thing to paste. Reading the
  // file also skips `copyImageAt`'s round trip to the renderer, so there is no
  // window in which the clipboard holds half an answer.
  const copyPicture = (contents: WebContents, params: ContextMenuParams) => {
    // The same two rules the scheme itself enforces (main/img-scheme.mts): it is
    // a picture, and it is inside a root the app owns. A context menu is not a
    // reason to widen them.
    const file = imgPath(params.srcURL);
    if (file && servable(file, imageRoots())) {
      const picture = nativeImage.createFromPath(file);
      if (!picture.isEmpty()) { clipboard.writeImage(picture); return; }
    }
    // Anything else — an http picture, a data: uri, a canvas — is
    // not ours to read off disk, so it goes the way it always did.
    contents.copyImageAt(params.x, params.y);
  };

  // AND A FILE GOES ON THE CLIPBOARD AS THE FILE.
  //
  // She was right, and the picture fix above does not touch it. Until now the
  // only file-shaped thing this menu could give her was "Copy Link Address" on
  // a worker's `file://` link, which hands over
  // `file:///Users/you/Zero/accounts/00000000-…/personas/one.md` — thirteen
  // folders of her home directory, and the exact line her Gmail showed in the
  // screenshot on this row. The chips under a message could not be copied at
  // all: they are buttons, so the menu had nothing to offer.
  //
  // MEASURED on this Mac, scripts/measure-copy-and-link-colour.mjs: writing
  // `public.file-url` puts a real file reference on the pasteboard —
  // `osascript -e 'the clipboard as record'` reads back «class furl»:file
  // Macintosh HD:… — which is what Finder, Mail and a browser's paste read as
  // a file rather than as words. `writeBuffer` clears everything else, and
  // that is wanted: the same rule the picture follows, one unambiguous thing
  // to paste, because one copy leaving two answers is the whole of the bug on
  // this row.
  const copyFile = (file: string | null) => {
    // The same rule the picture and the two schemes enforce: inside a root the
    // app owns. A right click is not a reason to widen it.
    if (!file || !servable(file, imageRoots())) return false;
    try {
      if (!fs.statSync(file).isFile()) return false;
      clipboard.writeBuffer('public.file-url', Buffer.from(pathToFileURL(file).toString(), 'utf8'));
      return true;
    } catch { return false; }
  };

  // The path under her pointer, when what is under it is a chip rather than a
  // link. `params` carries an href and an image src and nothing else, so the
  // window is asked. Tiny, guarded, and answered before the menu is drawn.
  const fileUnderPointer = async (contents: WebContents, params: ContextMenuParams) => {
    if (params.linkURL.startsWith('file://')) {
      try { return fileURLToPath(params.linkURL.split('#')[0]); } catch { return null; }
    }
    try {
      const found = await contents.executeJavaScript(
        `(() => { const el = document.elementFromPoint(${Number(params.x)}, ${Number(params.y)}); `
        + `const hit = el && el.closest && el.closest('[data-copy-file]'); `
        + `return hit ? hit.getAttribute('data-copy-file') : null; })()`, true);
      return typeof found === 'string' && found.startsWith('/') ? found : null;
    } catch { return null; }
  };
  app.on('web-contents-created', (_event, contents) => {
    contents.on('context-menu', async (_e, params) => {
      const items: MenuItemConstructorOptions[] = [];
      const file = await fileUnderPointer(contents, params);
      // WHAT SHE SELECTED COMES FIRST, ABOVE ANYTHING ABOUT A LINK.
      //
      // — and what it had pasted was the single line
      // `mailto:hello@example.com`.
      //
      // That is this menu's own doing. `params.linkURL` is set whenever the
      // POINTER is over a link, whatever is selected, and the draft she was
      // copying has `hello@example.com` in the middle of it. So the menu she
      // got read "Open Link / Copy Link / --- / Copy": the first copy-shaped
      // word in it copied the href and threw her selection away. She took it,
      // and got the mailto.
      //
      // A selection is the more specific thing to have asked for and it now
      // sits at the top. The link keeps its items, under it, and "Copy Link
      // Address" says which of the two it is rather than leaving her to guess.
      //
      // AND IT COPIES FROM THE CONTENTS THIS MENU WAS RAISED ON, BY NAME.
      //
      // The founder, 2026-09-22 (w-b108b1d596): "Clicking copy doesnt seem to
      // actually copy it (links)", with a picture of this menu open over a
      // `mailto:` in a draft — "Copy / --- / Open Link / Copy Link Address",
      // so both branches below were taken and she took the top item.
      //
      // This item used to be `{ role: 'copy' }`, and a role is not a call. Read
      // out of the shipped Electron framework this session, lib/browser/api/
      // menu-item-roles.ts:
      //
      //   execute(role, window, contents) {
      //     if (!(hasRole(role) && (!isDarwin || roleList[role].nonNativeMacOSRole))) return false;
      //     ... if (webContentsMethod && contents != null) { webContentsMethod(contents); return true }
      //   }
      //
      // and `copy` carries no `nonNativeMacOSRole`, so on this Mac that guard
      // fails on the first line and `webContents.copy()` is NEVER REACHED.
      // What ships instead is a bare Cocoa `copy:` with no target, sent up the
      // responder chain, holding no reference to the window she right-clicked
      // in. Every other item in this menu carries its own closure over
      // `params` and works whatever the responder chain is doing; "Copy" was
      // the only one that did not, and "Copy" is the one she says does
      // nothing. When that selector finds nobody, nothing is written and the
      // clipboard keeps whatever it held, which is exactly what she describes.
      //
      // MEASURED, scripts/measure-native-copy-role.mjs: on the same window and
      // the same selection, `Menu.sendActionToFirstResponder('copy:')` left a
      // sentinel untouched on the clipboard while `contents.copy()` put the
      // whole selection on it, both with a picture and with a `mailto:` under
      // the pointer. The accelerator is kept so the item still reads "⌘C" the
      // way her picture shows it, and `registerAccelerator: false` so drawing
      // that word does not also claim the key.
      if (!params.isEditable && params.selectionText.trim()) {
        items.push(
          // Through copySelection, because `contents.copy()` alone was measured
          // landing nothing in the real app (main/copy-selection.mts).
          { label: 'Copy', accelerator: 'CommandOrControl+C', registerAccelerator: false, click: () => copySelection(contents, params.selectionText, clipboard) },
          { type: 'separator' },
        );
      }
      // A FILE COMES BEFORE ANYTHING ABOUT ITS ADDRESS, for the same reason the
      // selection does: it is what she meant by "copy" and the address is not.
      if (file && servable(file, imageRoots())) {
        items.push({ label: 'Copy File', click: () => copyFile(file) }, { type: 'separator' });
      }
      if (params.linkURL) {
        items.push(
          { label: 'Open Link', click: () => openLink(params.linkURL) },
          { label: 'Copy Link Address', click: () => clipboard.writeText(params.linkURL) },
          { type: 'separator' },
        );
      }
      if (params.hasImageContents) {
        items.push(
          { label: 'Copy Image', click: () => copyPicture(contents, params) },
          { type: 'separator' },
        );
      }
      // The reply composer, and the same rule for the same reason: cut, copy,
      // paste and select all are all native macOS roles, so all four were
      // bare selectors up the responder chain. They are named calls on the
      // contents she right-clicked in now, like everything else in this menu.
      if (params.isEditable) {
        items.push(
          { label: 'Cut', accelerator: 'CommandOrControl+X', registerAccelerator: false, click: () => contents.cut() },
          { label: 'Copy', accelerator: 'CommandOrControl+C', registerAccelerator: false, click: () => copySelection(contents, params.selectionText, clipboard) },
          { label: 'Paste', accelerator: 'CommandOrControl+V', registerAccelerator: false, click: () => contents.paste() },
          { label: 'Select All', accelerator: 'CommandOrControl+A', registerAccelerator: false, click: () => contents.selectAll() },
        );
      }
      while (items.length && items[items.length - 1].type === 'separator') items.pop();
      if (!items.length) return;
      Menu.buildFromTemplate(items).popup({ window: BrowserWindow.fromWebContents(contents) ?? window! });
    });
  });

  const opening = openingSize(electronScreen.getPrimaryDisplay(), config.zoomByScreen);
  window = new BrowserWindow({
    width: opening.width,
    height: opening.height,
    // Half of a 1440-point screen, so the window tiles; under 700 is the phone layout.
    minWidth: 720,
    minHeight: 600,
    // A throwaway copy says which one it is and stands a shoulder clear;
    // your own window is centred and titled as it was.
    ...newUserWindow({
      fresh: runningAsAFreshUser(),
      name: NAME,
      screen: electronScreen.getPrimaryDisplay()?.workArea,
      width: opening.width,
      height: opening.height,
    }),
    backgroundColor: '#1a1a1c',
    ...windowFrame(process.platform),
    webPreferences: {
      preload: path.join(appDir, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true, // the inbox-zero browser
    },
  });

  // Electron hands the window's title to the page's the moment one loads, and
  // renderer/index.html carries the app's name, so a throwaway copy went back
  // to saying "Agentbox" as soon as it drew anything.
  window.on('page-title-updated', (e) => e.preventDefault());
  retitle = () => {
    if (!window || window.isDestroyed()) return;
    const me = team?.state().me;
    const title = runningAsADemo() ? `${NAME} (demo)` : newUserTitle({ fresh: runningAsAFreshUser(), name: NAME, account: team?.state().signedIn ? me?.email || me?.name : null });
    if (title && window.getTitle() !== title) window.setTitle(title);
  };
  retitle();

  keepThePageAlive({
    window,
    dialog,
    name: Name,
    report: reportCrash,
    onRevived: (line) => { reloadRequested = true; pendingRevived = line; },
  });

  // THE MENU IS A BAR INSIDE THE WINDOW on Linux and Windows. On macOS it is
  // the system menu, so it stays. The menu itself stays everywhere: the Ctrl
  // chords are bound to it, and taking the menu out would take them with it.
  if (process.platform !== 'darwin') window.setMenuBarVisibility(false);

  // WHICH PICTURE SET THIS WINDOW IS ON, and a shout when it changes.
  // main/screen-detail.mts has the rule and the reasoning; this is the wiring.
  // The initial answer rides bootInfo rather than being pushed, for the same
  // reason everything else there does: a push races the renderer's first
  // effects and would be dropped by the page it is for. After that, the two
  // things that can change the answer are the window moving to another screen
  // and a screen changing under it, and both are watched here. Nothing is sent
  // unless the answer actually flips, so dragging a window around does not
  // spray IPC at the page.
  const currentScreenDetail = () => {
    try { return screenDetailFor(electronScreen.getDisplayMatching(window!.getBounds())); }
    catch { return 'sharp'; }
  };
  let lastScreenDetail = currentScreenDetail();
  const tellScreenDetail = () => {
    if (!window || window.isDestroyed()) return;
    const next = currentScreenDetail();
    if (next === lastScreenDetail) return;
    lastScreenDetail = next;
    window.webContents.send('zero:screen-detail', { detail: next });
  };
  window.on('focus', () => usedToday(Date.now()));
  window.on('move', tellScreenDetail);
  window.on('moved', tellScreenDetail);
  electronScreen.on('display-metrics-changed', tellScreenDetail);
  electronScreen.on('display-added', tellScreenDetail);
  electronScreen.on('display-removed', tellScreenDetail);
  window.on('closed', () => {
    electronScreen.removeListener('display-metrics-changed', tellScreenDetail);
    electronScreen.removeListener('display-added', tellScreenDetail);
    electronScreen.removeListener('display-removed', tellScreenDetail);
  });

  // How big it draws, from the screen it is on (main/app-size.mts).
  sizeTheAppWindowWith(keepTheAppSizedForItsScreen({
    window,
    screen: electronScreen,
    chosen: config.zoomByScreen,
    save: (picks) => saveConfig(config, { zoomByScreen: Object.keys(picks).length ? picks : undefined }),
    announce: announceZoom,
  }));

  // The junk browser's session presents as plain Chrome. Electron's default
  // UA carries "Electron/x Zero/x", which makes Google-family logins refuse
  // even though a human is typing. This is identity cleanup for an embedded
  // browser a human drives, not automation.
  const junk = session.fromPartition('persist:junk');
  junk.setUserAgent(junk.getUserAgent().replace(/\s?(zero|Electron)\/\S+/gi, ''));
  // Electron gives a page every permission it asks for unless told otherwise.
  websitesAskForLittle(junk);
  websitesAskForLittle(session.fromPartition(WEBSITE_PARTITION));
  onlyTheAppsOwnPagesAsk(session.defaultSession, isAppWindow);

  // THE APP KEEPS ITSELF CURRENT (main/updater.mts). It checks a few seconds
  // from now, downloads anything newer in the background, and then waits: the
  // restart is a button she presses, never something that happens under her.
  // `pushUpdate` is filled in on the next line, because the updater has to
  // exist before the IPC surface that reports it and the IPC surface is what
  // knows how to reach the window.
  //
  // AND A COPY RUN FROM SOURCE watches its git branch instead of a release
  // feed (main/source-updater.mts), because that is how teammates run the team
  // build and their updates are pushes to main, not releases.
  //
  // AND WHERE THIS COPY IS RUNNING FROM (shared/where-it-runs-from.mts). An
  // app run out of the disk image, or out of a read-only copy macOS made of
  // it, can never update itself, and until 2026-10-12 nothing in the app said
  // so: two installs sat on 0.1.11 for a week. The fact rides the updater's
  // state so the Settings row, the sidebar card and ⌘K all read one answer.
  let pushUpdate = () => {};
  const updater = app.isPackaged ? createUpdater({
    app,
    place: createPlace({ app }),
    onChanged: () => pushUpdate(),
  }) : createSourceUpdater({
    app,
    appDir,
    onChanged: () => pushUpdate(),
  });

  // The desktop door. `main/serve.mts` is the other one and hands over plain
  // Node stand-ins for these three; everything else about the call is the same.
  // What the phone leaves in the cloud is done through these same handlers
  // (main/phone-inbox.mts), so each one is filed in a Map as Electron gets it.
  const phoneChannels = new Map<string, PhoneChannel>();
  const filingIpcMain = {
    handle(channel: string, fn: IpcHandler) { ipcMain.handle(channel, stalls.time(channel, fn)); phoneChannels.set(channel, fn); },
  };
  // `readClipboardText` is read only by the cloud setup, and only for a
  // Claude sign-in code (main/ipc.mts `zero:cloud-clipboard-code`).
  const filingHost = {
    ipcMain: filingIpcMain, app, dialog, readClipboardText: () => clipboard.readText(),
    // A voice note asks for the microphone on the press of its button.
    micAccess: () => (process.platform === 'darwin'
      ? getMic({ systemPreferences, openExternal: (url) => shell.openExternal(url) })
      : 'granted'),
  };
  // Like the team's sign-in, a connection's is sealed by the keychain only on
  // a copy with a team cloud; without one the vault keeps nothing.
  const connectionsKeychain = cloudConfig ? {
    encrypt: (text: string) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : null),
    decrypt: (buf: Buffer) => (safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : null),
    decryptAsync: async (buf: Buffer) => ((await safeStorage.isAsyncEncryptionAvailable()) ? (await safeStorage.decryptStringAsync(buf)).result : null),
  } : null;
  // The GitHub sign-in a ship pushes with is sealed by the same keychain.
  supervisor.gitHubSignIn = gitHubPushSignIn({ file: path.join(userDir, 'github-sign-in.sealed'), cipher: connectionsKeychain });
  const connected = startConnections({
    config, supervisor, appDir, userDir,
    cipher: connectionsKeychain,
    openExternal: (url: string) => shell.openExternal(url),
    packaged: app.isPackaged,
    onChange: () => { try { pushUpdate(); } catch { /* no window yet */ } },
    onWhoChanged: () => { void team?.publishConnections?.(); },
  });
  quitStep(app, 'before-quit', 'connections.stop', () => connected.stop());
  const ipc = registerIpc({
    store, supervisor, config, window, analytics, docGrants, updater, froze,
    host: filingHost,
    team,
    connections: connected.connections,
    copies: connected.copies,
    liveAt: liveAddress(cloudConfig),
  });
  // The Agents menu's Allow/Deny, bound to the real door now that there is one.
  // See the `installMenu` call above for what writing the file instead did to a
  // Codex card.
  answerApproval = ipc.answerApproval;
  pushUpdate = ipc.push;
  comeBackAt = ipc.comeBackAt;
  cardInFront = () => ipc.pendingApprovals()[0] ?? null;
  // What the window answers itself (badge, boot info) gets the plain stand-ins
  // a browser tab gets.
  answerWhatOnlyTheWindowAnswered({ handle: (channel, fn) => { if (!phoneChannels.has(channel)) phoneChannels.set(channel, fn); } } as CollectingIpcMain);
  phoneApply = applyThrough(phoneChannels);
  // Every minute, so no engine search: that is a login shell on this thread.
  // The cloud and the usage ride the snapshot, not the settings model, so the
  // phone's copy takes them here.
  phoneSettings = async () => {
    const model = await phoneChannels.get('zero:settings-read')?.({ sender: null }, { search: false });
    if (!model || typeof model !== 'object') return null;
    // A cloud that does not answer leaves the list empty rather than holding the copy back.
    const listed = (await Promise.resolve(phoneChannels.get('zero:file-links')?.({ sender: null }, {})).catch(() => null)) as { ok?: boolean; links?: unknown[] } | null | undefined;
    return { ...model, cloud: supervisor.cloudStatus(), usage: ipc.usageForPhone(), links: listed?.ok ? listed.links : [], seen: ipc.seenForPhone() };
  };
  updater.start();
  // A task the app just shipped moved main: look now rather than in half an
  // hour, so the restart is offered while she still remembers the task.
  supervisor.onShipped = () => { try { updater.check?.(); } catch {} };
  quitStep(app, 'before-quit', 'updater.stop', () => updater.stop());

  // Cmd+Y / Cmd+N answer the oldest approval card from ANYWHERE, including
  // while a child web contents owns the keyboard (menu accelerators turned out
  // not to fire there, 2026-08-06). before-input-event runs in the main
  // process ahead of any page dispatch, so nothing on the page can swallow
  // it. These two chords, and nothing else, outrank whatever is in front (her
  // rule).
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    // ESCAPE HAS TO REACH THE APP FROM INSIDE AN OPEN FILE.
    //
    // She was inside the document pane, and escape is the app's one way back
    // out of it.
    //
    // A keydown does not cross a document boundary. The page in the pane is its
    // own document under its own origin (main/doc-scheme.mts), so the moment her
    // click lands inside it the app's own window listener never hears the key
    // again. This runs below the page and hears it either way.
    //
    // IT ONLY FORWARDS FROM A FRAME, so the app's own escape is untouched: with
    // the keyboard on the app's page the renderer's own handler is the only one
    // that answers, exactly as before. Measured on Electron 43, 2026-08-21:
    // `focusedFrame` reads the document's frame while the file has the keyboard
    // and the main frame the moment the app takes it back. The renderer checks
    // the same fact again from its own side (focusIsInTheFile, doc-pane.ts).
    //
    // ⌘K COMES UP THE SAME WAY, and for the same reason. Measured on the real
    // renderer that day: with the keyboard inside a page in the pane, ⌘K was
    // dead. Escape was the only key this branch had ever forwarded, so it was
    // the only one that worked. The rule for which keys are the app's is
    // written once, in shared/artifact-keys.mts, and read here and by the pane.
    //
    // HER LETTERS COME UP TOO, FROM A PAGE ONLY.E is not ⌘K: measured that day,
    // it archives the card perfectly well while her keyboard is on the message,
    // with a file open beside it or without one. It dies only inside the
    // artifact, and only in a PAGE is that wrong — in a markdown file and in a
    // line of a change she is typing, and there a letter has to stay a letter.
    // A page has nothing to type in, so nothing in it is text, and the single
    // reason E was dead is that this list was Escape and chords.
    //
    // EXCEPT WHEN THE PAGE ITSELF IS TAKING TEXT. Her pages are her own html
    // and some of them carry a search box or a field in a mockup (15 of the 406
    // under this product, counted 08-24). Only the frame can see its own focus,
    // so the frame is asked, and the answer comes back a few milliseconds later
    // — which is fine, because nothing here ever preventDefaults and the page
    // has already had the key regardless.
    const aLetterFromAPage = !theAppKeepsThisInput(input) && theAppKeepsThisLetterInAPage(input);
    if (theAppKeepsThisInput(input) || aLetterFromAPage) {
      let theFrame = null;
      try {
        const frame = window!.webContents.focusedFrame;
        if (frame && frame !== window!.webContents.mainFrame) theFrame = frame;
      } catch { theFrame = null; /* an older Electron cannot say; leave it alone */ }
      const sendItUp = () => window!.webContents.send('zero:key-in-the-file', {
        key: input.key, meta: !!input.meta, ctrl: !!input.control, alt: !!input.alt, shift: !!input.shift,
      });
      // Never preventDefault: the page under it may want the key too, and the
      // renderer decides what escape MEANS, here and everywhere else.
      if (theFrame && !aLetterFromAPage) sendItUp();
      else if (theFrame) {
        theFrame.executeJavaScript(IS_SHE_TYPING_IN_THE_PAGE, false)
          .then((typing) => { if (!typing) sendItUp(); })
          .catch(() => { /* the frame went away mid-press; the key is simply the page's */ });
      }
      // Escape stops here whatever happens; it is not one of the chords below.
      // A chord falls THROUGH, because ⌘R, ⌘=, ⌘0, ⌘Y and ⌘N are answered
      // further down this same handler and forwarding one must not take that
      // away. The renderer answers only Escape, ⌘K and her letters
      // (whatTheFileSentUp).
      if (input.key === 'Escape') return;
    }
    if (!input.meta) return;
    // ⌘=, ⌘- AND ⌘0 BELONG HERE FOR THE SAME REASON ⌘R DOES.They were menu
    // accelerators and nothing else, and this handler exists because menu
    // accelerators in this app have twice turned out not to arrive. Zoom is the
    // worst chord to leave on that route: Chromium stores the level against the
    // page's URL and restores it on every load, so a window that is zoomed
    // stays zoomed through ⌘R, through a rebuild, and through a relaunch, with
    // no way back.
    const zoomDelta = zoomDeltaFor(input);
    if (zoomDelta !== null) {
      applyZoom(zoomDelta, window!.webContents);
      event.preventDefault();
      return;
    }
    const key = String(input.key).toLowerCase();
    // ⌘R BELONGS HERE FOR THE SAME REASON ⌘Y AND ⌘N DO. It was a menu
    // accelerator and nothing else, and the note above records what this file
    // already learned about those: they do not fire while a child web contents
    // owns the keyboard, which an open document does the whole time it is up.
    // She has reported ⌘R never working twice now, five days apart, and the
    // first fix (2026-08-06) changed WHAT the menu item does without moving it
    // off the accelerator that was not arriving. before-input-event runs in the
    // main process ahead of any page dispatch, so nothing on the page can
    // swallow it. Menu item stays, for discoverability and for the label.
    if (key === 'r') {
      reloadRenderer();
      event.preventDefault();
      return;
    }
    // ⌘F AND ⌘G, HERE FOR THE SAME REASON. Nothing in the app answered ⌘F at
    // all until w-cc5bc203d0 (2026-09-26), and a menu accelerator alone would
    // go dead the moment her click lands in an open file. The page decides what
    // the press means; this only says which one it was.
    if (key === 'f') {
      requestFind(0);
      event.preventDefault();
      return;
    }
    if (key === 'g') {
      requestFind(input.shift ? -1 : 1);
      event.preventDefault();
      return;
    }
    const allow = CHORD_ANSWERS[key];
    if (allow === undefined) return;
    const front = cardInFront();
    if (!front) return;
    event.preventDefault(); // the page never sees the chord; no double-answer
    if (!chordLands(ipc.cardSentAt(front.id), Date.now())) return;
    // Through the ipc layer's own door, so the renderer is told what was
    // decided and can acknowledge it. Answering the file directly from here is
    // what made the chord feel like nothing had happened (2026-08-06).
    ipc.answerApproval(front.id, allow);
  });

  // ---- END OF THE CHORD WIRING ----
  //
  // THIS LINE IS LOAD-BEARING: two tests slice main.mts from the input handler
  // above to these words to read the chord wiring on its own, so the words at
  // the start of it are not free to change.

  store.watch();
  // ZERO_NO_SUPERVISOR: run the inbox without spawning any sessions (UI work,
  // screenshots, cautious first runs).
  if (!process.env.ZERO_NO_SUPERVISOR) {
    // COMING BACK AFTER THE LID (her pick A on, her option 1 on). The app had no
    // idea the machine could sleep: `powerMonitor` appeared nowhere in this
    // process, and startup looked only for fresh work, never at the wreckage
    // the last run left. Measured: 34 mass die-offs in 12 days, 134 sessions
    // the app went away without reaping.
    //
    // The startup half lives inside supervisor.start, ahead of its first tick,
    // because the tick is what would otherwise put a stranger on those rows.
    // This is the other half: the lid.
    supervisor.onRecovered = (r) => {
      const line = recoveryToast(r);
      console.log(`zero: ${r.reason} recovery — resumed ${r.resumed}, waiting on her ${r.waiting}, no slot yet ${r.queued}`);
      if (!line) return;
      // The startup sweep runs BEFORE the page exists, so its line is held
      // rather than shouted at nobody: the renderer collects it on mount with
      // the rest of its boot info. A wake sweep goes straight out.
      pendingRecovery = line;
      if (pageReady && window && !window.isDestroyed()) {
        window.webContents.send('zero:recovered', { text: line });
        pendingRecovery = null;
      }
    };
    supervisor.start();
    supervisor.warmTheStartPath();
    powerMonitor.on('suspend', () => supervisor.noteSleep());
    powerMonitor.on('resume', () => {
      supervisor.noteWake();
      setTimeout(() => {
        try { supervisor.recoverInterrupted('wake'); } catch (e) { console.warn('zero: wake recovery:', (e as Error).message); }
      }, WAKE_SETTLE_MS);
    });
  }

  // Unread badge + notification on new inbox arrivals are driven by the
  // renderer (it owns the definition of "inbox"), through the badge API.
  ipcMain.handle('zero:badge', (_e, count) => {
    if (process.platform === 'darwin') app.dock!.setBadge(count > 0 ? String(count) : '');
  });
  // WHETHER to speak, and what to say, is not the renderer's call: only this
  // process can see whether the window has focus, and a page cannot be trusted
  // to know she is looking at it (a webview owning the keyboard, another Space,
  // a locked screen all read the same from in there). The renderer says what
  // arrived; main/notify.mts decides. tell me when I am in another app, never
  // while I am in Agentbox.
  // A banner and the tray never disagree: whatever a banner told you about
  // while you were away is in the tray until you are back (w-93b3a1a796).
  let cornerTag: ReturnType<typeof createCornerTag> | null = null;
  const notifier = installNotifier({
    app, window, Notification, powerMonitor, ipcMain, nativeImage,
    openExternal: (url: string) => shell.openExternal(url),
    onArrivals: (list, needsYou) => team?.phoneArrivals(list, needsYou),
    onChange: () => cornerTag?.refresh(),
  });
  // THE CORNER TAG (w-dafae58a23): what is ready for her, floating over
  // whatever app she is in. Its page is built beside the app's own, and comes
  // from the dev server only when the app's own page does.
  cornerTag = createCornerTag({
    BrowserWindow, screen: electronScreen, ipcMain, Menu, powerMonitor, config, saveConfig, mainWindow: window,
    preload: path.join(appDir, 'main', 'corner-tag-preload.cjs'),
    glass: loadLiquidGlass(),
    told: () => notifier.told(),
    count: (name, props) => analytics.track(name, props),
    // `part` is the tag itself or the list beside it, one page drawn twice.
    load: (tagWindow, part) => {
      const devTag = process.env.ZERO_DEV_URL;
      const builtTag = path.join(appDir, 'renderer', 'dist', 'corner-tag.html');
      if (devTag && !fs.existsSync(builtTag)) tagWindow.loadURL(`${devTag.replace(/\/$/, '')}/corner-tag.html?part=${part}`);
      else tagWindow.loadFile(builtTag, { search: `part=${part}` });
    },
  });
  // Asked for once by the renderer as it mounts, rather than pushed on
  // did-finish-load, which races the first effects and would drop the very
  // message it exists to deliver.
  ipcMain.handle('zero:window-buttons', (_e, payload) => { tintWindowButtons(window, process.platform, payload?.dark); });
  ipcMain.handle('zero:boot-info', () => {
    const info = {
      reloaded: reloadRequested, builtAt: builtAt(), recovered: pendingRecovery,
      revived: pendingRevived, screenDetail: currentScreenDetail(),
    };
    reloadRequested = false;
    pendingRecovery = null;
    pendingRevived = null;
    return info;
  });
  // The window's own uncaught errors. The renderer cannot write a report
  // itself (it has no disk and should not have one), and 'render-process-gone'
  // only fires when the process DIES, which a thrown React error does not.
  ipcMain.handle('zero:crash', (_e, payload) => { reportFromRenderer(payload ?? {}); });
  answerDraftCopy({ ipcMain, file: path.join(userDir, 'drafts-copy.json') });
  recordBlankPages({
    ipcMain,
    window: () => window,
    dir: path.join(userDir, 'memory-log'),
    context: () => {
      const runs = supervisor.runsGoing();
      return {
        upMinutes: Math.round(process.uptime() / 60),
        running: runs.length,
        inCloud: runs.filter((s) => s.cloud).length,
        processes: app.getAppMetrics().map((m) => ({ type: m.type, mb: Math.round(m.memory.workingSetSize / 1024) })),
      };
    },
  });
  ipcMain.handle('zero:take-join', () => { const token = pendingJoin; pendingJoin = null; return token; });
  ipcMain.handle('zero:take-thread-link', () => { const thread = pendingThread; pendingThread = null; return thread; });
  ipcMain.handle('zero:take-shared-file', () => { const token = pendingSharedFile; pendingSharedFile = null; return token; });
  // External links from markdown open in the real browser; local artifacts
  // (a demo page, a screenshot a worker saved) open in their default app, so
  // "see it working" is one click from the message.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void openInBrowser(url, { shell });
    else if (url.startsWith('file://')) void openForThePerson(shell, decodeURIComponent(url.replace('file://', '')));
    return { action: 'deny' };
  });
  // A plain link the renderer did not catch would turn the whole window into
  // that page, with no Back and no Close. It goes to your own browser instead.
  window.webContents.on('will-navigate', (e, url) => {
    if (!leavesTheApp(window!.webContents.getURL(), url)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) void openInBrowser(url, { shell });
  });

  // WHAT AN EMBEDDED PAGE MAY DO IS DECIDED HERE, NOT ON THE TAG THAT ASKED.
  //
  // The pane draws a website now, which is the first code in this window that
  // nobody here wrote, so every webview is pinned below the tag: no preload,
  // sandboxed, context-isolated, node off, web security on, and no sound
  // before a click. main/webview-guard.mts is the rule and the reasons.
  window.webContents.on('will-attach-webview', (_e, webPreferences, params) => {
    hardenAttachedWebview(webPreferences, params);
  });

  // A page in the pane hides its scrollbar until you scroll, like the app's own
  // (frame-scrollbars.mts). Without it, a mouse on macOS gets a white track.
  quietTheFramesScrollbars(window.webContents);

  // A local app a worker names (http://localhost:3006) draws in the pane even
  // when it refuses to be framed, and its sign-in cookie sticks there
  // (main/local-app-frames.mts).
  letLocalAppsShowInThePane(window.webContents);

  // Escape must ALWAYS leave the junk browser, even when the guest page has
  // focus and would otherwise swallow the key. Intercept it below the page.
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;

    // A LINK IN A WEBSITE THAT WANTS A NEW WINDOW GOES TO YOUR OWN BROWSER.
    // The pane is one page at a time; a second Electron window would be a
    // browser we have not designed, and `allowpopups` is off anyway
    // (webview-guard.mts), so without this such a link does nothing at all.
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) void openInBrowser(url, { shell });
      return { action: 'deny' };
    });

    contents.on('before-input-event', (e, input) => {
      // ESCAPE HAS TO REACH THE APP FROM INSIDE A PAGE, and a webview is not
      // a frame of this window, so the handler above never hears it. It comes
      // up the same channel a frame's does, because the renderer answers that
      // one and decides there what escape means (whatTheFileSentUp). It used
      // to be sent on `zero:escape-browser`, the junk browser's own channel,
      // which no renderer code has listened to since that pane went: the key
      // landed nowhere and the pane took two presses to close.
      if (input.type === 'keyDown' && input.key === 'Escape' && window && !window.isDestroyed()) {
        // The keyboard is left where it is, exactly as it is for a frame: the
        // renderer blurs the page before the pane goes. Taking focus back
        // here first would move `document.activeElement` off the webview, and
        // the renderer's own check of the same fact would then refuse the key
        // that this just sent.
        window.webContents.send('zero:key-in-the-file', {
          key: input.key, meta: !!input.meta, ctrl: !!input.control, alt: !!input.alt, shift: !!input.shift,
          fromGuest: true,
        });
        return;
      }
      // The guest page owns the keyboard while she is in the junk browser, so
      // the window's handler never hears the zoom chord. Zoom the guest, not
      // the inbox: a webview carries its own level.
      const delta = zoomDeltaFor(input);
      if (delta !== null) {
        applyZoom(delta, contents);
        e.preventDefault();
      }
    });
  });

  // ZERO_DEBUG_CONSOLE: surface renderer and iframe console output in the
  // terminal, which is the only way to see inside a child frame on an
  // unattended run.
  if (process.env.ZERO_DEBUG_CONSOLE) {
    app.on('web-contents-created', (_e, contents) => {
      contents.on('console-message', (_ev, level, message, line, source) => {
        console.log(`[renderer:${level}] ${message} (${String(source).split('/').pop()}:${line})`);
      });
    });
    window.webContents.on('console-message', (_ev, level, message, line, source) => {
      console.log(`[renderer:${level}] ${message} (${String(source).split('/').pop()}:${line})`);
    });
  }

  const devUrl = process.env.ZERO_DEV_URL;
  const parts = [];
  if (process.env.ZERO_FIXTURES) parts.push(`fixtures=${process.env.ZERO_FIXTURES === 'empty' ? 'empty' : '1'}`);
  if (process.env.ZERO_FOCUS) parts.push('focus=1');
  const search = parts.length ? parts.join('&') : undefined;
  // A HOT-RELOADING WINDOW MUST NOT BE THE ONE SHE WORKS IN. Every dev window
  // that can ever exist comes through here, which is why the guard is here and
  // not in the npm script: the one that cost her an afternoon was started by
  // hand. See main/dev-window.mts for what it allows and why.
  const verdict = hotWindowVerdict({
    devUrl,
    fixtures: !!process.env.ZERO_FIXTURES,
    forced: process.env.ZERO_DEV_ON_REAL_STORE === '1',
    storeRoot: config.storeRoot,
    storeHasWork: storeHasWork(fs, path, config.storeRoot),
  });
  const built = path.join(appDir, 'renderer', 'dist', 'index.html');
  if (devUrl && !verdict.allow) {
    console.error(verdict.message);
    // AND IT STILL OPENS A WINDOW. Refusing the dev server and then showing
    // nothing would trade her bug for a dead app. The built renderer is the
    // right answer when there is one; when there is not, the dev server is
    // better than a blank screen and the line above already said so.
    if (fs.existsSync(built)) await window.loadFile(built, search ? { search } : undefined);
    else {
      console.error('  There is no built renderer to fall back to, so the dev server it is. Run `npm run build`.\n');
      await window.loadURL(search ? `${devUrl}?${search}` : devUrl);
    }
  } else if (devUrl) {
    await window.loadURL(search ? `${devUrl}?${search}` : devUrl);
  } else {
    await window.loadFile(built, search ? { search } : undefined);
  }
  pageReady = true;

  // Dev aid: ZERO_SCREENSHOT=path captures the window after load and quits,
  // so the UI can be verified without a human at the screen.
  const shotPath = process.env.ZERO_SCREENSHOT;
  if (shotPath) {
    console.log(`loaded: ${window.webContents.getURL()}`);
    setTimeout(async () => {
      try {
        if (process.env.ZERO_DEBUG_CONSOLE) {
          const dom = await window!.webContents.executeJavaScript(
            'JSON.stringify({ text: document.body.innerText.slice(0, 240), classes: [...document.querySelectorAll("[class]")].slice(0, 12).map(e => e.className) })',
          );
          console.log(`dom: ${dom}`);
        }
        const image = await window!.webContents.capturePage();
        const fs = await import('node:fs');
        fs.writeFileSync(shotPath, image.toPNG());
        console.log(`screenshot: ${shotPath}`);
      } catch (err) {
        console.error('screenshot failed:', (err as Error).message);
      }
      // The picture is taken, so the run is over whether the quit works or
      // not. On Linux it did not, and the shell's `timeout` ended these runs.
      quitThenExit(app, { what: 'the screenshot run' });
    }, Number(process.env.ZERO_SCREENSHOT_DELAY_MS ?? 2500));
  }

  askingQuit = askBeforeClosingWhileWorking({ app, window, dialog, working: () => supervisor._stoppedByQuitting(), name: Name }).quit;

  window.on('closed', () => {
    supervisor.stop();
    store.unwatch();
    window = null;
  });
}

// ONE the app, ever. Two instances mean two supervisors, and two supervisors
// spawn twin workers for every answered item (observed 2026-08-04: nine items
// double-spawned one second apart, four agents told the founder the same
// thing). A second launch just focuses the first.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv = []) => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
    const link = argv.find((a) => String(a).startsWith(`${JOIN_SCHEME}://`));
    if (link) openJoinLink(link);
  });
  // Stripe's last page links back on the app's scheme, which only needs the window.
  app.on('open-url', (e, url) => { e.preventDefault(); if (ourLink(url)) showWindow(); openJoinLink(url); });
  app.whenReady().then(() => {
    // A from-source Linux launch keeps the launcher command installed. The
    // entry runs that command; this only refreshes where it points. A packaged
    // build ships its own entry and must not write one from here.
    // LOADED HERE AND NOT AT THE TOP: scripts/ is not in the packaged app or the
    // npx package, and a static import of it stopped main.mts loading at all,
    // on every Mac (tests/the-mac-app-ships-every-file-it-starts-with).
    if (process.platform === 'linux' && !app.isPackaged) {
      import('../scripts/linux-launcher.mjs')
        .then(({ installLinuxLauncher }) => installLinuxLauncher({ appDir, env: process.env }))
        .catch(() => { /* a launcher is never a reason to stop a launch */ });
    }
    // The Windows Start menu shortcut is written here, not at install: only
    // Electron's writer gives it the app's id (scripts/windows-launcher.mjs).
    if (process.platform === 'win32' && !app.isPackaged) {
      import('../scripts/windows-launcher.mjs')
        .then(({ installWindowsLauncher }) => installWindowsLauncher({
          appDir,
          env: process.env,
          electronExe: process.execPath,
          writeShortcut: (file: string, operation: 'create', options: Electron.ShortcutDetails) => shell.writeShortcutLink(file, operation, options),
          readShortcut: (file: string) => shell.readShortcutLink(file),
        }))
        .catch(() => { /* a launcher is never a reason to stop a launch */ });
    }
    // THE ABOUT BOX SAYS AGENTBOX AND ITS OWN VERSION (w-db6f5e331e). Run from
    // source it read the bundle's, which is Electron's: "Electron 43.0.0".
    app.setAboutPanelOptions({ applicationName: NAME, applicationVersion: app.getVersion(), version: '' });
    // Only the installed app takes the invite scheme: run from source it would
    // point every link on the Mac at this checkout's Electron.
    if (app.isPackaged) app.setAsDefaultProtocolClient(JOIN_SCHEME);
    // Serve a granted file, and nothing else. A page under this scheme is one
    // of ours, but it is written by an agent and read by her, so the check is
    // on every request rather than only on the one the pane asked for.
    // On every spelling this app has used, because a stored url carries the
    // name the app had the day it was written.
    for (const scheme of DOC_SCHEMES) protocol.handle(scheme, async (request) => {
      const file = docPath(request.url);
      if (!file || !docGrants.allows(file)) return new Response('Not available.', { status: 403 });
      // A page's own pictures and films, which no thread names, may be in the cloud too.
      if (comeBackAt && !fs.existsSync(file)) {
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([comeBackAt(file).catch(() => false), new Promise((r) => { timer = setTimeout(r, COME_BACK_WAIT_MS); })]);
        clearTimeout(timer);
      }
      try {
        // The file is streamed exactly as it is on disk, pictures and all.
        // Nothing is injected into a page any more; see doc-scheme.mts for the
        // pinch zoom that briefly lived here and why she turned it down.
        //
        // NO-STORE, OR A REDRAWN PICTURE NEVER REACHES THE READER (w-3fc39983be).
        // The font in redrawn pictures looked unchanged, and that was a bug.
        // An agent redrew six pictures under the same names;
        // the page's html came back new and every <img> in it came back from
        // the window's memory, round one's pictures under round two's captions,
        // until a restart. Measured in a hidden probe of this exact setup
        // (file:// window, sandboxed frame, this scheme, net.fetch): picture
        // replaced on disk 2250 -> 3118 wide, page reopened, frame drew 2250.
        // With this header it drew 3118. These are local files; there is no
        // download to save by caching them.
        return noStore(await net.fetch(pathToFileURL(file).toString()), servedApart(file));
      } catch {
        return new Response('Not there.', { status: 404 });
      }
    });
    // And her own pictures, on their own scheme, so the window can draw them
    // whichever origin it was loaded from (main/img-scheme.mts). Two rules and
    // both have to pass: it is a picture, and it is inside a root the app owns.
    for (const scheme of IMG_SCHEMES) protocol.handle(scheme, async (request) => {
      const file = imgPath(request.url);
      if (!file || !servable(file, imageRoots())) return new Response('Not available.', { status: 403 });
      if (comeBackAt && !fs.existsSync(file)) {
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([comeBackAt(file).catch(() => false), new Promise((r) => { timer = setTimeout(r, COME_BACK_WAIT_MS); })]);
        clearTimeout(timer);
      }
      try {
        // A sound or a film is answered in the piece the player asked for, or
        // it plays but cannot be moved (mediaResponse, main/img-scheme.mts).
        const res = mediaType(file)
          ? await mediaResponse(file, request.headers.get('range'))
          : await net.fetch(pathToFileURL(file).toString());
        // The window is allowed to read its own pictures back out, which is
        // what a copy needs. This widens nothing: the two rules above already
        // decided this file may be seen at all, and only this window can ask on
        // this scheme.
        // No-store here too, for the same reason as the page scheme above: a
        // screenshot an agent retakes under the same name is still a new picture.
        // It reaches a fetch; an <img> keeps the window's copy per address
        // whatever this says, so viewers ask with seenAt (renderer/src/picture.ts).
        const out = noStore(res);
        out.headers.set('access-control-allow-origin', '*');
        return out;
      } catch {
        return new Response('Not there.', { status: 404 });
      }
    });
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
