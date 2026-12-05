// The Stage draws the project at one moment in time. The editor preview and the exporter both use it,
// so an exported video looks exactly like what was previewed.
import { useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { mediaUrl } from './api';
import type { Asset, Clip, Project } from './types';
import { captionLines, transformAt, unit, upper } from '../shared/model.js';

interface Props {
  project: Project;
  time: number;
  playing: boolean;
  render?: boolean;
  selection?: string[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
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

function useMediaSync(ref: React.RefObject<HTMLMediaElement | null>, clip: Clip, asset: Asset, time: number, playing: boolean, active: boolean, render: boolean, trackMuted: boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const speed = clip.speed || 1;
    const inPoint = clip.in || 0;
    const local = time - clip.start;
    const max = asset.duration ? Math.max(0, asset.duration - 0.02) : Infinity;
    const target = clamp(inPoint + local * speed, 0, max);
    el.dataset.active = active ? '1' : '0';
    if (!active) {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - inPoint) > 0.05 && !el.seeking) el.currentTime = Math.min(inPoint, max);
      return;
    }
    const vol = clip.muted || trackMuted ? 0 : (clip.volume ?? 1) * fadeOf(clip, local);
    el.muted = render || vol <= 0;
    el.volume = clamp(vol, 0, 1);
    if (render) {
      if (!el.paused) el.pause();
      const want = Math.min(target + 0.001, max);
      if (Math.abs(el.currentTime - want) > 0.0005) el.currentTime = want;
      return;
    }
    if (el.playbackRate !== speed) el.playbackRate = speed;
    if (playing) {
      if (el.paused) {
        if (Math.abs(el.currentTime - target) > 0.05) el.currentTime = target;
        el.play().catch(() => {});
      } else if (Math.abs(el.currentTime - target) > 0.3) el.currentTime = target;
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 0.01) el.currentTime = target;
    }
  });
}

function VideoEl(props: { project: Project; clip: Clip; asset: Asset; time: number; playing: boolean; active: boolean; render: boolean; trackMuted: boolean; style: CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  useMediaSync(ref, props.clip, props.asset, props.time, props.playing, props.active, props.render, props.trackMuted);
  const src = mediaUrl(props.project.id, props.asset.id);
  if (!props.render) return <video ref={ref} src={src} preload="auto" playsInline style={props.style} />;
  // When exporting, the video element only decodes. Each frame is copied onto the canvas next to it (see
  // drawExact) and the canvas is what gets captured: a <video> is composited on its own schedule and can trail
  // the rest of the page by a frame, while a canvas is painted together with everything else.
  return (
    <>
      <video ref={ref} src={src} preload="auto" playsInline muted data-fps={props.asset.fps || 0} style={{ display: 'none' }} />
      <canvas style={props.style} />
    </>
  );
}

function AudioEl(props: { project: Project; clip: Clip; asset: Asset; time: number; playing: boolean; active: boolean; trackMuted: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  useMediaSync(ref, props.clip, props.asset, props.time, props.playing, props.active, false, props.trackMuted);
  return <audio ref={ref} src={mediaUrl(props.project.id, props.asset.id)} preload="auto" />;
}

// ---------- motion graphics (HTML in a sandboxed frame, scrubbed by time) ----------

interface GraphicState {
  win: Window | null;
  ready: boolean;
  sent: number;
  acked: number;
  last: { t: number; duration: number } | null;
}
const graphics = new Map<string, GraphicState>();

function postSeek(id: string) {
  const g = graphics.get(id);
  if (!g || !g.ready || !g.win || !g.last) return;
  g.sent++;
  g.win.postMessage({ type: 'montaz:seek', id, seq: g.sent, t: g.last.t, duration: g.last.duration }, '*');
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object' || typeof m.id !== 'string') return;
    const g = graphics.get(m.id);
    if (!g) return;
    if (m.type === 'montaz:ready') {
      g.ready = true;
      postSeek(m.id);
    } else if (m.type === 'montaz:ack') g.acked = Math.max(g.acked, m.seq);
  });
}

const runtime = (id: string) => `<script>(function(){
var dur=0;
function apply(t){
  var r=document.documentElement;r.style.setProperty('--t',t);r.style.setProperty('--duration',dur);r.style.setProperty('--progress',dur?t/dur:0);
  var as=document.getAnimations?document.getAnimations():[];
  for(var i=0;i<as.length;i++){try{as[i].pause();as[i].currentTime=t*1000;}catch(e){}}
  if(typeof window.onFrame==='function'){try{window.onFrame(t,dur);}catch(e){console.error(e);}}
}
window.addEventListener('message',function(e){var m=e.data;if(!m||m.type!=='montaz:seek')return;dur=m.duration;apply(m.t);
  requestAnimationFrame(function(){parent.postMessage({type:'montaz:ack',id:${JSON.stringify(id)},seq:m.seq},'*');});});
function ready(){apply(0);parent.postMessage({type:'montaz:ready',id:${JSON.stringify(id)}},'*');}
if(document.readyState==='complete')ready();else window.addEventListener('load',ready);
})();</` + `script>`;

// A graphic may load fonts and pictures, but it cannot send requests (fetch, XHR, WebSocket, forms), so a project
// file from someone else cannot use one to reach the Montaz API or report anything back.
const GRAPHIC_CSP =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline' https: data:; img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src 'none'; form-action 'none'\">";

