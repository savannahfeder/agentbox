// PURE. EVERY KEY AGENTBOX HAS, IN THE ORDER A PERSON MEETS THEM.
//
// A shortcuts page in settings, because onboarding a non-technical tester
// meant saying each key out loud, one at a time: the app had a switch for
// whether it WHISPERS its keys and no page anywhere that says what they are.
//
// WHY THIS IS A FILE AND NOT MARKUP IN THE COMPONENT. A page that prints a key
// the handler does not have is worse than no page at all — that is the rule
// `list-rules.ts` already keeps for the hint on a row, and the reason it holds
// even harder here is that a hint is read for a second and a reference page is
// believed. So the list is a value, and
// `tests/the-shortcuts-page-lists-keys-that-work.test.mts` reads every entry
// below against the branch in App.tsx (or main/main.mts, or Compose.tsx) that
// actually runs it. A key added here without a handler fails the suite.
//
// WHY IT IS IN shared/ AND PLAIN ESM (w-7ec8553e23, 2026-10-04). It lived in
// renderer/src as TypeScript until an agent told the user to "Press S on this
// task" three days after S stopped scheduling: nothing a session is handed
// said what the keys are, so it went by an old memory. The supervisor now
// hands every run `keysForAgents()`, read off this same list.
//
// ONE SENTENCE A ROW, AND IT IS SHORT (w-1bc916a880). Every
// sentence here is now under seventy characters and the test enforces it. A row
// that wants a second idea becomes its own row, or it does not go on the page.
//
// AND NO KEY HIDES INSIDE A SENTENCE.
//
// HOW IT IS GROUPED, and it is not how the code is arranged. The code has one
// switch for the list, one branch for an open task, a chord block above both
// and a main-process handler under all of it. Nobody thinks in those. Four
// headings, and every key sits under the one that matches when she would want
// it: in your inbox, in a task you have opened, closing and scheduling and
// undoing, anywhere in the app.
//
// EVERY HEADING IS LITERAL AND THERE IS NO SUBHEADING AT ALL (w-1bc916a880,
// second round).
//
// The plainest point first: that heading named one of the two
// directions its own rows draw. Three of the four were figures of speech, and a
// figure of speech is a second thing to decode on a page whose only job is to
// be looked up. So a heading now says WHEN the keys under it work, in the words
// the app itself uses for those places, and the one group that cannot be named
// that way is named by what its keys do instead, because all four of its keys
// work in both places.
//
// What the three of them carried, and where it went:
//
//   "In Scheduled, E brings a task back instead of closing it." This was the
//   most confusing one. It is also the same class of thing as G, B and
//   the import letters below: a behaviour that only happens in one view. The
//   page's existing rule is that those stay off it, so this now obeys the rule
//   the rest of the file already kept.
//
// The two ↵ rows say what ↵ does when it does something.
//
//   "Anything without a key of its own is in ⌘K by name." The lede at the top
//   of the page already says this, so it was the same sentence twice.
//
// WHAT IS DELIBERATELY NOT HERE, so nobody adds it back as an oversight:
//
// ⌘1..4, for PRIORITY or for anything else. Priority was removed deliberately
// and that handler no longer fires. The chord then went to a section of the
// sidebar until 2026-10-02, and that is gone as well: Tab moves along the tabs
// now and is listed above.
//
//   Y, N and I on a row in the list. Real since w-9741ed0e0b, but they answer
//   a Codex conversation's import row and are dead on every other row in the
//   app. A reference page that lists a key which does nothing on nineteen
//   screens out of twenty teaches somebody that the app ignores them.
//
//   ⇥ inside the new task card, which changes the project it goes to. It is
//   gated to that one card, the card draws its projects where she can see
//   them, and it used to ride along inside the C row's sentence, which is the
//   fault the NO KEY HIDES INSIDE A SENTENCE block above is about.
//
//   ⇧⇥ in the reply box, which cycles Claude Code's permission modes. Real,
//   and it belongs to the reply box rather than to the app; it is also the one
//   key here that cannot be said without the word "permissions", and Settings
//   already has a whole group explaining those.
//
//   ⌘R, ⌘=, ⌘- and ⌘0. The Mac's own chords, answered in main.mts so they work
//   over the game. Nobody needs to be taught reload and zoom.
//
// EVERY SENTENCE IS PLAIN. A tester does not know what a modal, a pane, a
// binary or a view is. No row uses a word the app does not print on screen
// somewhere she can see it. THE SIDEBAR ROW IS WHY THAT NOW MATTERS TWICE: it
// used to name the sections, "Inbox, Scheduled, In progress, Closed", and
// that went wrong in both halves. The real order is Inbox, In
// progress, Scheduled, Closed (`workspaceDestinations`), and Scheduled is
// drawn only when something is actually scheduled. A reference
// page that recites a list the sidebar can change goes stale without anybody
// touching it, so the row names no sections at all.

