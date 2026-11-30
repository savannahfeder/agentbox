// Security review of Dream, carried to Agentbox, 2026-11-29. Nothing in main/
// set a permission handler, and Electron grants every permission a page asks
// for by default. A website in the pane (persist:websites) got a live
// microphone stream, notifications as the app's own, a clipboard read, and
// opened another installed app through its URL scheme on load with no click;
// a page an agent wrote, framed inside the app's window, could ask the same.
// Measured by a fresh agent in a real Electron 43.8.4 run. Now a website may
// have fullscreen, a sanitized clipboard write and protected media only, and
// only the app's own top-level page is given anything else.
import { describe, it, expect } from 'vitest';
import { isAppWindow, onlyTheAppsOwnPagesAsk, websitesAskForLittle } from '../main/page-permissions.mts';

type Req = (wc: unknown, permission: string, callback: (ok: boolean) => void, details: { isMainFrame?: boolean }) => void;
type Check = (wc: unknown, permission: string, origin: string, details: { isMainFrame?: boolean }) => boolean;

function fakeSession() {
  const s: { request?: Req; check?: Check; setPermissionRequestHandler(h: Req): void; setPermissionCheckHandler(h: Check): void } = {
    setPermissionRequestHandler(h) { s.request = h; },
    setPermissionCheckHandler(h) { s.check = h; },
  };
  return s;
}
const asks = (s: ReturnType<typeof fakeSession>, wc: unknown, permission: string, isMainFrame = true) => {
  let given: boolean | null = null;
  s.request!(wc, permission, (ok) => { given = ok; }, { isMainFrame });
  return { given, checked: s.check!(wc, permission, 'https://x.test', { isMainFrame }) };
};

describe('a website in the pane', () => {
  const s = fakeSession();
  websitesAskForLittle(s as never);

  it.each(['media', 'notifications', 'clipboard-read', 'openExternal', 'geolocation', 'midi', 'pointerLock', 'display-capture', 'hid', 'serial', 'usb', 'idle-detection', 'storage-access'])('is refused %s', (permission) => {
    expect(asks(s, {}, permission)).toEqual({ given: false, checked: false });
  });

  it.each(['fullscreen', 'clipboard-sanitized-write', 'mediaKeySystem'])('may still have %s', (permission) => {
    expect(asks(s, {}, permission)).toEqual({ given: true, checked: true });
  });
});

describe("the app's own window", () => {
  const app = { id: 1 };
  const other = { id: 2 };
  const s = fakeSession();
  onlyTheAppsOwnPagesAsk(s as never, (wc) => wc === app);

  it('its own top-level page is given what it asks for, as before', () => {
    for (const permission of ['media', 'notifications', 'clipboard-read', 'fullscreen']) {
      expect(asks(s, app, permission), permission).toEqual({ given: true, checked: true });
    }
  });

  it('a page framed inside it, such as an agent-written page in the pane, is given nothing a website is not', () => {
    for (const permission of ['media', 'notifications', 'clipboard-read', 'openExternal']) {
      expect(asks(s, app, permission, false), permission).toEqual({ given: false, checked: false });
    }
    expect(asks(s, app, 'fullscreen', false)).toEqual({ given: true, checked: true });
  });

  it('a page in any other window or webview is given nothing a website is not', () => {
    expect(asks(s, other, 'media')).toEqual({ given: false, checked: false });
    expect(asks(s, null, 'notifications')).toEqual({ given: false, checked: false });
    expect(asks(s, other, 'fullscreen')).toEqual({ given: true, checked: true });
  });
});

describe("which pages are the app's own", () => {
  it('a window is, a webview or anything else is not', () => {
    expect(isAppWindow({ getType: () => 'window' } as never)).toBe(true);
    for (const type of ['webview', 'browserView', 'backgroundPage', 'remote', 'offscreen']) expect(isAppWindow({ getType: () => type } as never), type).toBe(false);
    expect(isAppWindow(null)).toBe(false);
  });
});
