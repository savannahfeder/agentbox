#!/usr/bin/env node
// PUT OUT A RELEASE, ALL OF IT, WITH ONE COMMAND.
//
//   cd ~/Desktop/dev/agentbox-team && npm run deploy
//   npm run deploy -- --check     checks everything and changes nothing
//   npm run deploy -- --npm       puts the last release on npm when it missed it
//
// It brings this folder to the tip of main, picks a version nobody has used,
// signs you in to whatever has signed out, and then puts out every place
// people get Agentbox from, in this order:
//   1. the Mac app: built, signed and notarised (about 15 minutes)
//   2. the download on agentbox.ac, and the feed installed copies update from
//   3. the cloud machine's image, then the cloud server
//   4. npm, for `npx agentbox-app`, published by GitHub (publish-npm.yml)
// and ends by reading each one back and saying which has the new version.
//
// The Mac build goes first because it is the slow step and the one most likely
// to fail, and until it is done nothing anybody can see has changed: a failure
// there is fixed by running this again. npm goes last so that, when GitHub
// cannot publish and this Mac has to sign in instead, a missed sign-in holds
// nothing else back.
//
// The Apple password never passes through here. The first run asks Apple's own
// tool to save it in the Keychain (`notarytool store-credentials`) and every
// build after uses that saved entry by name.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isThePublicRepository, leftFromARelease, nextVersion, serverConfig, whatIsLive, withVersion } from './lib/deploy-rules.mjs';
import { RELEASE_REPO } from './lib/live-download.mjs';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const npmOnly = process.argv.includes('--npm');
const startedAt = Date.now();
const NOTARY_PROFILE = 'agentbox-notary';
// notarytool's default store is closed while the screen is locked, and the
// build reads it about ten minutes in. The login keychain file stays open.
const NOTARY_KEYCHAIN = path.join(os.homedir(), 'Library', 'Keychains', 'login.keychain-db');
const PACKAGE = 'agentbox-app';
const SERVER = 'agentbox-gateway';
const REGION = 'us-east-1';
const NPM_LOGIN_MS = 15 * 60_000;

const pkgPath = path.join(repo, 'package.json');
let packageWritten = false;

function restorePackageJson() {
  if (!packageWritten) return;
  spawnSync('git', ['checkout', '--', 'package.json'], { cwd: repo });
  packageWritten = false;
}

function stop(...lines) {
  restorePackageJson();
  callBack('The deploy stopped. Terminal says why.');
  console.error(`\nNot finished.\n\n${lines.join('\n')}\n`);
  process.exit(1);
}

function say(line) { console.log(`\n→ ${line}`); }

// The build is long enough to walk away from, so a step that needs the person
// puts up a notification with a sound.
function callBack(text) {
  if (process.platform !== 'darwin') return;
  quiet('osascript', ['-e', `display notification ${JSON.stringify(text)} with title "Agentbox deploy" sound name "Glass"`], 10_000);
}

function quiet(cmd, args, timeout = 30_000) {
  const r = spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', timeout, env: { ...process.env, AWS_PAGER: '' } });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

function live(cmd, args, env = {}, timeout = undefined, cwd = repo) {
  return spawnSync(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env }, timeout }).status === 0;
}