import { NAME } from './product-name.mjs';
import { chordOf, everyChord } from './key-caps.mts';

export interface Shortcut {
  /**
   * The caps, drawn in order. A chord is ONE cap ('⌘K', '⌘↵'), the way the
   *  walk already draws them, because ⌘ and K are not two keys to a reader.
   *
   *  AND THE HOVER HINT NO LONGER AGREES WITH THAT. ⌘J was drawn both ways on
   *  w-2f7fac6027, one cap per key won, because a single ⌘J cap looked
   *  condensed next to the usual way shortcuts are drawn. So
   *  `capsFor` in hint-plate.ts splits a chord into one cap per glyph, and this
   *  page does not. That is a real disagreement between two surfaces and it is
   *  left standing rather than quietly resolved: this is a reference page where
   *  a chord is read as one thing to press, and the hint is a label on a
   *  control she is pointing at. If the page ever looks condensed too,
   *  the fix is to take `capsFor` here, not to put one cap back there. */
  keys: string[];
  /**
   * The word set between two caps. Absent means they simply sit side by side,
   *  which is what ↑ ↓ means: both of them, either way. */
  join?: 'or' | 'to' | 'then';
  /** What it does, in plain English. ONE sentence, under seventy characters. */
  what: string;
}

export interface ShortcutGroup {
  /** THE HEADING SAYS WHEN THE KEYS WORK, LITERALLY, AND IT IS THE ONLY PROSE
   *  A GROUP GETS. There is deliberately no note field: see the module. */
  label: string;
  keys: Shortcut[];
}

