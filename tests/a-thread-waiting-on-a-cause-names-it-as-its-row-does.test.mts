// A power tester on 2026-11-29 saw a Later card say "Waits on Payments API
// points to an appointments repository" while the row it waited on, in Needs
// you, was named "Payments API repository mismatch". The cause row was filed
// under the first title and its agent named it 18 seconds later; the row
// draws rowTitle, which prefers that name, and the waiting threads drew the
// raw title. Measured in the copy's store.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import { rowTitle } from '../renderer/src/list-rules.ts';

const page = fs.readFileSync(new URL('../renderer/src/threads/Pages.tsx', import.meta.url), 'utf8');

it('a cause its agent renamed is shown by its new name', () => {
  const cause = {
    title: 'Payments API points to an appointments repository',
    label: 'Payments API repository mismatch',
    wrote: { title: { ts: 1, source: 'system' }, label: { ts: 2 } },
  };
  expect(rowTitle(cause)).toBe('Payments API repository mismatch');
});

it('a cause nobody renamed keeps its title', () => {
  expect(rowTitle({ title: 'git cannot sign in to GitHub' })).toBe('git cannot sign in to GitHub');
});

it('Later and the board name the cause the way its own row does', () => {
  expect(page).not.toMatch(/stuckOn\.title/);
  expect(page).toContain('aside={rowTitle(stuckOn)}');
  expect(page).toContain('`Waits on ${rowTitle(stuckOn)}`');
});
