// A MEMORY SAVED IN A CLOUD RUN IS READ BY THE NEXT RUN ON THE MAC.
//
// What broke (found 2026-11-28): a cloud run is sent the project's memories
// and its agent saves new ones beside its conversation, under the TASK
// folder's name, because in the cloud the task folder is a repository of its
// own. That folder came home as it was. On the Mac, Claude Code reads a task
// folder's memories under the MAIN checkout's name, so everything an agent
// learned in the cloud was laid where nothing reads it. Measured by driving a
// real sandbox run from a linked worktree and listing both folders after it.
//
// Now the homecoming moves what the run saved into the main checkout's folder,
// keeping what this computer's agents saved meanwhile.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSandbox } from '../cloud/sandbox/server.mjs';
import { cloudRun } from '../main/cloud/run.mts';
import { claudeMemoryFolder, takeCloudMemoriesHome } from '../main/memories-follow-the-account.mts';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FAKE_CLAUDE = here('./fixtures/cloud/fake-claude.mjs');
const FAKE_STORE = here('./fixtures/cloud/fake-store-server.mjs');
const STUB = here('../cloud/sandbox/mcp-stub.mjs');
const LOGIN = { engine: 'claude', id: 'L1', key: 'logins/claude/L1.json' };
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();

let tmp: string; let sandbox: ReturnType<typeof createSandbox>; let sandboxUrl: string; let s3: http.Server; let s3Url: string;
let objects: Map<string, Buffer>; let repo: string; let task: string;

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-memory-home-')));
  objects = new Map();
  s3 = http.createServer((req, res) => {
    const k = decodeURIComponent(req.url!.slice(1).split('?')[0]);
    if (req.method === 'GET') { const b = objects.get(k); res.writeHead(b ? 200 : 404); return res.end(b); }
    const chunks: Buffer[] = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => { objects.set(k, Buffer.concat(chunks)); res.writeHead(200); res.end(); });
  });
  await new Promise<void>((r) => s3.listen(0, '127.0.0.1', r));
  s3Url = `http://127.0.0.1:${(s3.address() as { port: number }).port}`;
  sandbox = createSandbox({ workRoot: path.join(tmp, 'vm-work'), pathRoot: path.join(tmp, 'vm'), bridgeSocket: path.join(tmp, 'bridge.sock') });
  objects.set(LOGIN.key, Buffer.from(JSON.stringify({ engine: 'claude', token: 'tok-123-cloud-signin-only' })));
  const addr = await sandbox.listen(0, '127.0.0.1');
  sandboxUrl = `http://127.0.0.1:${addr.port}`;

  repo = path.join(tmp, 'mac', 'repo');
  fs.mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'dev@example.com');
  git(repo, 'config', 'user.name', 'Dev');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'first');
  task = path.join(repo, '.claude', 'worktrees', 'w-1');
  git(repo, 'worktree', 'add', '-q', '-b', 'agentbox/w-1', task);
});

afterEach(async () => {
  await sandbox?.close();
  s3.closeAllConnections();
  await new Promise((r) => s3.close(r));
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const transport = {
  async invoke(_sessionId: string, payload: unknown) {
    const res = await fetch(`${sandboxUrl}/invocations`, { method: 'POST', body: JSON.stringify(payload), headers: { 'content-type': 'application/json' } });
    return res.json();
  },
  async stop() {},
};
const storage = {
  async put(k: string, body: Buffer) { objects.set(k, Buffer.from(body)); },
  async get(k: string) { return objects.get(k) ?? null; },
  async getUrl(k: string) { return `${s3Url}/${encodeURIComponent(k)}`; },
  async putUrl(k: string) { return `${s3Url}/${encodeURIComponent(k)}`; },
};

function launch(configDir: string, message: string) {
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
    cwd: task, transport, storage, login: LOGIN,
    stdin, stdout, stderr, remoteCommand: process.execPath, stubPath: STUB, pollWaitMs: 200, resultsWaitMs: 8000, watchParent: false,
    homeDir: path.join(tmp, 'home'),
  });
  stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: message } }) + '\n');
  return { done, err: () => err };
}

describe('a memory the agent saved in a cloud run', () => {
  it('comes home to the main checkout\'s memories, beside the ones the Mac already had', async () => {
    const configDir = path.join(tmp, 'mac', 'claude-home');
    const mine = claudeMemoryFolder(configDir, repo);
    fs.mkdirSync(mine, { recursive: true });
    fs.writeFileSync(path.join(mine, 'MEMORY.md'), '- [Ship rules](ship-rules.md)\n');
    fs.writeFileSync(path.join(mine, 'ship-rules.md'), 'ask first\n');
    const past = Date.now() / 1000 - 3600;
    for (const f of ['MEMORY.md', 'ship-rules.md']) fs.utimesSync(path.join(mine, f), past, past);

    const run = launch(configDir, 'REMEMBER this please');
    expect(await run.done, run.err()).toBe(0);

    expect(fs.readFileSync(path.join(mine, 'cloud-learned.md'), 'utf8')).toBe('what the agent learned in the cloud\n');
    expect(fs.readFileSync(path.join(mine, 'MEMORY.md'), 'utf8')).toBe('- [Ship rules](ship-rules.md)\n- [Learned in the cloud](cloud-learned.md)\n');
    expect(fs.readFileSync(path.join(mine, 'ship-rules.md'), 'utf8')).toBe('ask first\n');
    // Nothing is left under the task folder's name to be mistaken for them.
    expect(fs.existsSync(claudeMemoryFolder(configDir, task))).toBe(false);
  }, 60_000);
});

describe('taking a cloud run\'s memories home', () => {
  const folders = () => {
    const brought = path.join(tmp, 'brought');
    const into = path.join(tmp, 'into');
    fs.mkdirSync(brought, { recursive: true });
    fs.mkdirSync(into, { recursive: true });
    const put = (dir: string, name: string, body: string, at: number) => {
      fs.writeFileSync(path.join(dir, name), body);
      fs.utimesSync(path.join(dir, name), at / 1000, at / 1000);
    };
    return { brought, into, put, read: (name: string) => fs.readFileSync(path.join(into, name), 'utf8') };
  };
  const start = Date.now() - 10 * 60_000;

  it('keeps a memory this computer changed while the run was away and the run did not', () => {
    const { brought, into, put, read } = folders();
    put(into, 'a.md', 'changed here\n', start + 60_000);
    put(brought, 'a.md', 'as it was sent\n', start - 60_000);
    expect(takeCloudMemoriesHome({ brought, into, since: start })).toBe(0);
    expect(read('a.md')).toBe('changed here\n');
  });

  it('keeps both sides\' lines of an index both changed', () => {
    const { brought, into, put, read } = folders();
    put(into, 'MEMORY.md', '- old\n- from here\n', start + 60_000);
    put(brought, 'MEMORY.md', '- old\n- from the cloud\n', start + 120_000);
    expect(takeCloudMemoriesHome({ brought, into, since: start })).toBe(1);
    expect(read('MEMORY.md')).toBe('- old\n- from the cloud\n- from here\n');
  });

  it('leaves a main checkout\'s own folder alone', () => {
    const { into, put, read } = folders();
    put(into, 'a.md', 'mine\n', start + 60_000);
    expect(takeCloudMemoriesHome({ brought: into, into, since: start })).toBe(0);
    expect(read('a.md')).toBe('mine\n');
  });
});
