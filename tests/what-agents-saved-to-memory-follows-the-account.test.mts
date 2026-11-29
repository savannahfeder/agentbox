// WHAT AGENTS SAVED TO MEMORY FOLLOWS THE ACCOUNT, NOT THE COMPUTER.
//
// What broke (2026-11-28): Claude Code keeps what an agent learned about a
// project in `<login>/projects/<folder>/memory/`, on one computer, under one
// login. A new computer, a second login, a cleared disk or the phone's cloud
// runs started from nothing, so weeks of learning were one computer's alone.
// Measured by looking: nothing in the app read or sent those folders except a
// cloud run's one-way copy up.
//
// Now each signed-in computer keeps them with the account, file by file. Here
// two computers (two folders, two state files) share one account in the
// stand-in cloud, which keeps the database's rules.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createMemoryCloud, signUpMemory, memoryBackend } from '../main/team/memory-cloud.mts';
import * as disk from '../main/store/work-items.mts';
import { Store } from '../main/store.mts';
import { createTeamService } from '../main/team/index.mts';
import { memorySession } from '../main/team/session.mts';
import { memoryHomeOf, memoryPlaces, mergeIndex, remoteName, syncMemories, claudeMemoryFolder } from '../main/memories-follow-the-account.mts';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true }); });
const temp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'memories-'))); dirs.push(d); return d; };

const PROJECT = 'git:github.com/acme/app';
function world() {
  const top = temp();
  const cloud = createMemoryCloud();
  const me = memoryBackend(cloud, signUpMemory(cloud, { email: 'maya@northwind.test', name: 'Maya' }));
  const computer = (name: string) => {
    const folder = path.join(top, name, 'memory');
    const stateFile = path.join(top, name, 'state.json');
    return {
      folder,
      write: (file: string, body: string, at?: number) => {
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, file), body);
        if (at) fs.utimesSync(path.join(folder, file), at / 1000, at / 1000);
      },
      read: (file: string) => { try { return fs.readFileSync(path.join(folder, file), 'utf8'); } catch { return null; } },
      sync: (calls = me) => syncMemories({ calls, places: [{ project: PROJECT, folder }], stateFile }),
    };
  };
  return { cloud, me, computer, top };
}

describe('a memory saved on one computer', () => {
  it('reaches the next computer signed in to the same account', async () => {
    const { computer } = world();
    const a = computer('a');
    const b = computer('b');
    a.write('MEMORY.md', '- [Ship rules](ship-rules.md) — ask first\n');
    a.write('ship-rules.md', 'Wait for approval before shipping.\n');
    expect(await a.sync()).toEqual({ pulled: 0, pushed: 2, removed: 0 });
    expect(await b.sync()).toEqual({ pulled: 2, pushed: 0, removed: 0 });
    expect(b.read('ship-rules.md')).toBe('Wait for approval before shipping.\n');
    // Nothing changed: a second pass sends and takes nothing.
    expect(await a.sync()).toEqual({ pulled: 0, pushed: 0, removed: 0 });
    expect(await b.sync()).toEqual({ pulled: 0, pushed: 0, removed: 0 });
  });

  it('is changed on the other computer when it is changed here', async () => {
    const { computer } = world();
    const a = computer('a');
    const b = computer('b');
    a.write('ship-rules.md', 'one\n');
    await a.sync(); await b.sync();
    b.write('ship-rules.md', 'two\n');
    await b.sync();
    await a.sync();
    expect(a.read('ship-rules.md')).toBe('two\n');
  });

  it('is deleted on the other computer only when that copy had not changed', async () => {
    const { computer } = world();
    const a = computer('a');
    const b = computer('b');
    a.write('MEMORY.md', '- index\n');
    a.write('old.md', 'stale\n');
    await a.sync(); await b.sync();
    fs.rmSync(path.join(a.folder, 'old.md'));
    expect((await a.sync()).pushed).toBe(1);
    expect((await b.sync()).removed).toBe(1);
    expect(b.read('old.md')).toBeNull();
  });

  it('that was edited here while another computer deleted it is kept and sent again', async () => {
    const { computer } = world();
    const a = computer('a');
    const b = computer('b');
    a.write('MEMORY.md', '- index\n');
    a.write('note.md', 'v1\n');
    await a.sync(); await b.sync();
    fs.rmSync(path.join(a.folder, 'note.md'));
    await a.sync();
    b.write('note.md', 'v2, edited\n');
    await b.sync();
    expect(b.read('note.md')).toBe('v2, edited\n');
    await a.sync();
    expect(a.read('note.md')).toBe('v2, edited\n');
  });
});

