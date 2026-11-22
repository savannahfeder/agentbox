// The @ list in a reply to an agent, and the chip a tagged teammate wears there.
// The rules are ./reply-tags.ts; the reply box (components/Focus.tsx) wires it.
// Built like ../components/ThreadMentions.tsx: a mirror of the field's words
// behind it carries the chips, so typing and the caret stay the field's own.
import { useContext, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Face, TeamContext } from './people';
import { findTags, tagQuery, tagRows, tagWords, taggedPeople, type Taggable } from './reply-tags';
import './chat.css';
import '../components/thread-mentions.css';

const TYPE = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'tabSize',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'] as const;

export function useReplyTags({ on, text, setText, input, people }: {
  on: boolean; text: string; setText: (next: string) => void; input: RefObject<HTMLTextAreaElement>; people: readonly Taggable[];
}) {
  const team = useContext(TeamContext);
  const [caret, setCaret] = useState(0);
  const [menuAt, setMenuAt] = useState(0);
  const [shut, setShut] = useState<string | null>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const live = on && people.length > 0;

  const tags = useMemo(() => (live ? findTags(text, people) : []), [live, text, people]);
  const tagged = useMemo(() => (live ? taggedPeople(text, people) : []), [live, text, people]);
  const query = live ? tagQuery(text, caret) : null;
  const rows = useMemo(() => (!query || shut === text ? [] : tagRows(people, query.query)), [query?.start, query?.query, shut, text, people]);
  const open = rows.length > 0;
  const cursor = Math.min(menuAt, Math.max(0, rows.length - 1));

  useLayoutEffect(() => {
    const el = input.current;
    const m = mirror.current;
    if (!el || !m) return;
    const cs = getComputedStyle(el);
    for (const p of TYPE) m.style[p] = cs[p];
    m.style.top = `${el.offsetTop}px`;
    m.style.left = `${el.offsetLeft}px`;
    m.style.width = `${el.clientWidth + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth)}px`;
    m.style.height = `${el.offsetHeight}px`;
    m.scrollTop = el.scrollTop;
  });

  // The caret goes after the name in the same commit as the words, so a letter typed straight after Enter lands after it.
  const caretTo = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = caretTo.current;
    if (at === null || !input.current) return;
    caretTo.current = null;
    input.current.focus();
    input.current.setSelectionRange(at, at);
    setCaret(at);
  });
  const pick = (p: Taggable) => {
    if (!query) return;
    const before = text.slice(0, query.start);
    const words = tagWords(p);
    caretTo.current = before.length + words.length;
    setText(before + words + text.slice(caret).replace(/^ /, ''));
    setMenuAt(0);
  };

  /** True when the key was the list's. */
  const keyDown = (e: KeyboardEvent<HTMLElement>): boolean => {
    if (!open) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); setMenuAt((cursor + 1) % rows.length); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setMenuAt((cursor - 1 + rows.length) % rows.length); return true; }
    if ((e.key === 'Enter' && !e.metaKey && !e.ctrlKey) || e.key === 'Tab') { e.preventDefault(); pick(rows[cursor]); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setShut(text); return true; }
    return false;
  };
  const track = (el: HTMLTextAreaElement) => {
    setCaret(el.selectionStart);
    if (mirror.current) mirror.current.scrollTop = el.scrollTop;
  };

  const menu = open && (
    <div className="mention-menu tag-menu" role="listbox" aria-label="People">
      <div className="mention-head">People</div>
      {rows.map((p, i) => (
        <button key={p.id} type="button" role="option" aria-selected={i === cursor} className={`mention-row${i === cursor ? ' cursor' : ''}`}
          onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setMenuAt(i)}>
          <Face person={team?.byId.get(p.id) ?? null} name={p.name} />
          <span className="mention-name">{p.name}</span>
        </button>
      ))}
    </div>
  );

  const pieces: ReactNode[] = [];
  let from = 0;
  for (const t of tags) {
    pieces.push(text.slice(from, t.start));
    pieces.push(<span key={t.start} className="mention-chip tag-chip">{text.slice(t.start, t.end)}</span>);
    from = t.end;
  }
  pieces.push(text.slice(from), '​');
  const chips = tags.length > 0 && <div className="thread-mirror" ref={mirror} aria-hidden="true">{pieces}</div>;

  return { tagged, open, menu, chips, over: tags.length > 0 ? 'over-threads' : '', keyDown, track };
}
