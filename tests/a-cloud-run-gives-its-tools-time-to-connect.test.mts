// A CLOUD RUN GIVES ITS TOOLS TIME TO CONNECT.
//
// 2026-11-23: two cloud runs of one thread started with both tool servers
// failed, "connection timed out after 30000ms", and the first ran to its end
// without its store tools. The bridge socket was already open when the agent
// started (cloud/sandbox/server.mjs opens it before the spawn); the handshake
// goes to the Mac and back, and Claude Code's own limit for that is 30 s
// (MCP_TIMEOUT, read off the installed CLI). So the start now names a longer
// limit, and the stub also waits, up to a deadline, for a bridge not there yet.

import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { cloudRun, CLOUD_TOOLS_CONNECT_MS } from '../main/cloud/run.mts';
import { taskFolderPath } from '../main/task-folders.mts';

const STUB = fileURLToPath(new URL('../cloud/sandbox/mcp-stub.mjs', import.meta.url));
const LOGIN = { engine: 'claude', id: 'L1', key: 'logins/claude/L1.json' };

let tmp;
const savedConfigEnv = process.env.AGENTBOX_CLOUD_CONFIG;
afterEach(() => {
  if (savedConfigEnv === undefined) delete process.env.AGENTBOX_CLOUD_CONFIG; else process.env.AGENTBOX_CLOUD_CONFIG = savedConfigEnv;
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  tmp = null;
});
const fresh = () => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tools-connect-'))); return tmp; };

function startStub(sock, env = {}) {
  const child = spawn(process.execPath, [STUB, 'agentbox'], { env: { ...process.env, AGENTBOX_BRIDGE_SOCK: sock, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const exited = new Promise((r) => child.on('close', (code) => r({ code, err })));
  return { child, exited };
}

describe('the stub that stands in for a tool server in the sandbox', () => {
  it('waits for a bridge that opens after it starts, then says which server it is', async () => {
    const sock = path.join(fresh(), 'bridge.sock');
    const { child, exited } = startStub(sock);
    await new Promise((r) => setTimeout(r, 700));
    const hello = await new Promise((resolve) => {
      const server = net.createServer((s) => { s.setEncoding('utf8'); s.once('data', (d) => { resolve(d); s.end(); server.close(); }); });
      server.listen(sock);
    });
    expect(JSON.parse(String(hello).trim())).toEqual({ server: 'agentbox' });
    child.stdin.end();
    expect((await exited).code).toBe(0);
  });

  it('gives up at its deadline and says why, rather than waiting for ever', async () => {
    const sock = path.join(fresh(), 'never.sock');
    const at = Date.now();
    const { exited } = startStub(sock, { AGENTBOX_BRIDGE_WAIT_MS: '600' });
    const { code, err } = await exited;
    expect(code).toBe(1);
    expect(err).toMatch(/bridge unavailable/);
    expect(Date.now() - at).toBeGreaterThanOrEqual(500);
  });
});

describe('a cloud start', () => {
  it('tells Claude Code to wait minutes, not 30 seconds, for its tool servers to open', async () => {
    const dir = fresh();
    const repo = path.join(dir, 'repo');
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
    execFileSync('git', ['-c', 'user.email=a@e', '-c', 'user.name=a', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: repo });
    const folder = taskFolderPath(repo, 'w-1');
    fs.mkdirSync(path.dirname(folder), { recursive: true });
    execFileSync('git', ['worktree', 'add', '-q', '-b', 'agentbox/w-1', folder], { cwd: repo });
    const cfg = path.join(dir, 'cloud.json');
    fs.writeFileSync(cfg, JSON.stringify({ region: 'us-east-1', bucket: 'b', runtimeArn: 'arn:aws:bedrock-agentcore:us-east-1:000000000000:runtime/x' }));
    process.env.AGENTBOX_CLOUD_CONFIG = cfg;
    const configDir = path.join(dir, 'claude-home');
    fs.mkdirSync(configDir, { recursive: true });
    const mcpFile = path.join(dir, 'mcp.json');
    fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: { agentbox: { command: process.execPath, args: ['-e', ''] } } }));
    const objects = new Map();
    const sent = [];
    const stdin = new PassThrough();
    const code = await cloudRun({
      argv: ['-p', '--output-format', 'stream-json', '--mcp-config', mcpFile],
      env: { ...process.env, ZERO_ITEM: 'w-1', ZERO_PRODUCT: 'p', CLAUDE_CONFIG_DIR: configDir },
      cwd: folder,
      transport: { async invoke(_s, payload) { sent.push(payload); return payload.action === 'start' ? { ok: false, error: 'refused-for-the-test' } : { ok: true, events: [] }; }, async stop() {} },
      storage: {
        async put(k, body) { objects.set(k, Buffer.from(body)); },
        async get(k) { return objects.get(k) ?? null; },
        async exists(k) { return objects.has(k); },
        async getUrl(k) { return `http://127.0.0.1:9/${encodeURIComponent(k)}`; },
        async putUrl(k) { return `http://127.0.0.1:9/${encodeURIComponent(k)}`; },
      },
      login: LOGIN, stdin, stdout: new PassThrough(), stderr: new PassThrough(),
      remoteCommand: 'claude', stubPath: STUB, pollWaitMs: 50, resultsWaitMs: 500, watchParent: false, signals: new EventEmitter(),
      homeDir: path.join(dir, 'home'), imageCaps: ['offline', 'setup', 'kept', 'base'],
    });
    stdin.end();
    const start = sent.find((p) => p.action === 'start');
    expect(start, `exit ${code}`).toBeTruthy();
    expect(Number(start.env.MCP_TIMEOUT)).toBe(CLOUD_TOOLS_CONNECT_MS);
    expect(CLOUD_TOOLS_CONNECT_MS).toBeGreaterThanOrEqual(2 * 60_000);
  });
});