describe('a computer that lost its memories', () => {
  it('takes them back from the account and deletes nothing there', async () => {
    const { computer, me } = world();
    const a = computer('a');
    a.write('MEMORY.md', '- [One](one.md)\n');
    a.write('one.md', 'learned over weeks\n');
    await a.sync();
    fs.rmSync(a.folder, { recursive: true });
    expect(await a.sync()).toEqual({ pulled: 2, pushed: 0, removed: 0 });
    expect(a.read('one.md')).toBe('learned over weeks\n');
    expect((await me.memories()).every((m) => m.body !== null)).toBe(true);
  });

  it('that lost its state file too sends back what it has without deleting', async () => {
    const { computer, top } = world();
    const a = computer('a');
    a.write('one.md', 'kept\n');
    await a.sync();
    fs.rmSync(path.join(top, 'a', 'state.json'));
    expect(await a.sync()).toEqual({ pulled: 0, pushed: 0, removed: 0 });
    expect(a.read('one.md')).toBe('kept\n');
  });
});

describe('the index both computers added to', () => {
  it('keeps both lines', async () => {
    const { computer } = world();
    const a = computer('a');
    const b = computer('b');
    a.write('MEMORY.md', '- [First](first.md)\n');
    await a.sync(); await b.sync();
    a.write('MEMORY.md', '- [First](first.md)\n- [From A](a.md)\n', Date.now() - 60_000);
    b.write('MEMORY.md', '- [First](first.md)\n- [From B](b.md)\n');
    await b.sync();
    await a.sync();
    await b.sync();
    for (const c of [a, b]) {
      const index = c.read('MEMORY.md')!;
      expect(index).toContain('From A');
      expect(index).toContain('From B');
      expect(index.match(/First/g)).toHaveLength(1);
    }
  });

  it('merges as the newer copy then the older one\'s missing lines', () => {
    expect(mergeIndex('a\nb\n', 'a\nc\n')).toBe('a\nb\nc\n');
    expect(mergeIndex('a\n', 'a\n')).toBe('a\n');
  });
});

describe('whose memories', () => {
  it('are one person\'s alone: a teammate on the same project reads none of them', async () => {
    const { computer, cloud } = world();
    const a = computer('a');
    a.write('private.md', 'mine\n');
    await a.sync();
    const theo = memoryBackend(cloud, signUpMemory(cloud, { email: 'theo@northwind.test', name: 'Theo' }));
    expect(await theo.memories()).toEqual([]);
    const t = computer('theo');
    await t.sync(theo);
    expect(t.read('private.md')).toBeNull();
  });

  it('a file that is not a memory is never sent', async () => {
    const { computer, me } = world();
    const a = computer('a');
    a.write('notes.txt', 'not markdown\n');
    a.write('.hidden.md', 'hidden\n');
    a.write('real.md', 'yes\n');
    await a.sync();
    expect((await me.memories()).map((m) => m.name)).toEqual(['real.md']);
  });
});