// ---------------------------------------------------------------------------
// 1. THIS FOLDER, AT THE TIP OF MAIN.
say('bringing this folder to the tip of main');
const origin = quiet('git', ['remote', 'get-url', 'origin']).out;
if (!isThePublicRepository(origin)) {
  stop(`This folder's code comes from ${origin || 'no repository'}, not Agentbox's public one,`,
    'so a release from here would put that code on agentbox.ac and into every Agentbox\'s updates.',
    '',
    'To update only the cloud machines from here, run: node scripts/run.mjs scripts/cloud-setup.mjs',
    'Agentbox itself releases from ~/Desktop/dev/agentbox-team.');
}
let dirty = quiet('git', ['status', '--porcelain', '--untracked-files=no']).out;
const changed = dirty ? dirty.split('\n').map((l) => l.trim().split(/\s+/).pop()) : [];
if (changed.length === 1 && changed[0] === 'package.json'
  && leftFromARelease(quiet('git', ['show', 'HEAD:package.json']).out, fs.readFileSync(pkgPath, 'utf8'))) {
  console.log('  package.json still had the version left by a deploy that was cut short; putting it back');
  packageWritten = true;
  restorePackageJson();
  dirty = quiet('git', ['status', '--porcelain', '--untracked-files=no']).out;
}
if (dirty) {
  stop('These files have changes that are not on main:', dirty, '', 'Deploy from a folder with none, normally ~/Desktop/dev/agentbox-team.');
}
if (!quiet('git', ['fetch', 'origin', '--quiet'], 60_000).ok) stop('Could not reach GitHub to read main. Check the internet connection.');
if (!quiet('git', ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main']).ok) {
  stop('This folder has commits that are not on main, so it would put out something nobody shipped.',
    'Deploy from ~/Desktop/dev/agentbox-team, which only ever follows main.');
}
const behind = Number(quiet('git', ['rev-list', '--count', 'HEAD..refs/remotes/origin/main']).out) || 0;
const before = quiet('git', ['rev-parse', 'HEAD']).out;
if (!checkOnly && behind > 0 && !quiet('git', ['merge', '--ff-only', '--quiet', 'refs/remotes/origin/main']).ok) {
  stop('Could not bring this folder up to main. Run: git merge --ff-only refs/remotes/origin/main');
}
// This file was read before the merge above, so a fix to the deploy that just
// arrived would otherwise wait a release (0.1.26 ran the one before).
if (!checkOnly && behind > 0 && !process.env.AGENTBOX_DEPLOY_RESTARTED
  && !quiet('git', ['diff', '--quiet', before, 'HEAD', '--', 'scripts/']).ok) {
  say('the deploy itself changed on main, so the new one takes over');
  const restarted = spawnSync('node', ['scripts/run.mjs', 'scripts/deploy.mjs', ...process.argv.slice(2)],
    { cwd: repo, stdio: 'inherit', env: { ...process.env, AGENTBOX_DEPLOY_RESTARTED: '1' } });
  process.exit(restarted.status ?? 1);
}
let commit = checkOnly ? quiet('git', ['rev-parse', 'refs/remotes/origin/main']).out : quiet('git', ['rev-parse', 'HEAD']).out;
console.log(`  main is at ${commit.slice(0, 8)}, newest change: ${quiet('git', ['log', '-1', '--no-merges', '--format=%s', commit]).out}${checkOnly && behind ? ` (this folder is ${behind} behind; a real run catches it up)` : ''}`);

// ---------------------------------------------------------------------------
// 2. A VERSION NOBODY HAS USED. Both lists have to be readable: a guess here
// is how the same number went out twice.
say(npmOnly ? 'reading which versions are out' : 'picking the version');
const tags = quiet('git', ['ls-remote', '--tags', `https://github.com/${RELEASE_REPO}.git`], 30_000);
// --prefer-online on every `npm view`: npm's cache of the package can be
// minutes old, and on 0.1.20 it called a finished release unfinished.
const onNpm = quiet('npm', ['view', PACKAGE, 'versions', '--json', '--prefer-online', '--fetch-timeout=20000'], 40_000);
if (!tags.ok || !onNpm.ok) stop('Could not read which versions are already out, from GitHub and npm. Check the internet connection.');
const released = tags.out.split('\n').flatMap((l) => l.match(/refs\/tags\/v([\d.]+)$/)?.[1] ?? []);
const npmVersions = [JSON.parse(onNpm.out || '[]')].flat();
const taken = [...released, ...npmVersions];
const mainVersion = JSON.parse(execFileSync('git', ['show', 'refs/remotes/origin/main:package.json'], { cwd: repo, encoding: 'utf8' })).version;

// The environment first, as scripts/release.mjs reads it for the Mac build.
let posthog = process.env.AGENTBOX_POSTHOG_KEY?.trim() || null;
try { posthog ||= JSON.parse(fs.readFileSync(path.join(repo, 'zero.config.json'), 'utf8')).posthogKey?.trim() || null; } catch {}

// The key is what lets `npx agentbox-app` count, as extraMetadata does for the Mac app.
function bakeTheKey(file) {
  fs.writeFileSync(file, `${JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), bakedPosthogKey: posthog }, null, 2)}\n`);
}

const npmSignIn = {
  name: 'npm, to publish the package',
  ok: () => quiet('npm', ['whoami', '--fetch-timeout=20000'], 30_000).ok,
  // By the time it asks, the build has run for a quarter of an hour and the
  // person may have walked away; everything else is already out.
  fix: () => live('npm', ['login'], {}, NPM_LOGIN_MS),
};
const signedOut = [];
function signIn(s, { required = true } = {}) {
  if (s.ok()) { console.log(`  ✓ ${s.name}`); return true; }
  if (checkOnly) { console.log(`  ✗ ${s.name}: signed out; a real run signs you in here`); signedOut.push(s.name); return false; }
  say(`signing in to ${s.name}`);
  if (s.fix() && s.ok()) { console.log(`  ✓ ${s.name}`); return true; }
  if (required) stop(`Still not signed in to ${s.name}. Run npm run deploy again to retry.`);
  console.log(`  ✗ ${s.name}: still signed out, so it is skipped`);
  return false;
}

// npm's browser approval runs out when nobody is there (0.1.25: a 404 after
// half an hour), so a failed publish waits for Enter and tries again.
const NPM_TRIES = 3;
function publishToNpm(v, cwd = repo) {
  callBack(`npm needs you to approve publishing ${v}.`);
  for (let attempt = 1; ; attempt++) {
    if (live('npm', ['publish'], { AGENTBOX_PUBLISH_ANYWAY: '1' }, undefined, cwd)) return true;
    if (attempt === NPM_TRIES) return false;
    callBack(`npm did not publish ${v}. Press Enter in Terminal to try again.`);
    console.log(`\n  npm did not publish; the reason is just above. Press Enter to try again (${NPM_TRIES - attempt} left), or wait 15 minutes to leave npm for later.`);
    if (spawnSync('bash', ['-c', `read -r -t ${NPM_LOGIN_MS / 1000}`], { stdio: 'inherit' }).status !== 0) return false;
  }
}

// GITHUB PUBLISHES THE PACKAGE, so nobody signs in to npm: each release used
// to need an npm login and then a second browser approval for the publish,
// both at the end of a half-hour run, and either one unanswered left npm
// behind. npm trusts publish-npm.yml on this repository (trusted publishing,
// set once on npmjs.com). Answers true when it published, false when GitHub
// could not and this Mac should publish instead, and null when the run is
// still going, when publishing here as well would race it.
const CODE_REPO = 'savannahfeder/agentbox';
const NPM_WORKFLOW = 'publish-npm.yml';
function publishThroughGitHub(v, at) {
  say(`GitHub is publishing ${PACKAGE}@${v} to npm (a few minutes, and nothing for you to do)`);
  const askedAt = Date.now();
  const started = quiet('gh', ['workflow', 'run', NPM_WORKFLOW, '--repo', CODE_REPO, '--ref', 'main',
    '-f', `commit=${at}`, '-f', `version=${v}`, '-f', `posthog=${posthog}`], 60_000);
  if (!started.ok) {
    console.log(`  GitHub did not start it: ${started.err || started.out || 'no answer'}`);
    return false;
  }
  for (;;) {
    spawnSync('sleep', ['15']);
    const listed = quiet('gh', ['run', 'list', '--repo', CODE_REPO, '--workflow', NPM_WORKFLOW,
      '--event', 'workflow_dispatch', '--limit', '5', '--json', 'status,conclusion,createdAt,url']);
    let run;
    try {
      run = JSON.parse(listed.out).find((r) => Date.parse(r.createdAt) >= askedAt - 60_000);
    } catch {
      console.log(`  Could not read GitHub's answer: ${listed.err || listed.out || 'no answer'}`);
      return false;
    }
    if (run?.status === 'completed') {
      if (run.conclusion === 'success') { console.log(`  ✓ GitHub published it: ${run.url}`); return true; }
      console.log(`  GitHub's publish ended "${run.conclusion}". Why: ${run.url}`);
      return false;
    }
    const waited = Date.now() - askedAt;
    if (!run && waited >= 3 * 60_000) { console.log('  GitHub never started the run.'); return false; }
    if (waited >= 30 * 60_000) { console.log(`  GitHub's publish is still running after 30 minutes: ${run.url}`); return null; }
  }
}

// What npm serves as latest. Just after a publish npm says "being processed",
// and on 0.1.26 it served the old version for under a minute, so it is read
// again for up to five minutes before it counts as missing.
function npmVersionNow(expected = null) {
  const until = Date.now() + (expected ? 5 * 60_000 : 0);
  for (;;) {
    const r = quiet('npm', ['view', PACKAGE, 'version', '--prefer-online', '--fetch-timeout=20000'], 30_000);
    if ((r.ok && r.out === expected) || Date.now() >= until) return r;
    spawnSync('sleep', ['15']);
  }
}

// A RELEASE THAT MISSED NPM. Running the whole deploy again would put out the
// next version instead, so this publishes the one main says, from the commit
// its release page says the Mac app was built from.
if (npmOnly) {
  if (npmVersions.includes(mainVersion)) {
    console.log(`  ${mainVersion} is already on npm, so there is nothing to do.`);
    process.exit(0);
  }
  if (!released.includes(mainVersion)) stop(`${mainVersion} has not been released yet, so it has no place on npm. Run npm run deploy.`);
  const page = quiet('curl', ['-sL', '-m', '20', `https://api.github.com/repos/${RELEASE_REPO}/releases/tags/v${mainVersion}`], 30_000);
  let built = null;
  try { built = JSON.parse(page.out).body?.match(/\/commit\/([0-9a-f]{40})/)?.[1] ?? null; } catch {}
  if (!built) stop(`Could not read which commit ${mainVersion} was built from off its release page, so there is nothing safe to publish.`);
  let builtVersion = null;
  try { builtVersion = JSON.parse(quiet('git', ['show', `${built}:package.json`]).out).version; } catch {}
  if (builtVersion !== mainVersion) stop(`The release page says ${mainVersion} was built from ${built.slice(0, 8)}, which says ${builtVersion ?? 'no version'}.`);
  if (!posthog) stop('No "posthogKey" in zero.config.json in this folder, so npx agentbox-app would count nobody.');
  let published = publishThroughGitHub(mainVersion, built);
  if (published === null) stop('GitHub is still publishing; the link is just above.', 'To try again once it ends, run: npm run deploy -- --npm');
  if (!published) {
    signIn(npmSignIn);
    say(`publishing ${PACKAGE}@${mainVersion} from this Mac, from ${built.slice(0, 8)}, the commit its Mac app was built from`);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `agentbox-npm-${mainVersion}-`));
    if (quiet('git', ['worktree', 'add', '-q', '--detach', dir, built]).ok) {
      fs.symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'));
      bakeTheKey(path.join(dir, 'package.json'));
      published = publishToNpm(mainVersion, dir);
    }
    quiet('git', ['worktree', 'remove', '--force', dir]);
  }
  const now = npmVersionNow(published ? mainVersion : null).out;
  if (!published || now !== mainVersion) {
    stop(`npm still has ${now || 'an older version'}; the reason is just above.`, 'To try again, run: npm run deploy -- --npm');
  }
  console.log(`\n  ✓ npm  ${mainVersion}\n`);
  process.exit(0);
}

