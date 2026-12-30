// The Stage draws the project at one moment in time. The editor preview and the exporter both use it,
// so an exported video looks exactly like what was previewed.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { mediaUrl } from './api';
import { useLightWhenNeeded, usePlayUrl } from './light';
import lottieSource from 'lottie-web/build/player/lottie_light.min.js?raw';
import { loadLut, looks, paintNow, useGradedPicture, type Look } from './colour';
import { askAhead, drawFed, useFeedPlan } from './feed';
import { fileTime, speedAtSource } from '../shared/speed.js';
import { pieceHtml } from '../shared/graphics-draw.js';
import type { Asset, Clip, Project } from './types';
import { captionLines, duckGain, findClip, pictureRect, speechRanges, swimAt, trackTransitions, transformAt, transitionLook, unit, upper } from '../shared/model.js';

interface Props {
  project: Project;
  time: number;
  playing: boolean;
  render?: boolean;
  selection?: string[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
// A strong ease-out (close to cubic-bezier(0.16, 1, 0.3, 1)): fast start, long soft landing.
const easeSoft = (k: number) => 1 - Math.pow(1 - clamp(k, 0, 1), 4);
const easeBack = (k: number) => {
  const x = clamp(k, 0, 1);
  return 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
};

function fadeOf(clip: Clip, local: number) {
  let k = 1;
  if (clip.fadeIn && clip.fadeIn > 0) k = Math.min(k, local / clip.fadeIn);
  if (clip.fadeOut && clip.fadeOut > 0) k = Math.min(k, (clip.duration - local) / clip.fadeOut);
  return clamp(k, 0, 1);
}

// ---------- video and audio elements ----------

// Where someone speaks, worked out once per version of the project (music that ducks follows it).
const speechCache = new WeakMap<Project, Map<number, { start: number; end: number }[]>>();
function duckAt(project: Project, clip: Clip, t: number) {
  if (clip.duck == null) return 1;
  const ramp = clip.duckRamp && clip.duckRamp > 0 ? clip.duckRamp : 0.5;
  let byRamp = speechCache.get(project);
  if (!byRamp) speechCache.set(project, (byRamp = new Map()));
  let ranges = byRamp.get(ramp);
  if (!ranges) byRamp.set(ramp, (ranges = speechRanges(project, ramp)));
  return duckGain(clip, ranges, t);
}

/** Seconds from play() to the first new picture or sound (80–90 ms measured, whatever the file). */
const START_UP = 0.085;

function useMediaSync(ref: React.RefObject<HTMLMediaElement | null>, project: Project, clip: Clip, asset: Asset, time: number, playing: boolean, active: boolean, render: boolean, trackMuted: boolean, silent = false) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const inPoint = clip.in || 0;
    const local = time - clip.start;
    const max = asset.duration ? Math.max(0, asset.duration - 0.02) : Infinity;
    const target = fileTime(clip, asset, time);
    el.dataset.active = active ? '1' : '0';
    if (!active) {
      // The next clip is set going just before its cut, still hidden and silent, so it moves from its first picture on.
      if (playing && local < 0 && local >= -START_UP && !render) {
        el.muted = true;
        el.playbackRate = clamp(speedAtSource(clip, inPoint), 0.0625, 16);
        if (el.paused) el.play().catch(() => {});
        return;
      }
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - inPoint) > 0.05 && !el.seeking) el.currentTime = Math.min(inPoint, max);
      return;
    }
    const vol = clip.muted || trackMuted || silent ? 0 : (clip.volume ?? 1) * fadeOf(clip, local) * duckAt(project, clip, time);
    el.muted = render || vol <= 0;
    el.volume = clamp(vol, 0, 1);
    if (render) {
      if (!el.paused) el.pause();
      const want = Math.min(target + 0.001, max);
      if (Math.abs(el.currentTime - want) > 0.0005) el.currentTime = want;
      return;
    }
    let speed = speedAtSource(clip, target);
    // A player needs about a tenth of a second to get going: it then runs a little faster until it has caught up, so
    // that music, voice and pictures meet where they do in the export.
    const late = playing && !el.paused && !el.seeking ? (target - el.currentTime) / speed : 0;
    const chasing = Math.abs(late) < 0.3 && Math.abs(late) > (el.dataset.chasing ? 0.012 : 0.04);
    if (chasing) speed *= 1 + clamp(Math.round(late * 100) / 100, -0.07, 0.07);
    if (!chasing !== !el.dataset.chasing) chasing ? (el.dataset.chasing = '1') : delete el.dataset.chasing;
    // Along a ramp the speed changes all the time; small steps are left out, they would make the sound stutter.
    if (Math.abs(el.playbackRate / speed - 1) > (clip.ramp ? 0.03 : 0.0001)) el.playbackRate = clamp(speed, 0.0625, 16);
    if (playing) {
      if (el.paused) {
        if (Math.abs(el.currentTime - target) > 0.05) el.currentTime = target;
        el.play().catch(() => {});
      } else if (Math.abs(late) >= 0.3) el.currentTime = target;
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 0.01) el.currentTime = target;
    }
  });
}

/** The clip's colour correction with the address of its LUT file; null when it has none. */
function lookOf(project: Project, clip: Clip): Look | null {
  if (!clip.grade) return null;
  const lut = clip.grade.lut && project.assets[clip.grade.lut];
  return { grade: clip.grade, lutUrl: lut ? mediaUrl(project.id, lut.id) : null };
}

/** Preview: the video with its colours corrected, drawn over it for every frame it shows. */
function GradedVideo({ video, look, style }: { video: React.RefObject<HTMLVideoElement | null>; look: Look; style: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(look);
  useEffect(() => {
    const v = video.current;
    const canvas = ref.current;
    if (!v || !canvas) return;
    let gone = false;
    let handle = 0;
    const draw = () => {
      if (gone || v.readyState < 2 || !v.videoWidth) return;
      // No larger than a screen shows: colouring 4K for every picture would make the preview stutter.
      const k = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight));
      const [w, h] = [Math.round(v.videoWidth * k), Math.round(v.videoHeight * k)];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      paintNow(canvas.getContext('2d')!, v, canvas.width, canvas.height, look);
    };
    const next = () => {
      draw();
      if (!gone) handle = v.requestVideoFrameCallback(next);
    };
    handle = v.requestVideoFrameCallback(next);
    v.addEventListener('loadeddata', draw);
    v.addEventListener('seeked', draw);
    draw();
    if (look.lutUrl) loadLut(look.lutUrl).then(draw, (e) => console.error(e));
    return () => {
      gone = true;
      v.cancelVideoFrameCallback(handle);
      v.removeEventListener('loadeddata', draw);
      v.removeEventListener('seeked', draw);
    };
  }, [key]);
  return <canvas ref={ref} style={{ ...style, position: 'absolute', inset: 0 }} />;
}

