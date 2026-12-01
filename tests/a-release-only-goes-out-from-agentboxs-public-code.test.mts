// A RELEASE ONLY GOES OUT FROM AGENTBOX'S PUBLIC CODE.
//
// A private copy of this repository keeps this release script. On 2026-11-28
// `npm run deploy` was run in such a copy twice, and both runs passed every
// check, because each check asks whether the folder matches its OWN origin's
// main. So agentbox.ac and the update feed served 0.1.33 and 0.1.34 built from
// commits the public repository does not have (GitHub answers 422 for both).
// The deploy, and the step that publishes the download, now refuse unless the
// folder's origin is the public repository.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isThePublicRepository } from '../scripts/lib/deploy-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('which folders may put out a release', () => {
  it('takes the public repository however git spells it', () => {
    expect(isThePublicRepository('https://github.com/savannahfeder/agentbox.git')).toBe(true);
    expect(isThePublicRepository('https://github.com/savannahfeder/agentbox')).toBe(true);
    expect(isThePublicRepository('https://github.com/savannahfeder/agentbox/')).toBe(true);
    expect(isThePublicRepository('git@github.com:savannahfeder/agentbox.git')).toBe(true);
    expect(isThePublicRepository('ssh://git@github.com/SavannahFeder/Agentbox.git\n')).toBe(true);
  });

  it('refuses a private copy', () => {
    expect(isThePublicRepository('https://github.com/savannahfeder/private-copy.git')).toBe(false);
    expect(isThePublicRepository('git@github.com:savannahfeder/Private-Copy.git')).toBe(false);
  });

  it('refuses names that only start or end like it', () => {
    expect(isThePublicRepository('https://github.com/savannahfeder/agentbox-releases.git')).toBe(false);
    expect(isThePublicRepository('https://github.com/savannahfeder/agentbox-fork.git')).toBe(false);
    expect(isThePublicRepository('https://github.com/someone/agentbox.git')).toBe(false);
    expect(isThePublicRepository('https://gitlab.com/savannahfeder/agentbox.git')).toBe(false);
  });

  it('refuses a folder with no origin at all', () => {
    expect(isThePublicRepository('')).toBe(false);
    expect(isThePublicRepository(undefined)).toBe(false);
    expect(isThePublicRepository('/Users/someone/agentbox')).toBe(false);
  });
});

describe('the scripts ask before anything goes out', () => {
  it('the deploy asks first, before it fetches, builds or publishes', () => {
    const deploy = read('scripts/deploy.mjs');
    const asks = deploy.indexOf('isThePublicRepository(');
    expect(asks).toBeGreaterThan(-1);
    expect(asks).toBeLessThan(deploy.indexOf("'fetch', 'origin'"));
    expect(asks).toBeLessThan(deploy.indexOf("'scripts/release.mjs'"));
  });

  it('and points a private copy at the command that updates only the cloud machines', () => {
    const deploy = read('scripts/deploy.mjs');
    const refusal = deploy.slice(deploy.indexOf('isThePublicRepository('), deploy.indexOf("'fetch', 'origin'"));
    expect(refusal).toContain('scripts/cloud-setup.mjs');
  });

  it('publishing the download asks too, since it can be run on its own', () => {
    const publish = read('scripts/publish-download.mjs');
    const asks = publish.indexOf('isThePublicRepository(');
    expect(asks).toBeGreaterThan(-1);
    expect(publish.indexOf("'release', 'create'")).toBeGreaterThan(-1);
    expect(asks).toBeLessThan(publish.indexOf("'release', 'create'"));
  });
});
