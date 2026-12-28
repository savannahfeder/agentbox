import { execFileSync, fork } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { hiddenBrowser, KEEPS_OFF_THE_KEYCHAIN } from '../shared/hidden-browser.mts';
import { latencyFixtureSize } from './lib/latency-fixture.mts';
import { evaluateGate, percentile, summarizeReps } from './lib/latency-gate.mts';

const script = fileURLToPath(import.meta.url);
const repo = path.resolve(path.dirname(script), '..');
const dist = path.join(repo, 'renderer', 'dist');
const defaultLoads = [0, 1, 6, 12];
// At 20 samples, nearest-rank p95 is the second slowest, not the maximum.
const iterations = 20;
const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const index = argv.indexOf('--' + name);
  if (index === -1) return fallback;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error('--' + name + ' needs a value');
  return value;
};

async function seed(root, now, measuredCycles) {
  const { projects, openPerProject, donePerProject } = latencyFixtureSize(measuredCycles);
  const rowsPerProject = openPerProject + donePerProject;
  const { machineryPath } = await import('../main/store/home.mts');
  const { buildLine } = await import('../shared/work-items.mts');
  const storeRoot = path.join(root, 'store');
  fs.writeFileSync(path.join(root, 'zero.config.json'), JSON.stringify({
    storeRoot, accountId: 'latency', engineChoice: '2025-01-01T00:00:00.000Z', diagnostics: false,
  }));
  let state = 271828;
  const words = ['review', 'draft', 'files', 'changes', 'results', 'update', 'plan', 'details', 'ready', 'summary'];
  const prose = (n) => Array.from({ length: n }, () => words[(state = (Math.imul(1664525, state) + 1013904223) >>> 0) % words.length]).join(' ');
  const agentRows = [];
  for (let p = 0; p < projects; p++) {
    const product = 'benchmark-' + p;
    const projectDir = path.join(storeRoot, 'accounts', 'latency', product);
    const repoPath = path.join(root, product);
    fs.mkdirSync(projectDir, { recursive: true });
    fs.mkdirSync(repoPath);
    fs.writeFileSync(path.join(projectDir, 'project.json'), JSON.stringify({
      schemaVersion: 2, id: product, name: 'Benchmark ' + p, repoPath,
    }));
    const ledger = machineryPath(projectDir, 'work-items.jsonl', storeRoot);
    const lines = [];
    for (let i = 0; i < rowsPerProject; i++) {
      const id = 'w-' + (p * rowsPerProject + i).toString(16).padStart(10, '0');
      const start = now - 600_000 - p * 50_000 - i * 1000;
      const done = i >= openPerProject;
      const active = i < 3;
      lines.push(buildLine({ id, patch: { title: 'Benchmark ' + p + '/' + i + ': ' + prose(6), body: prose(48), status: 'open', labels: ['founder'] }, source: 'founder', now: start }));
      const rounds = (p === 0 && (i === 0 || i === 3)) ? 64 : 3;
      for (let round = 0; round < rounds; round++) {
        lines.push(buildLine({ id, patch: { note: prose(72) }, now: start + round + 1 }));
      }
      lines.push(buildLine({ id, patch: { result: prose(30), ...(done ? { status: 'done' } : {}) }, now: start + rounds + 1 }));
      if (active) agentRows.push({ id, product, ledger, repoPath });
    }
    fs.mkdirSync(path.dirname(ledger), { recursive: true });
    fs.writeFileSync(ledger, lines.sort((a, b) => a.ts - b.ts).map((line) => JSON.stringify(line) + '\n').join(''));
  }
  return agentRows;
}

