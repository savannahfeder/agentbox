// Test files made folders with os.tmpdir() and left them: on 2026-11-23 the
// Mac's temp folder held 89,491 of them, 14.9 GB, and about 6,400 more came
// back within six hours. macOS only clears what is over three days old.
// Measured by matching each name in the temp folder against the prefixes the
// tests pass to mkdtemp, then by df before and after deleting them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, test } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');
const VITEST = path.join(ROOT, 'node_modules/vitest/vitest.mjs');
const made: string[] = [];

afterEach(() => {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function runFixtureWithTempAt(base: string): { status: number | null; out: string } {
  const config = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'leaky-config-')), 'vitest.config.mjs');
  made.push(path.dirname(config));
  fs.writeFileSync(config, `export default { test: {
    include: ['tests/fixtures/a-test-that-forgets-its-temp-folder.fixture.mjs'],
    setupFiles: [${JSON.stringify(path.join(ROOT, 'tests/agentbox-home.setup.mts'))}],
  } };\n`);
  const env: NodeJS.ProcessEnv = { ...process.env, TMPDIR: base };
  delete env.AGENTBOX_TEST_TMP_BASE;
  const r = spawnSync(process.execPath, [VITEST, 'run', '--root', ROOT, '--config', config], { env, encoding: 'utf8', timeout: 50_000 });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
}

describe('a test file leaves nothing in the temp folder', () => {
  test('a folder and a file the test forgot go when the file ends', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'leaky-base-'));
    made.push(base);
    const r = runFixtureWithTempAt(base);
    expect(r.status, r.out).toBe(0);
    expect(fs.readdirSync(base)).toEqual([]);
  });

  test('what was in the temp folder before the run is left alone', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'leaky-base-'));
    made.push(base);
    fs.writeFileSync(path.join(base, 'not-the-tests.txt'), 'keep');
    fs.mkdirSync(path.join(base, 'forgotten-abc123'));
    const r = runFixtureWithTempAt(base);
    expect(r.status, r.out).toBe(0);
    expect(fs.readdirSync(base).sort()).toEqual(['forgotten-abc123', 'not-the-tests.txt']);
  });

  test('inside a test, the temp folder is one of its own, not the shared one', () => {
    expect(process.env.AGENTBOX_TEST_TMP_BASE).toBeTruthy();
    expect(os.tmpdir()).not.toBe(path.resolve(process.env.AGENTBOX_TEST_TMP_BASE!));
    expect(path.dirname(os.tmpdir())).toBe(path.resolve(process.env.AGENTBOX_TEST_TMP_BASE!));
  });
});
