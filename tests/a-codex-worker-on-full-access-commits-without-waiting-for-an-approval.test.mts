// On 2026-11-29 a power tester's Codex thread, on Codex's Full access mode,
// finished its work and left it uncommitted twice: "The requested commit
// approval mechanism is unavailable in this session" and "Merge awaits commit
// approval". Full access runs with approvals off, yet the brief told it the
// sandbox could not write Git data and to commit through one approval
// request, which never comes. Measured by reading the brief each mode gets.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { workerGitBrief, withWorkerGitBrief } from '../main/worker-git.mts';
import { Supervisor } from '../main/supervisor.mts';

it('tells a Codex worker on Full access to commit in one command, with no approval to wait for', () => {
  const brief = workerGitBrief('/a/repository', 'codex', 'full-access');
  expect(brief).toContain('in one command');
  expect(brief).not.toMatch(/approval|require_escalated|Read-only file system|requesting permission/);
  expect(brief).toContain(`git -c user.useConfigOnly=true var GIT_AUTHOR_IDENT`);
});

it('keeps the escalation lines on Auto and when no mode is given', () => {
  for (const mode of ['auto', 'read-only', null, undefined]) {
    expect(workerGitBrief('/a/repository', 'codex', mode)).toContain('require_escalated');
  }
});

it('leaves Claude Code asking for approval, whatever the Codex mode', () => {
  expect(workerGitBrief('/a/repository', 'claude', 'full-access')).toContain('one approval request');
});

it('carries the Full access brief on a reply without doubling it', () => {
  const once = withWorkerGitBrief('Carry on.', '/a/repository', 'codex', 'full-access');
  expect(withWorkerGitBrief(once, '/a/repository', 'codex', 'full-access')).toBe(once);
});

it('gives a fresh Codex brief the mode its project runs in', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-full-access-brief-'));
  try {
    const store = { listItems: () => [], listProducts: () => [], isDue: () => true };
    const item = { id: 'w-test', product: 'sample', title: 'Add countVowels', labels: [] };
    const product = { slug: 'sample', name: 'Sample', dir, repoPath: dir };
    const full = new Supervisor({ storeRoot: dir, codexMode: 'full-access' }, store, dir);
    expect(full.buildBrief(item, product, { engine: 'codex' })).not.toContain('require_escalated');
    const auto = new Supervisor({ storeRoot: dir, codexMode: 'auto' }, store, dir);
    expect(auto.buildBrief(item, product, { engine: 'codex' })).toContain('require_escalated');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
