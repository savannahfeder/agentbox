// THE MARK AT THE END OF THE CONVERSATION that says an agent is on this task.
//
// The block of prose it replaces added 57px and drew a rule across it.
//
// `live-line.ts` owns WHICH of the four things is true and every word of it.
// This draws them and keeps the clock moving.

import { useEffect, useId, useState } from 'react';
import { heldStepWord, liveLine, livePlace, planNow, plainStepWord, runningSince, shortSpan, shortWord, type LiveFacts } from '../live-line';
import { keepActivityKeyLocal, LIVE_STEPS_SHOWN, previousActivity, stepsSinceLastSaid } from '../activity-summary';
import { LiveMark } from './LiveMark';
import { useEscapePutsAway } from '../escape-steps';
import { api } from '../api';
import { onPhone } from '../phone-screen';
import { pollEvery, oneAtATime } from '../phone-polls';
import { runNodes } from '../item-thread';
import { offersTryAgain } from '../try-again';
import type { AgentWork } from '../types';
import type { WorkItem } from '../types';

// The clock, while a run is up. The elapsed reading is in whole minutes and
// never in seconds, so this only has to be fast enough that a minute boundary
// is not visibly late.
const TICK_MS = 15_000;

// Only this lowest status line owns the lattice and shimmer (2026-09-19).
// The task header repeats status in plain text, never another animation.

export { heldStepWord } from '../live-line';