const version = nextVersion(mainVersion, taken);
console.log(`  ${version}${version === mainVersion ? '' : ` (main says ${mainVersion}, which is already out)`}`);

// ---------------------------------------------------------------------------
// 3. WHAT THIS MAC NEEDS. Everything that cannot be fixed from here is listed
// at once, so one run says all of it.
say('checking this Mac has what a release needs');
const missing = [];
const identity = quiet('security', ['find-identity', '-v', '-p', 'codesigning']).out.match(/"Developer ID Application: .+ \(([A-Z0-9]{10})\)"/);
if (!identity) missing.push('No Developer ID certificate in the Keychain, so nothing can be signed (Xcode → Settings → Accounts → Manage Certificates).');
const team = identity?.[1];

if (!posthog) missing.push('No "posthogKey" in zero.config.json in this folder, so the app would count nobody.');

const home = path.join(os.homedir(), '.agentbox');
if (![path.join(repo, 'cloud', 'team.config.json'), path.join(home, 'team.config.json')].some((f) => fs.existsSync(f))) {
  missing.push('No team.config.json in cloud/ or ~/.agentbox, which the build and the cloud server both need.');
}
const configs = {};
for (const name of ['cloud.json', 'cloud.own-aws.json']) {
  try { configs[path.join(home, name)] = JSON.parse(fs.readFileSync(path.join(home, name), 'utf8')); } catch {}
}
const serverFile = serverConfig(configs);
if (!serverFile) missing.push('No file in ~/.agentbox names the cloud server\'s AWS bucket (cloud.json or cloud.own-aws.json). Copy it from the Mac that set the cloud up.');
if (!fs.existsSync(path.join(repo, 'build', 'icon.icns'))) missing.push('build/icon.icns is missing from this folder.');
if (missing.length) stop(...missing.flatMap((m) => [`- ${m}`]));
console.log('  certificate, analytics key, team and cloud settings: all here');