describe('signed in on two computers', () => {
  async function aComputer(cloud: ReturnType<typeof createMemoryCloud>, personId: string) {
    const top = temp();
    const repo = path.join(top, 'code', 'app');
    fs.mkdirSync(repo, { recursive: true });
    execFileSync('git', ['init', '-q', repo]);
    execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', 'git@github.com:acme/app.git']);
    const accountRoot = path.join(top, 'accounts', 'a');
    fs.mkdirSync(path.join(accountRoot, 'app'), { recursive: true });
    fs.writeFileSync(path.join(accountRoot, 'app', 'project.json'), JSON.stringify({ schemaVersion: 1, id: 'app', name: 'App', repoPath: repo }));
    const store = await new Store({ storeRoot: top, accountId: 'a', accountRoot, products: [] }).init();
    const login = path.join(top, '.claude');
    const service = createTeamService({
      session: memorySession(() => memoryBackend(cloud, personId)), store, disk, accountRoot,
      stateFile: path.join(top, '.team-sync.json'), intervalMs: 3_600_000,
      memories: { configDirs: () => [login], stateFile: path.join(top, '.agent-memories.json') },
    } as unknown as Parameters<typeof createTeamService>[0]);
    return { service, folder: claudeMemoryFolder(login, repo) };
  }

  it('a memory an agent saved on the first is there for agents on the second, cloned somewhere else', async () => {
    const cloud = createMemoryCloud();
    const maya = signUpMemory(cloud, { email: 'maya@northwind.test', name: 'Maya' });
    const first = await aComputer(cloud, maya);
    const second = await aComputer(cloud, maya);
    fs.mkdirSync(first.folder, { recursive: true });
    fs.writeFileSync(path.join(first.folder, 'MEMORY.md'), '- [Ship rules](ship-rules.md)\n');
    fs.writeFileSync(path.join(first.folder, 'ship-rules.md'), 'ask first\n');
    await first.service.signIn();
    await second.service.signIn();
    expect(fs.readFileSync(path.join(second.folder, 'ship-rules.md'), 'utf8')).toBe('ask first\n');
    await first.service.signOut();
    await second.service.signOut();
  });
});

describe('the name a project has in the cloud', () => {
  it('is its git remote, the same from every computer and every way of writing it', () => {
    const want = 'github.com/acme/app';
    for (const url of ['git@github.com:acme/app.git', 'https://github.com/acme/app.git', 'https://x-access-token:secret@github.com/Acme/App', 'ssh://git@github.com/acme/app.git', 'https://github.com/acme/app/']) {
      expect(remoteName(url)).toBe(want);
    }
  });

  it('is not a folder on this computer', () => {
    for (const url of ['/Users/maya/repos/app', 'file:///Users/maya/app', '../app', '', null]) expect(remoteName(url)).toBeNull();
  });

  it('is the project\'s slug for a repository with no remote, and for a project with no repository', () => {
    const top = temp();
    const repo = path.join(top, 'repo');
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-q', repo]);
    expect(memoryHomeOf({ slug: 'my-app', repoPath: repo })).toEqual({ root: repo, project: 'project:my-app' });
    execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', 'git@github.com:acme/app.git']);
    expect(memoryHomeOf({ slug: 'my-app', repoPath: repo })).toEqual({ root: repo, project: 'git:github.com/acme/app' });
    const docs = path.join(top, 'docs');
    fs.mkdirSync(docs);
    expect(memoryHomeOf({ slug: 'notes', dir: docs })).toEqual({ root: docs, project: 'project:notes' });
  });

  it('gives every Claude login on this computer the same memories of a project', async () => {
    const top = temp();
    const repo = path.join(top, 'app');
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-q', repo]);
    execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', 'https://github.com/acme/app.git']);
    const logins = [path.join(top, '.claude'), path.join(top, '.claude-2')];
    const places = memoryPlaces([{ slug: 'app', repoPath: repo }], logins);
    expect(places).toEqual(logins.map((c) => ({ project: PROJECT, folder: claudeMemoryFolder(c, repo) })));
    fs.mkdirSync(places[0].folder, { recursive: true });
    fs.writeFileSync(path.join(places[0].folder, 'learned.md'), 'from the first login\n');
    const cloud = createMemoryCloud();
    const me = memoryBackend(cloud, signUpMemory(cloud, { email: 'maya@northwind.test' }));
    await syncMemories({ calls: me, places, stateFile: path.join(top, 'state.json') });
    expect(fs.readFileSync(path.join(places[1].folder, 'learned.md'), 'utf8')).toBe('from the first login\n');
  });
});
