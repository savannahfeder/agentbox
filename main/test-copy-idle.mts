// A test copy of the browser app (bin/agentbox.mjs) stops itself once nothing
// has used it for TEST_COPY_IDLE_MS. Harnesses start copies detached and
// without ZERO_ITEM, so when the agent that started one finishes without
// stopping it, the leftovers sweep cannot tie it to a task and it runs on.

import type { EventEmitter } from 'node:events';

export const TEST_COPY_IDLE_MS = 2 * 60 * 60_000;
const CHECK_MS = 5 * 60_000;

/** Only test harnesses set AGENTBOX_NO_SYSTEM_WINDOWS; a copy someone runs for real has no such mark. */
export function isTestCopy(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): boolean {
  return !!env.AGENTBOX_NO_SYSTEM_WINDOWS;
}

interface Options {
  server: EventEmitter;
  /** True while one of the copy's own agents is running. */
  busy: () => boolean;
  onUnused: () => void;
  idleMs?: number;
  clock?: () => number;
  /** false for tests, which call check() themselves. */
  timer?: boolean;
}

export function stopWhenUnused({ server, busy, onUnused, idleMs = TEST_COPY_IDLE_MS, clock = Date.now, timer = true }: Options) {
  let open = 0;
  let last = clock();
  let done = false;
  // An open window holds its event stream open, so an open connection is someone using it.
  server.on('connection', (socket: EventEmitter) => {
    open += 1;
    last = clock();
    socket.once('close', () => { open -= 1; last = clock(); });
  });
  server.on('request', () => { last = clock(); });
  const check = () => {
    if (done) return;
    if (open > 0 || busy()) { last = clock(); return; }
    if (clock() - last < idleMs) return;
    done = true;
    if (interval) clearInterval(interval);
    onUnused();
  };
  const interval = timer ? setInterval(check, CHECK_MS) : null;
  interval?.unref();
  return { check };
}
