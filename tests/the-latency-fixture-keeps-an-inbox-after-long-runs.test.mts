// The benchmark marks one row done per cycle, including warmup.
import { expect, it } from 'vitest';
import { latencyFixtureSize } from '../scripts/lib/latency-fixture.mts';

it('keeps the original 200-thread fixture for the default run', () => {
  expect(latencyFixtureSize(60)).toEqual({ projects: 4, openPerProject: 40, donePerProject: 10 });
});

it('leaves 40 open rows after warmup, measured cycles and 12 running agents', () => {
  const size = latencyFixtureSize(200);
  expect(size.openPerProject).toBe(64);
  expect(size.projects * size.openPerProject - 12 - 1 - 200).toBeGreaterThanOrEqual(40);
  expect(size.donePerProject).toBe(10);
});

it('rejects a cycle count that cannot be represented safely', () => {
  expect(() => latencyFixtureSize(Number.MAX_SAFE_INTEGER + 1)).toThrow('too many latency benchmark cycles');
});
