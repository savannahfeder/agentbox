export function latencyFixtureSize(measuredCycles: number) {
  const projects = 4;
  const warmupCycles = 1;
  const maxRunningAgents = 12;
  const remainingOpenRows = 40;
  const requiredOpenRows = measuredCycles + warmupCycles + maxRunningAgents + remainingOpenRows;
  if (!Number.isSafeInteger(requiredOpenRows)) throw new Error('too many latency benchmark cycles');
  return {
    projects,
    openPerProject: Math.max(40, Math.ceil(requiredOpenRows / projects)),
    donePerProject: 10,
  };
}
