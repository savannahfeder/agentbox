// WHAT AGENTS SAVED TO MEMORY BELONGS TO THE ACCOUNT, NOT THE COMPUTER.
//
// Claude Code keeps what an agent learned about a project (what to save, what
// the person corrected) as files in `<config>/projects/<folder>/memory/`, one
// folder per login per computer. Signed in, every computer of the person's
// keeps those files in the cloud under the project's name there (its git
// remote, else its slug), so a new computer, a second login, a cleared disk
// and the phone's cloud runs all start from the same memories.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { commonGitDirOf } from './cloud/marker.mts';

/** Under the database's own check (20261128000000_agent_memories_follow_the_account.sql). */
export const MEMORY_FILE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,159}\.md$/;
export const MAX_MEMORY_CHARS = 100_000;
const INDEX = 'MEMORY.md';

/** One memory file in the cloud. `body` null: deleted. */
export interface MemoryRow { project: string; name: string; body: string | null; at: number }
export interface MemoryCalls {
  memories(): Promise<MemoryRow[]>;
  putMemories(rows: { project: string; name: string; body: string | null }[]): Promise<unknown>;
}
/** A memory folder on this computer and the project it is for. */
export interface MemoryPlace { project: string; folder: string }
export interface MemoryProduct { slug: string; dir?: string | null; repoPath?: string | null }

export const claudeProjectFolderName = (dir: string) => dir.replace(/[^a-zA-Z0-9]/g, '-');
export const claudeMemoryFolder = (configDir: string, root: string) => path.join(configDir, 'projects', claudeProjectFolderName(root), 'memory');

/** A remote's address without its scheme, login or `.git`; null for one on this computer. */
export function remoteName(url: string | null | undefined): string | null {
  let u = String(url ?? '').trim();
  if (!u || /^(file:|\/|\.|~)/.test(u)) return null;
  const scp = /^(?:[^@/]+@)?([^:/]+):(?!\/)(.+)$/.exec(u);
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = `${scp[1]}/${scp[2]}`;
  else {
    try {
      const parsed = new URL(u);
      u = `${parsed.hostname}${parsed.pathname}`;
    } catch { return null; }
  }
  const name = u.replace(/\/+$/, '').replace(/\.git$/i, '').toLowerCase();
  return /^[a-z0-9.-]+\/.+/.test(name) ? name : null;
}

function originOf(gitDir: string): string | null {
  let text: string;
  try { text = fs.readFileSync(path.join(gitDir, 'config'), 'utf8'); } catch { return null; }
  const section = /^\s*\[remote\s+"origin"\]\s*$([\s\S]*?)(?=^\s*\[|(?![\s\S]))/m.exec(text);
  const url = section && /^\s*url\s*=\s*(.+?)\s*$/m.exec(section[1]);
  return url ? url[1] : null;
}

/** Where a project's agents run and what it is called in the cloud. */
export function memoryHomeOf(p: MemoryProduct): { root: string; project: string } | null {
  const real = (d: string) => { try { return fs.realpathSync(d); } catch { return null; } };
  if (p.repoPath) {
    const common = commonGitDirOf(p.repoPath);
    const root = common ? real(path.dirname(common)) : null;
    if (!root) return null;
    const remote = remoteName(originOf(common!));
    return { root, project: remote ? `git:${remote}` : `project:${p.slug}` };
  }
  const root = p.dir ? real(p.dir) : null;
  return root ? { root, project: `project:${p.slug}` } : null;
}

/** Every memory folder of these projects under each Claude login, one project per folder. */
export function memoryPlaces(products: MemoryProduct[], configDirs: string[]): MemoryPlace[] {
  const out: MemoryPlace[] = [];
  const seen = new Set<string>();
  for (const p of products) {
    const home = memoryHomeOf(p);
    if (!home) continue;
    for (const c of configDirs) {
      const folder = claudeMemoryFolder(c, home.root);
      if (seen.has(folder)) continue;
      seen.add(folder);
      out.push({ project: home.project, folder });
    }
  }
  return out;
}

const hashOf = (text: string) => crypto.createHash('sha256').update(text).digest('hex');

/** The index both copies wrote to: every line of the newer, then the other's lines it lacks. */
export function mergeIndex(newer: string, older: string): string {
  const lines = newer.replace(/\n+$/, '').split('\n');
  const have = new Set(lines.map((l) => l.trim()).filter(Boolean));
  for (const l of older.split('\n')) if (l.trim() && !have.has(l.trim())) { lines.push(l); have.add(l.trim()); }
  return `${lines.join('\n')}\n`;
}

interface LocalFile { body: string; at: number }
function readFolder(folder: string): Map<string, LocalFile> {
  const out = new Map<string, LocalFile>();
  let names: string[];
  try { names = fs.readdirSync(folder); } catch { return out; }
  for (const name of names) {
    if (!MEMORY_FILE.test(name)) continue;
    const file = path.join(folder, name);
    try {
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.size > MAX_MEMORY_CHARS * 4) continue;
      const body = fs.readFileSync(file, 'utf8');
      if (body.length <= MAX_MEMORY_CHARS) out.set(name, { body, at: st.mtimeMs });
    } catch { /* gone since the listing */ }
  }
  return out;
}