// The sign-ins, each fixed on the spot when it has run out.
const signIns = [
  {
    name: 'GitHub, to upload the download',
    ok: () => quiet('gh', ['api', `repos/${RELEASE_REPO}`, '--jq', '.permissions.push']).out === 'true',
    fix: () => live('gh', ['auth', 'login', '--web']),
  },
  {
    name: 'AWS, to update the cloud server',
    ok: () => quiet('aws', ['sts', 'get-caller-identity', '--cli-connect-timeout', '10', '--cli-read-timeout', '20']).ok,
    fix: () => live('aws', ['login', '--region', REGION]),
  },
  {
    name: 'Apple, to notarise the app',
    ok: () => quiet('xcrun', ['notarytool', 'history', '--keychain', NOTARY_KEYCHAIN, '--keychain-profile', NOTARY_PROFILE], 60_000).ok,
    fix: () => {
      console.log('\n  Apple\'s own tool asks for your Apple ID and an app-specific password, once,');
      console.log('  and keeps them in your Keychain. Make the password at appleid.apple.com,');
      console.log('  under Sign-In and Security → App-Specific Passwords.\n');
      return live('xcrun', ['notarytool', 'store-credentials', NOTARY_PROFILE, '--keychain', NOTARY_KEYCHAIN, '--team-id', team]);
    },
  },
];
signIns.forEach(signIn);