async function serve(port, agents, reps) {
  const root = process.env.AGENTBOX_LATENCY_ROOT;
  if (!process.send || !root || process.env.AGENTBOX_FRESH_USER !== '1'
    || !defaultLoads.includes(agents) || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('--serve is only used by the isolated benchmark driver');
  }
  const { bootHeadless, createServer, newToken, picturesTheAppOwns } = await import('../main/serve.mts');
  const { buildLine } = await import('../shared/work-items.mts');
  const now = Number(process.env.AGENTBOX_LATENCY_SEED_TIME);
  const rows = await seed(root, now, reps * iterations);
  const boot = await bootHeadless({ dataDir: root, appDir: root, userDir: root });
  const { store, supervisor } = boot;
  // IPC can also wake the clock. No benchmark action may start a real worker.
  supervisor.wake = () => {};
  store.watch();
  const delay = monitorEventLoopDelay({ resolution: 10 });
  const timers = [];
  const cadence = 200;
  for (const [index, { id, product, ledger, repoPath }] of rows.slice(0, agents).entries()) {
    const session = {
      itemId: id, product, startedAt: now, engine: 'claude', cwd: repoPath,
      tail: [], activeTools: new Map(), saying: '', sayingAt: now,
    };
    supervisor.sessions.set(id, session);
    let frame = 0;
    const partial = () => {
      frame++;
      const at = Date.now();
      const label = 'Reviewing synthetic batch ' + Math.floor(frame / 5);
      session.activeTools.set('read', { label, startedAt: session.startedAt });
      session.sayingAt = at;
      session.saying = ('Checking the next group of benchmark files. ').repeat(frame % 10 + 1);
      session.tail.push(label);
      if (session.tail.length > 40) session.tail.shift();
      supervisor.onChange?.();
      if (frame % 15 === 0) {
        const line = buildLine({ id, patch: { note: 'Synthetic worker update ' + frame + '. ' + session.saying }, now: at });
        fs.appendFileSync(ledger, JSON.stringify(line) + '\n');
      }
    };
    timers.push(setTimeout(() => {
      partial();
      timers.push(setInterval(partial, cadence));
    }, Math.floor(index * cadence / agents)));
  }
  const token = newToken();
  const server = createServer({
    channels: boot.channels, listeners: boot.window.listeners,
    dist, token, files: picturesTheAppOwns(boot),
  }).listen(port, '127.0.0.1');
  await once(server, 'listening');
  process.send({ url: 'http://127.0.0.1:' + server.address().port + '/?token=' + token });
  process.on('message', (command) => {
    if (command === 'reset') {
      delay.reset();
      delay.enable();
      process.send({ reset: true });
    } else if (command === 'stats') {
      delay.disable();
      process.send({ p95Ms: delay.count ? delay.percentile(95) / 1e6 : 0, maxMs: delay.max / 1e6 });
    }
  });
  process.on('disconnect', () => {
    for (const timer of timers) clearTimeout(timer);
    delay.disable();
    store.unwatch();
    server.close();
    server.closeAllConnections();
  });
}

function playwright() {
  const require = createRequire(import.meta.url);
  try { return require('playwright'); } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }
  const globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8', timeout: 10_000 }).trim();
  try { return createRequire(path.join(globalRoot, 'latency.cjs'))('playwright'); } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error('Install Playwright first: npm install -g playwright && playwright install chromium --only-shell');
  }
}

function fromChild(child, label) {
  if (child.exitCode !== null || child.signalCode !== null) {
    throw new Error('Benchmark server exited before ' + label);
  }
  return new Promise((resolve, reject) => {
    const finish = (error, message) => {
      clearTimeout(timer);
      child.off('message', reply).off('exit', exit).off('error', finish);
      if (error) reject(error);
      else resolve(message);
    };
    const reply = (message) => finish(null, message);
    const exit = (code, signal) => finish(new Error('Benchmark server exited (' + (signal ?? code) + ') during ' + label));
    const timer = setTimeout(() => finish(new Error('Benchmark server timed out during ' + label)), 15_000);
    child.once('message', reply).once('exit', exit).once('error', finish);
  });
}