function graphicDoc(id: string, html: string) {
  const base = '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}*{box-sizing:border-box}</style>';
  if (/<html[\s>]/i.test(html)) {
    let doc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + GRAPHIC_CSP) : html.replace(/<html[^>]*>/i, (m) => m + '<head>' + GRAPHIC_CSP + '</head>');
    return /<\/body>/i.test(doc) ? doc.replace(/<\/body>/i, runtime(id) + '</body>') : doc + runtime(id);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${GRAPHIC_CSP}${base}</head><body>${html}${runtime(id)}</body></html>`;
}

function GraphicEl({ clip, local, width, height }: { clip: Clip; local: number; width: number; height: number }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const doc = useMemo(() => graphicDoc(clip.id, clip.html || ''), [clip.id, clip.html]);
  useLayoutEffect(() => {
    graphics.set(clip.id, { win: null, ready: false, sent: 0, acked: 0, last: null });
    return () => void graphics.delete(clip.id);
  }, [clip.id, doc]);
  useLayoutEffect(() => {
    const g = graphics.get(clip.id);
    if (!g) return;
    g.win = ref.current?.contentWindow || null;
    g.last = { t: clamp(local, 0, clip.duration), duration: clip.duration };
    postSeek(clip.id);
  });
  // colorScheme matches the frame's own (light) document; with a mismatch Chromium gives the frame an opaque background.
  return <iframe ref={ref} srcDoc={doc} sandbox="allow-scripts" referrerPolicy="no-referrer" data-graphic={clip.id} style={{ width, height, border: 0, display: 'block', pointerEvents: 'none', background: 'transparent', colorScheme: 'light' }} />;
}

// ---------- text ----------

function textCss(style: NonNullable<Clip['style']>, u: number, W: number): CSSProperties {
  const size = (style.fontSize || 64) * u;
  const css: CSSProperties = {
    fontFamily: `"${style.fontFamily || 'Inter Variable'}", "Inter Variable", system-ui, sans-serif`,
    fontWeight: style.fontWeight || 700,
    fontSize: size,
    lineHeight: style.lineHeight || 1.15,
    letterSpacing: style.letterSpacing ? `${style.letterSpacing}em` : undefined,
    color: style.color || '#fff',
    textAlign: style.align || 'center',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    maxWidth: (style.maxWidth || 0.88) * W,
    width: 'max-content',
  };
  if (style.stroke && style.strokeWidth) {
    css.WebkitTextStroke = `${style.strokeWidth * u}px ${style.stroke}`;
    (css as any).paintOrder = 'stroke fill';
    css.strokeLinejoin = 'round';
  }
  if (style.shadow) css.textShadow = `0 ${4 * u}px ${18 * u}px rgba(0,0,0,0.75), 0 ${1 * u}px ${3 * u}px rgba(0,0,0,0.6)`;
  if (style.background) {
    css.background = style.background;
    css.padding = `${(style.padding ?? 18) * u * 0.6}px ${(style.padding ?? 18) * u}px`;
    css.borderRadius = (style.radius ?? 12) * u;
  }
  return css;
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
    for (const clip of track.clips) {
      const end = clip.start + clip.duration;
      if (time < clip.start - pre || time > end + 0.3) continue;
      const active = time >= clip.start - 0.0005 && time < end - 0.0005;
      const local = clamp(time - clip.start, 0, clip.duration);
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
        }
        layers.push(
          <div
            key={clip.id}
            data-clip-id={clip.id}
            style={{
              position: 'absolute',
              left: tr.x * W,
              top: tr.y * H + dy,
              transform: `translate(-50%, -50%) scale(${scale}) rotate(${clip.rotation || 0}deg)`,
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

      const wrap: CSSProperties = {
        position: 'absolute',
        inset: 0,
        transform: `translate(${(tr.x - 0.5) * W}px, ${(tr.y - 0.5) * H}px) scale(${tr.scale}) rotate(${clip.rotation || 0}deg)`,
        opacity,
        visibility: active ? 'visible' : 'hidden',
        outline: selected ? `${4 * u}px solid #2dd4bf` : undefined,
        outlineOffset: -4 * u,
        borderRadius: clip.radius ? clip.radius * u : undefined,
        overflow: clip.radius ? 'hidden' : undefined,
      };
      const fill: CSSProperties = { width: '100%', height: '100%', objectFit: clip.fit || 'cover', display: 'block' };

      if (clip.type === 'video' && asset) {
        layers.push(
          <div key={clip.id} data-clip-id={clip.id} style={wrap}>
            <VideoEl project={project} clip={clip} asset={asset} time={time} playing={playing} active={active} render={render} trackMuted={!!track.muted} style={fill} />
          </div>,
        );
      } else if (clip.type === 'image' && asset) {
        layers.push(
          <div key={clip.id} data-clip-id={clip.id} style={wrap}>
            <img src={mediaUrl(project.id, asset.id)} draggable={false} style={fill} />
          </div>,
        );
      } else if (clip.type === 'graphic') {
        layers.push(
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
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
        state.__ts = ts;
        frame.close();
        return;
      }
      frame.close();
    } else if (waited > 3000) return;
    await sleep(4);
  }
}

/** Resolves when every active video frame is drawn, images are decoded, graphics have drawn and fonts are loaded. */
export async function settle() {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const waits: Promise<unknown>[] = [];
  stage.querySelectorAll<HTMLVideoElement>('video[data-active="1"]').forEach((v) => waits.push(drawExact(v)));
  stage.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    waits.push(until(() => img.complete, 8000).then(() => img.decode().catch(() => {})));
  });
  stage.querySelectorAll<HTMLElement>('[data-graphic-active]').forEach((el) => {
    const id = el.dataset.graphicActive!;
    waits.push(
      until(() => {
        const g = graphics.get(id);
        return !!g && g.ready && g.sent > 0 && g.acked >= g.sent;
      }, 5000),
    );
  });
  await Promise.all(waits);
  await document.fonts.ready;
  await frame();
  await frame();
  return true;
}
