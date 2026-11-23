// Keys that scroll the open thread. The window has the keyboard, not the
// thread's box, so the browser's own scrolling went to whatever was clicked last.
import { codeScroll } from './code-keys';

/** One step of an arrow, Chromium's own. */
const ROW = 40;
/** A smooth scroll still under way: the next press goes on from where it was headed. */
const STILL_GLIDING_MS = 400;

export type ScrollPress = {
  key: string;
  shift?: boolean;
  /** The thread offers options, which the arrows walk. */
  hasOptions?: boolean;
  /** A button or link has the keyboard, and Space presses it. */
  onAControl?: boolean;
  repeat?: boolean;
};

/** The key `codeScroll` reads for this press, or null when it does not scroll the thread. */
export function threadScrollKey({ key, shift = false, hasOptions = false, onAControl = false }: ScrollPress): string | null {
  if (key === ' ') return onAControl ? null : shift ? 'PageUp' : 'PageDown';
  if (key === 'PageUp' || key === 'PageDown' || key === 'Home' || key === 'End') return key;
  if ((key === 'ArrowDown' || key === 'ArrowUp') && !hasOptions) return key;
  return null;
}

type Box = {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
  scrollTo(to: { top: number; behavior?: ScrollBehavior }): void;
  dispatchEvent(e: Event): boolean;
};

const aimedAt = new WeakMap<object, { top: number; at: number }>();

/** Scrolls the box for this press. False when the press is not a scroll, so the key goes on to its other meanings. */
export function scrollTheThread(box: Box | null, press: ScrollPress, now = Date.now()): boolean {
  const key = threadScrollKey(press);
  if (!key || !box) return false;
  const last = aimedAt.get(box);
  const top = last && now - last.at < STILL_GLIDING_MS ? last.top : box.scrollTop;
  const to = codeScroll(key, { row: ROW, view: box.clientHeight, top, max: box.scrollHeight - box.clientHeight });
  if (to === null) return false;
  // The holds on the box (thread-bottom.ts) give way only to gestures heard on
  // the box itself. Not bubbling, so the window's key handler never hears it.
  box.dispatchEvent(new Event('keydown'));
  aimedAt.set(box, { top: to, at: now });
  box.scrollTo({ top: to, behavior: press.repeat ? 'auto' : 'smooth' });
  return true;
}

/**
 * Whether a button or link the keyboard reached has it, so Space presses that.
 * One a click left focused does not: Space would press it a second time.
 */
export function aControlHasTheKeys(target: EventTarget | null): boolean {
  const el = target as Element | null;
  const control = el && typeof el.closest === 'function' ? el.closest('button, a[href], summary, select, [role="button"]') : null;
  return !!control && control.matches(':focus-visible') && !control.matches('[data-clicked]');
}