function askChild(child, command) {
  const reply = fromChild(child, command);
  child.send(command);
  return reply;
}

function installProbe() {
  localStorage.setItem('zero.firstRun.done', '1');
  const selected = '.list-pane .row.selected[data-item-id]';
  const palette = '.palette-k .palette-input';
  const thread = '.focus-scroll[data-thread-id]';
  const activeTab = () => document.querySelector('.tm-tab.on')?.textContent;
  const rowId = () => document.querySelector(selected)?.getAttribute('data-item-id');
  let active;
  let recording = false;
  let longTasks = [];
  let frameGaps = [];
  let lastFrame;
  const longTaskObserver = new PerformanceObserver((list) => {
    if (recording) longTasks.push(...list.getEntries().map((e) => e.duration));
  });
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) longTaskObserver.observe({ type: 'longtask' });
  requestAnimationFrame(function frame(timestamp) {
    if (recording && lastFrame !== undefined) frameGaps.push(timestamp - lastFrame);
    lastFrame = recording ? timestamp : undefined;
    requestAnimationFrame(frame);
  });

  function visible(element) {
    return !!element?.getClientRects().length && getComputedStyle(element).visibility === 'visible';
  }

  function feedback(action) {
    switch (action.name) {
      case 'j':
      case 'k': return !!rowId() && rowId() !== action.row;
      case 'palette-open': {
        const input = document.querySelector(palette);
        return visible(input) && input === document.activeElement;
      }
      case 'palette-close': return !document.querySelector(palette);
      case 'thread-open': return Array.from(document.querySelectorAll(thread)).some((el) => el.getAttribute('data-thread-id') === action.row && visible(el));
      case 'thread-close': return !document.querySelector(thread);
      case 'done': return !document.querySelector('.list-pane .row[data-item-id="' + CSS.escape(action.row) + '"]');
      case 'progress': return activeTab()?.startsWith('In progress') === true;
      case 'inbox': return activeTab()?.startsWith('Needs you') === true && !!rowId();
      default: throw new Error('Unknown action ' + action.name);
    }
  }

  function check() {
    const action = active;
    if (!action || action.start === undefined || action.painting || !feedback(action)) return;
    action.painting = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (active !== action) return;
      action.painting = false;
      if (feedback(action)) settle({ ms: performance.now() - action.start });
    }));
  }

  function settle(result) {
    const action = active;
    active = undefined;
    clearTimeout(action.timer);
    action.resolve(result);
  }

  new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true });
  window.addEventListener('focusin', check, true);
  window.addEventListener('keydown', (event) => {
    if (event.isTrusted && active?.key === event.key && active.start === undefined) {
      active.start = event.timeStamp;
      queueMicrotask(check);
    }
  }, true);

  window.latencyProbe = {
    arm(name, key) {
      let resolve;
      const result = new Promise((done) => { resolve = done; });
      active = { name, key, row: rowId(), resolve };
      window.latencyProbe.result = result;
      if ((['j', 'k', 'thread-open', 'done'].includes(name) && !active.row) || feedback(active)) {
        settle({ error: 'expected starting state not found' });
      } else {
        active.timer = setTimeout(() => settle({ error: active.start === undefined ? 'keydown not observed' : 'expected DOM feedback not observed' }), 2000);
      }
    },
    start() {
      recording = true;
      longTasks = [];
      frameGaps = [];
      lastFrame = undefined;
    },
    stop() {
      longTasks.push(...longTaskObserver.takeRecords().map((e) => e.duration));
      recording = false;
      return { longTasks, frameGaps };
    },
  };
}

const actions = [
  ['j', 'j'],
  ['palette-open', process.platform === 'darwin' ? 'Meta+k' : 'Control+k', 'k'],
  ['palette-close', 'Escape'], ['k', 'k'],
  ['thread-open', 'Enter'], ['thread-close', 'Escape'],
  ['progress', 'Tab'], ['inbox', 'Shift+Tab', 'Tab'], ['done', 'e'],
];