/** A picture, with its colours corrected when the clip says so. */
function Picture({ project, clip, asset, ...img }: { project: Project; clip: Clip; asset: Asset } & React.ImgHTMLAttributes<HTMLImageElement>) {
  const look = lookOf(project, clip);
  const { src, busy } = useGradedPicture(mediaUrl(project.id, asset.id), look?.grade, look?.lutUrl || null);
  return <img {...img} src={src} draggable={false} data-grading={busy ? '1' : undefined} />;
}

/** The preview's player of a video. */
function PreviewVideo(props: { project: Project; clip: Clip; asset: Asset; time: number; playing: boolean; active: boolean; trackMuted: boolean; silent?: boolean; style: CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  const src = usePlayUrl(props.project.id, props.asset);
  useLightWhenNeeded(ref, props.asset, props.clip, props.playing && props.active);
  useMediaSync(ref, props.project, props.clip, props.asset, props.time, props.playing, props.active, false, props.trackMuted, props.silent);
  const look = lookOf(props.project, props.clip);
  return (
    <>
      <video ref={ref} src={src} preload="auto" playsInline style={look ? { ...props.style, opacity: 0 } : props.style} />
      {look && <GradedVideo video={ref} look={look} style={props.style} />}
    </>
  );
}

/** The exporter's. */
function RenderVideo(props: { project: Project; clip: Clip; asset: Asset; time: number; active: boolean; style: CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  const at = fileTime(props.clip, props.asset, props.time);
  // Reading starts where the clip will, a little before it is on.
  const plan = useFeedPlan(props.clip.id, fileTime(props.clip, props.asset, Math.max(props.time, props.clip.start)));
  useMediaSync(ref, props.project, props.clip, props.asset, props.time, false, props.active, true, true);
  const look = lookOf(props.project, props.clip);
  const colours = (c: HTMLCanvasElement | null) => {
    if (!c) return;
    if (look) looks.set(c, look);
    else looks.delete(c);
  };
  // When exporting, each picture is read from the file by its time and drawn on a canvas (feed.ts).
  if (!plan) return <i data-feed-wait={props.active ? '1' : '0'} />;
  if (plan.kind === 'none') return null;
  if (plan.kind === 'feed') {
    // Laid by a transform: left, top, width and height would be rounded to whole pixels before the clip's own zoom.
    const { x, y, w, h } = plan.box;
    const { width: W, height: H } = props.project;
    const lay = `matrix(${(w * W) / plan.width}, 0, 0, ${(h * H) / plan.height}, ${x * W}, ${y * H})`;
    return <canvas width={plan.width} height={plan.height} data-feed={props.clip.id} data-at={at} data-active={props.active ? '1' : '0'} style={{ position: 'absolute', left: 0, top: 0, display: 'block', transformOrigin: '0 0', transform: lay }} ref={colours} />;
  }
  // A few files only a player can show (see-through WebM). It just decodes: each frame is copied onto the canvas next
  // to it (see drawExact) and the canvas is what gets captured. A <video> is composited on its own schedule and can
  // trail the rest of the page by a frame, while a canvas is painted together with everything else.
  return (
    <>
      <video ref={ref} src={mediaUrl(props.project.id, props.asset.id)} preload="auto" playsInline muted data-fps={props.asset.fps || 0} style={{ display: 'none' }} />
      <canvas style={props.style} ref={colours} />
    </>
  );
}

function AudioEl(props: { project: Project; clip: Clip; asset: Asset; time: number; playing: boolean; active: boolean; trackMuted: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const src = usePlayUrl(props.project.id, props.asset);
  useLightWhenNeeded(ref, props.asset, props.clip, false);
  useMediaSync(ref, props.project, props.clip, props.asset, props.time, props.playing, props.active, false, props.trackMuted);
  return <audio ref={ref} src={src} preload="auto" />;
}

// ---------- motion graphics (HTML in a sandboxed frame, scrubbed by time) ----------

interface GraphicState {
  win: Window | null;
  ready: boolean;
  sent: number;
  acked: number;
  last: { t: number; duration: number } | null;
  /** It did not answer in all the time it was given: the export goes on without waiting so long again. */
  silent?: boolean;
  /** Has the frame made anew. */
  remake?: () => void;
}
const graphics = new Map<string, GraphicState>();

function postSeek(id: string) {
  const g = graphics.get(id);
  if (!g || !g.ready || !g.win || !g.last) return;
  g.sent++;
  g.win.postMessage({ type: 'montaz:seek', id, seq: g.sent, t: g.last.t, duration: g.last.duration }, '*');
}

/** Whether anything of a graphic is seen now; `marks`: whether one of the dots it is watched by is (see SHOWN). */
function inPicture(el: HTMLElement, stage: HTMLElement, marks = false) {
  if (el.closest<HTMLElement>('[style*="opacity: 0;"]')) return false;
  const box = el.getBoundingClientRect();
  const all = stage.getBoundingClientRect();
  const inside = (from: number, size: number, a: number, b: number) =>
    marks ? [0.03, 0.5, 0.97].some((p) => from + p * size > a && from + p * size < b - 4) : from + size > a && from < b;
  return inside(box.left, box.width, all.left, all.right) && inside(box.top, box.height, all.top, all.bottom);
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object' || typeof m.id !== 'string') return;
    const g = graphics.get(m.id);
    if (!g || e.source !== g.win) return; // a frame that has been replaced may still speak
    if (m.type === 'montaz:ready') {
      g.ready = true;
      postSeek(m.id);
    } else if (m.type === 'montaz:again') g.remake?.();
    else if (m.type === 'montaz:ack') {
      // It has drawn, but the browser never showed it, though it is in the picture: a new frame is.
      const stage = document.getElementById('stage');
      const el = m.seen === false && stage ? stage.querySelector<HTMLElement>(`[data-graphic-active="${CSS.escape(m.id)}"]`) : null;
      if (el && g.remake && inPicture(el, stage!, true)) return g.remake();
      g.acked = Math.max(g.acked, m.seq);
      g.silent = false;
    }
  });
}

// The fonts of Montaz for a graphic that names them: the frame may not load anything from Montaz itself, so the files
// its letters need travel inside it. Those that bring their own rules (the maps of stories) are left as they are.
const OWN_FONTS = /(Inter|Manrope|Roboto Condensed|Noto Serif|Commissioner|Literata) Variable/g;
const fontFiles = new Map<string, Promise<string>>();
const fontCss = new Map<string, string>();

function fontFile(url: string) {
  let p = fontFiles.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => new Promise<string>((done, fail) => {
      const r = new FileReader();
      r.onload = () => done(String(r.result).replace(/^data:[^;,]*/, 'data:font/woff2'));
      r.onerror = () => fail(r.error);
      r.readAsDataURL(b);
    }));
    p.catch(() => fontFiles.delete(url));
    fontFiles.set(url, p);
  }
  return p;
}

