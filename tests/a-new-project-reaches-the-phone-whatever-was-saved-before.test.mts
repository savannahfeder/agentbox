// A NEW PROJECT REACHES THE PHONE, WHATEVER WAS SAVED BEFORE.
//
// The phone once carried only the projects a person turned on, saved as
// { owner, slugs }. Reading that list as "every project except the ones it
// left out" also left out every project made after it, so a new project never
// reached the phone, and the person's newest work was the work missing there
// (2026-11-29: "when I work on a new project, it doesn't show up in the app").
// Measured with phoneProjectsOf({ owner, slugs: ['a', 'b'] }, owner,
// ['a', 'b', 'new']): it answered ['a', 'b'].
import { describe, it, expect } from 'vitest';
import { phoneProjectsOf, phoneChoiceOf } from '../shared/phone-snapshot.mts';

describe('which projects go to the phone', () => {
  it('carries a project made after a list saved the first way', () => {
    expect(phoneProjectsOf({ owner: 'p', slugs: ['a', 'b'] }, 'p', ['a', 'b', 'new'])).toEqual(['a', 'b', 'new']);
  });

  it('carries every project, named in that list or not', () => {
    expect(phoneProjectsOf({ owner: 'p', slugs: ['a'] }, 'p', ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(phoneProjectsOf({ owner: 'p', slugs: [] }, 'p', ['a', 'b'])).toEqual(['a', 'b']);
    expect(phoneChoiceOf({ owner: 'p', slugs: ['a'] }, 'p', ['a', 'b'])).toEqual({ all: true, except: [] });
  });

  it('carries a new project beside one the person kept on this computer', () => {
    expect(phoneProjectsOf({ owner: 'p', all: true, except: ['kept'] }, 'p', ['a', 'kept', 'new'])).toEqual(['a', 'new']);
  });

  it('still leaves out a project the person kept on this computer, and all of them when the phone is off', () => {
    expect(phoneProjectsOf({ owner: 'p', all: true, except: ['kept'] }, 'p', ['kept'])).toEqual([]);
    expect(phoneProjectsOf({ owner: 'p', all: false, except: [] }, 'p', ['a', 'new'])).toEqual([]);
  });

  it('carries every project when nothing was saved, or somebody else saved it, and none with nobody signed in', () => {
    expect(phoneProjectsOf(null, 'p', ['a', 'new'])).toEqual(['a', 'new']);
    expect(phoneProjectsOf({ owner: 'q', slugs: ['a'] }, 'p', ['a', 'new'])).toEqual(['a', 'new']);
    expect(phoneProjectsOf({ owner: 'p', slugs: ['a'] }, null, ['a', 'new'])).toEqual([]);
  });
});
