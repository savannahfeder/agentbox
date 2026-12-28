// INVITE PEOPLE WITH NO TEAM NEVER ASKS FOR A TEAM NAME (w-9687db6270, 2026-11-22).
//
// On the first multiplayer call a new owner pressed Invite people, which opens
// Settings › Team. With no team yet that page was "Start your team": one box
// whose only label was a faint "Team name" placeholder, under a sentence about
// inviting by email, with the person's own address shown twice. Their email
// went in as the team's name. A team made there was not Pro and could not
// invite. Now the page is the Team page's own start: the one way onto a team,
// a teammate's invite, since a new team needs a Pro plan and none is sold
// (tests/no-screen-offers-a-cloud-plan). Measured by rendering the page as a
// person with no team.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TeamPage } from '../renderer/src/team/TeamPage.tsx';
import { NOT_LET_IN } from '../renderer/src/team/ask-for-multiplayer.tsx';
import { JOIN_BY_INVITE, PRO_FOR_INVITES } from '../renderer/src/team/multiplayer-words.ts';
import type { TeamState } from '../renderer/src/types.ts';

globalThis.React = React;
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const me = { id: 'p-dana', name: 'Dana Whitfield', email: 'dana@example.test' };
const state = (over: Partial<TeamState>) => ({ configured: true, signedIn: true, me, team: null, invites: [], people: [], cards: [], multiplayer: true, ...over }) as unknown as TeamState;
const page = (over: Partial<TeamState>) => renderToStaticMarkup(React.createElement(TeamPage, { team: state(over), inviteFocus: true }));

describe('Settings › Team with no team', () => {
  it('sends you to a teammate for an invite, with no box to name a team', () => {
    const html = page({});
    expect(text(html)).toContain(JOIN_BY_INVITE);
    expect(html).not.toMatch(/<input/);
    expect(text(html)).not.toMatch(/Team name|Start team|Start your team/);
  });
  it('still tells someone waiting for an invite which address to give', () => {
    expect(text(page({}))).toContain('They invite dana@example.test, and it shows up here within a few seconds.');
  });
  it('asks someone already invited to join, and offers no Pro', () => {
    const t = text(page({ invites: [{ teamId: 't-1', teamName: 'Northwind', invitedBy: 'p-sam', invitedByName: 'Sam Ortiz' }] }));
    expect(t).toContain('Sam invited you to Northwind. Join?');
    expect(t).not.toContain(PRO_FOR_INVITES);
  });
  // Being let in would not get them a team: a new one needs the Pro plan nobody can start.
  it('says the same when multiplayer is not open to them yet, and asks for nothing', () => {
    const t = text(page({ multiplayer: false }));
    expect(t).toContain(JOIN_BY_INVITE);
    expect(t).not.toContain(NOT_LET_IN);
  });
});

describe('Settings › Team with a team', () => {
  it('keeps the team’s name under its own label, where it is renamed', () => {
    const html = page({ team: { id: 't-1', name: 'Northwind' }, people: [{ ...me, role: 'owner' }] as unknown as TeamState['people'], pro: true } as Partial<TeamState>);
    expect(text(html)).toContain('Team name');
    expect(html).toMatch(/aria-label="Team name"/);
  });
});

describe('the page’s code', () => {
  it('no longer makes a team from a name typed here', () => {
    expect(fs.readFileSync(new URL('../renderer/src/team/TeamPage.tsx', import.meta.url), 'utf8')).not.toContain('api.teamCreate');
  });
});
