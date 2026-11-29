// A CLOUD RUN IS NOT HANDED TO A MACHINE THAT SAT IDLE TOO LONG.
//
// AgentCore boots spare machines ahead and hands each new session one of
// them; it retires a spare at about 45 minutes. In the week to 2026-11-28,
// 15 runs died within a minute of starting, with no line in the machine's log
// after "running" (CloudWatch, 1,941 runs). The older the spare, the likelier:
// 1 in 929 for one idle under 5 minutes, 8 in 216 for one idle 30 minutes or
// more, and 10 of the 15 had been idle 20 minutes or more. Each lost its run
// and the thread waited minutes to try again. Now the Mac asks a machine to
// refuse a start once it has waited 20 minutes, lets that one go and starts on
// another; the last try takes whatever machine it gets. An app that does not
// ask is started as before.
//
// Driven on the real sandbox server, with a stand-in bucket.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSandbox } from '../cloud/sandbox/server.mjs';
import { cloudRun, SPARE_TOO_OLD_MS } from '../main/cloud/run.mts';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const FAKE_CLAUDE = here('./fixtures/cloud/fake-claude.mjs');
const FAKE_STORE = here('./fixtures/cloud/fake-store-server.mjs');
const STUB = here('../cloud/sandbox/mcp-stub.mjs');
const LOGIN = { engine: 'claude', id: 'L1', key: 'logins/claude/L1.json' };
const MIN = 60_000;

let tmp; let s3; let s3Url; let objects; let mac; let machines; let stops; let sessions;
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'idle-spare-')));
  objects = new Map();
  objects.set(LOGIN.key, Buffer.from(JSON.stringify({ engine: 'claude', token: 'tok-123-cloud-signin-only' })));
  machines = []; stops = []; sessions = new Map();
  s3 = http.createServer((req, res) => {
    const k = decodeURIComponent(req.url.slice(1).split('?')[0]);
    if (req.method === 'GET') { const b = objects.get(k); res.writeHead(b ? 200 : 404); return res.end(b); }
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => { objects.set(k, Buffer.concat(chunks)); res.writeHead(200); res.end(); });
  });
  await new Promise((r) => s3.listen(0, '127.0.0.1', r));
  s3Url = `http://127.0.0.1:${s3.address().port}`;
  mac = path.join(tmp, 'mac', 'repo');
  fs.mkdirSync(mac, { recursive: true });
  git(mac, 'init', '-q', '-b', 'main');
  git(mac, 'config', 'user.email', 'dev@example.com');
  git(mac, 'config', 'user.name', 'Dev');
  fs.writeFileSync(path.join(mac, 'a.txt'), 'one\n');
  git(mac, 'add', '.');
  git(mac, 'commit', '-q', '-m', 'first');
  git(mac, 'checkout', '-q', '-b', 'agentbox/w-1');
});