/** Which fonts a graphic wants, as a key: the names and the ranges of its letters. */
function fontsWanted(html: string) {
  if (/@font-face/i.test(html)) return '';
  const names = [...new Set(html.match(OWN_FONTS) || [])].sort();
  if (!names.length) return '';
  // Small steps of 32 letters: enough to tell Greek from Cyrillic, and few enough to be a key.
  const letters = [...new Set(Array.from(html, (c) => c.codePointAt(0)! >> 5))].filter((n) => n > 5).sort((a, b) => a - b);
  return JSON.stringify([names, letters, /italic/i.test(html)]);
}

async function makeFontCss(key: string) {
  const [names, letters, italic] = JSON.parse(key) as [string[], number[], boolean];
  const wanted = (range: string) => !range || range.split(',').some((r) => {
    const m = r.trim().match(/^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i);
    if (!m) return false;
    const [from, to] = [parseInt(m[1], 16), parseInt(m[2] || m[1], 16)];
    // Digits and Latin letters always: a counter writes its own.
    return (from <= 0x20 && to >= 0x7f) || letters.some((n) => from <= n * 32 + 31 && to >= n * 32);
  });
  const rules: Promise<string>[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRule[] = [];
    try {
      list = Array.from(sheet.cssRules);
    } catch {
      continue;
    }
    for (const rule of list) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const s = rule.style;
      if (!names.includes(s.getPropertyValue('font-family').replace(/["']/g, '').trim())) continue;
      if (!italic && s.getPropertyValue('font-style').includes('italic')) continue;
      if (!wanted(s.getPropertyValue('unicode-range'))) continue;
      const url = s.getPropertyValue('src').match(/url\(["']?([^"')]+)/)?.[1];
      if (!url) continue;
      const css = rule.cssText;
      rules.push(fontFile(new URL(url, sheet.href || document.baseURI).href).then((data) => css.replace(/src:\s*[^;]+;/, `src:url(${data}) format("woff2");`), () => ''));
    }
  }
  return (await Promise.all(rules)).join('');
}

/** The rules for a graphic's fonts; null until the files are read. */
function useFontCss(html: string) {
  const key = useMemo(() => fontsWanted(html), [html]);
  const [, again] = useState(0);
  useEffect(() => {
    if (!key) return;
    // Another graphic with the same letters may have read them since this one was drawn.
    if (fontCss.has(key)) return again((n) => n + 1);
    let live = true;
    makeFontCss(key).catch(() => '').then((css) => {
      fontCss.set(key, css);
      if (live) again((n) => n + 1);
    });
    return () => void (live = false);
  }, [key]);
  return key ? fontCss.get(key) ?? null : '';
}

// A graphic lives in a process of its own, so the exporter has to know when a moment of it has reached the screen: a
// heavy one gets there well after its script has run, and an export that did not wait showed it one picture late. A
// few marks go into the page with every moment, dots nobody can see, and the browser reports when one was shown (Element
// Timing). They are spread out, because a graphic can lie partly outside the picture. On a busy computer the report can
// take seconds; where none came in that time (all the marks are outside) the next moments wait for one only briefly.
const SHOWN = `var mark=null,marks=0,waiting=null,tells=false,patience=8000;
try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(waiting&&e.identifier===waiting.name){var w=waiting;waiting=null;patience=8000;clearTimeout(w.timer);w.go(true);}});}).observe({type:'element'});tells=true;}catch(e){}
function shown(go){
  if(!tells){requestAnimationFrame(function(){requestAnimationFrame(function(){requestAnimationFrame(function(){go(true);});});});return;}
  if(waiting)clearTimeout(waiting.timer);
  var name='montaz-'+(++marks),e=document.createElement('montaz-marks');e.style.cssText='all:initial';
  for(var i=0;i<9;i++){var o=document.createElement('montaz-mark');o.setAttribute('elementtiming',name);o.textContent='.';
    o.style.cssText='all:initial;position:fixed;left:'+(3+i%3*47)+'%;top:'+(3+Math.floor(i/3)*47)+'%;font:4px/4px sans-serif;color:rgba(0,0,0,.004);pointer-events:none';e.appendChild(o);}
  if(mark)mark.remove();document.body.appendChild(mark=e);
  waiting={name:name,go:go,timer:setTimeout(function(){waiting=null;patience=300;go(false);},patience)};}`;
// In the window nothing waits for the answer.
const NOT_WAITED = 'function shown(go){requestAnimationFrame(go);}';
const exporting = () => document.body.classList.contains('render');

/** `again`: whether the frame may ask to be made anew. */
const runtime = (id: string, again: boolean) => `<script>(function(){
var dur=0;
function apply(t){
  var r=document.documentElement;r.style.setProperty('--t',t);r.style.setProperty('--duration',dur);r.style.setProperty('--progress',dur?t/dur:0);
  var as=document.getAnimations?document.getAnimations():[];
  for(var i=0;i<as.length;i++){try{as[i].pause();as[i].currentTime=t*1000;}catch(e){}}
  if(typeof window.onFrame==='function'){try{window.onFrame(t,dur);}catch(e){console.error(e);}}
}
${exporting() ? SHOWN : NOT_WAITED}
window.addEventListener('message',function(e){var m=e.data;if(!m||m.type!=='montaz:seek')return;dur=m.duration;apply(m.t);
  shown(function(seen){parent.postMessage({type:'montaz:ack',id:${JSON.stringify(id)},seq:m.seq,seen:seen!==false},'*');});});
// A frame made before the page was laid out can run its scripts at size 0 (the exporter's first frame): drawings
// sized from innerWidth then stay empty. Montaz makes a new frame in place of such a one. It must not reload itself:
// about 1 in 20 that did was never shown by the browser again.
var w0=innerWidth;
function ready(){if(!w0&&${again}){if(!innerWidth){requestAnimationFrame(ready);return;}parent.postMessage({type:'montaz:again',id:${JSON.stringify(id)}},'*');return;}
  var go=function(){apply(0);parent.postMessage({type:'montaz:ready',id:${JSON.stringify(id)}},'*');};
  // Embedded fonts (maps, titles) must be in before the first frame is measured and drawn.
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(go,go);else go();}
if(document.readyState==='complete')ready();else window.addEventListener('load',ready);
})();</` + `script>`;

// A graphic may load fonts and pictures, but it cannot send requests (fetch, XHR, WebSocket, forms), so a project
// file from someone else cannot use one to reach the Montaz API or report anything back.
const GRAPHIC_CSP =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline' https: data:; img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src 'none'; form-action 'none'\">";

function graphicDoc(id: string, html: string, fonts = '', again = false) {
  const base = (fonts ? `<style>${fonts}</style>` : '') + '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}*{box-sizing:border-box}</style>';
  if (/<html[\s>]/i.test(html)) {
    const own = fonts ? `<style>${fonts}</style>` : '';
    let doc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + GRAPHIC_CSP + own) : html.replace(/<html[^>]*>/i, (m) => m + '<head>' + GRAPHIC_CSP + own + '</head>');
    return /<\/body>/i.test(doc) ? doc.replace(/<\/body>/i, runtime(id, again) + '</body>') : doc + runtime(id, again);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${GRAPHIC_CSP}${base}</head><body>${html}${runtime(id, again)}</body></html>`;
}

/** A graphic at a moment of its clip. Until its fonts are read nothing is drawn; the export waits meanwhile (data-graphic-active). */
export function GraphicEl(props: { clip: Clip; local: number; width: number; height: number; html?: string }) {
  const { clip, width, height } = props;
  const drawn = useMemo(() => (clip.piece ? pieceHtml(clip.piece, { width, height, duration: clip.duration }) : ''), [clip.piece, width, height, clip.duration]);
  const source = props.html ?? (clip.piece ? drawn : clip.html ?? '');
  const fonts = useFontCss(source);
  return fonts == null ? null : <GraphicFrame {...props} source={source} fonts={fonts} />;
}

function GraphicFrame({ clip, local, width, height, source, fonts }: { clip: Clip; local: number; width: number; height: number; source: string; fonts: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [made, setMade] = useState(0); // how many times the frame was made anew
  const doc = useMemo(() => graphicDoc(clip.id, source, fonts, made < 4), [clip.id, source, fonts, made < 4]);
  useLayoutEffect(() => {
    graphics.set(clip.id, { win: null, ready: false, sent: 0, acked: 0, last: null, remake: made < 4 ? () => setMade(made + 1) : undefined });
    return () => void graphics.delete(clip.id);
  }, [clip.id, doc, made]);
  useLayoutEffect(() => {
    const g = graphics.get(clip.id);
    if (!g) return;
    g.win = ref.current?.contentWindow || null;
    g.last = { t: clamp(local, 0, clip.duration), duration: clip.duration };
    postSeek(clip.id);
  });
  // colorScheme matches the frame's own (light) document; with a mismatch Chromium gives the frame an opaque background.
  return <iframe key={made} ref={ref} srcDoc={doc} sandbox="allow-scripts" referrerPolicy="no-referrer" data-graphic={clip.id} style={{ width, height, border: 0, display: 'block', pointerEvents: 'none', background: 'transparent', colorScheme: 'light' }} />;
}

// ---------- Lottie animations (drawn by lottie-web in the same sandboxed frame, scrubbed by time) ----------

const lottieFiles = new Map<string, Promise<string>>();

function lottieText(url: string) {
  let p = lottieFiles.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
    p.catch(() => lottieFiles.delete(url));
    lottieFiles.set(url, p);
  }
  return p;
}

/**
 * The frame's page for an animation. lottie-web's light build has no expressions (no code from the file runs), and
 * the animation is written in as data: a "<" in it is escaped so it cannot end the script.
 */
function lottieDoc(json: string, clip: Clip) {
  const fit = clip.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet';
  const data = json.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `<div id="a" style="position:absolute;inset:0"></div><script>${lottieSource.replace(/<\/script/gi, '<\\/script')}</` + `script><script>(function(){
var data=${data};
var anim=lottie.loadAnimation({container:document.getElementById('a'),renderer:'svg',loop:false,autoplay:false,animationData:data,rendererSettings:{preserveAspectRatio:'${fit}'}});
var total=anim.totalFrames||((data.op-data.ip)||1),fr=Number(data.fr)||30,speed=${Number(clip.speed) > 0 ? Number(clip.speed) : 1},loop=${clip.loop ? 'true' : 'false'};
window.onFrame=function(t){var f=Math.max(0,t*speed*fr);f=loop?f%total:Math.min(f,total-1);anim.goToAndStop(f,true);};
})();</` + 'script>';
}

function LottieEl({ project, clip, asset, local, width, height }: { project: Project; clip: Clip; asset: Asset; local: number; width: number; height: number }) {
  const url = mediaUrl(project.id, asset.id);
  const [json, setJson] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    lottieText(url).then((t) => live && setJson(t), () => live && setJson(''));
    return () => void (live = false);
  }, [url]);
  const html = useMemo(() => (json ? lottieDoc(json, clip) : null), [json, clip.fit, clip.speed, clip.loop]);
  // Until the file is read nothing is drawn; the export waits for the frame (data-graphic-active) meanwhile.
  return html ? <GraphicEl clip={clip} local={local} width={width} height={height} html={html} /> : null;
}

// ---------- text ----------

/** Letter spacing: 1 or more is canvas pixels (2–4 is a wide title); less than 1 is a fraction of the font size (0.05 em). */
function letterSpacingCss(v: number | undefined, u: number) {
  if (!v) return undefined;
  return Math.abs(v) >= 1 ? v * u : `${v}em`;
}

function textCss(style: NonNullable<Clip['style']>, u: number, W: number): CSSProperties {
  const size = (style.fontSize || 64) * u;
  const css: CSSProperties = {
    fontFamily: `"${style.fontFamily || 'Inter Variable'}", "Inter Variable", system-ui, sans-serif`,
    fontWeight: style.fontWeight || 700,
    fontStyle: style.italic ? 'italic' : undefined,
    fontSize: size,
    lineHeight: style.lineHeight || 1.15,
    letterSpacing: letterSpacingCss(style.letterSpacing, u),
    color: style.color || '#fff',
    textAlign: style.align || 'center',
    whiteSpace: style.nowrap ? 'pre' : 'pre-wrap',
    overflowWrap: 'break-word',
    maxWidth: (style.maxWidth || 0.88) * W,
    width: 'max-content',
  };
  if (style.balance) (css as any).textWrap = 'balance';
  if (style.stroke && style.strokeWidth) {
    css.WebkitTextStroke = `${style.strokeWidth * u}px ${style.stroke}`;
    (css as any).paintOrder = 'stroke fill';
    css.strokeLinejoin = 'round';
  }
  if (style.shadow === 'soft') css.textShadow = `0 ${6 * u}px ${30 * u}px rgba(0,20,40,0.55)`;
  else if (style.shadow) css.textShadow = `0 ${4 * u}px ${18 * u}px rgba(0,0,0,0.75), 0 ${1 * u}px ${3 * u}px rgba(0,0,0,0.6)`;
  if (style.textShadow) css.textShadow = scalePx(style.textShadow, u);
  if (style.background) {
    css.background = style.background;
    css.padding = `${(style.padding ?? 18) * u * 0.6}px ${(style.padding ?? 18) * u}px`;
    css.borderRadius = (style.radius ?? 12) * u;
  }
  if (style.boxShadow) css.boxShadow = scalePx(style.boxShadow, u);
  return css;
}

/** "0 10px 30px rgba(…)" in pixels of a 1080-wide frame → the same at this frame's size. */
const scalePx = (css: string, u: number) => (u === 1 ? css : css.replace(/(-?\d*\.?\d+)px/g, (_, n) => `${Number(n) * u}px`));

// ---------- pictures ----------

/** The CSS transform of a picture clip's canvas-sized box at a moment: its move and scale, plus swimming. */
function pictureTransform(clip: Clip, local: number, W: number, H: number, u: number, fps: number) {
  const tr = transformAt(clip, local);
  const s = swimAt(clip, local, fps);
  const dx = s ? s.dx * u : 0;
  const dy = s ? s.dy * u : 0;
  const rot = (clip.rotation || 0) + (s ? s.rot : 0);
  const sx = tr.scale * (s ? s.beat : 1) * (clip.flip ? -1 : 1);
  return { tr, css: `translate(${(tr.x - 0.5) * W + dx}px, ${(tr.y - 0.5) * H + dy}px) rotate(${rot}deg) scale(${sx}, ${tr.scale})` };
}

/** A ring that draws itself around a spot of a picture (or of the frame, when it has no picture). */
function RingEl({ project, clip, local, opacity, active, selected }: { project: Project; clip: Clip; local: number; opacity: number; active: boolean; selected: boolean }) {
  const W = project.width;
  const H = project.height;
  const u = unit(project);
  const host = clip.target ? findClip(project, clip.target)?.clip : null;
  const asset = host?.assetId ? project.assets[host.assetId] : undefined;
  let rect = { x: 0, y: 0, w: W, h: H };
  let transform = 'none';
  let k = 1;
  if (host && asset) {
    rect = pictureRect(asset, host.fit, W, H);
    const pt = pictureTransform(host, clamp(clip.start + local - host.start, 0, host.duration), W, H, u, project.fps || 30);
    transform = pt.css;
    k = pt.tr.scale || 1;
  }
  const cx = rect.x + (clip.x ?? 0.5) * rect.w;
  const cy = rect.y + (clip.y ?? 0.5) * rect.h;
  const rx = Math.max(1, (clip.rx ?? 0.08) * rect.w);
  const ry = Math.max(1, (clip.ry ?? clip.rx ?? 0.08) * rect.w);
  const p = clamp(local / 0.67, 0, 1); // strokes itself in over 20 frames
  if (clip.points?.length) {
    // A glow along part of the picture (the story projects' Glow): wide blurred light, the colour, a pale core; it breathes.
    const r = Math.max(1, (clip.rx ?? 0.08) * rect.w);
    const d = clip.points.map((q, i) => `${i ? 'L' : 'M'}${(cx + q[0] * r).toFixed(1)} ${(cy + q[1] * r).toFixed(1)}`).join(' ');
    const color = clip.color || '#ff3b2f';
    const w = (n: number) => (n * u) / k;
    const pulse = 0.88 + 0.12 * Math.sin(local * 2);
    return (
      <div style={{ position: 'absolute', inset: 0, transform, pointerEvents: 'none', visibility: active ? 'visible' : 'hidden', opacity }}>
        <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          <g opacity={p * pulse} transform={clip.rotation ? `rotate(${clip.rotation} ${cx} ${cy})` : undefined}>
            <path d={d} fill="none" stroke={color} strokeWidth={w(70)} strokeLinecap="round" strokeLinejoin="round" opacity={0.35} style={{ filter: `blur(${w(14)}px)` }} />
            <path d={d} fill="none" stroke={color} strokeWidth={w(22)} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />
            <path data-clip-id={clip.id} data-clip-type="ring" d={d} fill="none" stroke="#fff3c4" strokeWidth={w(6)} strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'stroke', cursor: 'move' }} />
            <path d={d} fill="none" stroke="transparent" strokeWidth={w(40)} data-clip-id={clip.id} data-clip-type="ring" style={{ pointerEvents: 'stroke', cursor: 'move' }} />
          </g>
          {selected && <path d={d} fill="none" stroke="#2dd4bf" strokeWidth={3 * u} strokeDasharray={`${8 * u} ${8 * u}`} transform={clip.rotation ? `rotate(${clip.rotation} ${cx} ${cy})` : undefined} />}
        </svg>
      </div>
    );
  }
  const len =Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const color = clip.color || '#ffcf4a';
  const width = ((clip.strokeWidth ?? 8) * u) / k;
  return (
    <div style={{ position: 'absolute', inset: 0, transform, pointerEvents: 'none', visibility: active ? 'visible' : 'hidden', opacity }}>
      <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <ellipse
          data-clip-id={clip.id}
          data-clip-type="ring"
          cx={cx}
          cy={cy}
          rx={rx}
          ry={ry}
          transform={clip.rotation ? `rotate(${clip.rotation} ${cx} ${cy})` : undefined}
          fill="none"
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={clip.dashed ? `${18 * u} ${16 * u}` : `${len} ${len}`}
          strokeDashoffset={clip.dashed ? -local * 45 * u : len * (1 - p)}
          opacity={clip.dashed ? p : 1}
          style={{ filter: `drop-shadow(0 0 ${10 * u}px ${color})`, pointerEvents: 'stroke', cursor: 'move' }}
        />
        {selected && <ellipse cx={cx} cy={cy} rx={rx + 10 * u} ry={ry + 10 * u} fill="none" stroke="#2dd4bf" strokeWidth={3 * u} strokeDasharray={`${8 * u} ${8 * u}`} />}
      </svg>
    </div>
  );
}

// ---------- the stage ----------

export function Stage({ project, time, playing, render = false, selection }: Props) {
  const W = project.width;
  const H = project.height;
  const u = unit(project);
  const lines = useMemo(() => (project.captions?.enabled ? captionLines(project) : []), [project]);
  const pre = render ? 0.7 : 1.5;
  const layers: React.ReactNode[] = [];
  const sounds: React.ReactNode[] = [];
  const visual = project.tracks.filter((t) => t.kind === 'visual');

  for (let ti = visual.length - 1; ti >= 0; ti--) {
    const track = visual[ti];
    if (track.hidden) continue;
    const tx = trackTransitions(track);
    for (const clip of track.clips) {
      const end = clip.start + clip.duration;
      const leaving = tx.out.get(clip.id);
      if (time < clip.start - pre || time > end + Math.max(0.3, leaving ? leaving.duration + 0.1 : 0)) continue;
      // The clip before a transition stays on for its length, under the new clip.
      const held = !!leaving && time >= end - 0.0005 && time < end + leaving.duration - 0.0005;
      const active = held || (time >= clip.start - 0.0005 && time < end - 0.0005);
      const local = held ? time - clip.start : clamp(time - clip.start, 0, clip.duration);
      const coming = tx.into.get(clip.id);
      const seeThrough = (c: Clip) => c.type === 'graphic' || c.type === 'lottie' || (c.type === 'image' && c.fit === 'contain');
      let look: any = null;
      let cover: { color: string; opacity: number } | null = null;
      if (held) look = transitionLook(leaving!.kind, (time - end) / leaving!.duration, seeThrough(leaving!.to)).out;
      else if (coming && time >= clip.start - 0.0005 && time < clip.start + coming.duration) {
        const l: any = transitionLook(coming.kind, (time - clip.start) / coming.duration, seeThrough(clip));
        look = l.in;
        cover = l.cover;
      }
      // Pictures, videos and graphics sit in a box the transition moves, cuts and fades (always there, so the
      // video or frame inside is never made again when a transition starts).
      const box: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };
      if (look) {
        if (look.opacity != null) box.opacity = look.opacity;
        const moves = [look.dx || look.dy ? `translate(${(look.dx || 0) * W}px, ${(look.dy || 0) * H}px)` : '', look.scale ? `scale(${look.scale})` : ''].filter(Boolean).join(' ');
        if (moves) box.transform = moves;
        if (look.clip) box.clipPath = `inset(${look.clip.map((v: number) => `${(v * 100).toFixed(3)}%`).join(' ')})`;
      }
      const addPicture = (node: React.ReactNode) => {
        layers.push(<div key={'box' + clip.id} style={box}>{node}</div>);
        if (cover) layers.push(<div key={'cover' + clip.id} style={{ position: 'absolute', inset: 0, background: cover.color, opacity: cover.opacity, pointerEvents: 'none' }} />);
      };
      const tr = transformAt(clip, local);
      let opacity = (clip.opacity ?? 1) * fadeOf(clip, local);
      const selected = !render && selection?.includes(clip.id);
      const asset = clip.assetId ? project.assets[clip.assetId] : undefined;

      if (clip.type === 'text') {
        const style = clip.style || {};
        const a = 0.3;
        const remain = clip.duration - local;
        let scale = tr.scale;
        let dy = 0;
        let text = clip.text || '';
        if (style.uppercase) text = upper(text);
        const anim = clip.anim || 'fade';
        if (anim === 'fade') opacity *= clamp(Math.min(local / a, remain / a), 0, 1);
        else if (anim === 'pop') {
          scale *= 0.6 + 0.4 * easeBack(local / a);
          opacity *= clamp(Math.min(local / 0.12, remain / 0.2), 0, 1);
        } else if (anim === 'slide-up') {
          dy = (1 - easeOut(local / a)) * 70 * u;
          opacity *= clamp(Math.min(local / a, remain / a), 0, 1);
        } else if (anim === 'typewriter') {
          const typing = Math.min(clip.duration * 0.6, Math.max(0.3, text.length * 0.045));
          text = text.slice(0, Math.ceil(text.length * clamp(local / typing, 0, 1)));
        } else if (anim === 'chip') {
          // A label: rises a little and grows into place (18 frames). It leaves with the clip's fade-out.
          const k = easeSoft(local / 0.6);
          dy = (1 - k) * 24 * u;
          scale *= 0.85 + 0.15 * k;
          opacity *= k;
        } else if (anim === 'rise') {
          // A headline: rises into place (22 frames). It leaves with the clip's fade-out.
          const k = easeSoft(local / 0.73);
          dy = (1 - k) * 40 * u;
          opacity *= k;
        }
        const ty = style.valign === 'top' ? '0%' : style.valign === 'bottom' ? '-100%' : '-50%';
        const tx = style.anchor === 'left' ? '0%' : style.anchor === 'right' ? '-100%' : '-50%';
        layers.push(
          <div
            key={clip.id}
            data-clip-id={clip.id}
            data-clip-type={track.role === 'subtitles' ? 'subtitle' : 'text'}
            data-name={clip.name}
            style={{
              position: 'absolute',
              left: tr.x * W,
              top: tr.y * H + dy,
              transform: `translate(${tx}, ${ty}) scale(${scale}) rotate(${clip.rotation || 0}deg)`,
              opacity,
              visibility: active ? 'visible' : 'hidden',
              outline: selected ? `${3 * u}px solid #2dd4bf` : undefined,
              outlineOffset: 8 * u,
              ...textCss(style, u, W),
            }}
          >
            {text}
          </div>,
        );
        continue;
      }

      if (clip.type === 'ring') {
        layers.push(<RingEl key={clip.id} project={project} clip={clip} local={local} opacity={opacity} active={active} selected={!!selected} />);
        continue;
      }

      // A cut-out picture shown whole ("contain") is drawn at its own size inside the frame, so its corners,
      // shadow and the rings on it follow the picture itself.
      if (clip.type === 'image' && asset && clip.fit === 'contain' && asset.width && asset.height) {
        const pt = pictureTransform(clip, local, W, H, u, project.fps || 30);
        const r = pictureRect(asset, 'contain', W, H);
        const k = pt.tr.scale || 1;
        addPicture(
          <div key={clip.id} style={{ position: 'absolute', inset: 0, transform: pt.css, opacity, visibility: active ? 'visible' : 'hidden', pointerEvents: 'none' }}>
            <Picture
              project={project}
              clip={clip}
              asset={asset}
              data-clip-id={clip.id}
              data-clip-type="picture"
              data-name={clip.name}
              style={{
                position: 'absolute',
                left: r.x,
                top: r.y,
                width: r.w,
                height: r.h,
                display: 'block',
                pointerEvents: 'auto',
                borderRadius: clip.radius ? (clip.radius * u) / k : undefined,
                filter: clip.shadow ? `drop-shadow(0 ${(24 * u) / k}px ${(30 * u) / k}px rgba(0,20,35,0.45))` : undefined,
                outline: selected ? `${(4 * u) / k}px solid #2dd4bf` : undefined,
              }}
            />
          </div>,
        );
        continue;
      }

      const pt = pictureTransform(clip, local, W, H, u, project.fps || 30);
      const wrap: CSSProperties = {
        position: 'absolute',
        inset: 0,
        transform: pt.css,
        opacity,
        visibility: active ? 'visible' : 'hidden',
        outline: selected ? `${4 * u}px solid #2dd4bf` : undefined,
        outlineOffset: -4 * u,
        pointerEvents: 'auto',
        borderRadius: clip.radius ? clip.radius * u : undefined,
        overflow: clip.radius ? 'hidden' : undefined,
      };
      const fill: CSSProperties = { width: '100%', height: '100%', objectFit: clip.fit || 'cover', display: 'block' };

      if (clip.type === 'video' && asset) {
        addPicture(
          <div key={clip.id} data-clip-id={clip.id} style={wrap}>
            {render ? <RenderVideo project={project} clip={clip} asset={asset} time={time} active={active} style={fill} /> : <PreviewVideo project={project} clip={clip} asset={asset} time={time} playing={playing} active={active} trackMuted={!!track.muted} silent={held} style={fill} />}
          </div>,
        );
      } else if (clip.type === 'image' && asset) {
        addPicture(
          <div key={clip.id} data-clip-id={clip.id} data-clip-type="picture" data-name={clip.name} style={wrap}>
            <Picture project={project} clip={clip} asset={asset} style={fill} />
          </div>,
        );
      } else if (clip.type === 'lottie' && asset) {
        addPicture(
          <div key={clip.id} data-clip-id={clip.id} data-graphic-active={active ? clip.id : undefined} style={wrap}>
            <LottieEl project={project} clip={clip} asset={asset} local={local} width={W} height={H} />
          </div>,
        );
      } else if (clip.type === 'graphic') {
        addPicture(
          <div key={clip.id} data-clip-id={clip.id} data-graphic-active={active ? clip.id : undefined} style={wrap}>
            <GraphicEl clip={clip} local={local} width={W} height={H} />
          </div>,
        );
      }
    }
  }

  if (!render) {
    for (const track of project.tracks) {
      if (track.kind !== 'audio') continue;
      for (const clip of track.clips) {
        const asset = clip.assetId ? project.assets[clip.assetId] : undefined;
        if (!asset) continue;
        const end = clip.start + clip.duration;
        if (time < clip.start - pre || time > end + 0.3) continue;
        const active = time >= clip.start - 0.0005 && time < end - 0.0005;
        sounds.push(<AudioEl key={clip.id} project={project} clip={clip} asset={asset} time={time} playing={playing} active={active} trackMuted={!!track.muted} />);
      }
    }
  }

  // Captions sit above everything.
  let caption: React.ReactNode = null;
  const cap = project.captions;
  if (cap?.enabled) {
    const line = lines.find((l: any) => time >= l.start - 0.02 && time < l.hold);
    if (line) {
      const pop = 0.92 + 0.08 * easeOut((time - line.start) / 0.09);
      const css = textCss({ ...cap, maxWidth: 0.9, align: 'center' }, u, W);
      caption = (
        <div
          data-caption="1"
          style={{ position: 'absolute', left: W / 2, top: (cap.y ?? 0.76) * H, transform: `translate(-50%, -50%) scale(${pop})`, zIndex: 5, ...css, lineHeight: 1.2 }}
        >
          {line.words.map((w: any, i: number) => {
            const spoken = time >= w.start - 0.02;
            const current = spoken && (i === line.words.length - 1 || time < line.words[i + 1].start - 0.02);
            const on = (cap.mode === 'highlight' || cap.mode === 'reveal') && !!cap.highlight && current;
            const box = on && cap.highlightStyle === 'box';
            const pop = cap.wordPop && current ? 1 + 0.14 * (1 - easeOut((time - w.start) / 0.16)) + 0.06 : 1;
            return (
              <span
                key={i}
                style={{
                  color: on && !box ? cap.highlight : undefined,
                  background: box ? cap.highlight : undefined,
                  borderRadius: box ? '0.18em' : undefined,
                  padding: box ? '0 0.14em' : undefined,
                  margin: box ? '0 -0.14em' : undefined,
                  marginRight: i < line.words.length - 1 ? (box ? '0.12em' : '0.26em') : box ? '-0.14em' : 0,
                  display: 'inline-block',
                  transform: pop !== 1 ? `scale(${pop})` : undefined,
                  visibility: cap.mode === 'reveal' && !spoken ? 'hidden' : undefined,
                }}
              >
                {cap.uppercase ? upper(w.text) : w.text}
              </span>
            );
          })}
        </div>
      );
    }
  }

  return (
    <div id="stage" style={{ position: 'relative', width: W, height: H, overflow: 'hidden', background: project.background || '#000', userSelect: 'none' }}>
      {layers}
      {caption}
      {sounds}
    </div>
  );
}

