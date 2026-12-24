import { useSyncExternalStore } from 'react';
import { api, ApiError, listen } from './api';
import { lightsOf } from './light';
import type { Config, Project, ProjectInfo, UpdateStatus } from './types';
import { projectDuration } from '../shared/model.js';

export interface State {
  view: 'home' | 'editor';
  config: Config | null;
  projects: ProjectInfo[];
  native: string[];
  project: Project | null;
  time: number;
  playing: boolean;
  selection: string[];
  pxPerSec: number;
  panel: string;
  lang: 'en' | 'el';
  toast: { text: string; kind: 'info' | 'error'; id: number } | null;
  canUndo: boolean;
  canRedo: boolean;
  saveState: 'saved' | 'saving' | 'dirty';
  dialog: '' | 'export' | 'settings' | 'computer' | 'new' | 'connect' | 'film' | 'keys';
  update: UpdateStatus | null;
}

let state: State = {
  view: 'home',
  config: null,
  projects: [],
  native: [],
  project: null,
  time: 0,
  playing: false,
  selection: [],
  pxPerSec: 60,
  panel: 'media',
  lang: navigator.language.startsWith('el') ? 'el' : 'en',
  toast: null,
  canUndo: false,
  canRedo: false,
  saveState: 'saved',
  dialog: '',
  update: null,
};

const listeners = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

let toastId = 0;
export function toast(text: string, kind: 'info' | 'error' = 'info') {
  const id = ++toastId;
  setState({ toast: { text, kind, id } });
  setTimeout(() => state.toast?.id === id && setState({ toast: null }), kind === 'error' ? 7000 : 3200);
}
export const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');

// ---------- loading ----------

export async function refresh() {
  const s = await api.state();
  const lang = s.config.language === 'el' || s.config.language === 'en' ? s.config.language : state.lang;
  setState({ config: s.config, projects: s.projects, native: s.native, lang });
}

let savedRev = 0;
let past: string[] = [];
let future: string[] = [];
let lastKey = '';
let lastPush = 0;
let saveTimer = 0;
let saving = false;
let pendingExternal = false;
let lastLabeled = 0;

function adopt(project: Project, { keepView = false } = {}) {
  savedRev = project.rev;
  const d = projectDuration(project);
  const ids = new Set(project.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  setState({
    project,
    view: 'editor',
    time: keepView ? Math.min(state.time, d) : 0,
    selection: keepView ? state.selection.filter((id) => ids.has(id)) : [],
    saveState: 'saved',
  });
}

export async function openProject(id: string) {
  pause();
  const { project } = await api.loadProject(id);
  past = [];
  future = [];
  lastLabeled = 0;
  setState({ canUndo: false, canRedo: false, playing: false });
  adopt(project);
  lightsOf(project.id);
  const d = projectDuration(project);
  setState({ pxPerSec: d > 0 ? Math.max(8, Math.min(160, 900 / d)) : 60 });
}

export function closeProject() {
  pause();
  flushSave();
  setState({ view: 'home', project: null, selection: [] });
  refresh().catch(fail);
}

/** Replace the project with what the server has (after an import, a voiceover, or an edit made by an AI app). */
export function replaceProject(project: Project, note = '') {
  if (!state.project || state.project.id !== project.id) return;
  past.push(JSON.stringify(state.project));
  future = [];
  setState({ canUndo: true, canRedo: false });
  adopt(project, { keepView: true });
  if (note) toast(note);
}

// ---------- editing ----------

export function pushHistory() {
  if (!state.project) return;
  past.push(JSON.stringify(state.project));
  if (past.length > 200) past.shift();
  future = [];
  setState({ canUndo: true, canRedo: false });
}

/** Apply a change to the project. `key` groups rapid changes of the same control into one undo step. */
export function edit(fn: (p: Project) => void, opts: { history?: boolean; key?: string } = {}) {
  if (!state.project) return;
  const now = Date.now();
  if (opts.history !== false) {
    const grouped = opts.key && opts.key === lastKey && now - lastPush < 900;
    if (!grouped) pushHistory();
    lastKey = opts.key || '';
    lastPush = now;
  }
  const next: Project = structuredClone(state.project);
  try {
    fn(next);
  } catch (e) {
    fail(e);
    return;
  }
  setState({ project: next, saveState: 'dirty' });
  scheduleSave();
}

export function undo() {
  if (!past.length || !state.project) return;
  future.push(JSON.stringify(state.project));
  const p: Project = JSON.parse(past.pop()!);
  p.rev = state.project.rev;
  setState({ project: p, canUndo: past.length > 0, canRedo: true, saveState: 'dirty', selection: [] });
  scheduleSave();
}

export function redo() {
  if (!future.length || !state.project) return;
  past.push(JSON.stringify(state.project));
  const p: Project = JSON.parse(future.pop()!);
  p.rev = state.project.rev;
  setState({ project: p, canUndo: true, canRedo: future.length > 0, saveState: 'dirty', selection: [] });
  scheduleSave();
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(save, 450);
}

export function flushSave() {
  clearTimeout(saveTimer);
  if (state.saveState === 'dirty') return save();
}

/** Ctrl+S: everything is saved already; this also keeps the current state as a named version in History. */
export async function saveVersion(label = 'saved by you') {
  clearTimeout(saveTimer);
  await save(label);
}

async function save(forceLabel = '') {
  const p = state.project;
  if (!p) return;
  if (saving) return scheduleSave();
  saving = true;
  setState({ saveState: 'saving' });
  const label = forceLabel || (Date.now() - lastLabeled > 4 * 60 * 1000 ? 'edits in the app' : '');
  try {
    const { rev } = await api.saveProject(p, savedRev, label);
    savedRev = rev;
    if (label) lastLabeled = Date.now();
    if (state.project === p) setState({ saveState: 'saved' });
    else scheduleSave();
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.data.project) {
      // Someone else (an AI app) changed the project in the meantime: their version wins.
      adopt(e.data.project, { keepView: true });
      toast(state.lang === 'el' ? 'Το project ενημερώθηκε από αλλού' : 'The project was updated from outside');
    } else fail(e);
  } finally {
    saving = false;
    if (pendingExternal) {
      pendingExternal = false;
      checkExternal();
    }
  }
}