export function Live({ item, facts, onTryAgain }: { item: WorkItem; facts: LiveFacts; onTryAgain?: () => void }) {
  const [expandedAt, setExpandedAt] = useState<number | null>(null);
  const expanded = expandedAt !== null;
  const detailId = useId();
  const [history, setHistory] = useState<AgentWork[]>([]);
  const [historyError, setHistoryError] = useState(false);
  useEffect(() => {
    setHistory([]);
    setHistoryError(false);
    if (!expanded || !facts.session) return;
    let active = true;
    // One at a time: a trace slower than the pushes must not pile up (../phone-polls).
    const read = oneAtATime(() => api.sessionTrace({ product: item.product, id: item.id })
      .then(result => {
        if (!active) return;
        // Only the run that is up, and only since it last said something.
        const newest = (result?.sessions ?? []).at(-1);
        setHistory(newest ? stepsSinceLastSaid(runNodes(newest)).filter((node): node is AgentWork => node.kind === 'work') : []);
        setHistoryError(false);
      }).catch(() => { if (active) setHistoryError(true); }));
    read();
    const off = api.onChanged(read);
    const timer = setInterval(read, pollEvery(8000, onPhone()));
    return () => { active = false; off(); clearInterval(timer); };
  }, [expanded, item.id, item.product, facts.session?.startedAt]);
  useEffect(() => setExpandedAt(null), [item.id, item.product, facts.session?.startedAt]);
  const [now, setNow] = useState(() => Date.now());
  // A SILENT ROW HAS A CLOCK TOO. Its reading is how long ago the run that said
  // nothing ended, and a reading that froze at the minute the pane opened would
  // be the pane telling her something was fresher than it is.
  const counting = !!facts.session || !!facts.silent?.endedAt;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [counting]);

  const live = liveLine(item, { ...facts, now });
  // The steps only show while it works, so only then is there anything for Escape to fold.
  useEscapePutsAway(live?.state === 'working' ? expandedAt : null, () => setExpandedAt(null));
  // TRY AGAIN where nothing will start this (../try-again.ts). A stopped
  // thread's bar above the conversation already carries it.
  const retry = onTryAgain && !facts.stalled && offersTryAgain(item, { ...facts, now })
    ? <button type="button" className="live-retry" onClick={onTryAgain}>Try again</button>
    : null;
  // Out of In progress the line says nothing, so a thread the app's own note
  // left stopped gets the one line that is true of it.
  if (!live && retry) {
    return <div className="live-activity"><div className="live-brief live-idle">
      <LiveMark still /><span className="live-word">{shortWord('idle')}</span>{retry}
    </div></div>;
  }
  if (!live) return null;

  const working = live.state === 'working';
  // The timing is only ever the age of something that really happened. On a
  // working row that is how long the run has been up. On a silent one it is how
  // long ago the run that said nothing ended, which is the reading that turns
  // "an agent finished quietly" into "and nobody has looked since". There is
  // nothing to count on a queued or a paused row, so nothing is printed there
  // rather than a number that would have to be invented.
  const span = facts.session
    ? shortSpan(Math.max(0, now - runningSince(facts.session)))
    : live.state === 'silent' && facts.silent?.endedAt
      ? shortSpan(Math.max(0, now - facts.silent.endedAt))
      : null;

  const activity = facts.session?.activity ?? [];
  const current = activity[activity.length - 1];
  // The agent's own to-do list says what it is doing in its words, at no cost;
  // a step the app cannot put into words is never shown as its command here.
  const plan = facts.session?.plan;
  const onStep = planNow(plan);
  const word = !working ? shortWord(live.state, facts.session?.helpers ?? 0)
    : facts.session?.memoryHeldMs != null ? heldStepWord(current, facts.session.memoryHeldMs)
      : onStep?.doing ?? plainStepWord(current);
  const place = working ? livePlace(facts) : null;
  const finished = previousActivity(history, activity);
  // The newest few, oldest at the top and what is running now at the foot, the
  // way Codex stacks them. The rest of this group is one quiet count.
  const recent = finished.slice(-LIVE_STEPS_SHOWN);
  const earlier = finished.length - recent.length;
  // THE AGENT'S NAME IS NOT ON THIS LINE, AND THAT IS A DECISION.
  //
  // So this file asks nothing about engines, takes no engine facts, and is back
  // to the line she approved on 2026-08-24. `agentAtWork` still exists and the
  // byline still calls it; the two surfaces that draw it are the task header and
  // the inbox row.

  return (
    <div className="live-activity">
      <div className={`live-brief live-${live.state}`}>
        {/* An agent outside this window is working too; only its steps are not ours to show. */}
        <LiveMark still={!working && live.state !== 'elsewhere'} />
        {working ? (
          <button type="button" className="live-disclosure" onKeyDown={keepActivityKeyLocal} aria-expanded={expanded}
            aria-controls={detailId} onClick={() => setExpandedAt(was => (was === null ? Date.now() : null))}>
            <span className="live-word is-shimmering">{word}</span>
            {onStep ? <span className="live-span">{onStep.at} of {onStep.of}</span>
              : activity.length > 1 && <span className="live-span">+{activity.length - 1}</span>}
            {span && <span className="live-span">{span}</span>}
            {place && <span className={`live-span live-place${place.why ? ' has-card' : ''}`}>{place.word}
              {place.why && <span className="th-why-card" role="tooltip"><b>{place.why.head}</b><span>{place.why.body}</span></span>}</span>}
            <svg className="live-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m4 2 4 4-4 4" /></svg>
          </button>
        ) : <span className="live-word">{live.state === 'signin' || live.state === 'limit' || live.state === 'cannot' ? live.line : word}</span>}
        {!working && span && <span className="live-span">{span}</span>}
        {retry}
        <span className="live-announcement" role="status">{working ? word : live.line}</span>
      </div>
      {working && expanded && (
        <div className="live-details" id={detailId}>
          {!!plan?.length && <ol className="live-plan">
            {plan.map((step, index) => <li key={index} className={`live-plan-step is-${step.status}`}>
              <span className="live-plan-mark" aria-hidden="true">
                {step.status === 'completed' && <svg viewBox="0 0 12 12"><path d="m2.5 6.2 2.3 2.3 4.7-4.9" /></svg>}
              </span>
              <span>{step.text}</span>
            </li>)}
          </ol>}
          {earlier > 0 && <div className="live-earlier">{earlier} earlier {earlier === 1 ? 'step' : 'steps'} since it last said something</div>}
          {recent.map((action, index) => <ActivityRow key={`${action.at}-${index}`}
            label={`${action.verb.charAt(0).toUpperCase()}${action.verb.slice(1)} ${action.subject}`.trim()}
            detail={action.full || action.subject || ''} />)}
          {activity.map(action => {
            const said = plainStepWord(action);
            return <ActivityRow key={action.id} label={said === 'Working' ? 'Running a command' : said} detail={action.detail} />;
          })}
          {historyError && <div>Couldn’t read the command history.</div>}
          {!historyError && !activity.length && !recent.length && <div>No commands yet.</div>}
        </div>
      )}
    </div>
  );
}

function ActivityRow({ label, detail }: { label: string; detail: string }) {
  return <details className="live-command">
    <summary onKeyDown={keepActivityKeyLocal}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="3" /><path d="m4 5 3 3-3 3m5 0h3" /></svg>
      <span>{label}</span>
    </summary>
    <pre>{detail}</pre>
  </details>;
}
