// THE TEAM PAGE WITH NO TEAM (w-d19fcb9309): the one way onto a team, a
// teammate's invite, and the address to give them.
import { Face } from './people';
import { JOIN_BY_INVITE } from './multiplayer-words';
import type { Person } from '../types';
import '../threads/thread-composer.css';
import './start-team.css';

export function StartTeam({ me, left = false }: { me: Person | null;
  /** In Settings › Team's column, under the row that already shows your face. */
  left?: boolean }) {
  return (
    <div className={`st-empty${left ? ' st-left' : ''}`}>
      {!left && <Face person={me} me size={40} />}
      <h2 className="td-title st-title">{JOIN_BY_INVITE}</h2>
      {me?.email && <p className="st-line">They invite {me.email}, and it shows up here within a few seconds.</p>}
    </div>
  );
}
