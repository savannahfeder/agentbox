// A NEW THREAD STARTS FROM ORIGIN/MAIN WHEN LOCAL MAIN IS ONLY BEHIND IT (#79).
//
// What broke: a project whose checkout is pulled by hand had a local main 79
// commits and 8 days behind origin/main, while origin/main was fresh (agents
// fetch it in their own folders). Every new thread branched from the stale
// local main, and agents redid fixes that were already merged. Local main
// stays the start whenever it holds anything origin/main lacks.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { baseRef, ensureTaskFolder, makeSpareFolder, taskFolderPath } from '../main/task-folders.mts';

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

let dir: string;
const commit = (name: string) => {
  fs.writeFileSync(path.join(dir, `${name}.txt`), `${name}\n`);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', name);
  return git(dir, 'rev-parse', 'HEAD');
};

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'base-ref-')));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  commit('first');
});
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

// origin/main moved on past local main, as a fetch from a task folder leaves it.
const originAhead = () => {
  const local = git(dir, 'rev-parse', 'main');
  git(dir, 'checkout', '-q', '--detach');
  const ahead = commit('merged-upstream');
  git(dir, 'update-ref', 'refs/remotes/origin/main', ahead);
  git(dir, 'checkout', '-q', 'main');
  return { local, ahead };
};

describe('what a new thread starts from', () => {
  it('is origin/main when local main is behind it and holds nothing unpushed', () => {
    const { ahead } = originAhead();
    expect(git(dir, 'rev-parse', `${baseRef(dir)}^{commit}`)).toBe(ahead);
  });

  it('is local main when it holds commits origin/main lacks', () => {
    git(dir, 'update-ref', 'refs/remotes/origin/main', git(dir, 'rev-parse', 'main'));
    const unpushed = commit('unpushed');
    expect(git(dir, 'rev-parse', `${baseRef(dir)}^{commit}`)).toBe(unpushed);
  });

  it('is local main when the two have diverged', () => {
    originAhead();
    const unpushed = commit('unpushed');
    expect(git(dir, 'rev-parse', `${baseRef(dir)}^{commit}`)).toBe(unpushed);
  });

  it('is local main when they are the same commit or there is no origin', () => {
    expect(baseRef(dir)).toBe('refs/heads/main');
    git(dir, 'update-ref', 'refs/remotes/origin/main', git(dir, 'rev-parse', 'main'));
    expect(baseRef(dir)).toBe('refs/heads/main');
  });

  it('gives a task folder whose branch does not track origin/main', () => {
    const { ahead } = originAhead();
    const folder = ensureTaskFolder(dir, 'w-1').path!;
    expect(git(folder, 'rev-parse', 'HEAD')).toBe(ahead);
    expect(() => git(folder, 'rev-parse', '--abbrev-ref', '@{upstream}')).toThrow();
  });

  it('gives the folder made ahead for the next thread the same start', () => {
    const { ahead } = originAhead();
    expect(makeSpareFolder(dir)).toMatchObject({ made: true });
    const got = ensureTaskFolder(dir, 'w-2');
    expect(got).toMatchObject({ how: 'spare' });
    expect(git(taskFolderPath(dir, 'w-2'), 'rev-parse', 'HEAD')).toBe(ahead);
  });
});

describe('a folder that starts ahead of the checkout', () => {
  it('is still the fast copy, and matches the commit down to deleted and changed files', () => {
    commit('kept');
    fs.writeFileSync(path.join(dir, 'kept.txt'), 'old\n');
    git(dir, 'commit', '-q', '-am', 'kept old');
    git(dir, 'checkout', '-q', '--detach');
    fs.writeFileSync(path.join(dir, 'kept.txt'), 'new\n');
    git(dir, 'rm', '-q', 'first.txt');
    git(dir, 'commit', '-q', '-am', 'upstream changes');
    const ahead = commit('added-upstream');
    git(dir, 'update-ref', 'refs/remotes/origin/main', ahead);
    git(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'scratch.txt'), 'untracked\n');

    const got = ensureTaskFolder(dir, 'w-3');
    expect(got).toMatchObject({ how: 'clone' });
    const folder = taskFolderPath(dir, 'w-3');
    expect(git(folder, 'rev-parse', 'HEAD')).toBe(ahead);
    expect(git(folder, 'status', '--porcelain', '--untracked-files=no')).toBe('');
    expect(fs.existsSync(path.join(folder, 'first.txt'))).toBe(false);
    expect(fs.readFileSync(path.join(folder, 'kept.txt'), 'utf8')).toBe('new\n');
    expect(fs.existsSync(path.join(folder, 'added-upstream.txt'))).toBe(true);
    expect(git(dir, 'rev-parse', 'HEAD')).toBe(git(dir, 'rev-parse', 'main'));
  });
});