// THE LIVE DATABASE HAS EVERY MIGRATION. Nothing applies them on merge, and on
// 2026-11-12 fourteen were missing, so the shipped app called functions the
// cloud did not have.
say('checking the live database has every migration on main');
const onLive = quiet('node', ['scripts/run.mjs', 'scripts/migrations-on-live.mjs'], 90_000);
const notOnLive = onLive.out.split('\n').filter(Boolean);
if (onLive.ok) console.log('  ✓ all of them');
else if (checkOnly) console.log(`  ✗ ${notOnLive.join('\n  ✗ ')}`);
else if (notOnLive.length && /\.sql$/.test(notOnLive[0])) {
  stop('The live database is missing these migrations, so the app would call what is not there:',
    ...notOnLive.map((f) => `- ${f}`), '',
    `Apply them, then run npm run deploy again: node scripts/run.mjs scripts/apply-migration.mjs ${notOnLive.map((f) => `cloud/supabase/migrations/${f}`).join(' ')}`);
} else {
  stop(`Could not read the live database to check its migrations: ${onLive.out || onLive.err || 'no answer'}`);
}

if (checkOnly) {
  if (quiet('gh', ['workflow', 'view', NPM_WORKFLOW, '--repo', CODE_REPO, '--yaml'], 30_000).ok) {
    console.log('  ✓ npm: GitHub publishes it (and this Mac signs in only if GitHub cannot)');
  } else signIn(npmSignIn);
  console.log(`\nA real run would put out ${version} from ${version === mainVersion ? commit.slice(0, 8) : `a commit on main setting it to ${version}`}${signedOut.length ? `, after signing in to ${signedOut.length === 1 ? 'one thing' : `${signedOut.length} things`}` : ''}.`);
  console.log('Nothing was changed. Run npm run deploy to do it.');
  process.exit(0);
}

