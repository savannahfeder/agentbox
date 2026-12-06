// PURE. THE PILE Z TAKES FROM, IN THE ORDER SHE ACTED.
//
// A place is held the moment an action starts and filled with its undo once
// the write is back, so a Z pressed mid-write waits for that action instead of
// reaching the one under it. An action that wrote nothing lets its place go.
// There is no way to add an entry except into a place held first.

export type Stamped<T> = T & { at: number };

/** A held place. Filling it with nothing lets it go. */
export type Spot<T> = { fill: (entry: T | void | undefined) => void; drop: () => void };

/** What Z gets: the newest entry, nothing, or a place still being written past the wait. */
export type Newest<T> = Stamped<T> | null | 'still-writing';

type Place<T> = { at: number; entry?: Stamped<T>; settled: Promise<void>; settle: () => void };

/** Every write has its own deadline; this only keeps a forgotten place from holding Z for good. */
export const UNDO_WAITS_AT_MOST_MS = 20_000;

export function undoPile<T extends object>({ waitsAtMost = UNDO_WAITS_AT_MOST_MS }: { waitsAtMost?: number } = {}) {
  const places: Place<T>[] = [];

  const letGo = (place: Place<T>) => {
    const i = places.indexOf(place);
    if (i >= 0) places.splice(i, 1);
    place.settle();
  };

  const hold = (): Spot<T> => {
    let settle!: () => void;
    const settled = new Promise<void>((res) => { settle = res; });
    const place: Place<T> = { at: Date.now(), settled, settle };
    places.push(place);
    let done = false;
    return {
      fill: (entry) => {
        if (done) return;
        done = true;
        if (!entry) { letGo(place); return; }
        // The object itself, not a copy: a hand-over that fails takes its entry back off by identity.
        place.entry = Object.assign(entry, { at: place.at });
        place.settle();
      },
      drop: () => {
        if (done) return;
        done = true;
        letGo(place);
      },
    };
  };

  return {
    hold,

    /** Holds a place, runs the action, and fills the place with the undo it returns. */
    async holdFor<R extends T | void | undefined>(work: () => Promise<R>): Promise<R> {
      const spot = hold();
      try {
        const entry = await work();
        spot.fill(entry ?? undefined);
        return entry;
      } catch (err) {
        spot.drop();
        throw err;
      }
    },

    /** Takes a filled entry off, by identity. False when it was not on the pile. */
    remove(entry: T): boolean {
      const place = places.find((p) => p.entry === entry);
      if (!place) return false;
      letGo(place);
      return true;
    },

    /** An undo that failed goes back on top, where it was. */
    putBack(entry: Stamped<T>) {
      let settle!: () => void;
      const settled = new Promise<void>((res) => { settle = res; });
      settle();
      places.push({ at: entry.at, entry, settled, settle });
    },

    /**
     * The entry Z is about. Waits for the top place to be filled; null when
     * the pile is empty or the action on top wrote nothing.
     */
    async newest(): Promise<Newest<T>> {
      const top = places[places.length - 1];
      if (!top) return null;
      if (!top.entry) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<'late'>((res) => { timer = setTimeout(() => res('late'), waitsAtMost); });
        const got = await Promise.race([top.settled, late]);
        clearTimeout(timer);
        if (got === 'late') return 'still-writing';
      }
      return places.includes(top) ? top.entry ?? null : null;
    },
  };
}

export type UndoPile<T extends object> = ReturnType<typeof undoPile<T>>;

/** What a page outside App is handed: it wraps its action and returns the undo. */
export type HoldsUndo<E> = <R extends E | void | undefined>(work: () => Promise<R>) => Promise<R>;
