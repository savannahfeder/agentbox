// What a page may be given. Electron grants every permission a page asks for
// unless a session says otherwise, so a website in the pane, or a page an agent
// wrote framed inside the app, could open the microphone, post notifications as
// the app, read the clipboard or launch another app by its URL scheme.
import type { Session, WebContents } from 'electron';

type Asker = Pick<Session, 'setPermissionRequestHandler' | 'setPermissionCheckHandler'>;

const A_WEBSITE_MAY = new Set(['fullscreen', 'clipboard-sanitized-write', 'mediaKeySystem']);

/** A website in the pane: a video may go full screen and protected media plays, nothing else. */
export function websitesAskForLittle(session: Asker): void {
  session.setPermissionRequestHandler((_wc, permission, callback) => callback(A_WEBSITE_MAY.has(permission)));
  session.setPermissionCheckHandler((_wc, permission) => A_WEBSITE_MAY.has(permission));
}

/** The app's own top-level page is given what it asks for; a frame inside it or any other page, only what a website may have. */
export function onlyTheAppsOwnPagesAsk(session: Asker, isTheApp: (wc: WebContents | null) => boolean): void {
  const may = (wc: WebContents | null, permission: string, isMainFrame: boolean | undefined) => (isTheApp(wc) && isMainFrame !== false) || A_WEBSITE_MAY.has(permission);
  session.setPermissionRequestHandler((wc, permission, callback, details) => callback(may(wc, permission, details.isMainFrame)));
  session.setPermissionCheckHandler((wc, permission, _origin, details) => may(wc, permission, details.isMainFrame));
}

/** A window of the app's own, not a webview or another kind of page. */
export const isAppWindow = (wc: WebContents | null): boolean => !!wc && wc.getType() === 'window';
