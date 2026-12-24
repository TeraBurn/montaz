import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, desktop, thumbUrl, type Dropped } from './api';
import { Stage } from './Stage';
import { closeProject, edit, fail, getState, pause, play, pushHistory, redo, replaceProject, seek, setState, toast, togglePlay, undo, useStore } from './store';
import { exportSubtitles, importSubtitlesFile, openProjectFile, saveCopy, saveNow, showProjectFolder } from './files';
import { Timeline, deleteSelection, splitAtPlayhead } from './Timeline';
import { UpdatePill } from './Updates';
import { changeLight, useLights } from './light';
import type { Asset, Clip, Grade, NoiseReport, Project, Repairs } from './types';
import { Color, Field, Icon, Num, Slider, fmt, useT } from './ui';
import { CAPTION_PRESETS, CAPTION_PRESET_NOTES, FONTS, FORMATS, TEXT_PRESETS, TRANSITIONS, TRANSITION_TYPES, addClip, captionLines, duplicateClips, findClip, formatOf, groupIds, pictureRect, projectDuration, rewriteWords, setFormat, rampClip, trackTransitions, motionHere, placeClip, transformAt, updateClip } from '../shared/model.js';
import { RAMP_MAX, RAMP_MIN, localAt, rampMoment, sourceAt, speedAtSource } from '../shared/speed.js';
import { keyLocal } from '../shared/motion.js';
import { listenedTo, momentsOf } from '../shared/moments.js';
import { onUntouched, recipeOf, sameRecipe } from '../shared/repair.js';
import { onOriginal, smoothState } from '../shared/smooth.js';
import { GRADE } from '../shared/colour.js';
import { CLEAN_PRESETS } from '../shared/clean.js';
import { ClaudeButton } from './Status';
import { AskPanel } from './Ask';
import { progressText, readyToTranscribe, useWhisperProgress } from './Transcription';

// ---------- preview ----------

/** Layers that fill the whole frame: a background picture or video, the water, a darkening. */
function fillsFrame(clip: Clip) {
  if (clip.type === 'graphic') return true;
  return (clip.type === 'image' || clip.type === 'video') && (clip.fit || 'cover') === 'cover' && (clip.scale ?? 1) >= 0.98;
}

/** The clips under a point of the preview, the ones to pick first first. */
function layersAt(x: number, y: number): string[] {
  const p = getState().project!;
  const ids: string[] = [];
  for (const el of document.elementsFromPoint(x, y)) {
    const hit = (el as HTMLElement).closest?.<HTMLElement>('#stage [data-clip-id]');
    const id = hit?.dataset.clipId;
    if (id && !ids.includes(id)) ids.push(id);
  }
  const back = ids.filter((id) => { const f = findClip(p, id); return !f || fillsFrame(f.clip); });
  return [...ids.filter((id) => !back.includes(id)), ...back];
}

function focusClipText() {
  const el = document.getElementById('clip-text') as HTMLTextAreaElement | null;
  if (el) (el.focus(), el.select());
}

