import type { AiApp, Asset, Assistants, Clip, Computer, Config, Footage, Kind, LightCopy, NoiseReport, Project, ProjectInfo, WhisperStatus } from './types';

const qs = new URLSearchParams(location.search);
export const token = qs.get('token') || '';
export const isRender = qs.get('render') === '1';
export const renderProjectId = qs.get('project') || '';

export const desktop: { desktop: boolean; pathForFile(f: File): string } | undefined = (window as any).montazNative;

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function req<T = any>(method: string, path: string, body?: any, raw = false): Promise<T> {
  const headers: Record<string, string> = { 'x-montaz-token': token };
  let payload: BodyInit | undefined;
  if (raw) payload = body;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(path, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data);
  return data as T;
}

const P = (id: string) => `/api/projects/${encodeURIComponent(id)}`;

/** A repair that was not done: there was no need, or it did not help. */
export interface Dropped { part: string; needless?: boolean; why: string }

export const api = {
  state: () => req<{ config: Config; projects: ProjectInfo[]; native: string[] }>('GET', '/api/state'),
  setConfig: (patch: Record<string, any>) => req<{ config: Config }>('POST', '/api/config', patch),
  createProject: (name: string, format: string) => req<{ project: Project }>('POST', '/api/projects', { name, format }),
  loadProject: (id: string) => req<{ project: Project }>('GET', P(id)),
  saveProject: (project: Project, baseRev: number, label = '') => req<{ rev: number }>('PUT', P(project.id), { project, baseRev, label }),
  deleteProject: (id: string) => req('DELETE', P(id)),
  duplicateProject: (id: string, name: string) => req<{ project: Project }>('POST', P(id) + '/duplicate', { name }),
  importPaths: (id: string, paths: string[]) => req<{ assets: Asset[]; skipped?: { file: string; why: string }[]; project: Project }>('POST', P(id) + '/import', { paths }),
  light: (id: string) => req<{ copies: Record<string, LightCopy> }>('GET', P(id) + '/light'),
  askLight: (id: string, asset: string, what: { drop?: boolean; again?: boolean } = {}) => req<{ copies: Record<string, LightCopy> }>('POST', P(id) + '/light', { asset, ...what }),
  upload: (id: string, file: File) => req<{ assets: Asset[]; project: Project }>('PUT', `${P(id)}/upload?name=${encodeURIComponent(file.name)}`, file, true),
  versions: (id: string) => req<{ versions: { id: string; time: string; source: string; label: string }[] }>('GET', P(id) + '/versions'),
  restore: (id: string, versionId: string) => req<{ project: Project }>('POST', P(id) + '/restore', { versionId }),
  transcribe: (id: string, assetId: string, languageCode?: string) => req<{ project: Project }>('POST', P(id) + '/transcribe', { assetId, languageCode }),
  whisper: () => req<WhisperStatus>('GET', '/api/whisper'),
  installWhisper: () => req<WhisperStatus>('POST', '/api/whisper/install'),
  tts: (id: string, body: Record<string, any>) => req<{ asset: Asset; clip: Clip; project: Project }>('POST', P(id) + '/tts', body),
  sound: (id: string, body: Record<string, any>) => req<{ asset: Asset; project: Project }>('POST', P(id) + '/sound', body),
  noise: (id: string, clipIds: string[]) => req<{ reports: NoiseReport[] }>('POST', P(id) + '/noise', { clipIds }),
  clean: (id: string, clipIds: string[], preset: string) => req<{ project: Project; changed: number; files: number }>('POST', P(id) + '/clean', { clipIds, preset }),
  match: (id: string, clipIds: string[], reference: string | null) => req<{ project: Project; changed: number; failed: { id: string; error: string }[] }>('POST', P(id) + '/match', { clipIds, reference }),
  smooth: (id: string, clipIds: string[], mode: 'smooth' | 'original') => req<{ project: Project; done: { id: string; lost: string[] }[]; skipped: { id: string; why: string }[] }>('POST', P(id) + '/smooth', { clipIds, mode }),
  repair: (id: string, clipIds: string[], changes: Record<string, string>) => req<{ project: Project; done: { id: string; lost: string[]; dropped: Dropped[] }[]; skipped: { id: string; why: string; dropped?: Dropped[] }[] }>('POST', P(id) + '/repair', { clipIds, changes }),
  making: () => req<{ progress: number | null }>('GET', '/api/making'),
  moments: (id: string, clipIds: string[], kind: 'bangs' | 'beats', again = false) => req<{ project: Project; assets: string[]; skipped: { id: string; why: string }[] }>('POST', P(id) + '/moments', { clipIds, kind, again }),
  stopMaking: () => req('POST', '/api/making/stop'),
  voices: () => req<{ voices: { id: string; name: string; category: string; language: string; description: string; previewUrl: string }[] }>('GET', '/api/voices'),
  kinds: () => req<{ kinds: Kind[] }>('GET', '/api/kinds'),
  newKind: (name: string, notes: string) => req<{ id: string }>('POST', '/api/kinds', { name, notes }),
  saveKindNotes: (id: string, notes: string) => req('PUT', `/api/kinds/${encodeURIComponent(id)}`, { notes }),
  removeKind: (id: string) => req('DELETE', `/api/kinds/${encodeURIComponent(id)}`),
  lookAtFootage: (path: string) => req<Footage>('POST', '/api/footage', { path }),
  leaveFootage: () => req('DELETE', '/api/footage'),
  assistants: () => req<Assistants>('GET', '/api/assistants'),
  openAssistant: (app: AiApp, more: { request?: Record<string, any>; lang: string }) => req<{ kept: string[] }>('POST', '/api/assistants/open', { app, ...more }),
  computer: (again = false) => req<Computer>('GET', '/api/computer' + (again ? '?again=1' : '')),
  estimate: (id: string, settings: Record<string, any>) => req<{ seconds: number; bytes: number; sure: boolean; length: number; footage: number; room: { ok: boolean; tight: boolean; need: number; free: number; disk: string } }>('POST', P(id) + '/estimate', settings),
  exportVideo: (id: string, body: Record<string, any>) => req<{ jobId: string; output: string }>('POST', P(id) + '/export', body),
  job: (jobId: string) => req<any>('GET', `/api/jobs/${jobId}`),
  cancelJob: (jobId: string) => req('POST', `/api/jobs/${jobId}/cancel`),
  native: <T = any>(name: string, args: Record<string, any> = {}) => req<{ result: T }>('POST', `/api/native/${name}`, args).then((r) => r.result),
  open: (path: string) => req<{ project: Project }>('POST', '/api/open', { path }),
  saveBundle: (id: string, output: string, includeMedia = true) => req<{ file: string; bytes: number; mediaFiles: number }>('POST', P(id) + '/bundle', { output, includeMedia }),
  subtitles: (id: string, format: string, output?: string) => req<{ text?: string; output?: string }>('POST', P(id) + '/subtitles', { format, output }),
  importSubtitles: (id: string, body: { path?: string; text?: string; replace?: boolean }) => req<{ count: number; project: Project }>('POST', P(id) + '/subtitles/import', body),
};

export const mediaUrl = (projectId: string, assetId: string) => `/media/${encodeURIComponent(projectId)}/${assetId}?token=${token}`;
export const thumbUrl = (projectId: string, assetId: string, at = 0) => `/thumb/${encodeURIComponent(projectId)}/${assetId}?token=${token}${at ? `&at=${at}` : ''}`;
export const waveUrl = (projectId: string, assetId: string) => `/wave/${encodeURIComponent(projectId)}/${assetId}?token=${token}`;

export function listen(onEvent: (name: string, data: any) => void) {
  const es = new EventSource(`/api/events?token=${token}`);
  es.addEventListener('project', (e) => onEvent('project', JSON.parse((e as MessageEvent).data)));
  es.addEventListener('opened', (e) => onEvent('opened', JSON.parse((e as MessageEvent).data)));
  return () => es.close();
}