export const SHORTCUTS: ShortcutGroup[] = [
  {
    // App.tsx, the `switch (e.key)` at the foot of the key handler: this is the
    // list with nothing open, which is where anybody starts.
    //
    // "IN YOUR INBOX", BECAUSE INBOX IS A WORD THE APP PRINTS AND TASK LIST IS
    // NOT (w-1bc916a880, third round).
    //
    // The mistake is worth naming because it is the same one
    // the round before was meant to fix. "Task list" was reached for to cover
    // the fact that these keys work in all four sidebar sections rather than
    // only the first, which is an accurate thing about the code and a phrase
    // nobody sees on a screen. Inbox is the first row of the
    // sidebar. The heading claims these keys work there; it does not claim they
    // work ONLY there, and one of its rows moves between the sections anyway.
    label: 'In your inbox',
    keys: [
      // case 'j': case 'J': case 'ArrowDown' → selected + 1
      { keys: ['J', '↓'], join: 'or', what: 'Move down the list.' },
      // case 'k': case 'K': case 'ArrowUp' → selected - 1
      { keys: ['K', '↑'], join: 'or', what: 'Move up the list.' },
      // case 'ArrowLeft': case 'ArrowRight' → boardSideways (w-23fc91bff5).
      // "Board" is the word the View and filters menu prints.
      { keys: ['←', '→'], what: 'Move to the next column on the board.' },
      // case 'Enter' → setFocused(pointed)
      { keys: ['↵'], what: 'Open the task you are on.' },
      // App.tsx, `if (e.key === 'Tab')`: nextTab(stateTabOrder, view, shiftKey)
      // walks the tabs along the top of the inbox, wrapping. It replaced ⌘1 to
      // ⌘4 on 2026-10-02 (w-914b16eab6), which jumped through the sidebar's
      // sections before those became these tabs. Shift-Tab goes back and is
      // left unlisted on her word: "just show the Next tab".
      { keys: ['⇥'], what: 'Move to the next tab along the top.' },
      // case 'b': case 'B' → setInboxDisplay(flipView(inboxDisplay)), asked
      // for by name (w-58c8f466e7). "List" and "Board" are the words the View
      // and filters menu prints, so the sentence uses those.
      { keys: ['B'], what: 'Switch between the list and the board.' },
      // Escape in the focused branch: doc → task → list. In the list switch it
      // clears a selection and closes search.
      { keys: ['esc'], what: 'Go back one step: a file, then the task, then the list.' },
    ],
  },
  {
    // App.tsx, the `if (focused)` branch: a task open in front of her. NOT
    // "answering an agent" any more, because ⌘J opens its terminal and that is
    // not an answer; the heading says when the keys work, which is the scheme.
    label: 'In a task you have opened',
    keys: [
      // focused branch and the teammate card: scrollTheThread (thread-scroll-keys.ts).
      // The arrows also scroll when no options are offered; left unlisted, as
      // their row says what they do when there are.
      { keys: ['Space', '⇧Space'], join: 'or', what: 'Scroll the thread down or up a screen.' },
      // focused branch: 'r' → setModal('reply'); list switch: 'r' in the inbox
      { keys: ['R'], what: 'Write back to the agent.' },
      // Compose.tsx onKeyDown: (meta||ctrl) && Enter → send; Focus.tsx the same
      { keys: ['⌘↵'], what: 'Send what you have typed.' },
      // focused branch: ArrowDown / ArrowUp walk opts
      { keys: ['↑', '↓'], what: 'Move through the options an agent has offered.' },
      // focused branch: Enter sends optionSel. Its own row rather than a clause
      // at the end of the one above, so somebody scanning for ↵ finds it.
      { keys: ['↵'], what: 'Send the option you have selected.' },
      // focused branch: /^[1-9]$/ → pickOption(focused, Number(e.key))
      { keys: ['1', '9'], join: 'to', what: 'Pick an option by its number.' },
      // ⌘J, above the inInput gate in App.tsx: dispatches task-terminal-toggle,
      // and toasts "Open a task to use its terminal" when there is none
      // (w-ef92663cb1). It landed after this list last changed, so it was
      // missing here at first.
      { keys: ['⌘J'], what: 'Show or hide this task’s terminal.' },
    ],
  },
  {
    // The one group that cannot be named by WHERE she is, because all of its
    // keys work both in the list and inside an open task. So it is named by
    // what the keys do, literally and in the order they are drawn.
    label: 'Closing, scheduling and undoing',
    keys: [
      // focused branch: 'e' → markDone. List switch: inbox → markDone,
      // snoozed → unsnooze. It never approves anything.
      { keys: ['E'], what: 'Close the task and take it out of your inbox.' },
      // focused branch and list switch: 'l' → openSnooze. IT WAS S UNTIL
      // 2026-10-01 AND THAT IS THE WHOLE OF WHY IT MOVED. S had come to mean
      // the summary inside a thread and still meant the schedule picker in the
      // list, so this page taught one letter for two different things and an
      // office manager testing the app met both inside a minute. One meaning
      // per letter. And the page says the word
      // the key stands for, because that word is the action's name now
      // (w-66e3ece93d): the ⌘K row, the picker and the toast all say Later.
      { keys: ['L'], what: 'Later: put the task off until a time you pick.' },
      // focused branch and list switch: 'z' → undo
      { keys: ['Z'], what: 'Undo the last thing you did.' },
      // opensTheToast(e.key, toast) above the focused branch → openToastRow,
      // and opensTheLastToast once the toast has gone (O_STILL_OPENS_MS).
      // Z's other half: Z takes back what the toast announced, O goes into it.
      { keys: ['O'], what: 'Open the task you sent or answered in the last two minutes.' },
      // (meta||ctrl) && 'a' && !inInput && !modal → tick the whole list
      { keys: ['⌘A'], what: 'Tick every task in the list. Press it again to untick.' },
    ],
  },
  {
    label: 'Anywhere in the app',
    keys: [
      // (meta||ctrl) && 'k' → the palette, above every other branch, and
      // forwarded from inside an open file by main.mts as well.
      { keys: ['⌘K', 'Ctrl+K'], join: 'or', what: `The command bar: everything ${NAME} can do, by name.` },
      // 'n' in both branches → setModal('compose').
      // "Threads", not tasks, since w-ec62ab6b38.
      { keys: ['N'], what: 'Start a new thread.' },
      // cloudChord in the chords → toggleCloudRef: the cloud on or off.
      { keys: ['⌘C'], what: 'Turn the cloud on or off, when no text is selected.' },
      // main/main.mts before-input-event: ⌘1 / ⌘2 answer the card in front, and
      // the card prints them inside Allow and Deny. Under this heading because
      // it is answered from anywhere at all.
      { keys: ['⌘1', '⌘2'], join: 'or', what: 'Allow or deny a card asking to run something.' },
      // SelectionBar.tsx, a window keydown in capture, so an editor cannot keep it.
      { keys: ['⌘/'], what: 'Comment on the words you selected.' },
      // (meta||ctrl) && '\\' → toggleSidebarShrinks, the sidebar button's own press.
      { keys: ['⌘\\'], what: 'Keep the sidebar open, or shrink it to icons.' },
    ],
  },
  {
    // renderer/src/go-to-keys.ts, answered above every page's own keys in
    // App.tsx. Only the pages everyone has: Groups (G then G) and Teammates
    // (G then T) exist only on a team, and ⌘K draws them on their own rows.
    label: 'Going to a page',
    keys: [
      { keys: ['G', 'H'], join: 'then', what: 'Go to Home.' },
      { keys: ['G', 'I'], join: 'then', what: 'Go to Inbox.' },
      { keys: ['G', 'P'], join: 'then', what: 'Go to In progress.' },
      { keys: ['G', 'L'], join: 'then', what: 'Go to Later.' },
      { keys: ['G', 'D'], join: 'then', what: 'Go to Done.' },
      { keys: ['G', 'F'], join: 'then', what: 'Go to Files.' },
      { keys: ['G', 'C'], join: 'then', what: 'Go to Connections.' },
    ],
  },
];