/** A corner handle on the selected layer: drag it to make the layer bigger or smaller. */
function SizeHandle({ k, id, time }: { k: number; id: string; time: number }) {
  const t = useT();
  const project = useStore((s) => s.project)!;
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const found = findClip(project, id);
  const type = found?.clip.type;
  const sizable = !!found && (type === 'text' || type === 'ring' || type === 'lottie' || ((type === 'image' || type === 'video') && !fillsFrame(found.clip)));
  useLayoutEffect(() => {
    const stage = document.getElementById('stage');
    const els = stage ? Array.from(stage.querySelectorAll<HTMLElement>(`[data-clip-id="${CSS.escape(id)}"]`)) : [];
    const el = els.find((x) => getComputedStyle(x).visibility !== 'hidden');
    if (!stage || !el || !sizable) return setBox(null);
    const s = stage.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const next = { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
    setBox((b) => (b && Math.abs(b.x - next.x) + Math.abs(b.y - next.y) + Math.abs(b.w - next.w) + Math.abs(b.h - next.h) < 0.5 ? b : next));
  }, [project, time, k, id, sizable]);
  if (!box || !found) return null;
  const size = 16 / k;
  const onDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const c = found.clip;
    const stage = document.getElementById('stage')!.getBoundingClientRect();
    const cx = stage.left + (box.x + box.w / 2) * k;
    const cy = stage.top + (box.y + box.h / 2) * k;
    const d0 = Math.max(4, Math.hypot(e.clientX - cx, e.clientY - cy));
    const o = { scale: transformAt(c, time - c.start).scale, rx: c.rx ?? 0.08, ry: c.ry ?? c.rx ?? 0.08 };
    let moved = false;
    const move = (ev: PointerEvent) => {
      const f = Math.max(0.05, Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0);
      if (!moved) (moved = true, pushHistory());
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      edit((p) => void (c.type === 'ring' ? updateClip(p, c.id, { rx: r3(o.rx * f), ry: r3(o.ry * f) }) : placeClip(p, c.id, time, { scale: r3(o.scale * f) })), { history: false });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div
      className="size-handle"
      title={t('Drag to resize')}
      onPointerDown={onDown}
      style={{ position: 'absolute', left: box.x + box.w - size / 2, top: box.y + box.h - size / 2, width: size, height: size, borderWidth: 2 / k, zIndex: 20 }}
    />
  );
}

function Preview() {
  const project = useStore((s) => s.project)!;
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.playing);
  const selection = useStore((s) => s.selection);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 400, h: 300 });
  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const k = Math.max(0.02, Math.min((size.w - 24) / project.width, (size.h - 24) / project.height));
  const duration = projectDuration(project);

  // Click a layer to select it, drag to move it. Layers that fill the frame (water, background, darkening) are
  // picked only where nothing else is; Alt+click goes one layer deeper. A block (an end card) is picked whole;
  // double-click picks one part of it.
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const ids = layersAt(e.clientX, e.clientY);
    if (!ids.length) return setState({ selection: [] });
    const p0 = getState().project!;
    const sel0 = getState().selection;
    let id = ids[0];
    if (e.altKey && sel0.length) id = ids[(ids.indexOf(sel0[0]) + 1) % ids.length];
    else if (sel0.includes(id) === false) {
      // Keep a part that was picked by double-click while it is dragged again.
      const inside = ids.find((x) => sel0.length === 1 && x === sel0[0]);
      if (inside) id = inside;
    }
    const keepPart = sel0.length === 1 && sel0[0] === id;
    let selection: string[];
    if (e.shiftKey) selection = sel0.includes(id) ? sel0.filter((x) => x !== id) : [...sel0, id];
    else if (sel0.includes(id) && sel0.length > 1) selection = sel0;
    else selection = keepPart ? [id] : groupIds(p0, id);
    setState({ selection });
    if (e.shiftKey) return;
    // In a block, the backdrop and darkening stay put; only its texts and pictures move.
    const moving = selection.map((sid) => findClip(p0, sid)).filter((f): f is NonNullable<typeof f> => !!f && f.clip.type !== 'audio' && (selection.length === 1 || !fillsFrame(f.clip)));
    if (!moving.length) return;
    const single = moving.length === 1 ? moving[0].clip : null;
    // One that moves through points is where it is seen now, and changes there.
    const now = getState().time;
    const orig = new Map(moving.map(({ clip: c }) => [c.id, c.motion?.keys ? transformAt(c, now - c.start) : { x: c.x ?? 0.5, y: c.y ?? 0.5 }]));
    // A ring sits on a picture: it moves in that picture's own fractions (its drawn size on the canvas).
    let kx = 1;
    let ky = 1;
    if (single?.type === 'ring' && single.target) {
      const host = findClip(p0, single.target)?.clip;
      const asset = host?.assetId ? p0.assets[host.assetId] : undefined;
      if (host && asset) {
        const r = pictureRect(asset, host.fit, p0.width, p0.height);
        kx = ((p0.width / r.w) / (host.scale || 1)) * (host.flip ? -1 : 1);
        ky = (p0.height / r.h) / (host.scale || 1);
      }
    }
    const x0 = e.clientX;
    const y0 = e.clientY;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / k / project.width;
      const dy = (ev.clientY - y0) / k / project.height;
      if (!moved) {
        if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
        moved = true;
        pushHistory();
      }
      edit((p) => {
        for (const [cid, o] of orig) {
          const ring = single?.type === 'ring';
          let x = o.x + dx * (ring ? kx : 1);
          let y = o.y + dy * (ring ? ky : 1);
          if (!ev.altKey && single && !ring) {
            if (Math.abs(x - 0.5) < 0.012) x = 0.5;
            if (Math.abs(y - 0.5) < 0.012) y = 0.5;
          }
          placeClip(p, cid, now, { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
        }
      }, { history: false });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const onDouble = (e: React.MouseEvent) => {
    const ids = layersAt(e.clientX, e.clientY);
    if (!ids.length) return;
    setState({ selection: [ids[0]] });
    if (findClip(getState().project!, ids[0])?.clip.type === 'text') setTimeout(() => focusClipText());
  };

  return (
    <div className="preview">
      <div className="canvas-box" ref={box}>
        <div style={{ width: project.width * k, height: project.height * k }} className="canvas-frame">
          <div style={{ transform: `scale(${k})`, transformOrigin: '0 0', width: project.width, height: project.height, position: 'relative' }} onPointerDown={onDown} onDoubleClick={onDouble}>
            <Stage project={project} time={time} playing={playing} selection={selection} />
            {!playing && selection.length === 1 && <SizeHandle k={k} id={selection[0]} time={time} />}
          </div>
        </div>
      </div>
      <div className="transport">
        <button className="icon" onClick={() => (pause(), seek(0))} aria-label="start"><Icon name="start" /></button>
        <button className="play" onClick={togglePlay} aria-label={playing ? 'pause' : 'play'}><Icon name={playing ? 'pause' : 'play'} size={18} /></button>
        <span className="time">{fmt(time)} <i>/ {fmt(duration)}</i></span>
        <span className="grow" />
        <Lights project={project} />
        <span className="dim">{project.width}×{project.height} · {project.fps} fps</span>
      </div>
    </div>
  );
}

/** Says that a light copy is being made for the preview, or that it could not be. */
function Lights({ project }: { project: Project }) {
  const t = useT();
  const all = Object.entries(useLights()).filter(([id]) => project.assets[id]);
  const going = all.filter(([, c]) => c.state === 'making' || c.state === 'waiting');
  const [id, c] = going.find(([, x]) => x.state === 'making') || going[0] || all.find(([, x]) => x.state === 'failed') || [];
  if (!id || !c) return null;
  const name = project.assets[id].name;
  if (c.state === 'failed') return <span className="lights error" title={c.error}>{t('This file cannot be played here')}: {name}</span>;
  return (
    <span className="lights" title={t('This computer cannot play the file smoothly by itself. A small copy is made for the preview; the export uses the original.')}>
      <i className="live" />{Math.round(c.progress * 100)}%{going.length > 1 ? ` (+${going.length - 1})` : ''}
      <button className="link" onClick={() => changeLight(id, { drop: true })}>{t('Stop')}</button> · {t('Preparing the preview of')} <b>{name}</b>
    </span>
  );
}

// ---------- left panels ----------

async function importFiles(project: Project, files: File[] | null) {
  try {
    let res: Awaited<ReturnType<typeof api.importPaths>> | undefined;
    if (files) {
      const paths = desktop ? files.map((f) => desktop!.pathForFile(f)).filter(Boolean) : [];
      if (paths.length === files.length && paths.length) res = await api.importPaths(project.id, paths);
      else for (const f of files) res = await api.upload(project.id, f);
    } else {
      const paths = await api.native<string[]>('pickFiles');
      if (!paths.length) return;
      res = await api.importPaths(project.id, paths);
    }
    if (res) replaceProject(res.project);
    const bad = res?.skipped || [];
    if (bad.length) toast(`${bad.map((x) => x.file.split(/[\\/]/).pop()).join(', ')}: ${bad[0].why}`, 'error');
  } catch (e) {
    fail(e);
  }
}

function MediaPanel({ project }: { project: Project }) {
  const t = useT();
  const native = useStore((s) => s.native);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const assets = Object.values(project.assets);
  const working = useWhisperProgress(!!busy);
  const add = (a: Asset) => a.type !== 'lut' && edit((p) => {
    const c = addClip(p, { assetId: a.id, start: 'end' });
    setTimeout(() => setState({ selection: [c.id] }));
  });
  const transcribe = async (a: Asset) => {
    if (!(await readyToTranscribe(t).catch(() => true))) return;
    setBusy(a.id);
    try {
      const { project: p } = await api.transcribe(project.id, a.id);
      replaceProject(p, t('Transcribed'));
    } catch (e) {
      fail(e);
    }
    setBusy('');
  };
  return (
    <div
      className="panel-body"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        importFiles(project, Array.from(e.dataTransfer.files));
      }}
    >
      <button className="primary block" onClick={() => (native.includes('pickFiles') ? importFiles(project, null) : input.current?.click())}>
        <Icon name="plus" /> {t('Import media')}
      </button>
      <input ref={input} type="file" multiple hidden accept="video/*,audio/*,image/*,.json,.lottie,.cube" onChange={(e) => e.target.files && importFiles(project, Array.from(e.target.files))} />
      {!assets.length && <p className="hint">{t('Drop videos, images, audio or Lottie animations here, or use Import.')}</p>}
      <div className="assets">
        {assets.map((a) => (
          <div key={a.id} className={'asset' + (a.missing ? ' missing' : '')} draggable={a.type !== 'lut'} onDragStart={(e) => e.dataTransfer.setData('text/montaz-asset', a.id)} onDoubleClick={() => add(a)} title={a.path}>
            <div className="thumb">
              {a.type === 'audio' ? <Icon name="sound" size={22} /> : a.type === 'lottie' ? <Icon name="anim" size={22} /> : a.type === 'lut' ? <i className="lut" /> : <img src={thumbUrl(project.id, a.id)} loading="lazy" draggable={false} />}
              {a.duration > 0 && <em>{fmt(a.duration)}</em>}
            </div>
            <div className="meta">
              <b>{a.name}</b>
              <span>
                {a.type === 'lut' ? <i>{t('LUT: choose it under Colour')}</i> : <button className="link" onClick={() => add(a)}>{t('Add to timeline')}</button>}
                {(a.type === 'audio' || a.hasAudio) && (a.transcript ? <i className="ok">✓ {a.transcript.words.length} {t('words')}</i> : <button className="link" disabled={busy === a.id} onClick={() => transcribe(a)}>{busy === a.id ? progressText(working, t) || '…' : t('Transcribe')}</button>)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const SAMPLE_GRAPHIC = `<style>
  .tag { position:absolute; left:6vw; bottom:24vh; padding:2.4vw 4vw; border-radius:2vw;
         background:#0e7490; color:#fff; font:700 5vw 'Manrope Variable', system-ui, sans-serif;
         animation: in .5s cubic-bezier(.2,.9,.3,1.2) both; }
  @keyframes in { from { opacity:0; transform:translateY(6vh) scale(.9); } }
</style>
<div class="tag">Motion graphic</div>`;

function TextPanel() {
  const t = useT();
  const own = useStore((s) => s.project?.styles);
  const add = (preset: string, label: string, y: number, track = 'V2') => edit((p) => {
    const c = addClip(p, { type: 'text', text: label, preset, start: getState().time, duration: 3, y }, track);
    setTimeout(() => setState({ selection: [c.id] }));
  });
  const ownY = (name: string) => (name.startsWith('label') ? 0.2 : name === 'headline' ? 0.15 : name === 'latin' ? 0.62 : 0.55);
  const names: Record<string, [string, number]> = { title: ['Title', 0.3], subtitle: ['Subtitle', 0.42], label: ['Label', 0.2], lowerThird: ['Lower third', 0.8], serif: ['Serif', 0.3] };
  return (
    <div className="panel-body">
      {own && Object.keys(own).length > 0 && <>
        <h4>{t("This video's styles")}</h4>
        <div className="styles-row">
          {Object.entries(own).map(([name, st]) => <StyleButton key={name} label={t(st.label || name)} style={st.style} onClick={() => add(name, t(st.label || name), ownY(name), name.startsWith('label') ? 'V6' : 'V5')} />)}
        </div>
      </>}
      <h4>{t('Add text')}</h4>
      <div className="presets">
        {Object.keys(TEXT_PRESETS).map((k) => {
          const s = (TEXT_PRESETS as any)[k];
          return (
            <button key={k} onClick={() => add(k, t(names[k][0]), names[k][1])} style={{ fontFamily: `"${s.fontFamily}"`, fontWeight: s.fontWeight }}>
              <span style={{ background: s.background, color: s.background ? s.color : undefined, padding: s.background ? '2px 8px' : 0, borderRadius: 4 }}>{t(names[k][0])}</span>
            </button>
          );
        })}
      </div>
      <h4>{t('Motion graphic (HTML)')}</h4>
      <button className="block" onClick={() => edit((p) => {
        const c = addClip(p, { type: 'graphic', html: SAMPLE_GRAPHIC, start: getState().time, duration: 4, name: 'Graphic' }, 'V2');
        setTimeout(() => setState({ selection: [c.id] }));
      })}>
        <Icon name="plus" /> {t('Motion graphic (HTML)')}
      </button>
    </div>
  );
}

function CaptionsPanel({ project }: { project: Project }) {
  const t = useT();
  const cap = project.captions;
  const native = useStore((s) => s.native);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(-1);
  const srtInput = useRef<HTMLInputElement>(null);
  const set = (patch: Record<string, any>, key = 'cap') => edit((p) => Object.assign(p.captions, patch), { key });
  const lines = captionLines(project) as { start: number; text: string; words: { text: string; assetId: string; index: number }[] }[];
  const pending = Object.values(project.assets).filter((a) => !a.transcript && (a.type === 'audio' || a.hasAudio) && project.tracks.some((tr) => tr.id !== 'A2' && tr.clips.some((c) => c.assetId === a.id)));
  const working = useWhisperProgress(busy);
  const transcribeAll = async () => {
    if (!(await readyToTranscribe(t).catch(() => true))) return;
    setBusy(true);
    try {
      let p = project;
      for (const a of pending) p = (await api.transcribe(project.id, a.id)).project;
      replaceProject(p, t('Transcribed'));
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  return (
    <div className="panel-body">
      <label className="check big"><input type="checkbox" checked={cap.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> {t('Show captions')}</label>
      <div className="cap-presets">
        {Object.keys(CAPTION_PRESETS).map((k) => {
          const s = (CAPTION_PRESETS as any)[k];
          return (
            <button key={k} className={cap.preset === k ? 'on' : ''} title={t((CAPTION_PRESET_NOTES as any)[k])}
              onClick={() => set({ highlightStyle: 'color', wordPop: false, shadow: false, background: '', maxWords: 4, maxChars: 24, y: 0.76, ...s, preset: k })}>
              <span style={{ fontFamily: `"${s.fontFamily}"`, fontWeight: s.fontWeight, color: s.color, background: s.background || undefined, WebkitTextStroke: s.strokeWidth ? `1px ${s.stroke}` : undefined, textTransform: s.uppercase ? 'uppercase' : undefined }}>
                {k === 'word' ? 'Aa' : 'Aa '}{k !== 'word' && <b style={{ color: s.highlight && s.highlightStyle !== 'box' ? s.highlight : undefined, background: s.highlightStyle === 'box' ? s.highlight : undefined, borderRadius: 3, padding: s.highlightStyle === 'box' ? '0 3px' : 0 }}>Bb</b>}
              </span>
              <i>{k}</i>
            </button>
          );
        })}
      </div>
      <Field label={t('Mode')}>
        <select value={cap.mode} onChange={(e) => set({ mode: e.target.value })}>
          <option value="highlight">{t('Highlight the spoken word')}</option>
          <option value="reveal">{t('Words appear as they are spoken')}</option>
          <option value="plain">{t('Plain lines')}</option>
          <option value="word">{t('One word at a time')}</option>
        </select>
      </Field>
      {(cap.mode === 'highlight' || cap.mode === 'reveal') && (
        <Field label={t('Highlight as')}>
          <select value={cap.highlightStyle || 'color'} onChange={(e) => set({ highlightStyle: e.target.value })}>
            <option value="color">{t('Coloured word')}</option>
            <option value="box">{t('Word on a box')}</option>
          </select>
        </Field>
      )}
      <label className="check"><input type="checkbox" checked={!!cap.wordPop} onChange={(e) => set({ wordPop: e.target.checked })} /> {t('The spoken word pops')}</label>
      <Field label={t('Font')}><select value={cap.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>{FONTS.map((f: string) => <option key={f} value={f}>{f.replace(' Variable', '')}</option>)}</select></Field>
      <Field label={t('Position')}><Slider value={cap.y} min={0.05} max={0.95} onChange={(v) => set({ y: v })} /></Field>
      <Field label={t('Size')}><Slider value={cap.fontSize || 64} min={24} max={160} step={1} onChange={(v) => set({ fontSize: v })} /></Field>
      <Field label={t('Words per line')}><Slider value={cap.maxWords} min={1} max={8} step={1} onChange={(v) => set({ maxWords: v, maxChars: v * 7 })} /></Field>
      <Field label={t('Colour')}><Color value={cap.color || '#ffffff'} onChange={(v) => set({ color: v })} /></Field>
      <Field label={t('Highlight')}><Color value={cap.highlight || ''} allowNone onChange={(v) => set({ highlight: v })} /></Field>
      <Field label={t('Outline')}><Color value={cap.stroke || ''} allowNone onChange={(v) => set({ stroke: v, strokeWidth: v ? cap.strokeWidth || 8 : 0 })} /></Field>
      <label className="check"><input type="checkbox" checked={!!cap.uppercase} onChange={(e) => set({ uppercase: e.target.checked })} /> {t('Capitals')}</label>
      <label className="check"><input type="checkbox" checked={!!cap.shadow} onChange={(e) => set({ shadow: e.target.checked })} /> {t('Shadow')}</label>
      <Field label={t('Box')}><Color value={cap.background || ''} allowNone onChange={(v) => set({ background: v })} /></Field>
      {pending.length > 0 && <button className="block" disabled={busy} onClick={transcribeAll}><Icon name="mic" /> {busy ? progressText(working, t) || '…' : t('Transcribe everything on the timeline')}</button>}
      <h4>{t('Subtitle files')}</h4>
      <div className="chips">
        <button onClick={() => exportSubtitles('srt')} title={t('For YouTube, Vimeo, Facebook and video players')}>SRT</button>
        <button onClick={() => exportSubtitles('vtt')} title={t('For web pages')}>VTT</button>
        <button onClick={() => exportSubtitles('txt')} title={t('The transcript as plain text')}>{t('Text')}</button>
        <button onClick={() => (native.includes('pickOpen') ? importSubtitlesFile() : srtInput.current?.click())}><Icon name="plus" size={12} /> {t('Import SRT')}</button>
      </div>
      <input ref={srtInput} type="file" hidden accept=".srt,.vtt" onChange={(e) => e.target.files?.[0] && importSubtitlesFile(e.target.files[0])} />
      {!lines.length && <p className="hint">{t('Captions come from the transcript of the clips on the timeline. Transcribe your clips, or generate a voiceover (it comes with timings).')}</p>}
      {lines.length > 0 && <p className="hint">{t('Click a line to jump to it. Double-click to correct its words.')}</p>}
      <div className="lines">
        {lines.map((l, i) =>
          editing === i ? (
            <textarea key={i} autoFocus rows={2} defaultValue={l.words.map((w) => w.text).join(' ')}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditing(-1);
                if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), (e.target as HTMLTextAreaElement).blur());
              }}
              onBlur={(e) => {
                const text = e.target.value.trim();
                setEditing(-1);
                if (text !== l.words.map((w) => w.text).join(' ')) edit((p) => void rewriteWords(p, l.words, text));
              }} />
          ) : (
            <button key={i} onClick={() => (pause(), seek(l.start + 0.01))} onDoubleClick={() => setEditing(i)}><i>{fmt(l.start)}</i> {l.text}</button>
          ),
        )}
      </div>
    </div>
  );
}

let voiceCache: { id: string; name: string; description: string; language: string }[] | null = null;

function VoicePanel({ project }: { project: Project }) {
  const t = useT();
  const config = useStore((s) => s.config)!;
  const [voices, setVoices] = useState(voiceCache);
  const [voice, setVoice] = useState(config.defaultVoiceId);
  const [model, setModel] = useState(config.ttsModel || 'eleven_multilingual_v2');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [kind, setKind] = useState('sfx');
  const [prompt, setPrompt] = useState('');
  const [seconds, setSeconds] = useState(5);
  useEffect(() => {
    if (!config.hasElevenLabsKey || voiceCache) return;
    api.voices().then((r) => {
      voiceCache = r.voices;
      setVoices(r.voices);
      if (!voice && r.voices[0]) setVoice(r.voices[0].id);
    }).catch(fail);
  }, [config.hasElevenLabsKey]);
  if (!config.hasElevenLabsKey) {
    return (
      <div className="panel-body">
        <p className="hint">{t('Add your ElevenLabs API key in Settings to generate voiceovers, transcripts, music and sound effects.')}</p>
        <button className="primary block" onClick={() => setState({ dialog: 'settings' })}><Icon name="gear" /> {t('Open settings')}</button>
      </div>
    );
  }
  const speak = async () => {
    setBusy('tts');
    try {
      const r = await api.tts(project.id, { text, voiceId: voice, modelId: model, start: getState().time > 0.05 ? getState().time : 'end' });
      replaceProject(r.project);
      setText('');
    } catch (e) {
      fail(e);
    }
    setBusy('');
  };
  const sound = async () => {
    setBusy('sound');
    try {
      const r = await api.sound(project.id, { kind, prompt, duration: seconds });
      replaceProject(r.project);
      edit((p) => addClip(p, { assetId: r.asset.id, start: getState().time, volume: kind === 'music' ? 0.15 : 0.8 }, kind === 'music' ? 'A2' : 'A3'));
      setPrompt('');
    } catch (e) {
      fail(e);
    }
    setBusy('');
  };
  return (
    <div className="panel-body">
      <h4>{t('Voice-over')}</h4>
      <Field label={t('Voice')} wide>
        <select value={voice} onChange={(e) => setVoice(e.target.value)}>
          {!voices && <option>{t('Loading voices…')}</option>}
          {voices?.map((v) => <option key={v.id} value={v.id}>{v.name}{v.description ? ` — ${v.description}` : ''}</option>)}
        </select>
      </Field>
      {voice && voice !== config.defaultVoiceId && (
        <button className="link" onClick={() => api.setConfig({ defaultVoiceId: voice, defaultVoiceName: voices?.find((v) => v.id === voice)?.name || '', ttsModel: model }).then((r) => setState({ config: r.config }))}>{t('Set as default voice')}</button>
      )}
      <Field label={t('Model')} wide>
        <select value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="eleven_multilingual_v2">Multilingual v2</option>
          <option value="eleven_v3">Eleven v3</option>
          <option value="eleven_flash_v2_5">Flash v2.5</option>
          <option value="eleven_v4">Eleven v4</option>
        </select>
      </Field>
      <textarea rows={7} value={text} placeholder={t('Write what the voice should say…')} onChange={(e) => setText(e.target.value)} />
      <button className="primary block" disabled={!text.trim() || !voice || !!busy} onClick={speak}><Icon name="mic" /> {busy === 'tts' ? t('Generating…') : t('Generate voiceover')}</button>
      <h4>{t('Sound effect or music')}</h4>
      <Field label={t('Mode')}><select value={kind} onChange={(e) => (setKind(e.target.value), setSeconds(e.target.value === 'music' ? 30 : 5))}><option value="sfx">{t('Sound effect')}</option><option value="music">{t('Music')}</option></select></Field>
      <Field label={t('Seconds')}><Num value={seconds} step={1} min={1} max={kind === 'music' ? 600 : 30} onChange={setSeconds} /></Field>
      <textarea rows={3} value={prompt} placeholder={t('Describe the sound…')} onChange={(e) => setPrompt(e.target.value)} />
      <button className="block" disabled={!prompt.trim() || !!busy} onClick={sound}>{busy === 'sound' ? t('Generating…') : t('Generate')}</button>
    </div>
  );
}

function HistoryPanel({ project }: { project: Project }) {
  const t = useT();
  const [versions, setVersions] = useState<{ id: string; time: string; source: string; label: string }[] | null>(null);
  useEffect(() => {
    api.versions(project.id).then((r) => setVersions(r.versions)).catch(fail);
  }, [project.id, project.rev]);
  const restore = async (id: string) => {
    try {
      replaceProject((await api.restore(project.id, id)).project);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <div className="panel-body">
      <p className="hint">{t('Every change is kept. Pick a version to go back to it.')}</p>
      {versions && !versions.length && <p className="hint">{t('No versions yet.')}</p>}
      <div className="versions">
        {versions?.map((v) => (
          <div key={v.id}>
            <span className={'badge ' + v.source}>{v.source === 'ai' ? 'AI' : '•'}</span>
            <div><b>{v.label}</b><i>{new Date(v.time).toLocaleString()}</i></div>
            <button className="link" onClick={() => restore(v.id)}>{t('Restore')}</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- inspector ----------

const ANIM_LABELS: Record<string, string> = { none: 'None', fade: 'Fade', pop: 'Pop', chip: 'Label (rises and grows)', rise: 'Headline (rises)', 'slide-up': 'Slide up', typewriter: 'Typewriter' };

/** A button that shows a text style the way it looks. */
function StyleButton({ label, style, on, onClick }: { label: string; style: Record<string, any>; on?: boolean; onClick: () => void }) {
  const boxed = !!style.background;
  return (
    <button className={on ? 'on' : ''} onClick={onClick} title={label} style={{ fontFamily: `"${style.fontFamily}"`, fontWeight: style.fontWeight, fontStyle: style.italic ? 'italic' : undefined }}>
      <span style={{ background: style.background, color: boxed ? style.color : undefined, padding: boxed ? '2px 9px' : 0, borderRadius: boxed ? 999 : 0, display: 'inline-block' }}>{label}</span>
    </button>
  );
}

/** Several clips that make one block (an end card): their texts, and their time as one piece. */
function BlockInspector({ project, ids }: { project: Project; ids: string[] }) {
  const t = useT();
  const clips = ids.map((id) => findClip(project, id)?.clip).filter((c): c is Clip => !!c);
  const start = Math.min(...clips.map((c) => c.start));
  const end = Math.max(...clips.map((c) => c.start + c.duration));
  const texts = clips.filter((c) => c.type === 'text').sort((a, b) => (a.y ?? 0.5) - (b.y ?? 0.5));
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return (
    <div className="inspector">
      <h3>{t('Card')}</h3>
      <p className="hint">{t('One click picks the whole card: drag it on the picture or on the timeline. Double-click a part to change only that part.')}</p>
      {texts.map((c) => (
        <div key={c.id} className="block-text">
          <label className="hint">{c.name}</label>
          <textarea rows={(c.text || '').split('\n').length} value={c.text} onChange={(e) => edit((p) => void updateClip(p, c.id, { text: e.target.value }), { key: c.id + 'text' })} />
        </div>
      ))}
      <Field label={t('Start')}><Num value={r3(start)} min={0} onChange={(v) => edit((p) => { for (const c of clips) updateClip(p, c.id, { start: r3(c.start + v - start) }); })} /></Field>
      <Field label={t('Duration')}><Num value={r3(end - start)} min={0.5} onChange={(v) => edit((p) => { for (const c of clips) updateClip(p, c.id, { duration: r3(Math.max(0.3, start + v - c.start)) }); })} /></Field>
      <h4>{t('Parts')}</h4>
      <div className="parts">{clips.map((c) => <button key={c.id} onClick={() => setState({ selection: [c.id] })}>{c.name}</button>)}</div>
      <button onClick={() => edit((p) => { for (const c of clips) updateClip(p, c.id, { group: '' }); })}>{t('Break apart')}</button>
    </div>
  );
}

const TRANSITION_LABELS: Record<string, string> = {
  crossfade: 'Crossfade',
  dip: 'Through black',
  'dip-white': 'Through white',
  'slide-left': 'Push left',
  'slide-right': 'Push right',
  'slide-up': 'Push up',
  'slide-down': 'Push down',
  'wipe-left': 'Wipe left',
  'wipe-right': 'Wipe right',
  'wipe-up': 'Wipe up',
  'wipe-down': 'Wipe down',
  zoom: 'Zoom',
};

/** The transition into a clip from the one before it on its track. */
function TransitionPicker({ project, clip }: { project: Project; clip: Clip }) {
  const t = useT();
  const track = findClip(project, clip.id)?.track;
  const joined = !!track && trackTransitions(track).into.has(clip.id);
  const before = !!track && track.clips.some((o: Clip) => o !== clip && Math.abs(o.start + o.duration - clip.start) < 0.05 && o.start < clip.start);
  const set = (transition: any) => edit((p) => void updateClip(p, clip.id, { transition }), { key: clip.id + 'transition' });
  return (
    <>
      <h4>{t('Transition')}</h4>
      <Field label={t('From the clip before')}>
        <select value={clip.transition?.kind || 'none'} onChange={(e) => set(e.target.value === 'none' ? null : { kind: e.target.value, duration: clip.transition?.duration ?? 0.5 })}>
          <option value="none">{t('None (cut)')}</option>
          {Object.keys(TRANSITIONS).map((k) => <option key={k} value={k}>{t(TRANSITION_LABELS[k] || k)}</option>)}
        </select>
      </Field>
      {clip.transition && <Field label={t('Length')}><Num value={clip.transition.duration} min={0.1} max={3} step={0.1} onChange={(v) => set({ kind: clip.transition!.kind, duration: v })} /></Field>}
      {clip.transition && !joined && <p className="hint">{before ? t('The clip before it cannot take part in a transition (text or a ring).') : t('No clip ends where this one starts on the same track, so there is nothing to mix with: move this clip right after another.')}</p>}
    </>
  );
}

function Inspector({ project }: { project: Project }) {
  const t = useT();
  const selection = useStore((s) => s.selection);
  const g = selection.length > 1 ? findClip(project, selection[0])?.clip.group : undefined;
  if (g && selection.every((id) => findClip(project, id)?.clip.group === g)) return <BlockInspector project={project} ids={selection} />;
  const found = selection.length === 1 ? findClip(project, selection[0]) : null;
  if (!found) {
    return (
      <div className="inspector">
        <h3>{t('Project')}</h3>
        <Field label={t('Name')} wide><input type="text" value={project.name} onChange={(e) => edit((p) => void (p.name = e.target.value), { key: 'name' })} /></Field>
        <Field label={t('Format')}>
          <select value={formatOf(project)} onChange={(e) => edit((p) => void setFormat(p, e.target.value))}>
            {Object.keys(FORMATS).map((f) => <option key={f}>{f}</option>)}
            {!(formatOf(project) in FORMATS) && <option>{formatOf(project)}</option>}
          </select>
        </Field>
        <Field label={t('Frame rate')}><select value={project.fps} onChange={(e) => edit((p) => void (p.fps = Number(e.target.value)))}>{[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}</select></Field>
        <Field label={t('Background')}><Color value={project.background} onChange={(v) => edit((p) => void (p.background = v), { key: 'bg' })} /></Field>
        <p className="hint">{t('Select a clip to edit it.')}</p>
      </div>
    );
  }
  const c: Clip = found.clip;
  const asset = c.assetId ? project.assets[c.assetId] : undefined;
  const set = (patch: Record<string, any>, key = Object.keys(patch).join()) => edit((p) => void updateClip(p, c.id, patch), { key: c.id + key });
  const style = (patch: Record<string, any>) => set({ style: patch }, 'style' + Object.keys(patch).join());
  const media = c.type === 'video' || c.type === 'audio';
  const visual = c.type !== 'audio';
  const s = c.style || {};
  const motions: Record<string, any> = {
    None: null,
    'Zoom in': { from: { scale: c.scale ?? 1 }, to: { scale: (c.scale ?? 1) * 1.18 } },
    'Zoom out': { from: { scale: (c.scale ?? 1) * 1.18 }, to: { scale: c.scale ?? 1 } },
    'Pan right': { from: { x: 0.46, scale: 1.12 }, to: { x: 0.54, scale: 1.12 } },
    'Pan left': { from: { x: 0.54, scale: 1.12 }, to: { x: 0.46, scale: 1.12 } },
  };
  return (
    <div className="inspector">
      <h3>{t('Clip')} · <i>{c.type}</i></h3>
      {asset && <p className="hint ellipsis" title={asset.path}>{asset.name}</p>}
      {c.type === 'text' && <textarea id="clip-text" rows={3} value={c.text} onChange={(e) => set({ text: e.target.value }, 'text')} />}
      {c.type === 'text' && project.styles && Object.keys(project.styles).length > 0 && (
        <div className="styles-row">
          {Object.entries(project.styles).map(([name, st]) => (
            <StyleButton key={name} label={t(st.label || name)} style={st.style} on={c.preset === name} onClick={() => {
              // Between labels the size stays; to a headline or a name the style's own size comes with it.
              const keep = name.startsWith('label') && (c.preset || '').startsWith('label') ? { fontSize: s.fontSize, padding: s.padding, radius: s.radius } : {};
              edit((p) => void updateClip(p, c.id, { preset: name, style: keep, ...(st.opacity != null ? { opacity: st.opacity } : {}) }));
            }} />
          ))}
        </div>
      )}
      <Field label={t('Start')}><Num value={c.start} min={0} onChange={(v) => set({ start: v })} /></Field>
      <Field label={t('Duration')}><Num value={c.duration} min={0.1} onChange={(v) => set({ duration: v })} /></Field>
      {media && <>
        <Field label={t('Source start')}><Num value={c.in || 0} min={0} onChange={(v) => set({ in: v })} /></Field>
        <Field label={t('Speed')}><Num value={c.speed || 1} min={0.25} max={4} step={0.25} onChange={(v) => set({ speed: v })} /></Field>
        <SpeedRamp clip={c} />
        {c.type === 'video' && <SmoothMotion key={`smooth-${c.id}`} project={project} clip={c} />}
        {(c.type === 'audio' || asset?.hasAudio) && <>
          <Field label={t('Volume')}><Slider value={c.volume ?? 1} min={0} max={2} onChange={(v) => set({ volume: v })} /></Field>
          <label className="check"><input type="checkbox" checked={!!c.muted} onChange={(e) => set({ muted: e.target.checked })} /> {t('Mute')}</label>
          <label className="check"><input type="checkbox" checked={c.duck != null} onChange={(e) => set({ duck: e.target.checked ? 0.35 : null })} /> {t('Quieter under speech')}</label>
          {c.duck != null && <Field label={t('Under speech')}><Slider value={c.duck} min={0} max={1} onChange={(v) => set({ duck: v })} /></Field>}
        </>}
      </>}
      {media && <Moments key={`moments-${c.id}`} project={project} clip={c} />}
      {media && (c.type === 'audio' || asset?.hasAudio) && <CleanSound key={asset?.cleanOf || c.assetId} project={project} clip={c} />}
      <Field label={t('Fade in')}><Num value={c.fadeIn || 0} min={0} max={10} onChange={(v) => set({ fadeIn: v })} /></Field>
      <Field label={t('Fade out')}><Num value={c.fadeOut || 0} min={0} max={10} onChange={(v) => set({ fadeOut: v })} /></Field>
      {c.type === 'video' && <RepairPicture key={`repair-${c.id}`} project={project} clip={c} />}
      {visual && <>
        <h4>{t('Position')}</h4>
        <Place clip={c} />
        <Field label={t('Rotation')}><Slider value={c.rotation || 0} min={-180} max={180} step={1} onChange={(v) => set({ rotation: v })} /></Field>
        <Field label={t('Opacity')}><Slider value={c.opacity ?? 1} onChange={(v) => set({ opacity: v })} /></Field>
      </>}
      {c.type === 'ring' && <>
        <h4>{t('Ring')}</h4>
        <p className="hint">{t('Drag the ring on the picture to move it.')}</p>
        <Field label={t('Width')}><Slider value={c.rx ?? 0.08} min={0.01} max={0.5} step={0.005} onChange={(v) => set({ rx: v })} /></Field>
        <Field label={t('Height')}><Slider value={c.ry ?? c.rx ?? 0.08} min={0.01} max={0.5} step={0.005} onChange={(v) => set({ ry: v })} /></Field>
        <Field label={t('Colour')}><Color value={c.color || '#ffcf4a'} onChange={(v) => set({ color: v })} /></Field>
        <Field label={t('Line')}><Slider value={c.strokeWidth ?? 8} min={2} max={24} step={1} onChange={(v) => set({ strokeWidth: v })} /></Field>
        <label className="check"><input type="checkbox" checked={!!c.dashed} onChange={(e) => set({ dashed: e.target.checked })} /> {t('Dashed')}</label>
      </>}
      {c.type === 'image' && <>
        <h4>{t('Picture')}</h4>
        <Field label={t('Swim')}><Slider value={c.swim || 0} min={0} max={1.5} step={0.05} onChange={(v) => set({ swim: v })} /></Field>
        <label className="check"><input type="checkbox" checked={!!c.flip} onChange={(e) => set({ flip: e.target.checked })} /> {t('Mirror')}</label>
        <label className="check"><input type="checkbox" checked={!!c.shadow} onChange={(e) => set({ shadow: e.target.checked })} /> {t('Shadow')}</label>
      </>}
      {c.type === 'lottie' && <>
        <h4>{t('Lottie animation')}</h4>
        <Field label={t('Speed')}><Num value={c.speed || 1} min={0.25} max={4} step={0.25} onChange={(v) => set({ speed: v })} /></Field>
        <label className="check"><input type="checkbox" checked={!!c.loop} onChange={(e) => set({ loop: e.target.checked })} /> {t('Loop')}</label>
        <Field label={t('Fit')}><select value={c.fit || 'contain'} onChange={(e) => set({ fit: e.target.value })}><option value="contain">{t('Whole picture')}</option><option value="cover">{t('Fill (crop)')}</option></select></Field>
      </>}
      {(c.type === 'video' || c.type === 'image') && <>
        <Field label={t('Fit')}><select value={c.fit || 'cover'} onChange={(e) => set({ fit: e.target.value })}><option value="cover">{t('Fill (crop)')}</option><option value="contain">{t('Whole picture')}</option></select></Field>
        <Field label={t('Corners')}><Num value={c.radius || 0} min={0} step={4} onChange={(v) => set({ radius: v })} /></Field>
        <h4>{t('Motion')}</h4>
        <div className="chips">
          {Object.keys(motions).map((k) => <button key={k} className={(k === 'None') === !c.motion && k === 'None' ? 'on' : ''} onClick={() => edit((p) => void updateClip(p, c.id, { motion: motions[k] }))}>{t(k)}</button>)}
        </div>
        <MotionPath clip={c} />
      </>}
      {(c.type === 'video' || c.type === 'image') && <Colours project={project} clip={c} />}
      {TRANSITION_TYPES.includes(c.type) && <TransitionPicker project={project} clip={c} />}
      {c.type === 'text' && <>
        <h4>{t('Style')}</h4>
        <Field label={t('Font')}><select value={s.fontFamily} onChange={(e) => style({ fontFamily: e.target.value })}>{FONTS.map((f: string) => <option key={f} value={f}>{f.replace(' Variable', '')}</option>)}</select></Field>
        <Field label={t('Size')}><Slider value={s.fontSize || 64} min={16} max={300} step={1} onChange={(v) => style({ fontSize: v })} /></Field>
        <Field label={t('Weight')}><Slider value={s.fontWeight || 700} min={200} max={900} step={100} onChange={(v) => style({ fontWeight: v })} /></Field>
        <Field label={t('Colour')}><Color value={s.color || '#ffffff'} onChange={(v) => style({ color: v })} /></Field>
        <Field label={t('Outline')}><Color value={s.stroke || ''} allowNone onChange={(v) => style({ stroke: v, strokeWidth: v ? s.strokeWidth || 8 : 0 })} /></Field>
        <Field label={t('Box')}><Color value={s.background || ''} allowNone onChange={(v) => style({ background: v })} /></Field>
        <Field label={t('Align')}><select value={s.align || 'center'} onChange={(e) => style({ align: e.target.value })}><option>left</option><option>center</option><option>right</option></select></Field>
        <Field label={t('Animation')}><select value={c.anim || 'fade'} onChange={(e) => set({ anim: e.target.value })}>{['none', 'fade', 'pop', 'chip', 'rise', 'slide-up', 'typewriter'].map((a) => <option key={a} value={a}>{t(ANIM_LABELS[a] || a)}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={!!s.shadow} onChange={(e) => style({ shadow: e.target.checked })} /> {t('Shadow')}</label>
        <label className="check"><input type="checkbox" checked={!!s.uppercase} onChange={(e) => style({ uppercase: e.target.checked })} /> {t('Capitals')}</label>
        <label className="check"><input type="checkbox" checked={!!s.italic} onChange={(e) => style({ italic: e.target.checked })} /> {t('Italic')}</label>
      </>}
      {c.type === 'graphic' && <>
        <h4>HTML</h4>
        <textarea className="code" rows={14} spellCheck={false} value={c.html} onChange={(e) => set({ html: e.target.value }, 'html')} />
      </>}
    </div>
  );
}

// ---------- speed along a clip ----------

/** Place and size: of the whole clip, or at the playhead for one that moves through points. */
function Place({ clip }: { clip: Clip }) {
  const t = useT();
  const time = useStore((s) => (clip.motion?.keys ? s.time : 0));
  const at = clip.motion?.keys ? transformAt(clip, Math.min(clip.duration, Math.max(0, time - clip.start))) : { x: clip.x ?? 0.5, y: clip.y ?? 0.5, scale: clip.scale ?? 1 };
  const set = (patch: Record<string, number>) => edit((p) => void placeClip(p, clip.id, time, patch), { key: clip.id + 'place' + Object.keys(patch).join() });
  return <>
    <Field label="X"><Slider value={at.x} min={-0.5} max={1.5} onChange={(v) => set({ x: v })} /></Field>
    <Field label="Y"><Slider value={at.y} min={-0.5} max={1.5} onChange={(v) => set({ y: v })} /></Field>
    <Field label={t('Scale')}><Slider value={at.scale} min={0.05} max={4} onChange={(v) => set({ scale: v })} /></Field>
  </>;
}

/** A picture that moves through several points: add one at the playhead, go to one, take one away. */
function MotionPath({ clip }: { clip: Clip }) {
  const t = useT();
  const keys = clip.motion?.keys || [];
  const time = useStore((s) => (keys.length ? s.time : 0));
  const add = (what: 'point' | 'zoom') => {
    const now = getState().time;
    if (now < clip.start || now > clip.start + clip.duration) return toast(t('Put the playhead on this clip first.'));
    edit((p) => void motionHere(p, clip.id, now, what));
  };
  const remove = (i: number) => edit((p) => void updateClip(p, clip.id, { motion: { ...clip.motion, keys: keys.filter((_, k) => k !== i) } }));
  return (
    <div className="motion-path">
      <div className="chips" style={{ marginTop: 6 }}>
        <button onClick={() => add('zoom')}>{t('Zoom here and back')}</button>
        <button onClick={() => add('point')}>{t('Add motion point')}</button>
      </div>
      {keys.length > 0 && <>
        <div className="key-list">
          {keys.map((k, i) => {
            const at = clip.start + keyLocal(clip, k.at);
            const inside = at >= clip.start - 0.01 && at <= clip.start + clip.duration + 0.01;
            return (
              <span key={i} className={Math.abs(at - time) < 0.06 ? 'on' : ''}>
                <button disabled={!inside} title={t('Go there')} onClick={() => (pause(), seek(Math.min(at, clip.start + clip.duration - 0.001)))}>{fmt(Math.max(0, at))} · {Math.round(k.scale * 100)}%</button>
                <button title={t('Delete')} onClick={() => remove(i)}>×</button>
              </span>
            );
          })}
        </div>
        <p className="hint">{t('Put the playhead at a moment, then drag the picture or change its scale: it is kept for that moment.')}</p>
      </>}
    </div>
  );
}

/** Runs a job that makes a video copy; `progress` is 0–1 while it works, else null. */
function useMaking() {
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress != null;
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => api.making().then((r) => r.progress != null && setProgress((was) => (was == null ? null : r.progress))).catch(() => {}), 700);
    return () => clearInterval(id);
  }, [busy]);
  const run = async (job: () => Promise<void>) => {
    setProgress(0);
    try {
      await job();
    } catch (e) {
      if (!/^Stopped/.test((e as Error).message)) fail(e);
    }
    setProgress(null);
  };
  return { progress, busy, run };
}

/** Loud moments (shots) and the beat of the clip's file: found once, shown on the timeline, a click goes there. */
function Moments({ project, clip }: { project: Project; clip: Clip }) {
  const t = useT();
  const { busy, run } = useMaking();
  const time = useStore((s) => s.time);
  const file = listenedTo(project, clip).asset as Asset | undefined;
  const { bangs, beats, bpm } = momentsOf(project, clip);
  const find = (kind: 'bangs' | 'beats') => run(async () => {
    const r = await api.moments(project.id, [clip.id], kind, !!file?.[kind]);
    replaceProject(r.project, kind === 'beats' ? t('Beat found') : t('Loud moments found'));
  });
  const sound = clip.type === 'audio' || !!file?.hasAudio;
  return (
    <div className="moments">
      <h4>{t('Moments')}</h4>
      <div className="chips">
        <button disabled={busy} onClick={() => find('bangs')}>{t('Find shots')}</button>
        {sound && <button disabled={busy} onClick={() => find('beats')}>{t('Find the beat')}</button>}
        {busy && <button onClick={() => api.stopMaking()}>{t('Stop')}</button>}
      </div>
      {busy && <p className="hint">{t('Listening…')}</p>}
      {file?.bangs && !bangs.length && <p className="hint">{t('No loud moment in this clip.')}</p>}
      {bangs.length > 0 && <div className="key-list">
        {bangs.map((b, i) => (
          <span key={i} className={(Math.abs(b.at - time) < 0.04 ? 'on' : '') + (b.sure ? '' : ' maybe')}>
            <button title={b.sure ? t('Go there') : t('Perhaps something else')} onClick={() => (pause(), seek(b.at))}>{fmt(b.at)}{b.sure ? '' : ' ?'}</button>
          </span>
        ))}
      </div>}
      {file?.beats && <p className="hint">{!file.beats.clear ? t('No clear beat in this sound.') : `${Math.round(bpm || 0)} ${t('beats a minute')}, ${beats.length} ${t('in this clip')}. ${t('Clips stick to them when you drag on the timeline (Alt: freely).')}`}</p>}
    </div>
  );
}

/** Shake, grain, haze and softness put right, in a copy of the part that the clip shows. */
function RepairPicture({ project, clip }: { project: Project; clip: Clip }) {
  const t = useT();
  const { progress, busy, run } = useMaking();
  const [changes, setChanges] = useState<Record<string, string>>({});
  const now = onUntouched(project, clip).repair as Asset['repair'] | null;
  const want = recipeOf(now, changes) as Repairs;
  const changed = !sameRecipe(want, now);
  const parts: [keyof Repairs, string][] = [['steady', t('Shake')], ['denoise', t('Grain')], ['dehaze', t('Haze')], ['sharpen', t('Sharpness')]];
  const levels: [string, string][] = [['off', t('Off')], ['light', t('Light')], ['medium', t('Medium')], ['strong', t('A lot')]];
  const say = (d: Dropped) => d.part === 'denoise' ? t('This clip has hardly any grain.')
    : d.needless ? t('This clip hardly shakes.')
    : t('This clip did not get steadier: something large moves close to the camera, or it is too blurred.');
  const make = (what: Record<string, string>) => run(async () => {
    const r = await api.repair(project.id, [clip.id], what);
    setChanges({});
    const left = r.skipped[0]?.dropped;
    if (left?.length) throw new Error(left.map(say).join(' '));
    if (!r.done.length) return;
    const { lost, dropped } = r.done[0];
    replaceProject(r.project, [
      ...dropped.map(say),
      lost.includes('smooth') ? t('Done. Make the slow motion smooth again.') : lost.includes('clean') ? t('Done. Clean the sound again.') : Object.keys(want).length ? t('The picture is repaired') : t('Original picture'),
    ].join(' '));
  });
  return (
    <div className="repair">
      <h4>{t('Repair the picture')}</h4>
      {parts.map(([part, name]) => (
        <Field key={part} label={name}>
          <div className="chips">
            {levels.map(([id, label]) => <button key={id} className={(want[part] || 'off') === id ? 'on' : ''} disabled={busy} onClick={() => setChanges((was) => ({ ...was, [part]: id }))}>{label}</button>)}
          </div>
        </Field>
      ))}
      <div className="chips">
        {busy ? <><button disabled>{t('Repairing…')} {Math.round(progress! * 100)}%</button><button onClick={() => api.stopMaking()}>{t('Stop')}</button></>
          : <>
            {changed && <button className="primary" onClick={() => make(changes)}>{t('Apply')}</button>}
            {now && <button onClick={() => make({ steady: 'off', denoise: 'off', dehaze: 'off', sharpen: 'off' })}>{t('Original picture')}</button>}
          </>}
      </div>
      {!busy && changed && Object.keys(want).length > 0 && <p className="hint">{t('Montaz makes a repaired copy of the part that this clip shows. It can take a few minutes; the original stays.')}</p>}
      {!busy && !changed && now?.zoom ? <p className="hint">{t('The picture was enlarged to hide its moving edges:')} {now.zoom}%</p> : null}
    </div>
  );
}

/** In-between pictures for a clip that plays slower than its file has pictures for. */
function SmoothMotion({ project, clip }: { project: Project; clip: Clip }) {
  const t = useT();
  const { progress, busy, run } = useMaking();
  const state = smoothState(project, clip) as 'unneeded' | 'off' | 'on' | 'stale';
  const fps = Math.round(onOriginal(project, clip).asset?.fps || 0);
  if (state === 'unneeded' && !busy) return null;
  const make = (mode: 'smooth' | 'original') => run(async () => {
    const r = await api.smooth(project.id, [clip.id], mode);
    replaceProject(r.project, r.done[0]?.lost.includes('clean') ? t('Done. Clean the sound again.') : mode === 'original' ? t('Original slow motion') : t('Slow motion is smooth'));
  });
  return (
    <div className="smooth">
      <p className="hint">
        {state === 'on' ? t('Smooth slow motion: Montaz made the pictures in between, in a copy.')
          : state === 'stale' ? t('The slow part changed since its in-between pictures were made.')
          : `${t('This file has few frames for such slow motion: each picture is shown more than once.')} (${fps} fps)`}
      </p>
      <div className="chips">
        {state !== 'on' && <button disabled={busy} onClick={() => make('smooth')}>{busy ? `${t('Making pictures…')} ${Math.round(progress! * 100)}%` : state === 'stale' ? t('Make them again') : t('Make it smooth')}</button>}
        {busy && <button onClick={() => api.stopMaking()}>{t('Stop')}</button>}
        {!busy && state !== 'off' && <button onClick={() => make('original')}>{t('Original file')}</button>}
      </div>
      {state === 'off' && !busy && <p className="hint">{t('It makes the missing pictures from the movement. It takes a few minutes; best when things move evenly.')}</p>}
    </div>
  );
}

function SpeedRamp({ clip }: { clip: Clip }) {
  const t = useT();
  const ramp = clip.ramp || [];
  const set = (next: { at: number; speed: number }[] | null, key = '') => edit((p) => void rampClip(p, clip.id, next), { key: key && clip.id + 'ramp' + key });
  /** The second of the file under the playhead, or null (with a word about it) when the playhead is elsewhere. */
  const here = () => {
    const local = getState().time - clip.start;
    if (local >= 0 && local <= clip.duration) return sourceAt(clip, local);
    toast(t('Put the playhead on this clip first.'));
    return null;
  };
  const slow = () => {
    const at = here();
    if (at == null) return;
    const next = rampMoment(clip.ramp || null, { at });
    set(next);
    // The clip got longer: the playhead stays on the same picture.
    seek(clip.start + localAt({ ...clip, ramp: next }, at));
  };
  const point = () => {
    const at = here();
    if (at != null) set([...ramp, { at, speed: speedAtSource({ ...clip, speed: 1 }, at) }]);
  };
  return (
    <div className="ramp">
      <div className="chips">
        <button onClick={slow}>{t('Slow motion here')}</button>
        <button onClick={point}>{t('Add speed point')}</button>
        {ramp.length > 0 && <button onClick={() => set(null)}>{t('One speed')}</button>}
      </div>
      {ramp.length > 0 && <div className="ramp-row head"><span>{t('Second of the file')}</span><span>{t('Speed')}</span><span /></div>}
      {ramp.map((q, i) => (
        <div className="ramp-row" key={i}>
          <Num value={q.at} step={0.1} onChange={(v) => set(ramp.map((x, k) => (k === i ? { ...x, at: v } : x)))} />
          <Num value={q.speed} min={RAMP_MIN} max={RAMP_MAX} step={0.05} onChange={(v) => set(ramp.map((x, k) => (k === i ? { ...x, speed: v } : x)), String(i))} />
          <button title={t('Delete')} onClick={() => set(ramp.filter((_, k) => k !== i))}>×</button>
        </div>
      ))}
    </div>
  );
}

// ---------- colour ----------

const COLOURS: [string, string][] = [
  ['exposure', 'Exposure'], ['contrast', 'Contrast'], ['gamma', 'Midtones'], ['shadows', 'Shadows'], ['highlights', 'Highlights'],
  ['black', 'Black point'], ['white', 'White point'], ['saturation', 'Saturation'], ['temperature', 'Temperature'], ['tint', 'Tint'],
];
let copiedGrade: Grade | null = null;

/** Colour correction of one clip, with copy and paste between clips and a LUT file. */
function Colours({ project, clip }: { project: Project; clip: Clip }) {
  const t = useT();
  const [, again] = useState(0);
  const g: Record<string, any> = clip.grade || {};
  const set = (grade: Record<string, any> | null, key = '') => edit((p) => void updateClip(p, clip.id, { grade }), { key: key && clip.id + 'grade' + key });
  const files = Object.values(project.assets).filter((a) => a.type === 'lut');
  const [busy, setBusy] = useState('');
  const others = project.tracks.flatMap((tr) => tr.clips).filter((c) => c.type === 'video' && c.id !== clip.id).map((c) => c.id);
  const match = async (what: string, ids: string[], reference: string | null) => {
    setBusy(what);
    try {
      const r = await api.match(project.id, ids, reference);
      replaceProject(r.project, r.failed.length ? `${t('Colours matched')} (${r.changed}/${r.changed + r.failed.length})` : t('Colours matched'));
    } catch (e) {
      fail(e);
    }
    setBusy('');
  };
  return (
    <>
      <h4>{t('Colour correction')}</h4>
      <div className="chips">
        <button disabled={!!busy} title={t('Measures the picture and sets the numbers below.')} onClick={() => match('auto', [clip.id], null)}>{busy === 'auto' ? t('Measuring…') : t('Automatic')}</button>
        <button disabled={!!busy || !others.length} title={t('Every other video clip takes the look of this one. Their own corrections are replaced.')} onClick={() => match('others', others, clip.id)}>{busy === 'others' ? t('Measuring…') : t('Match the others to this')}</button>
      </div>
      {COLOURS.map(([k, label]) => <Field key={k} label={t(label)}><Slider value={g[k] ?? GRADE[k as keyof typeof GRADE].off} min={GRADE[k as keyof typeof GRADE].min} max={GRADE[k as keyof typeof GRADE].max} onChange={(v) => set({ [k]: v }, k)} /></Field>)}
      <Field label="LUT">
        <select value={g.lut || ''} disabled={!files.length} onChange={(e) => set({ lut: e.target.value || null })}>
          <option value="">{files.length ? t('None') : t('Import a .cube file first')}</option>
          {files.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      {g.lut && <Field label={t('LUT strength')}><Slider value={g.lutAmount ?? 1} onChange={(v) => set({ lutAmount: v }, 'lutAmount')} /></Field>}
      <div className="chips">
        <button disabled={!clip.grade} onClick={() => { copiedGrade = { ...clip.grade }; again((n) => n + 1); }}>{t('Copy colours')}</button>
        <button disabled={!copiedGrade || (!!copiedGrade.lut && !project.assets[copiedGrade.lut])} onClick={() => edit((p) => { updateClip(p, clip.id, { grade: null }); updateClip(p, clip.id, { grade: copiedGrade }); })}>{t('Paste colours')}</button>
        <button disabled={!clip.grade} onClick={() => set(null)}>{t('Original colours')}</button>
      </div>
    </>
  );
}

// ---------- background noise ----------

const FINDING: Record<string, string> = { hum: 'mains hum', hiss: 'hiss', rumble: 'low rumble', crackle: 'crackle and clicks', noise: 'steady noise', clipping: 'recorded too loud (clipping)' };

/** Check a clip's sound for background noise and take it out: a cleaned copy, the original kept. */
function CleanSound({ project, clip }: { project: Project; clip: Clip }) {
  const t = useT();
  const [busy, setBusy] = useState('');
  const [reports, setReports] = useState<NoiseReport[] | null>(null);
  const [wholeTrack, setWholeTrack] = useState(false);
  const asset = clip.assetId ? project.assets[clip.assetId] : undefined;
  const current = asset?.clean || 'original';
  const ids = () => {
    if (!wholeTrack) return [clip.id];
    const track = project.tracks.find((tr) => tr.clips.some((c) => c.id === clip.id));
    return (track?.clips || []).filter((c) => c.type === 'audio' || c.type === 'video').map((c) => c.id);
  };
  const check = async () => {
    setBusy('check');
    try {
      setReports((await api.noise(project.id, ids())).reports);
    } catch (e) {
      fail(e);
    }
    setBusy('');
  };
  const apply = async (preset: string) => {
    if (preset === 'isolate' && !confirm(t('This sends the sound to ElevenLabs. It uses about 1,000 credits a minute of sound. Go on?'))) return;
    setBusy(preset);
    try {
      const r = await api.clean(project.id, ids(), preset);
      replaceProject(r.project, preset === 'original' ? t('Original sound') : t('Sound cleaned'));
      setReports(null);
    } catch (e) {
      fail(e);
    }
    setBusy('');
  };
  const advice = reports?.find((r) => r.advice)?.advice;
  const line = (r: NoiseReport) => {
    if (r.empty) return t('no sound');
    const what = r.findings.map((f) => (f === 'hum' ? `${t(FINDING.hum)} ${r.hum} Hz` : t(FINDING[f] || f)));
    if (!what.length && !r.advice) return `${t('clean')} (${t('noise')} ${Math.round(r.floorDb)} dB)`;
    return `${what.length ? what.join(', ') : t('a faint noise')} · ${t('noise')} ${Math.round(r.floorDb)} dB, ${Math.round(r.snr)} dB ${t('under the voice')}`;
  };
  return (
    <div className="clean-sound">
      <h4>{t('Background noise')}</h4>
      <button className="block" disabled={!!busy} onClick={check}>{busy === 'check' ? t('Listening…') : t('Check for noise')}</button>
      {reports && (
        <div className="noise-report">
          {reports.map((r) => <p key={r.assetId}>{reports.length > 1 && <b>{r.original || r.name}: </b>}{line(r)}{r.clean && <i> · {t('cleaned')}: {t(CLEAN_PRESETS.find((x) => x.id === r.clean)?.label || r.clean)}</i>}</p>)}
          {advice ? <p className="advice">{t('Suggested')}: <b>{t(CLEAN_PRESETS.find((x) => x.id === advice)?.label || advice)}</b></p> : <p className="advice">{t('Nothing to clean.')}</p>}
        </div>
      )}
      <div className="chips">
        {CLEAN_PRESETS.map((pr) => (
          <button key={pr.id} title={t(pr.hint)} className={(current === pr.id ? 'on' : '') + (advice === pr.id ? ' advised' : '')} disabled={!!busy} onClick={() => apply(pr.id)}>
            {busy === pr.id ? '…' : t(pr.label)}
          </button>
        ))}
      </div>
      <label className="check"><input type="checkbox" checked={wholeTrack} onChange={(e) => setWholeTrack(e.target.checked)} /> {t('Every clip on this track')}</label>
      <p className="hint">{t('A cleaned copy is made; the original stays. Original switches back.')}</p>
    </div>
  );
}

function duplicateSelection() {
  const ids = getState().selection;
  if (!ids.length) return;
  edit((p) => {
    const copies = duplicateClips(p, ids);
    setTimeout(() => setState({ selection: copies.map((c: Clip) => c.id) }));
  });
}

// ---------- File menu ----------

function FileMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);
  const item = (label: string, keys: string, run: () => void) => (
    <button onClick={() => (setOpen(false), run())}><span>{t(label)}</span>{keys && <kbd>{keys}</kbd>}</button>
  );
  return (
    <div className="menu" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-expanded={open}><Icon name="folder" /> {t('File')}</button>
      {open && (
        <div className="menu-list" role="menu">
          {item('New project…', '', () => (closeProject(), setState({ dialog: 'new' })))}
          {item('Open project file…', 'Ctrl+O', () => openProjectFile('project'))}
          {item('Open project folder…', '', () => openProjectFile('folder'))}
          <hr />
          {item('Save', 'Ctrl+S', saveNow)}
          {item('Save a copy as… (.montaz with media)', 'Ctrl+Shift+S', () => saveCopy(true))}
          {item('Save a small copy (without media)', '', () => saveCopy(false))}
          <hr />
          {item('Import subtitles (SRT, VTT)…', '', () => importSubtitlesFile())}
          {item('Export subtitles (SRT)…', '', () => exportSubtitles('srt'))}
          {item('Export subtitles (WebVTT)…', '', () => exportSubtitles('vtt'))}
          {item('Export transcript (text)…', '', () => exportSubtitles('txt'))}
          <hr />
          {item('Show project folder', '', showProjectFolder)}
          {item('Keyboard shortcuts', '?', () => setState({ dialog: 'keys' }))}
        </div>
      )}
    </div>
  );
}

export const SHORTCUTS: [string, string][] = [
  ['Space / K', 'Play / pause'],
  ['L', 'Play'],
  ['← / →', 'One frame back / forward (Shift: one second)'],
  ['Home / End', 'Go to start / end'],
  ['S or Ctrl+B', 'Split at the playhead'],
  ['Delete', 'Delete the selection'],
  ['Shift+Delete', 'Delete and close the gap'],
  ['Ctrl+D', 'Duplicate the selected clips'],
  ['Ctrl+A', 'Select all clips'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'],
  ['Ctrl+S', 'Save (and keep a version in History)'],
  ['Ctrl+Shift+S', 'Save a copy as a .montaz file'],
  ['Ctrl+O', 'Open a project file'],
  ['Ctrl+E', 'Export the video'],
  ['Esc', 'Clear the selection'],
  ['?', 'This list'],
];

// ---------- the editor ----------

const PANELS: [string, string, string][] = [['media', 'media', 'Media'], ['text', 'text', 'Text'], ['captions', 'captions', 'Captions'], ['voice', 'voice', 'Voice'], ['ask', 'plug', 'Claude'], ['history', 'history', 'History']];

export function Editor() {
  const t = useT();
  const project = useStore((s) => s.project)!;
  const panel = useStore((s) => s.panel);
  const saveState = useStore((s) => s.saveState);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]') || getState().dialog) return;
      const mod = e.ctrlKey || e.metaKey;
      const step = 1 / (getState().project?.fps || 30);
      const key = e.key.toLowerCase();
      if (e.code === 'Space' || (key === 'k' && !mod)) (e.preventDefault(), togglePlay());
      else if (key === 'l' && !mod) play();
      else if (mod && key === 'z') (e.preventDefault(), e.shiftKey ? redo() : undo());
      else if (mod && key === 'y') (e.preventDefault(), redo());
      else if (mod && key === 's') (e.preventDefault(), e.shiftKey ? saveCopy(true) : saveNow());
      else if (mod && key === 'o') (e.preventDefault(), openProjectFile('project'));
      else if (mod && key === 'e') (e.preventDefault(), projectDuration(getState().project!) > 0 && setState({ dialog: 'export' }));
      else if (mod && key === 'b') (e.preventDefault(), splitAtPlayhead());
      else if (mod && key === 'd') (e.preventDefault(), duplicateSelection());
      else if (mod && key === 'a') (e.preventDefault(), setState({ selection: getState().project!.tracks.flatMap((tr) => tr.clips.map((c) => c.id)) }));
      else if (e.key === '?') setState({ dialog: 'keys' });
      else if (key === 's' && !mod) splitAtPlayhead();
      else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelection(e.shiftKey);
      else if (e.key === 'ArrowLeft') (pause(), seek(getState().time - (e.shiftKey ? 1 : step)));
      else if (e.key === 'ArrowRight') (pause(), seek(getState().time + (e.shiftKey ? 1 : step)));
      else if (e.key === 'Home') (pause(), seek(0));
      else if (e.key === 'End') (pause(), seek(1e9));
      else if (e.key === 'Escape') setState({ selection: [] });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="editor">
      <header className="bar">
        <button className="icon" onClick={closeProject} title={t('Back to projects')}><Icon name="back" /></button>
        <FileMenu />
        <b className="pname">{project.name}</b>
        <span className="dim" title={t('Every change is saved automatically.')}>{saveState === 'saved' ? '✓ ' + t('Saved') : t('Saving…')}</span>
        <span className="grow" />
        <UpdatePill />
        <ClaudeButton compact />
        <button className="icon" onClick={() => setState({ dialog: 'computer' })} title={t('This computer')}><Icon name="chip" /></button>
        <button className="icon" onClick={() => setState({ dialog: 'settings' })} title={t('Settings')}><Icon name="gear" /></button>
        <button className="primary" onClick={() => (projectDuration(project) > 0 ? setState({ dialog: 'export' }) : toast(t('The timeline is empty.')))}><Icon name="download" /> {t('Export')}</button>
      </header>
      <div className="main">
        <aside className="left">
          <nav>
            {PANELS.map(([id, icon, label]) => (
              <button key={id} className={panel === id ? 'on' : ''} onClick={() => setState({ panel: id })}><Icon name={icon} size={18} /><span>{t(label)}</span></button>
            ))}
          </nav>
          {panel === 'media' && <MediaPanel project={project} />}
          {panel === 'text' && <TextPanel />}
          {panel === 'captions' && <CaptionsPanel project={project} />}
          {panel === 'voice' && <VoicePanel project={project} />}
          {panel === 'ask' && <AskPanel project={project} />}
          {panel === 'history' && <HistoryPanel project={project} />}
        </aside>
        <Preview />
        <aside className="right"><Inspector project={project} /></aside>
      </div>
      <Timeline />
    </div>
  );
}