async function cycle(page, samples, failures, warmup = false) {
  for (const [name, input, key = input] of actions) {
    // Separate the previous cycle's E from J so they aren't treated as typing.
    if (name === 'j' && !warmup) await page.waitForTimeout(275);
    // E is held after a screen change, except when clearing an inbox in a run.
    if (name === 'done' && warmup) await page.waitForTimeout(850);
    await page.evaluate(([name, key]) => window.latencyProbe.arm(name, key), [name, key]);
    await page.keyboard.press(input);
    const sample = await page.evaluate(() => window.latencyProbe.result);
    if (sample.error) {
      failures.push({ action: name, reason: sample.error });
      return;
    }
    samples[name].push(sample.ms);
  }
}

async function measureLoad(browser, folder, now, agents, reps) {
  const root = fs.mkdtempSync(path.join(folder, 'load-' + agents + '-'));
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const child = fork(script, ['--serve', '0', '--agents', String(agents), '--reps', String(reps)], {
    cwd: root,
    env: {
      PATH: process.env.PATH, TMPDIR: os.tmpdir(), NODE_OPTIONS: process.env.NODE_OPTIONS ?? '',
      HOME: home, XDG_DATA_HOME: path.join(home, 'data'), XDG_CONFIG_HOME: path.join(home, 'config'),
      AGENTBOX_FRESH_USER: '1', AGENTBOX_LATENCY_ROOT: root, AGENTBOX_LATENCY_SEED_TIME: String(now),
    },
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  let page;
  try {
    const { url } = await fromChild(child, 'startup');
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(installProbe);
    await page.goto(url, { timeout: 15_000 });
    const inbox = page.locator('.workspace-tab[data-tab="inbox"]');
    const row = page.locator('.list-pane .row.selected[data-item-id]');
    await Promise.race([inbox.waitFor({ timeout: 15_000 }), row.waitFor({ timeout: 15_000 })]);
    if (!(await row.count()) && await inbox.count()) await inbox.click();
    await row.waitFor({ timeout: 10_000 });
    const emptySamples = () => Object.fromEntries(actions.map(([name]) => [name, []]));
    const warmupFailures = [];
    await cycle(page, emptySamples(), warmupFailures, true);
    const failures = warmupFailures.map((failure) => ({ ...failure, warmup: true }));
    const samplesByRep = [];
    await askChild(child, 'reset');
    await page.evaluate(() => window.latencyProbe.start());
    for (let rep = 0; rep < reps && !failures.length; rep++) {
      const samples = emptySamples();
      samplesByRep.push(samples);
      for (let step = 0; step < iterations && !failures.length; step++) await cycle(page, samples, failures);
    }
    const { longTasks, frameGaps } = await page.evaluate(() => window.latencyProbe.stop());
    const eventLoop = await askChild(child, 'stats');
    return {
      agents, ...summarizeReps(samplesByRep.map((samples) => Object.values(samples).flat())), failures: failures.length, feedbackErrors: failures,
      actions: Object.fromEntries(actions.map(([name]) => [name, summarizeReps(samplesByRep.map((samples) => samples[name]))])),
      longTasks: { n: longTasks.length, totalMs: longTasks.reduce((sum, ms) => sum + ms, 0), maxMs: Math.max(0, ...longTasks) },
      frames: { n: frameGaps.length, p95Ms: percentile(frameGaps, 95), worstMs: Math.max(0, ...frameGaps), missedFraction: frameGaps.filter((ms) => ms > 20).length / (frameGaps.length || 1) },
      eventLoop,
    };
  } finally {
    try { await page?.close(); } finally {
      if (child.exitCode === null && child.signalCode === null && child.pid) {
        const exited = once(child, 'exit');
        child.kill();
        await exited;
      }
    }
  }
}

function print(report) {
  const ms = (value) => value.toFixed(1);
  const stats = ({ n, p50Ms, p95Ms, p99Ms }) => [n, ms(p50Ms), ms(p95Ms), ms(p99Ms)].join('\t');
  console.log('\nKeypress to next paint (ms) · ' + report.date + ' · Chromium ' + report.chromium);
  console.log('p95 is the median of per-rep p95s (' + report.reps + ' reps × ' + report.iterations + ' iterations).');
  console.log('Agents\tAction\tN\tp50\tp95\tp99');
  for (const s of report.scenarios) {
    for (const [name, values] of [['overall', s], ...Object.entries(s.actions)]) console.log(s.agents + '\t' + name + '\t' + stats(values));
    for (const error of s.feedbackErrors) console.error(s.agents + ' agents / ' + error.action + (error.warmup ? ' (warmup)' : '') + ': ' + error.reason);
  }
  console.log('\nAgents\tFailures\tLong tasks N/total/max ms\tFrame gaps p95/worst ms\t>20 ms\tMain loop p95/max ms');
  for (const { agents, failures, longTasks, frames, eventLoop } of report.scenarios) {
    console.log([agents, failures, [longTasks.n, ms(longTasks.totalMs), ms(longTasks.maxMs)].join('/'),
      ms(frames.p95Ms) + '/' + ms(frames.worstMs), (100 * frames.missedFraction).toFixed(1) + '%',
      ms(eventLoop.p95Ms) + '/' + ms(eventLoop.maxMs)].join('\t'));
  }
}

async function measure() {
  const loads = flag('loads', defaultLoads.join(',')).split(',').map((value) => value === '' ? NaN : Number(value));
  const reps = Number(flag('reps', '3'));
  const baselinePath = flag('baseline', path.join(repo, 'scripts', 'latency-baseline.json'));
  const out = flag('out');
  const check = argv.includes('--check');
  const write = argv.includes('--write-baseline');
  if (loads.some((load) => !defaultLoads.includes(load)) || new Set(loads).size !== loads.length) throw new Error('--loads must be a unique list from 0,1,6,12');
  if (!Number.isSafeInteger(reps) || reps < 1) throw new Error('--reps must be a positive integer');
  if (check && write) throw new Error('Use either --check or --write-baseline, not both');
  if (write && loads.length !== defaultLoads.length) throw new Error('--write-baseline requires all four loads');
  if (out && path.resolve(out) === path.resolve(baselinePath)) throw new Error('Use --write-baseline to update the baseline');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Build the renderer first: npm run build');
  const { chromium } = playwright();
  const executablePath = hiddenBrowser() ?? undefined;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbox-latency-'));
  let browser;
  try {
    browser = await chromium.launch({ executablePath, args: KEEPS_OFF_THE_KEYCHAIN });
    const now = Date.now();
    const report = { date: new Date(now).toISOString(), chromium: browser.version(), reps, iterations, scenarios: [] };
    for (const agents of loads) report.scenarios.push(await measureLoad(browser, folder, now, agents, reps));
    print(report);
    const save = (file) => fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
    if (check) {
      try {
        const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
        report.gate = evaluateGate(report, { scenarios: baseline.scenarios.filter((s) => loads.includes(s.agents)) });
        console.log('\n' + report.gate.summary);
        if (!report.gate.ok) process.exitCode = 1;
      } catch (error) {
        process.exitCode = 1;
        const summary = 'Cannot read or compare baseline ' + baselinePath + ': ' + error.message;
        report.gate = { ok: false, checks: [], regressions: [], summary };
        console.error(summary);
      }
    }
    if (out) save(out);
    if (report.scenarios.some((s) => s.failures > 0)) process.exitCode = 1;
    else if (write) save(baselinePath);
  } finally {
    try { await browser?.close(); } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  }
}

if (argv[0] === '--serve') await serve(Number(flag('serve')), Number(flag('agents')), Number(flag('reps')));
else await measure();
