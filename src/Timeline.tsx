import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { thumbUrl, waveUrl } from './api';
import { edit, getState, pause, pushHistory, redo, seek, setState, undo, useStore } from './store';
import type { Asset, Clip, Project, Track } from './types';
import { Icon, fmt, useT } from './ui';
import { addClip, clipEnd, findClip, groupIds, projectDuration, removeClips, splitClip, updateClip } from '../shared/model.js';
import { localAt, sourceAt } from '../shared/speed.js';
import { keyLocal, shiftKeys } from '../shared/motion.js';
import { momentsOf } from '../shared/moments.js';

const HEAD = 104; // width of the track labels
const ROW = 46;
const RULER = 24;

// ---------- actions used by buttons and shortcuts ----------

export function splitAtPlayhead() {
  const { project, time, selection } = getState();
  if (!project) return;
  const under = project.tracks.flatMap((t) => t.clips).filter((c) => time > c.start + 0.03 && time < clipEnd(c) - 0.03);
  const targets = under.filter((c) => selection.includes(c.id));
  const list = targets.length ? targets : under;
  if (!list.length) return;
  edit((p) => list.forEach((c) => splitClip(p, c.id, time)));
}

export function deleteSelection(ripple = false) {
  const { selection } = getState();
  if (!selection.length) return;
  edit((p) => removeClips(p, selection, { ripple }));
  setState({ selection: [] });
}

export function fitTimeline(width: number) {
  const p = getState().project;
  if (!p) return;
  const d = projectDuration(p);
  setState({ pxPerSec: d > 0 ? Math.max(4, Math.min(300, (width - HEAD - 60) / d)) : 60 });
}

// ---------- waveforms ----------

const waves = new Map<string, { perSecond: number; peaks: number[] } | 'loading'>();

function Wave({ project, asset, clip, pps }: { project: Project; asset: Asset; clip: Clip; pps: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = () => {
    const canvas = ref.current;
    const data = waves.get(asset.id);
    if (!canvas || !data || data === 'loading') return;
    const w = Math.max(1, Math.min(8000, Math.round(clip.duration * pps)));
    const h = ROW - 16;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let x = 0; x < w; x++) {
      const t0 = sourceAt(clip, x / pps);
      const i0 = Math.floor(t0 * data.perSecond);
      const i1 = Math.max(i0 + 1, Math.floor(sourceAt(clip, (x + 1) / pps) * data.perSecond));
      let peak = 0;
      for (let i = i0; i < i1 && i < data.peaks.length; i++) peak = Math.max(peak, data.peaks[i]);
      const bar = Math.max(1, peak * h);
      ctx.fillRect(x, (h - bar) / 2, 1, bar);
    }
  };
  useEffect(() => {
    if (!waves.has(asset.id)) {
      waves.set(asset.id, 'loading');
      fetch(waveUrl(project.id, asset.id))
        .then((r) => r.json())
        .then((d) => {
          waves.set(asset.id, d);
          draw();
        })
        .catch(() => waves.delete(asset.id));
    } else draw();
  });
  return <canvas ref={ref} className="wave" />;
}

// ---------- one clip ----------

type Drag = { mode: 'move' | 'left' | 'right'; id: string; x0: number; y0: number; orig: Clip; trackId: string; moved: boolean; snaps: number[]; others: Clip[]; beats: number[]; own: number[] };