async function checkExternal(rev?: number) {
  const cur = state.project;
  if (!cur) return;
  if (saving) {
    pendingExternal = true;
    return;
  }
  if (rev != null && rev === savedRev) return;
  try {
    const { project } = await api.loadProject(cur.id);
    if (project.rev === savedRev || state.project?.id !== project.id) return;
    past.push(JSON.stringify(cur));
    future = [];
    setState({ canUndo: true, canRedo: false });
    adopt(project, { keepView: true });
    toast(state.lang === 'el' ? 'Ενημερώθηκε από το AI' : 'Updated by the AI');
  } catch {
    /* the project may have been moved */
  }
}

export function startEvents() {
  return listen((name, data) => {
    if (name === 'opened') {
      flushSave();
      openProject(data.id).then(() => toast(state.lang === 'el' ? 'Το αρχείο άνοιξε ως νέο project' : 'The file opened as a new project')).catch(fail);
      return;
    }
    if (name !== 'project') return;
    if (state.project && data.id === state.project.id) checkExternal(data.rev);
    else if (state.view === 'home') refresh().catch(() => {});
  });
}

// ---------- playback ----------

let raf = 0;
let wall = 0;
let base = 0;

export function play() {
  const p = state.project;
  if (!p) return;
  const d = projectDuration(p);
  if (d <= 0) return;
  base = state.time >= d - 0.03 ? 0 : state.time;
  wall = performance.now() + 85; // the players need this long to get going
  setState({ playing: true, time: base });
  const tick = () => {
    const dur = state.project ? projectDuration(state.project) : 0;
    const t = base + Math.max(0, performance.now() - wall) / 1000;
    if (t >= dur) {
      setState({ time: dur, playing: false });
      return;
    }
    setState({ time: t });
    raf = requestAnimationFrame(tick);
  };
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(tick);
}

export function pause() {
  cancelAnimationFrame(raf);
  if (state.playing) setState({ playing: false });
}

export const togglePlay = () => (state.playing ? pause() : play());

export function seek(t: number) {
  const d = state.project ? projectDuration(state.project) : 0;
  const time = Math.max(0, Math.min(t, Math.max(d, 0)));
  base = time;
  wall = performance.now();
  setState({ time });
}
