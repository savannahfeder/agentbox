// A CODE FILE THE AGENT NAMES IS STILL OFFERED TO COMMIT AND SHIP (2026-11-16).
//
// On the QA box a finished Claude thread that left isEven.js loose asked
// "Add isEven.js to the project? Add it to the project / Throw it away", with
// no Commit it and ship anywhere. The documents offer was meant for files the
// thread shows (a plan, a picture, a page), but it took any file the answer
// named, and agents name the code they wrote. Measured by building the offer
// from a saved change's files and the files the answer names.
import { describe, it, expect } from 'vitest';
import { COMMIT_FIRST_OFFER, NOT_COMMITTED_ASK, changedFiles, onlyNamedFiles, shipOfferFor } from '../renderer/src/ship-offer.ts';

const loose = { committed: false, uncommitted: true, knowsYou: true };
const DIR = '/work/demo';
const change = (...files: string[]) => ({ files: files.map((path) => ({ path })) });
const offerOver = (files: string[], named: string[]) => shipOfferFor(loose, onlyNamedFiles(changedFiles(change(...files)), named, DIR));

describe('a code file the answer names', () => {
  it('is code, and the offer is commit it and ship', () => {
    expect(onlyNamedFiles(changedFiles(change('isEven.js')), ['isEven.js'], DIR)).toBeNull();
    expect(offerOver(['isEven.js'], ['isEven.js'])).toEqual({ ask: NOT_COMMITTED_ASK, options: COMMIT_FIRST_OFFER, headed: true });
  });
  it('whatever language it is in', () => {
    for (const f of ['src/clamp.ts', 'greet.py', 'lib/util.mjs', 'run.sh', 'styles/app.css', 'config.json', 'main.go']) {
      expect(offerOver([f], [f]).options).toBe(COMMIT_FIRST_OFFER);
    }
  });
  it('beside a document it names, the whole change is still code', () => {
    expect(offerOver(['README.md', 'isEven.js'], ['README.md', 'isEven.js']).options).toBe(COMMIT_FIRST_OFFER);
  });
});

describe('a document, picture or page the answer names', () => {
  it('is still asked about plainly', () => {
    expect(offerOver(['README.md'], ['README.md']).ask).toBe('Add README.md to the project?');
    expect(offerOver(['designs/a.html', 'designs/a.png'], ['designs/a.html', 'designs/a.png']).ask).toBe('Add these 2 files to the project?');
    for (const f of ['notes.txt', 'leads.csv', 'deck.pdf', 'logo.svg']) expect(offerOver([f], [f]).ask).toBe(`Add ${f} to the project?`);
  });
});
