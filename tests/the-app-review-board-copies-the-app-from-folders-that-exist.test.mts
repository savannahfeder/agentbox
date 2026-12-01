// THE APP REVIEW BOARD COPIES THE APP FROM FOLDERS THAT EXIST.
//
// The phone plans moved from docs/mobile to the private folder, but the board
// still asked git to archive docs/mobile. `git archive` stopped with "pathspec
// 'docs/mobile' did not match any files" before a single reviewer ran, so the
// gate before every App Store submission could not run (2026-11-29, 0.3.0).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REVIEWED_PATHS, copyOfTheApp } from '../scripts/app-review-board.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('the copy of the app the reviewers read', () => {
  it('names only paths this repository tracks', () => {
    for (const p of REVIEWED_PATHS) {
      expect(execFileSync('git', ['ls-tree', '--name-only', 'HEAD', p], { cwd: root, encoding: 'utf8' }).trim(), p).not.toBe('');
    }
  });

  it('is made, with the phone app in it', () => {
    const dir = copyOfTheApp();
    try {
      expect(fs.existsSync(path.join(dir, 'mobile', 'app.config.ts'))).toBe(true);
      expect(fs.existsSync(path.join(dir, 'docs', 'mobile'))).toBe(fs.existsSync(path.join(root, '.claude', 'skills', 'docs', 'mobile')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