afterEach(async () => {
  for (const m of machines) await m.sandbox.close();
  s3.closeAllConnections();
  await new Promise((r) => s3.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
});

// The spares AgentCore will hand out, oldest first, each as idle as it says.
async function spares(...idleMinutes) {
  for (const [i, idle] of idleMinutes.entries()) {
    const sandbox = createSandbox({ workRoot: path.join(tmp, `vm${i}-work`), pathRoot: path.join(tmp, `vm${i}`), bridgeSocket: path.join(tmp, `bridge${i}.sock`), upAt: Date.now() - idle * MIN });
    const url = `http://127.0.0.1:${(await sandbox.listen(0, '127.0.0.1')).port}`;
    machines.push({ sandbox, url, idle, starts: [] });
  }
}

const transport = {
  async invoke(sessionId, payload) {
    if (!sessions.has(sessionId)) sessions.set(sessionId, machines[sessions.size]);
    const m = sessions.get(sessionId);
    if (payload.action === 'start') m.starts.push(payload);
    const res = await fetch(`${m.url}/invocations`, { method: 'POST', body: JSON.stringify(payload), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(30_000) });
    return res.json();
  },
  async stop(sessionId) { stops.push(sessionId); },
};
const storage = {
  async put(k, body) { objects.set(k, Buffer.from(body)); },
  async get(k) { return objects.get(k) ?? null; },
  async getUrl(k) { return `${s3Url}/${encodeURIComponent(k)}`; },
  async putUrl(k) { return `${s3Url}/${encodeURIComponent(k)}`; },
};

function launch() {
  const configDir = path.join(tmp, 'mac', 'claude-home');
  fs.mkdirSync(configDir, { recursive: true });
  const mcpFile = path.join(tmp, 'mac', 'mcp.json');
  fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: { agentbox: { command: process.execPath, args: [FAKE_STORE], env: { FAKE_STORE_LOG: path.join(tmp, 'store.log') } } } }));
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let out = ''; let err = '';
  stdout.on('data', (d) => { out += d; if (out.includes('"type":"result"')) stdin.end(); });
  stderr.on('data', (d) => { err += d; });
  const done = cloudRun({
    argv: [FAKE_CLAUDE, '-p', '--output-format', 'stream-json', '--mcp-config', mcpFile],
    env: { ...process.env, ZERO_ITEM: 'w-1', ZERO_PRODUCT: 'p', CLAUDE_CONFIG_DIR: configDir, AGENTBOX_HOME: path.join(tmp, 'mac') },
    cwd: mac, transport, storage, login: LOGIN,
    stdin, stdout, stderr, remoteCommand: process.execPath, stubPath: STUB, pollWaitMs: 200, resultsWaitMs: 8000, watchParent: false, signals: new EventEmitter(),
    homeDir: path.join(tmp, 'home'),
  });
  stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: 'please do it' } }) + '\n');
  return { done, err: () => err };
}

const ran = (m) => m.starts.length > 0 && fs.existsSync(path.join(tmp, `vm${machines.indexOf(m)}`, mac));

describe('a cloud run and the spare machine it is given', () => {
  it('waits for a spare at most 20 minutes', () => {
    expect(SPARE_TOO_OLD_MS).toBe(20 * MIN);
  });

  it('a spare idle 25 minutes is let go and the run starts on the next one, and its work comes home', async () => {
    await spares(25, 1);
    const run = launch();
    expect(await run.done, run.err()).toBe(0);
    const [stale, fresh] = machines;
    expect(ran(stale)).toBe(false);
    expect(ran(fresh)).toBe(true);
    const [first, second] = [...sessions.keys()];
    expect(second).not.toBe(first);
    expect(stops).toContain(first);
    expect(stale.starts[0].runId).toBe(fresh.starts[0].runId);
    expect(run.err()).toMatch(/waited 25 minutes/);
  });

  it('a spare idle 19 minutes is used', async () => {
    await spares(19, 1);
    const run = launch();
    expect(await run.done, run.err()).toBe(0);
    expect(ran(machines[0])).toBe(true);
    expect(machines[1].starts).toHaveLength(0);
    expect(sessions.size).toBe(1);
  });

  it('when every spare is old, the third is used anyway rather than the run failing', async () => {
    await spares(40, 38, 35, 1);
    const run = launch();
    expect(await run.done, run.err()).toBe(0);
    expect(machines.map((m) => m.starts.length)).toEqual([1, 1, 1, 0]);
    expect(ran(machines[2])).toBe(true);
    expect(machines[2].starts[0].refuseIfUpMs).toBeUndefined();
  });
});

describe('the cloud machine asked to start a run', () => {
  const start = (s, extra = {}) => fetch(`${s.url}/invocations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'start', runId: 'r-1', cwd: '/work', plain: true, argv: ['true'], ...extra }) }).then((r) => r.json());

  it('refuses when it has been up longer than the Mac allows, saying how long', async () => {
    await spares(25);
    const answer = await start(machines[0], { refuseIfUpMs: 20 * MIN });
    expect(answer).toMatchObject({ ok: false, error: 'stale-machine' });
    expect(Math.round(answer.upMs / MIN)).toBe(25);
  });

  it('starts as before for an app that does not ask, however long it has been up', async () => {
    await spares(25);
    const answer = await start(machines[0]);
    expect(answer.error).not.toBe('stale-machine');
  });

  it('does not refuse the same run asked again once it has started', async () => {
    await spares(1);
    const first = await start(machines[0], { refuseIfUpMs: 20 * MIN });
    expect(first.ok).toBe(true);
    const again = await start(machines[0], { refuseIfUpMs: 1 });
    expect(again).toMatchObject({ ok: true, already: true });
  });
});