function writeFile(file: string, body: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.agentbox-${process.pid}`;
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
}

/** What each folder held when it last agreed with the cloud: name to the hash of its words. */
type SyncedState = { folders: Record<string, Record<string, string>> };
function readState(file: string): SyncedState {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (s && typeof s.folders === 'object') return s;
  } catch { /* none yet */ }
  return { folders: {} };
}

export interface MemorySyncReport { pulled: number; pushed: number; removed: number }

/**
 * One pass: each folder against the cloud, file by file. A side that changed
 * since they last agreed wins; both changed, the index keeps both sides' lines
 * and any other file the newer copy. A file is deleted here only when the
 * cloud says it was deleted and this copy is the one that last agreed.
 */
export async function syncMemories({ calls, places, stateFile }: { calls: MemoryCalls; places: MemoryPlace[]; stateFile: string }): Promise<MemorySyncReport> {
  const report = { pulled: 0, pushed: 0, removed: 0 };
  const remote = new Map<string, Map<string, { body: string | null; at: number }>>();
  for (const r of await calls.memories()) {
    if (!remote.has(r.project)) remote.set(r.project, new Map());
    remote.get(r.project)!.set(r.name, { body: r.body, at: r.at });
  }
  const state = readState(stateFile);
  const before = JSON.stringify(state);
  const puts = new Map<string, { project: string; name: string; body: string | null }>();
  const now = Date.now();
  for (const { project, folder } of places) {
    const theirs = remote.get(project) ?? new Map();
    remote.set(project, theirs);
    const ours = readFolder(folder);
    const agreed = state.folders[folder] ?? {};
    // A folder this computer never had, with nothing in the cloud, is left unmade.
    if (!ours.size && !theirs.size && !Object.keys(agreed).length) continue;
    // An emptied folder is a cleared disk or a new login, not a person deleting every memory.
    const lost = !ours.size;
    const next: Record<string, string> = {};
    const push = (name: string, body: string | null) => {
      puts.set(`${project}\n${name}`, { project, name, body });
      theirs.set(name, { body, at: now });
      report.pushed += 1;
    };
    const pull = (name: string, body: string) => { writeFile(path.join(folder, name), body); report.pulled += 1; };
    for (const name of new Set([...ours.keys(), ...theirs.keys(), ...Object.keys(agreed)])) {
      if (!MEMORY_FILE.test(name)) continue;
      const mine = ours.get(name);
      const cloud = theirs.get(name);
      const cloudBody = cloud?.body ?? null;
      const was = agreed[name];
      if (mine && cloudBody !== null && hashOf(mine.body) === hashOf(cloudBody)) { next[name] = hashOf(mine.body); continue; }
      if (!mine && cloudBody === null) continue;
      if (mine && cloudBody === null) {
        if (cloud && was === hashOf(mine.body)) {
          try { fs.rmSync(path.join(folder, name), { force: true }); report.removed += 1; } catch { next[name] = was; }
        } else { push(name, mine.body); next[name] = hashOf(mine.body); }
        continue;
      }
      if (!mine) {
        if (!lost && was && was === hashOf(cloudBody!)) push(name, null);
        else { pull(name, cloudBody!); next[name] = hashOf(cloudBody!); }
        continue;
      }
      const mineChanged = was !== hashOf(mine.body);
      const cloudChanged = was !== hashOf(cloudBody!);
      if (!mineChanged) { pull(name, cloudBody!); next[name] = hashOf(cloudBody!); continue; }
      if (!cloudChanged) { push(name, mine.body); next[name] = hashOf(mine.body); continue; }
      const mineNewer = mine.at > (cloud?.at ?? 0);
      const body = name === INDEX
        ? (mineNewer ? mergeIndex(mine.body, cloudBody!) : mergeIndex(cloudBody!, mine.body))
        : (mineNewer ? mine.body : cloudBody!);
      if (body !== mine.body) pull(name, body);
      if (body !== cloudBody) push(name, body);
      next[name] = hashOf(body);
    }
    state.folders[folder] = next;
  }
  const rows = [...puts.values()];
  for (let i = 0; i < rows.length; i += 100) await calls.putMemories(rows.slice(i, i + 100));
  // Only once the cloud has them: a pass cut off before this sends them again.
  const text = JSON.stringify(state);
  if (text !== before) writeFile(stateFile, text);
  return report;
}

/**
 * The memories a cloud run saved, into the folder Claude Code on this computer
 * reads. The cloud keeps them under the task folder's name, which here is only
 * where its conversation lands, so without this they were never read again.
 */
export function takeCloudMemoriesHome({ brought, into, since }: { brought: string; into: string; since: number }): number {
  if (path.resolve(brought) === path.resolve(into)) return 0;
  const cloud = readFolder(brought);
  if (!cloud.size) return 0;
  const here = readFolder(into);
  let took = 0;
  // The run was sent this folder as it was at `since`, so a copy that differs
  // was changed in the cloud unless this one changed too. Only this computer's
  // times are compared with `since`: the cloud's come home cut to the second.
  for (const [name, c] of cloud) {
    const h = here.get(name);
    if (h?.body === c.body) continue;
    const body = !h || h.at < since ? c.body : name === INDEX ? mergeIndex(c.at >= h.at ? c.body : h.body, c.at >= h.at ? h.body : c.body) : (c.at >= h.at ? c.body : h.body);
    if (body === h?.body) continue;
    writeFile(path.join(into, name), body);
    took += 1;
  }
  fs.rmSync(brought, { recursive: true, force: true });
  return took;
}
