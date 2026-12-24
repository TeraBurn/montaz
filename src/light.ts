// Light copies in the window (core/light.mjs makes them): asked for when a recording cannot be played here, or plays
// with gaps because it is too heavy for this computer. While one is being made the preview says so; the rest of the
// project can be worked on meanwhile, and exports never wait for it.
import { useEffect, useSyncExternalStore, type RefObject } from 'react';
import { api, mediaUrl } from './api';
import type { Asset, Clip, LightCopy } from './types';

let project = ''; // whose copies these are
let copies: Record<string, LightCopy> = {};
let timer = 0;
const subs = new Set<() => void>();
const asked = new Set<string>(); // once per file is enough: a failed or stopped copy is not asked for again by itself

function take(id: string, next: Record<string, LightCopy>) {
  if (id !== project || JSON.stringify(next) === JSON.stringify(copies)) return;
  copies = next;
  subs.forEach((f) => f());
}

const busy = () => Object.values(copies).some((c) => c.state === 'waiting' || c.state === 'making');

function follow(id: string) {
  clearTimeout(timer);
  if (id !== project || !busy()) return;
  timer = window.setTimeout(() => api.light(id).then((r) => take(id, r.copies)).catch(() => {}).finally(() => follow(id)), 600);
}

/** Called when a project is opened: which of its files have a light copy already. */
export function lightsOf(id: string) {
  if (id !== project) {
    project = id;
    copies = {};
    asked.clear();
  }
  api.light(id).then((r) => (take(id, r.copies), follow(id))).catch(() => {});
}

/** The window needs a light copy of this file. */
export function needLight(asset: Asset) {
  if (!project || asset.missing || asked.has(asset.id) || copies[asset.id]?.state === 'ready') return;
  asked.add(asset.id);
  const id = project;
  api.askLight(id, asset.id).then((r) => (take(id, r.copies), follow(id))).catch(() => {});
}

/** The person stops one that is being made, asks again for one that failed, or plays the recording itself again. */
export function changeLight(assetId: string, what: { drop?: boolean; again?: boolean }) {
  asked.add(assetId);
  const id = project;
  api.askLight(id, assetId, what).then((r) => (take(id, r.copies), follow(id))).catch(() => {});
}

const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const useLights = () => useSyncExternalStore(subscribe, () => copies);

/** Where the window plays a file from: its light copy when there is one. */
export function usePlayUrl(projectId: string, asset: Asset) {
  const copy = useSyncExternalStore(subscribe, () => copies[asset.id]?.state);
  return mediaUrl(projectId, asset.id) + (copy === 'ready' ? '&light=1' : '');
}

/**
 * Watches a player in the preview and asks for a light copy when it cannot show the picture or the sound of its file,
 * or shows far fewer pictures than it has to. `on`: it is playing now.
 */
export function useLightWhenNeeded(ref: RefObject<HTMLMediaElement | null>, asset: Asset, clip: Clip, on: boolean) {
  const url = useLights()[asset.id]?.state === 'ready';
  useEffect(() => {
    const el = ref.current as any;
    if (!el || url) return;
    const cannot = () => el.error && el.error.code !== 1 && needLight(asset); // 1: the page itself stopped loading it
    // A format it only half knows plays without complaint: only the sound, or only the picture.
    const half = () => {
      if (asset.type === 'video' && !el.videoWidth) needLight(asset);
    };
    const mute = () => {
      if (asset.type === 'video' && asset.hasAudio && el.webkitDecodedFrameCount > 40 && el.webkitAudioDecodedByteCount === 0) needLight(asset);
    };
    cannot();
    if (el.readyState >= 1) half();
    el.addEventListener('error', cannot);
    el.addEventListener('loadedmetadata', half);
    el.addEventListener('timeupdate', mute);
    return () => {
      el.removeEventListener('error', cannot);
      el.removeEventListener('loadedmetadata', half);
      el.removeEventListener('timeupdate', mute);
    };
  }, [asset.id, url]);

  // Pictures shown per second against those it should show. Twice in a row under half: the file is too heavy.
  useEffect(() => {
    const v = ref.current as HTMLVideoElement | null;
    if (!on || url || !v || asset.type !== 'video' || !(asset.fps! > 0) || !v.requestVideoFrameCallback) return;
    let handle = 0;
    let last = 0;
    let first: { n: number; at: number } | null = null;
    let poor = 0;
    const seen = (at: number, m: VideoFrameCallbackMetadata) => {
      last = m.presentedFrames;
      first ??= { n: last, at };
      handle = v.requestVideoFrameCallback(seen);
    };
    handle = v.requestVideoFrameCallback(seen);
    const look = setInterval(() => {
      if (document.visibilityState !== 'visible' || !first || v.paused || v.seeking) return void (first = null);
      const rate = ((last - first.n) * 1000) / (performance.now() - first.at);
      poor = rate < 0.5 * Math.min(asset.fps! * v.playbackRate, 60) ? poor + 1 : 0;
      first = null;
      if (poor >= 2) needLight(asset);
    }, 1500);
    return () => {
      clearInterval(look);
      v.cancelVideoFrameCallback(handle);
    };
  }, [on, asset.id, url, clip.id]);
}
