// THE SETUP LEAVES THE ACCOUNT ONCE AND KEEPS THE AGENT YOU PICKED (w-1e52420829, 2026-11-12).
//
// Someone went through the setup on a real account. One run in three skipped
// the page after the account: the sign-in page and the arriving account each
// moved the setup on. The last page said "Open your inbox" with no word that a
// walkthrough came next. And a tester picked Codex on the agent step while the
// first thread's box still said Claude Code: the box is open behind the setup
// and had read the agent already.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const read = (f: string) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const split = read('renderer/src/components/SetupSplit.tsx');

describe('leaving the account step', () => {
  it('happens once, whichever of the two says the account is made', () => {
    expect(split).toMatch(/const pastAccount = useCallback\(\(\) => \{ setError\(null\); setAt\(\(i\) => \(stepsNow\.current\[i\] === 'account' \? i \+ 1 : i\)\); \}, \[\]\);/);
    expect(split).toMatch(/if \(step === 'account' && signedIn\) pastAccount\(\);/);
    expect(split).toMatch(/inSetup onSignedIn=\{pastAccount\}/);
    expect(split).not.toMatch(/onSignedIn=\{next\}/);
  });
});

describe('the last page', () => {
  it('says the walkthrough is next', () => {
    expect(split).toMatch(/go\('Start the walkthrough', \(\) => p\.onDone\(done\.chats\)\)/);
    expect(split).not.toMatch(/Open your inbox/);
  });
});

describe('the agent picked in the setup', () => {
  // 2026-11-13, on a real window: the box on Home opens on the default agent in Settings, never on
  // the last one picked, so remembering the pick did nothing. The choice is that default.
  it('is saved as the default agent, which is what a new thread opens on', () => {
    expect(split).toMatch(/void api\.setWorkspaceSetting\(\{ key: 'engine', value: engine \}\);/);
  });
  it('is told to the new-thread box that is already open behind it', () => {
    expect(split).toMatch(/dispatchEvent\(new CustomEvent\(ENGINE_CHOSEN, \{ detail: engine \}\)\); next\(\);/);
    const box = read('renderer/src/threads/ThreadComposer.tsx');
    expect(box).toMatch(/const engine: Harness = startingEngine\(String\(\(e as CustomEvent\)\.detail \?\? ''\), engines\);/);
    expect(box).toMatch(/addEventListener\(ENGINE_CHOSEN, chosen\);\n    return \(\) => removeEventListener\(ENGINE_CHOSEN, chosen\);/);
  });
});
