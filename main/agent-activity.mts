// Ephemeral, local status from matched tool start/end events. A persisted trace
// is history and cannot prove a command is still running. Nothing here executes
// commands, records reasoning, or changes worker permissions.
import { commandWork, isBookkeeping, PLAIN_PATTERN, shortPath } from '../shared/work-lines.mts';
import type { BackgroundTask } from './claude-input.mts';

export interface ActiveTool { id: string; label: string; detail: string; startedAt: number; background?: boolean }
export interface ActivitySession { activeTools?: Map<string, ActiveTool> }

interface ContentPart { type?: string; name?: string; id?: string; input?: Record<string, unknown>; tool_use_id?: string }
interface ClaudeLine {
  parent_tool_use_id?: string | null;
  type?: string;
  subtype?: string;
  tasks?: (BackgroundTask | null)[];
  message?: { content?: ContentPart[] | string };
}
interface CodexItem {
  id?: string;
  status?: string;
  type?: string;
  command?: string;
  changes?: ({ path?: string } | null)[];
  tool?: string;
  server?: string;
  query?: string;
}

const clean: (value: unknown) => string = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
function add(session: ActivitySession, id: string | undefined, label: string, detail: unknown) {
  if (!id || !label) return false;
  const pending = session.activeTools ??= new Map();
  if (pending.has(id)) return false;
  pending.set(id, { id, label: label.length > 240 ? `${label.slice(0, 237)}…` : label, detail: String(detail ?? ''), startedAt: Date.now() });
  return true;
}
function finish(session: ActivitySession, id: string | undefined) { return session.activeTools?.delete(id!) ?? false; }
// A turn ending clears what it was doing, but not a background job: that is
// still running, and the session is kept open waiting for it
// (main/claude-input.mts), so the row keeps saying what it waits on.
function clear(session: ActivitySession) {
  let changed = false;
  for (const [id, entry] of session.activeTools ?? []) {
    if (entry.background) continue;
    session.activeTools!.delete(id);
    changed = true;
  }
  return changed;
}
function backgroundJobs(session: ActivitySession, tasks: (BackgroundTask | null)[]) {
  const pending = session.activeTools ??= new Map();
  const live = new Set(tasks.map(t => `bg:${t?.task_id}`));
  let changed = false;
  for (const [id, entry] of pending) if (entry.background && !live.has(id)) { pending.delete(id); changed = true; }
  for (const task of tasks) {
    const description = clean(task?.description);
    const plain = commandWork(description);
    const label = plain ? `${plain.doing} ${plain.subject}`.trim() : `Waiting on: ${description || 'a background job'}`;
    if (add(session, `bg:${task?.task_id}`, label, description)) { pending.get(`bg:${task?.task_id}`)!.background = true; changed = true; }
  }
  return changed;
}
// A command the app cannot put into words is never shown as the command; it is in `detail`.
export function commandLabel(command: string): string {
  const plain = commandWork(command);
  return plain ? `${plain.doing} ${plain.subject}`.trim() : 'Running a command';
}
export function currentActivity(session: ActivitySession) { return [...(session.activeTools?.values() ?? [])]; }
function toolLabel(name: string, input: Record<string, unknown>): [string, unknown] {
  const command = clean(input.command);
  const file = clean(input.file_path ?? input.path);
  if (name === 'Bash') {
    // WHAT IT IS DOING, IN WORDS, when the whole command is recognised. The
    // line under a running row is the same event as the line in the thread
    // above it, read in the present tense (`doing`, shared/work-lines.mts).
    return [commandLabel(command), input.command ?? ''];
  }
  if (['Read','Write','Edit','MultiEdit'].includes(name)) return [`${name === 'Read' ? 'Reading' : name === 'Write' ? 'Writing' : 'Editing'} ${shortPath(file) || 'file'}`, file];
  if (['Grep','Glob'].includes(name)) {
    const pattern = clean(input.pattern);
    return [pattern && PLAIN_PATTERN.test(pattern) ? `Searching for ${pattern}` : 'Searching the files', input.pattern ?? ''];
  }
  if (name === 'WebSearch') return [`Searching ${clean(input.query) || 'the web'}`, input.query ?? ''];
  if (name === 'WebFetch') return ['Reading web page', input.url ?? ''];
  const friendly = clean(name).split('__').pop()!.replace(/_/g, ' ');
  return [`Using ${friendly || 'tool'}`, clean(input.description ?? input.title)];
}
export function claudeActivity(session: ActivitySession, line: string) {
  try {
    const obj = JSON.parse(line) as ClaudeLine;
    if (obj.parent_tool_use_id) return false;
    if (obj.type === 'result') return clear(session);
    if (obj.type === 'system' && obj.subtype === 'background_tasks_changed' && Array.isArray(obj.tasks)) return backgroundJobs(session, obj.tasks);
    let changed = false;
    for (const part of Array.isArray(obj.message?.content) ? obj.message.content : []) {
      if (obj.type === 'assistant' && part.type === 'tool_use') {
        // The store's own records never become the word on the row: taking the
        // item is not what the session is doing (w-0bd0d8b2ef).
        if (isBookkeeping(part.name)) continue;
        const [label, detail] = toolLabel(part.name!, part.input ?? {});
        changed = add(session, part.id, label, detail) || changed;
      }
      if (obj.type === 'user' && part.type === 'tool_result') changed = finish(session, part.tool_use_id) || changed;
    }
    return changed;
  } catch { return false; }
}
/** An ACP run, off the joined tool events its worker sends (main/acp-worker.mts). */
export function acpActivity(session: ActivitySession, method: string, params: { id?: string; kind?: string; detail?: string; status?: string } | null | undefined) {
  if (method === 'agentbox/turn') return clear(session);
  if (method !== 'agentbox/tool' || !params?.id) return false;
  if (params.status !== 'started') return finish(session, params.id);
  const detail = clean(params.detail);
  if (params.kind === 'execute') {
    return add(session, params.id, commandLabel(detail), params.detail);
  }
  const file = detail ? shortPath(detail) : '';
  const label = params.kind === 'edit' ? `Editing ${file || 'files'}`
    : params.kind === 'read' ? `Reading ${file || 'a file'}`
    : params.kind === 'delete' ? `Deleting ${file || 'a file'}`
    : params.kind === 'move' ? `Moving ${file || 'a file'}`
    : params.kind === 'search' ? 'Searching'
    : params.kind === 'fetch' ? 'Fetching a page'
    : params.kind === 'think' ? '' : `Using ${detail || 'a tool'}`;
  return add(session, params.id, label, params.detail);
}
export function codexActivity(session: ActivitySession, method: string, params: { item?: CodexItem } | null | undefined) {
  if (method === 'turn/completed' || method === 'turn/failed') return clear(session);
  const item = params?.item;
  if (!item?.id) return false;
  if (method === 'item/completed') return finish(session, item.id);
  if (method !== 'item/started') return false;
  if (item.status && !['inProgress', 'in_progress', 'running'].includes(item.status)) return false;
  switch (item.type) {
    case 'commandExecution': {
      return add(session, item.id, commandLabel(clean(item.command)), item.command);
    }
    case 'fileChange': return add(session, item.id, 'Editing files', (Array.isArray(item.changes) ? item.changes : []).map(c => c?.path ?? '').join('\n'));
    case 'mcpToolCall': return isBookkeeping(clean(item.tool)) ? false
      : add(session, item.id, `Using ${clean(item.tool).replace(/_/g, ' ') || 'tool'}`, `${item.server ?? ''} · ${item.tool ?? ''}`);
    case 'webSearch': return add(session, item.id, 'Searching the web', item.query ?? '');
    default: return false;
  }
}