// ---------- waiting until a frame is really ready (export only) ----------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

async function until(test: () => boolean, timeout: number) {
  const t0 = performance.now();
  while (!test()) {
    if (performance.now() - t0 > timeout) return false;
    await sleep(4);
  }
  return true;
}

/**
 * Copies the frame a video shows at its current time onto its canvas, and proves it is the right one.
 * After a seek the element may still hand out the previous picture for a moment, so the frame's own media
 * timestamp is checked: it must be the frame that covers the requested time.
 */
async function drawExact(v: HTMLVideoElement) {
  await until(() => v.readyState >= 2 && !v.seeking, 10000);
  const canvas = v.nextElementSibling as HTMLCanvasElement | null;
  if (!canvas || !v.videoWidth) return;
  if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) {
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
  }
  const ctx = canvas.getContext('2d')!;
  const look = looks.get(canvas);
  if (look?.lutUrl) await loadLut(look.lutUrl);
  const state = v as any as { __ts?: number };
  const want = v.currentTime;
  const fps = Number(v.dataset.fps) || 0;
  const oneFrame = (fps > 1 ? 1 / fps : 0.034) + 0.0015;
  const t0 = performance.now();
  for (;;) {
    let frame: VideoFrame | null = null;
    try {
      frame = new VideoFrame(v);
    } catch {
      /* no picture yet */
    }
    const waited = performance.now() - t0;
    if (frame) {
      const ts = frame.timestamp / 1e6;
      const notLate = ts <= want + 0.0015;
      const covers = notLate && want - ts <= oneFrame; // the requested time falls inside this frame
      const changed = notLate && state.__ts != null && ts !== state.__ts; // a new picture since the last one drawn
      if (covers || changed || waited > 450) {
        if (look) paintNow(ctx, frame, canvas.width, canvas.height, look);
        else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
        }
        state.__ts = ts;
        frame.close();
        return;
      }
      frame.close();
    } else if (waited > 3000) return;
    await sleep(4);
  }
}