/** Every cap drawn on the page, flattened. The test walks this. */
export function everyKey(groups: ShortcutGroup[] = SHORTCUTS): string[] {
  return groups.flatMap((g) => g.keys.flatMap((k) => k.keys));
}

// WHAT AN AGENT IS TOLD, and it is this page and nothing else, so a key that
// moves here has moved for every agent on its next run. The closing line is
// the point: an agent's own saved memory is read before anything we hand it,
// and on 2026-10-04 one said "press S" three days after S stopped scheduling.
// And in the glyphs of the keyboard in front of them: an agent telling
// somebody on Linux to "press ⌘K" names a key they do not have, which is the
// same mistake as a stale memory.
/** The keys as one block of plain text, for an agent's system prompt. */
export function keysForAgents(groups: ShortcutGroup[] = SHORTCUTS, { mac = true }: { mac?: boolean } = {}): string {
  const lines = [
    `The keys in ${NAME}, the app this person reads you in, as they are today.`,
    'When you tell them to press something, use these. Keys have moved before,',
    'so a key you remember from an earlier session, a memory or a note that',
    'disagrees with this list is out of date. Anything without a key is in',
    `${chordOf('⌘K', mac)} by name.`,
  ];
  for (const g of groups) {
    lines.push('', `${g.label}:`);
    for (const k of g.keys) {
      const keys = everyChord(k.keys, mac);
      lines.push(`- ${keys.join(k.join && keys.length > 1 ? ` ${k.join} ` : ' ')}: ${k.what}`);
    }
  }
  return lines.join('\n');
}
