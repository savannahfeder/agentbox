// The latency gate must allow normal variation without hiding regressions or missed UI feedback.
import { describe, expect, it } from 'vitest';
import { evaluateGate, percentile, summarizeReps, type LatencyReport } from '../scripts/lib/latency-gate.mts';

const report = (p95Ms: number, failures = 0, actionP95Ms = p95Ms): LatencyReport => ({
  scenarios: [0, 1, 6, 12].map((agents) => ({ agents, p95Ms, failures, actions: { j: { p95Ms: actionP95Ms } } })),
});

describe('latency percentiles', () => {
  it('takes the nearest rank without mutating the samples', () => {
    const samples = [33, 11, 22];
    expect(percentile(samples, 50)).toBe(22);
    expect(percentile(samples, 95)).toBe(33);
    expect(samples).toEqual([33, 11, 22]);
  });

  it('returns zero for an empty set of samples', () => {
    expect(percentile([], 95)).toBe(0);
  });

  it('uses the median of rep p95s but keeps pooled counts, p50 and p99', () => {
    expect(summarizeReps([[10, 20], [12, 22], [100, 110]])).toEqual({
      n: 6, p50Ms: 20, p95Ms: 22, p99Ms: 110, repP95Ms: [20, 22, 110],
    });
  });

  it('averages the middle two rep p95s for even rep counts', () => {
    expect(summarizeReps([[40], [20]]).p95Ms).toBe(30);
  });

  it('does not treat a rep with no samples as a fast rep', () => {
    expect(summarizeReps([[], [20]]).p95Ms).toBe(20);
    expect(summarizeReps([[]])).toEqual({ n: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, repP95Ms: [] });
  });
});

describe('latency gate', () => {
  it.each([
    [20, 23, true],
    [20, 35, true],
    [20, 36, true],
    [20, 37, false],
    [200, 239, true],
    [200, 240, true],
    [200, 241, false],
  ])('compares %i ms to %i ms and passes: %s', (baseline, current, ok) => {
    const result = evaluateGate(report(current), report(baseline));
    expect(result.ok).toBe(ok);
    expect(result.checks).toHaveLength(8);
    expect(result.regressions).toHaveLength(ok ? 0 : 8);
  });

  it('catches an action regression hidden by a fast overall p95', () => {
    const result = evaluateGate(report(10, 0, 37), report(20));
    expect(result.ok).toBe(false);
    expect(result.regressions).toHaveLength(4);
  });

  it('ignores a spike in one rep but fails when most reps regress', () => {
    const baseline = report(summarizeReps([[20], [20], [20]]).p95Ms);
    expect(evaluateGate(report(summarizeReps([[100], [20], [20]]).p95Ms), baseline).ok).toBe(true);
    expect(evaluateGate(report(summarizeReps([[100], [40], [20]]).p95Ms), baseline).ok).toBe(false);
  });

  it('fails on missed feedback even when p95 is fast', () => {
    expect(evaluateGate(report(10, 1), report(20)).ok).toBe(false);
  });

  it('fails if a load, action, or baseline metric is missing', () => {
    const partial = report(20);
    partial.scenarios.pop();
    expect(evaluateGate(partial, report(20)).ok).toBe(false);
    expect(evaluateGate(report(20), partial).ok).toBe(false);
    partial.scenarios[0].actions = {};
    expect(evaluateGate(partial, report(20)).ok).toBe(false);
  });
});