// ---------- where things are (for the layout check; export page only) ----------

const alphaBoxes = new Map<string, number[] | null>();

/** The part of a picture that is not transparent, as fractions [x0, y0, x1, y1] of the picture. */
function opaqueBox(img: HTMLImageElement): number[] | null {
  if (alphaBoxes.has(img.src)) return alphaBoxes.get(img.src)!;
  let box: number[] | null = null;
  try {
    const n = 128;
    const a = img.naturalWidth / img.naturalHeight || 1;
    const w = a >= 1 ? n : Math.max(1, Math.round(n * a));
    const h = a >= 1 ? Math.max(1, Math.round(n / a)) : n;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (d[(y * w + x) * 4 + 3] > 40) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    box = x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
  } catch {
    box = null;
  }
  alphaBoxes.set(img.src, box);
  return box;
}

export interface LayoutItem {
  id: string;
  type: string;
  name: string;
  box: number[]; // x, y, w, h in frame pixels
  solid?: number[]; // pictures: the non-transparent part
}

/** Every visible piece of the current frame with its box: texts, subtitles, pictures (and their solid part), rings. */
export function layoutBoxes(): LayoutItem[] {
  const stage = document.getElementById('stage');
  if (!stage) return [];
  const s = stage.getBoundingClientRect();
  const out: LayoutItem[] = [];
  const shown = (el: Element) => {
    if (getComputedStyle(el).visibility === 'hidden') return false;
    let o = 1;
    for (let e: Element | null = el; e && e !== stage; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o > 0.1;
  };
  stage.querySelectorAll<HTMLElement>('[data-clip-type], [data-caption]').forEach((el) => {
    if (!shown(el)) return;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    const box = [r.left - s.left, r.top - s.top, r.width, r.height].map((v) => Math.round(v));
    const type = el.dataset.caption ? 'subtitle' : el.dataset.clipType!;
    const item: LayoutItem = { id: el.dataset.clipId || 'captions', type, name: el.dataset.name || (type === 'subtitle' ? 'captions' : ''), box };
    if (type === 'picture') {
      if (el instanceof HTMLImageElement) {
        const f = opaqueBox(el);
        if (f) item.solid = [box[0] + f[0] * box[2], box[1] + f[1] * box[3], (f[2] - f[0]) * box[2], (f[3] - f[1]) * box[3]].map((v) => Math.round(v));
      } else item.type = 'backdrop'; // a picture that fills the frame
    }
    out.push(item);
  });
  return out;
}

/** Has the videos' pictures for the next moment of the export fetched while this one is captured. */
export function lookAhead(project: Project, time: number) {
  document.querySelectorAll<HTMLCanvasElement>('#stage canvas[data-feed]').forEach((c) => {
    const clip = findClip(project, c.dataset.feed!)?.clip as Clip | undefined;
    const asset = clip?.assetId ? project.assets[clip.assetId] : undefined;
    if (!clip || !asset || time < clip.start - 0.0005) return;
    // Past its end only while a transition out of it goes on (it is on now, then).
    if (time >= clip.start + clip.duration - 0.0005 && c.dataset.active !== '1') return;
    askAhead(c, fileTime(clip, asset, time));
  });
}

/** Resolves when every active video frame is drawn, images are decoded, graphics have drawn and fonts are loaded. */
export async function settle() {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const waits: Promise<unknown>[] = [];
  if (!(await until(() => !stage.querySelector('[data-feed-wait="1"]'), 30000))) throw new Error('A video of the timeline could not be opened.');
  stage.querySelectorAll<HTMLCanvasElement>('canvas[data-feed][data-active="1"]').forEach((c) => waits.push(drawFed(c)));
  stage.querySelectorAll<HTMLVideoElement>('video[data-active="1"]').forEach((v) => waits.push(drawExact(v)));
  stage.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    waits.push(until(() => !img.dataset.grading && img.complete, 20000).then(() => img.decode().catch(() => {})));
  });
  const answered = (id: string) => {
    const g = graphics.get(id);
    return !!g && g.ready && g.sent > 0 && g.acked >= g.sent;
  };
  stage.querySelectorAll<HTMLElement>('[data-graphic-active]').forEach((el) => {
    const id = el.dataset.graphicActive!;
    // Not seen at all at this moment (the first picture of a fade, outside the picture): nothing of it can be late, and
    // the browser draws nothing of a frame outside the picture, so its answer would never come.
    if (!inPicture(el, stage)) return;
    // On a computer with much else to do a graphic can need many seconds to start. Going on without it would leave it
    // out of the picture and tell nobody.
    waits.push(
      until(() => answered(id), graphics.get(id)?.silent ? 500 : 60000).then((ok) => {
        const g = graphics.get(id);
        if (ok || !g || g.silent) return;
        g.silent = true;
        console.error(`The graphic ${id} did not draw in a minute: it is left out where it does not answer.`);
      }),
    );
  });
  await Promise.all(waits);
  await document.fonts.ready;
  // Graphics are drawn by another process: one frame for theirs to reach this page's picture. All the rest is this
  // page's own and is shown together with the counter.
  if (stage.querySelector('[data-graphic-active]')) await frame();
  return true;
}