function ClipBox({ project, track, clip, pps, selected, onDown }: { project: Project; track: Track; clip: Clip; pps: number; selected: boolean; onDown: (e: React.PointerEvent, clip: Clip, track: Track, mode: Drag['mode']) => void }) {
  const asset = clip.assetId ? project.assets[clip.assetId] : undefined;
  const width = Math.max(4, clip.duration * pps);
  const found = useMemo(() => momentsOf(project, clip), [project, clip]);
  // Beats too close together to tell apart: only the first of each bar, or none.
  const gap = found.beats.length > 1 ? (found.beats[1].local - found.beats[0].local) * pps : 0;
  const thumb = asset && (asset.type === 'video' || asset.type === 'image') ? `url("${thumbUrl(project.id, asset.id)}")` : undefined;
  return (
    <div
      className={`clip ${clip.type}${selected ? ' selected' : ''}${asset?.missing ? ' missing' : ''}`}
      style={{ left: clip.start * pps, width }}
      onPointerDown={(e) => onDown(e, clip, track, 'move')}
      title={`${clip.name || clip.type} — ${fmt(clip.start)} → ${fmt(clipEnd(clip))}`}
    >
      {thumb && <div className="strip" style={{ backgroundImage: thumb }} />}
      {clip.transition && <div className="tx-mark" style={{ width: Math.max(6, clip.transition.duration * pps) }} title={clip.transition.kind} />}
      {asset && clip.type === 'audio' && <Wave project={project} asset={asset} clip={clip} pps={pps} />}
      {clip.motion?.keys?.map((k, i) => {
        const at = keyLocal(clip, k.at);
        return at >= 0 && at <= clip.duration && <i key={i} className="key-mark" style={{ left: at * pps }} />;
      })}
      {gap * 4 > 5 && found.beats.map((b, i) => (b.strong || gap > 5) && <i key={'b' + i} className={'beat-mark' + (b.strong ? ' strong' : '')} style={{ left: b.local * pps }} />)}
      {found.bangs.map((b, i) => <i key={'s' + i} className={'bang-mark' + (b.sure ? '' : ' maybe')} style={{ left: b.local * pps }} />)}
      <span className="name">{clip.type === 'text' ? clip.text : clip.name || clip.type}</span>
      <i className="grip l" onPointerDown={(e) => onDown(e, clip, track, 'left')} />
      <i className="grip r" onPointerDown={(e) => onDown(e, clip, track, 'right')} />
    </div>
  );
}

function Playhead({ pps }: { pps: number }) {
  const time = useStore((s) => s.time);
  return <div className="playhead" style={{ transform: `translateX(${time * pps}px)` }} />;
}

// ---------- the timeline ----------