// THE COMMIT A RELEASE IS BUILT FROM SAYS ITS VERSION. Main used to keep the
// old number, so a copy built from that commit called itself an older release.
function shipTheVersion(v) {
  say(`putting ${v} into main, so the commit this release is built from says ${v}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `agentbox-release-${v}-`));
  const branch = `agentbox/release-${v}`;
  let failed = null;
  if (!quiet('git', ['worktree', 'add', '-q', '-B', branch, dir, 'refs/remotes/origin/main']).ok) {
    failed = 'Could not make a folder to commit the version in.';
  } else {
    for (const f of ['package.json', 'package-lock.json']) {
      const file = path.join(dir, f);
      fs.writeFileSync(file, withVersion(fs.readFileSync(file, 'utf8'), v));
    }
    fs.symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'));
    const committed = spawnSync('git', ['commit', '-q', '-am', `Agentbox ${v}`], { cwd: dir, encoding: 'utf8' });
    if (committed.status !== 0) failed = `Could not commit the version: ${(committed.stderr || committed.stdout).trim()}`;
    else if (spawnSync('npm', ['run', 'ship'], { cwd: dir, stdio: 'inherit' }).status !== 0) {
      failed = `${v} could not be shipped to main; the reason is above. Nothing was released.`;
    }
  }
  quiet('git', ['worktree', 'remove', '--force', dir]);
  quiet('git', ['branch', '-D', branch]);
  if (failed) stop(failed);
  if (!quiet('git', ['fetch', 'origin', '--quiet'], 60_000).ok
    || !quiet('git', ['merge', '--ff-only', '--quiet', 'refs/remotes/origin/main']).ok) {
    stop(`${v} is on main, but this folder could not follow it. Run: git fetch origin && git merge --ff-only refs/remotes/origin/main`);
  }
  return quiet('git', ['rev-parse', 'HEAD']).out;
}
if (version !== mainVersion) commit = shipTheVersion(version);

// Every step below reads the version from package.json. Main already says it by
// now, so this normally writes nothing. The counting key is added only around
// `npm publish` (step 7): while the file differs from main, the app's update
// check and the launcher refuse to update this folder, and the deploy can wait
// a long time before publishing.
fs.writeFileSync(pkgPath, withVersion(fs.readFileSync(pkgPath, 'utf8'), version));
packageWritten = true;
process.on('exit', restorePackageJson);
// SIGHUP is the Terminal window closing mid-build.
for (const [signal, code] of [['SIGINT', 130], ['SIGHUP', 129], ['SIGTERM', 143]]) {
  process.on(signal, () => { restorePackageJson(); process.exit(code); });
}

// ---------------------------------------------------------------------------
// 4. THE MAC APP. Nothing public changes until it is done.
say(`building, signing and notarising Agentbox ${version} (about 15 minutes; nothing public changes yet)`);
const appleEnv = { ...process.env, APPLE_KEYCHAIN_PROFILE: NOTARY_PROFILE, APPLE_KEYCHAIN: NOTARY_KEYCHAIN, APPLE_TEAM_ID: team, AGENTBOX_RELEASE_COMMIT: commit, AGENTBOX_DEPLOY: '1' };
// electron-builder prefers an Apple ID over a Keychain profile when both are set.
delete appleEnv.APPLE_ID;
delete appleEnv.APPLE_APP_SPECIFIC_PASSWORD;
if (spawnSync('node', ['scripts/release.mjs'], { cwd: repo, stdio: 'inherit', env: appleEnv }).status !== 0) {
  stop('The Mac build stopped, so nothing was put out. The reason is just above.', 'Fix that and run npm run deploy again.');
}

// ---------------------------------------------------------------------------
// 5. THE DOWNLOAD AND THE UPDATE FEED. publish-download.mjs checks the file
// the website hands out against this build before it says it is done.
say('putting the Mac app on agentbox.ac and in the update feed');
if (!live('node', ['scripts/publish-download.mjs', `release/Agentbox-${version}-universal.dmg`, '--publish'],
  { AGENTBOX_RELEASE_COMMIT: commit })) {
  stop(`The Mac app ${version} is built, and the website does not have it yet. The reason is just above.`,
    `To finish, run: node scripts/publish-download.mjs release/Agentbox-${version}-universal.dmg --publish`);
}

// ---------------------------------------------------------------------------
// 6. THE CLOUD MACHINE'S IMAGE, which every cloud run starts from. Built only
// when cloud/sandbox/ or this Mac's Claude Code or Codex version changed.
say('updating the cloud machine (a few minutes when it changed)');
const imageOk = live('node', ['scripts/cloud-setup.mjs'], { AGENTBOX_CLOUD_CONFIG: serverFile });

// The cloud server, from the same commit.
say('updating the cloud server');
const serverOk = live('node', ['scripts/cloud-gateway-setup.mjs'], { AGENTBOX_CLOUD_CONFIG: serverFile });

// ---------------------------------------------------------------------------
// 7. NPM. The checks before-publish.mjs makes were made at step 1, against
// the commit this run pinned; main has moved on since, which is not a reason
// to publish something else.
// Publishing from this Mac is the fallback, and it needs an npm login and then
// a second approval for the publish itself.
let npmPublished = publishThroughGitHub(version, commit);
if (npmPublished === false && signIn(npmSignIn, { required: false })) {
  bakeTheKey(pkgPath);
  packageWritten = true;
  say(`publishing ${PACKAGE}@${version} to npm (it may ask for a one-time code)`);
  npmPublished = publishToNpm(version);
  if (!npmPublished) console.log('  ✗ npm did not publish; the reason is just above');
}
restorePackageJson();

// ---------------------------------------------------------------------------
// 8. EACH PLACE, READ BACK.
say('reading back what is live');
const npmNow = npmVersionNow(npmPublished ? version : null);
const tagNow = quiet('gh', ['release', 'view', '--repo', RELEASE_REPO, '--json', 'tagName', '--jq', '.tagName']);
const feedNow = quiet('curl', ['-sL', '-m', '20', `https://github.com/${RELEASE_REPO}/releases/latest/download/latest-mac.yml`]);
const serverNow = quiet('aws', ['lambda', 'get-function-configuration', '--region', REGION, '--function-name', SERVER,
  '--query', 'LastModified', '--output', 'text', '--cli-connect-timeout', '10', '--cli-read-timeout', '20']);
const lines = whatIsLive({
  version,
  startedAt,
  npm: npmNow.ok ? npmNow.out : null,
  download: tagNow.ok ? tagNow.out : null,
  feed: feedNow.ok ? (feedNow.out.match(/^version:\s*(.+)$/m)?.[1]?.trim() ?? null) : null,
  server: serverOk && serverNow.ok ? serverNow.out : null,
});
console.log('');
for (const l of lines) console.log(`  ${l.ok ? '✓' : '✗'} ${l.part.padEnd(17)} ${l.ok ? version : `still ${l.saw}`}`);
console.log(`  ${imageOk ? '✓' : '✗'} ${'cloud machine'.padEnd(17)} ${imageOk ? 'up to date' : 'not rebuilt'}`);
if (lines.every((l) => l.ok) && imageOk) {
  console.log(`\nAgentbox ${version} is out everywhere. Restart Agentbox to run it yourself.`);
  callBack(`Agentbox ${version} is out everywhere.`);
  console.log('');
} else {
  stop('Not every place has the new version yet; the ✗ lines above say which.',
    lines.find((l) => l.part === 'npm' && !l.ok) ? `To put ${version} on npm, run: npm run deploy -- --npm` : '',
    imageOk ? '' : `For the cloud machine, run: AGENTBOX_CLOUD_CONFIG=${serverFile} node scripts/cloud-setup.mjs`,
    lines.find((l) => l.part === 'cloud server' && !l.ok) ? `For the cloud server, run: AGENTBOX_CLOUD_CONFIG=${serverFile} node scripts/cloud-gateway-setup.mjs` : '');
}
