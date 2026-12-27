export type LatencyBaseline = {
  scenarios: {
    agents: number;
    p95Ms: number;
    actions: Record<string, { p95Ms: number }>;
  }[];
};

export type LatencyReport = {
  scenarios: (LatencyBaseline['scenarios'][number] & { failures: number })[];
};

type GateCheck =
  | { agents: number; metric: string; baselineMs: number; currentMs: number; limitMs: number; ok: boolean }
  | { agents: number | null; metric: string; reason: string; ok: false };

export type GateResult = { ok: boolean; checks: GateCheck[]; regressions: GateCheck[]; summary: string };

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil(p / 100 * sorted.length) - 1))];
}

export function summarizeReps(reps: number[][]) {
  const samples = reps.flat();
  const repP95Ms = reps.filter((rep) => rep.length > 0).map((rep) => percentile(rep, 95));
  const sorted = repP95Ms.slice().sort((a, b) => a - b);
  const low = sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
  const high = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const median = (low + high) / 2;
  return { n: samples.length, p50Ms: percentile(samples, 50), p95Ms: median, p99Ms: percentile(samples, 99), repP95Ms };
}

export function evaluateGate(
  current: LatencyReport,
  baseline: LatencyBaseline,
  { pct = 0.20, minDeltaMs = 16 }: { pct?: number; minDeltaMs?: number } = {},
): GateResult {
  const checks: GateCheck[] = [];
  const currentByLoad = new Map(current.scenarios.map((s) => [s.agents, s]));
  const baselineByLoad = new Map(baseline.scenarios.map((s) => [s.agents, s]));
  const loads = new Set([...currentByLoad.keys(), ...baselineByLoad.keys()]);
  if (!loads.size) checks.push({ agents: null, metric: 'scenarios', reason: 'no loads to compare', ok: false });

  for (const agents of loads) {
    const candidate = currentByLoad.get(agents);
    const saved = baselineByLoad.get(agents);
    if (candidate && candidate.failures !== 0) {
      checks.push({ agents, metric: 'feedback', reason: `${candidate.failures} action(s) missed expected feedback`, ok: false });
    }
    if (!candidate || !saved) {
      checks.push({ agents, metric: 'scenario', reason: `missing ${candidate ? 'baseline' : 'current'} load`, ok: false });
      continue;
    }

    const compare = (metric: string, currentMs: number | undefined, baselineMs: number | undefined) => {
      if (currentMs === undefined || baselineMs === undefined
        || !Number.isFinite(currentMs) || !Number.isFinite(baselineMs) || currentMs < 0 || baselineMs < 0) {
        checks.push({ agents, metric, reason: 'missing or invalid p95', ok: false });
        return;
      }
      const limitMs = baselineMs + Math.max(baselineMs * pct, minDeltaMs);
      checks.push({ agents, metric, baselineMs, currentMs, limitMs, ok: currentMs <= limitMs });
    };
    compare('overall', candidate.p95Ms, saved.p95Ms);
    for (const action of new Set([...Object.keys(candidate.actions), ...Object.keys(saved.actions)])) {
      compare(action, candidate.actions[action]?.p95Ms, saved.actions[action]?.p95Ms);
    }
  }

  const regressions = checks.filter((check) => !check.ok);
  const summary = regressions.length ? regressions.map((check) => {
    const where = check.agents === null ? check.metric : `${check.agents} agents / ${check.metric}`;
    return 'reason' in check ? `${where}: ${check.reason}`
      : `${where}: p95 ${check.currentMs.toFixed(1)} ms exceeds ${check.limitMs.toFixed(1)} ms (baseline ${check.baselineMs.toFixed(1)} ms)`;
  }).join('\n') : `Latency gate passed (${checks.length} checks).`;
  return { ok: !regressions.length, checks, regressions, summary };
}