export function Timeline() {
  const t = useT();
  const project = useStore((s) => s.project)!;
  const pps = useStore((s) => s.pxPerSec);
  const selection = useStore((s) => s.selection);
  const playing = useStore((s) => s.playing);
  const canUndo = useStore((s) => s.canUndo);
  const canRedo = useStore((s) => s.canRedo);
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const duration = projectDuration(project);
  const total = Math.max(duration + 8, 30) * pps;

  // Keep the playhead in view while playing.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = scroller.current;
      if (el) {
        const x = getState().time * getState().pxPerSec;
        if (x > el.scrollLeft + el.clientWidth - HEAD - 80 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 120);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && getState().pxPerSec === 60 && duration > 0) fitTimeline(el.clientWidth);
  }, [project.id]);

  const timeAt = (clientX: number) => {
    const el = scroller.current!;
    const rect = el.getBoundingClientRect();
    return Math.max(0, (clientX - rect.left - HEAD + el.scrollLeft) / getState().pxPerSec);
  };

  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    pause();
    seek(timeAt(e.clientX));
    const move = (ev: PointerEvent) => seek(timeAt(ev.clientX));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onClipDown = (e: React.PointerEvent, clip: Clip, track: Track, mode: Drag['mode']) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const sel = getState().selection;
    if (e.shiftKey || e.ctrlKey || e.metaKey) setState({ selection: sel.includes(clip.id) ? sel.filter((i) => i !== clip.id) : [...sel, clip.id] });
    else if (!sel.includes(clip.id)) setState({ selection: groupIds(getState().project!, clip.id) }); // a card is picked whole
    const p = getState().project!;
    // Moving one of several selected clips moves them all (an end card, or clips picked with Shift).
    const together = mode === 'move' ? getState().selection.filter((id) => id !== clip.id) : [];
    const others = together.map((id) => findClip(p, id)?.clip).filter((c): c is Clip => !!c).map((c) => ({ ...c }));
    const snaps = [0, getState().time];
    const beats: number[] = [];
    for (const tr of p.tracks) for (const c of tr.clips) if (c.id !== clip.id && !together.includes(c.id)) {
      snaps.push(c.start, clipEnd(c));
      // Where they are too close together on the screen, only the first of each bar.
      const found = momentsOf(p, c).beats;
      const close = found.length > 1 && (found[1].at - found[0].at) * getState().pxPerSec < 16;
      beats.push(...found.filter((b) => b.strong || !close).map((b) => b.at));
    }
    // A shot inside the clip that is moved lands on a beat too.
    const own = beats.length && mode === 'move' ? momentsOf(p, clip).bangs.filter((b) => b.sure).map((b) => b.local) : [];
    drag.current = { mode, id: clip.id, x0: e.clientX, y0: e.clientY, orig: { ...clip }, trackId: track.id, moved: false, snaps, others, beats, own };
    const move = (ev: PointerEvent) => onDrag(ev);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      drag.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onDrag = (ev: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = ev.clientX - d.x0;
    if (!d.moved) {
      if (Math.abs(dx) < 3 && Math.abs(ev.clientY - d.y0) < 8) return;
      d.moved = true;
      pushHistory();
    }
    const scale = getState().pxPerSec;
    const near = 7 / scale;
    const snap = (v: number, to = [...d.snaps, ...d.beats]) => {
      if (ev.altKey) return v;
      let best = v;
      let dist = near;
      for (const s of to) if (Math.abs(s - v) < dist) ((best = s), (dist = Math.abs(s - v)));
      return best;
    };
    const o = d.orig;
    const delta = dx / scale;
    edit(
      (p) => {
        if (d.mode === 'move') {
          let start = Math.max(0, o.start + delta);
          // To the edge of another clip or the playhead; else a shot in it to a beat; else its own edges to a beat.
          const edges = (to: number[]) => {
            const a = snap(start, to);
            const b = snap(start + o.duration, to);
            return a !== start ? a : b !== start + o.duration ? b - o.duration : null;
          };
          const shot = () => {
            const l = d.own.find((x) => snap(start + x, d.beats) !== start + x);
            return l == null ? null : snap(start + l, d.beats) - l;
          };
          start = Math.max(0, edges(d.snaps) ?? shot() ?? edges(d.beats) ?? start);
          // Which row is the pointer over? Move there if it holds the same kind of clip.
          const rows = scroller.current!.querySelectorAll<HTMLElement>('.row');
          let target: string | undefined;
          rows.forEach((r) => {
            const rect = r.getBoundingClientRect();
            if (ev.clientY >= rect.top && ev.clientY < rect.bottom) target = r.dataset.track;
          });
          const kind = o.type === 'audio' ? 'audio' : 'visual';
          const dest = !d.others.length && target && p.tracks.find((tr) => tr.id === target && tr.kind === kind) ? target : undefined;
          // Several clips keep their distances; none goes before 0.
          const earliest = Math.min(o.start, ...d.others.map((c) => c.start));
          const shift = Math.max(start - o.start, -earliest);
          updateClip(p, d.id, { start: Math.max(0, o.start + shift), track: dest });
          for (const c of d.others) updateClip(p, c.id, { start: Math.max(0, c.start + shift) });
        } else if (d.mode === 'left') {
          const end = o.start + o.duration;
          let start = snap(Math.min(end - 0.1, Math.max(0, o.start + delta)));
          const media = o.type === 'video' || o.type === 'audio';
          if (media) start = Math.max(start, o.start + localAt(o, 0));
          const patch: any = { start, duration: end - start };
          if (media) patch.in = Math.max(0, sourceAt(o, start - o.start));
          else if (o.motion?.keys) patch.motion = shiftKeys(o.motion, o.start - start);
          updateClip(p, d.id, patch);
        } else {
          const end = snap(Math.max(o.start + 0.1, o.start + o.duration + delta));
          updateClip(p, d.id, { duration: end - o.start });
        }
      },
      { history: false },
    );
  };

  const onDrop = (e: React.DragEvent) => {
    const assetId = e.dataTransfer.getData('text/montaz-asset');
    if (!assetId) return;
    e.preventDefault();
    const row = (e.target as HTMLElement).closest<HTMLElement>('.row');
    const start = timeAt(e.clientX);
    edit((p) => {
      const asset = p.assets[assetId];
      if (!asset) return;
      const kind = asset.type === 'audio' ? 'audio' : 'visual';
      const tr = row && p.tracks.find((x) => x.id === row.dataset.track && x.kind === kind);
      const c = addClip(p, { assetId, start }, tr ? tr.id : undefined);
      setTimeout(() => setState({ selection: [c.id] }));
    });
  };

  // Ruler ticks
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  const step = steps.find((s) => s * pps >= 64) || 600;
  const ticks: number[] = [];
  for (let x = 0; x * pps <= total; x += step) ticks.push(Math.round(x * 100) / 100);

  const toggle = (id: string, key: 'muted' | 'hidden') => edit((p) => {
    const tr = p.tracks.find((x) => x.id === id)!;
    tr[key] = !tr[key];
  });

  return (
    <div className="timeline">
      <div className="tl-tools">
        <button className="icon" title={t('Undo') + ' (Ctrl+Z)'} disabled={!canUndo} onClick={undo}><Icon name="undo" /></button>
        <button className="icon" title={t('Redo') + ' (Ctrl+Shift+Z)'} disabled={!canRedo} onClick={redo}><Icon name="redo" /></button>
        <span className="sep" />
        <button className="icon" title={t('Split at playhead (S)')} onClick={splitAtPlayhead}><Icon name="split" /></button>
        <button className="icon" title={t('Delete (Del) — Shift+Del closes the gap')} disabled={!selection.length} onClick={(e) => deleteSelection(e.shiftKey)}><Icon name="trash" /></button>
        <span className="grow" />
        <button className="icon" title={t('Fit timeline')} onClick={() => scroller.current && fitTimeline(scroller.current.clientWidth)}><Icon name="fit" /></button>
        <input className="zoom" type="range" min={Math.log(4)} max={Math.log(300)} step={0.01} value={Math.log(pps)} onChange={(e) => setState({ pxPerSec: Math.exp(parseFloat(e.target.value)) })} aria-label="Zoom" />
      </div>
      <div
        className="tl-scroll"
        ref={scroller}
        onDragOver={(e) => e.dataTransfer.types.includes('text/montaz-asset') && e.preventDefault()}
        onDrop={onDrop}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) setState({ pxPerSec: Math.max(4, Math.min(300, pps * (e.deltaY < 0 ? 1.15 : 0.87))) });
        }}
      >
        <div className="tl-inner" style={{ width: total + HEAD, height: RULER + project.tracks.length * ROW }}>
          <div className="ruler" style={{ marginLeft: HEAD, width: total, height: RULER }} onPointerDown={scrub}>
            {ticks.map((x) => (
              <span key={x} style={{ left: x * pps }}>{step < 1 ? x.toFixed(1) : fmt(x).replace(/\.0$/, '')}</span>
            ))}
          </div>
          <div className="corner" style={{ width: HEAD, height: RULER }} />
          {project.tracks.map((track, i) => (
            <div key={track.id} className={`row ${track.kind}${track.muted || track.hidden ? ' off' : ''}`} data-track={track.id} style={{ top: RULER + i * ROW, height: ROW, width: total + HEAD }}>
              <div className="label" style={{ width: HEAD }}>
                <b>{track.id}</b>
                <span>{track.name}</span>
                {track.kind === 'visual' ? (
                  <button className="mini" onClick={() => toggle(track.id, 'hidden')} aria-label="hide"><Icon name={track.hidden ? 'eyeOff' : 'eye'} size={13} /></button>
                ) : (
                  <button className="mini" onClick={() => toggle(track.id, 'muted')} aria-label="mute"><Icon name={track.muted ? 'soundOff' : 'sound'} size={13} /></button>
                )}
              </div>
              <div
                className="lane"
                style={{ left: HEAD, width: total }}
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    setState({ selection: [] });
                    scrub(e);
                  }
                }}
              >
                {track.clips.map((clip) => (
                  <ClipBox key={clip.id} project={project} track={track} clip={clip} pps={pps} selected={selection.includes(clip.id)} onDown={onClipDown} />
                ))}
              </div>
            </div>
          ))}
          <div className="ph-wrap" style={{ left: HEAD, height: RULER + project.tracks.length * ROW }}>
            <Playhead pps={pps} />
          </div>
        </div>
      </div>
    </div>
  );
}
