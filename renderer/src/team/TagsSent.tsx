// What you sent a teammate from this thread, drawn on it as your message while
// they have it. Once they answer, their answer carries it and `AskedBefore`
// draws it, so it is drawn here only while the ask is open.
import { useContext } from 'react';
import { asksOnThread } from '../../../shared/thread-asks.mts';
import { clock, dayHeading } from '../thread-history';
import type { WorkItem } from '../types';
import { TeamContext } from './people';
import { withTagChips } from './AskBar';
import { askedAtFor, type Answer } from './reply-tags';
import { ItemsContext } from '../items-context';
import './chat.css';

/** What a teammate's answer was asked with, as the asker's own message: "You" to them, their name to the teammate. */
export function AskedBefore({ answer, helper = null, before = Infinity }: { answer: Answer | null; helper?: string | null; before?: number }) {
  const team = useContext(TeamContext);
  const rows = useContext(ItemsContext);
  if (!answer?.asked) return null;
  const mine = answer.asker === 'You';
  const at = askedAtFor(rows, answer.asked, helper, before);
  return <div className={`msg asked-before${mine ? ' yours' : ''}`}>
    <div className="msg-head"><span className={`msg-who${mine ? '' : ' person'}`}>{mine ? 'You' : answer.asker}</span>{at ? <span className="msg-when">{`${dayHeading(at)} ${clock(at)}`}</span> : null}</div>
    <div className="msg-body typed">{withTagChips(answer.asked, team)}</div>
  </div>;
}

/** A tag you were sent, drawn as its sender's message where it came in. */
export function AskAsMessage({ name, at, words }: { name: string; at: number; words: string }) {
  const team = useContext(TeamContext);
  return <div className="thread tp-asked"><div className="thread-block is-msg"><div className="msg">
    <div className="msg-head"><span className="msg-who person">{name}</span>{at ? <span className="msg-when">{`${dayHeading(at)} ${clock(at)}`}</span> : null}</div>
    <div className="msg-body typed">{withTagChips(words, team)}</div>
  </div></div></div>;
}

export function TagsSent({ item, items }: { item: WorkItem; items: readonly WorkItem[] }) {
  const team = useContext(TeamContext);
  if (!team) return null;
  const sent = asksOnThread(items, team.me, item.id).filter((a) => a.open && a.ask.kind === 'help' && a.ask.note?.trim()).sort((x, y) => x.at - y.at);
  // One message tagging two people made two asks with the same words.
  const once = sent.filter((a, i) => sent.findIndex((b) => b.ask.note === a.ask.note) === i);
  if (!once.length) return null;
  return <div className="thread tags-sent">
    {once.map((a) => <div key={a.row.id} className="thread-block is-msg">
      <div className="msg yours">
        <div className="msg-head"><span className="msg-who">You</span><span className="msg-when">{`${dayHeading(a.at)} ${clock(a.at)}`}</span></div>
        <div className="msg-body typed">{withTagChips(a.ask.note ?? '', team)}</div>
      </div>
    </div>)}
  </div>;
}
