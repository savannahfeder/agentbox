// What you sent a teammate from this thread, drawn on it as your message while
// they have it. Once they answer, their hand-back quotes it (shared/thread-asks.mts
// handedBackWords), so it is drawn only while the ask is open.
import { useContext, type ReactNode } from 'react';
import { asksOnThread } from '../../../shared/thread-asks.mts';
import { clock, dayHeading } from '../thread-history';
import type { WorkItem } from '../types';
import { TeamContext } from './people';
import { findTags } from './reply-tags';
import './chat.css';

export function TagsSent({ item, items }: { item: WorkItem; items: readonly WorkItem[] }) {
  const team = useContext(TeamContext);
  if (!team) return null;
  const sent = asksOnThread(items, team.me, item.id).filter((a) => a.open && a.ask.kind === 'help' && a.ask.note?.trim());
  // One message tagging two people made two asks with the same words.
  const once = sent.filter((a, i) => sent.findIndex((b) => b.ask.note === a.ask.note) === i);
  if (!once.length) return null;
  const people = [...team.byId.values()].map((p) => ({ id: p.id, name: p.name || '' })).filter((p) => p.name);
  const words = (note: string) => {
    const out: ReactNode[] = [];
    let from = 0;
    for (const t of findTags(note, people)) {
      out.push(note.slice(from, t.start), <span key={t.start} className="chat-at tag-at">{note.slice(t.start, t.end)}</span>);
      from = t.end;
    }
    out.push(note.slice(from));
    return out;
  };
  return <div className="thread tags-sent">
    {once.map((a) => <div key={a.row.id} className="thread-block is-msg">
      <div className="msg yours">
        <div className="msg-head"><span className="msg-who">You</span><span className="msg-when">{`${dayHeading(a.at)} ${clock(a.at)}`}</span></div>
        <div className="msg-body typed">{words(a.ask.note ?? '')}</div>
      </div>
    </div>)}
  </div>;
}
