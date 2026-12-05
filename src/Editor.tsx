import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, desktop, thumbUrl } from './api';
import { Stage } from './Stage';
import { closeProject, edit, fail, getState, pause, play, pushHistory, redo, replaceProject, seek, setState, toast, togglePlay, undo, useStore } from './store';
import { exportSubtitles, importSubtitlesFile, openProjectFile, saveCopy, saveNow, showProjectFolder } from './files';
import { Timeline, deleteSelection, splitAtPlayhead } from './Timeline';
import { UpdatePill } from './Updates';
import type { Asset, Clip, Project } from './types';
import { Color, Field, Icon, Num, Slider, fmt, useT } from './ui';
import { CAPTION_PRESETS, CAPTION_PRESET_NOTES, FONTS, FORMATS, TEXT_PRESETS, addClip, captionLines, duplicateClips, findClip, formatOf, pictureRect, projectDuration, rewriteWords, setFormat, updateClip } from '../shared/model.js';

// ---------- preview ----------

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

  // Click a layer to select it, drag to move it.
  const onDown = (e: React.PointerEvent) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-clip-id]');
    if (!hit) return setState({ selection: [] });
    const id = hit.dataset.clipId!;
    setState({ selection: [id] });
    const found = findClip(getState().project, id);
    if (!found) return;
    const o = { x: found.clip.x ?? 0.5, y: found.clip.y ?? 0.5 };
    // A ring sits on a picture: it moves in that picture's own fractions (its drawn size on the canvas).
    let kx = 1;
    let ky = 1;
    if (found.clip.type === 'ring' && found.clip.target) {
      const host = findClip(getState().project, found.clip.target)?.clip;
      const asset = host?.assetId ? project.assets[host.assetId] : undefined;
      if (host && asset) {
        const r = pictureRect(asset, host.fit, project.width, project.height);
        kx = (project.width / r.w) / (host.scale || 1);
        ky = (project.height / r.h) / (host.scale || 1);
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
      let x = o.x + dx * kx * (found.clip.type === 'ring' && found.clip.target && findClip(getState().project, found.clip.target)?.clip.flip ? -1 : 1);
      let y = o.y + dy * ky;
      if (!ev.altKey && found.clip.type !== 'ring') {
        if (Math.abs(x - 0.5) < 0.012) x = 0.5;
        if (Math.abs(y - 0.5) < 0.012) y = 0.5;
      }
      edit((p) => updateClip(p, id, { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }), { history: false });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="preview">
      <div className="canvas-box" ref={box}>
        <div style={{ width: project.width * k, height: project.height * k }} className="canvas-frame">
          <div style={{ transform: `scale(${k})`, transformOrigin: '0 0', width: project.width, height: project.height }} onPointerDown={onDown}>
            <Stage project={project} time={time} playing={playing} selection={selection} />
          </div>
        </div>
      </div>
      <div className="transport">
        <button className="icon" onClick={() => (pause(), seek(0))} aria-label="start"><Icon name="start" /></button>
        <button className="play" onClick={togglePlay} aria-label={playing ? 'pause' : 'play'}><Icon name={playing ? 'pause' : 'play'} size={18} /></button>
        <span className="time">{fmt(time)} <i>/ {fmt(duration)}</i></span>
        <span className="grow" />
        <span className="dim">{project.width}×{project.height} · {project.fps} fps</span>
      </div>
    </div>
  );
}

// ---------- left panels ----------

async function importFiles(project: Project, files: File[] | null) {
  try {
    let res;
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
  const add = (a: Asset) => edit((p) => {
    const c = addClip(p, { assetId: a.id, start: 'end' });
    setTimeout(() => setState({ selection: [c.id] }));
  });
  const transcribe = async (a: Asset) => {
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
      <input ref={input} type="file" multiple hidden accept="video/*,audio/*,image/*" onChange={(e) => e.target.files && importFiles(project, Array.from(e.target.files))} />
      {!assets.length && <p className="hint">{t('Drop videos, images or audio here, or use Import.')}</p>}
      <div className="assets">
        {assets.map((a) => (
          <div key={a.id} className={'asset' + (a.missing ? ' missing' : '')} draggable onDragStart={(e) => e.dataTransfer.setData('text/montaz-asset', a.id)} onDoubleClick={() => add(a)} title={a.path}>
            <div className="thumb">
              {a.type === 'audio' ? <Icon name="sound" size={22} /> : <img src={thumbUrl(project.id, a.id)} loading="lazy" draggable={false} />}
              {a.duration > 0 && <em>{fmt(a.duration)}</em>}
            </div>
            <div className="meta">
              <b>{a.name}</b>
              <span>
                <button className="link" onClick={() => add(a)}>{t('Add to timeline')}</button>
                {(a.type === 'audio' || a.hasAudio) && (a.transcript ? <i className="ok">✓ {a.transcript.words.length} {t('words')}</i> : <button className="link" disabled={busy === a.id} onClick={() => transcribe(a)}>{busy === a.id ? '…' : t('Transcribe')}</button>)}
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
  const add = (preset: string, label: string, y: number) => edit((p) => {
    const c = addClip(p, { type: 'text', text: label, preset, start: getState().time, duration: 3, y }, 'V2');
    setTimeout(() => setState({ selection: [c.id] }));
  });
  const names: Record<string, [string, number]> = { title: ['Title', 0.3], subtitle: ['Subtitle', 0.42], label: ['Label', 0.2], lowerThird: ['Lower third', 0.8], serif: ['Serif', 0.3] };
  return (
    <div className="panel-body">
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
  const transcribeAll = async () => {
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
      {pending.length > 0 && <button className="block" disabled={busy} onClick={transcribeAll}><Icon name="mic" /> {busy ? '…' : t('Transcribe everything on the timeline')}</button>}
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

function Inspector({ project }: { project: Project }) {
  const t = useT();
  const selection = useStore((s) => s.selection);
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
      {c.type === 'text' && <textarea rows={3} value={c.text} onChange={(e) => set({ text: e.target.value }, 'text')} />}
      <Field label={t('Start')}><Num value={c.start} min={0} onChange={(v) => set({ start: v })} /></Field>
      <Field label={t('Duration')}><Num value={c.duration} min={0.1} onChange={(v) => set({ duration: v })} /></Field>
      {media && <>
        <Field label={t('Source start')}><Num value={c.in || 0} min={0} onChange={(v) => set({ in: v })} /></Field>
        <Field label={t('Speed')}><Num value={c.speed || 1} min={0.25} max={4} step={0.25} onChange={(v) => set({ speed: v })} /></Field>
        {(c.type === 'audio' || asset?.hasAudio) && <>
          <Field label={t('Volume')}><Slider value={c.volume ?? 1} min={0} max={2} onChange={(v) => set({ volume: v })} /></Field>
          <label className="check"><input type="checkbox" checked={!!c.muted} onChange={(e) => set({ muted: e.target.checked })} /> {t('Mute')}</label>
        </>}
      </>}
      <Field label={t('Fade in')}><Num value={c.fadeIn || 0} min={0} max={10} onChange={(v) => set({ fadeIn: v })} /></Field>
      <Field label={t('Fade out')}><Num value={c.fadeOut || 0} min={0} max={10} onChange={(v) => set({ fadeOut: v })} /></Field>
      {visual && <>
        <h4>{t('Position')}</h4>
        <Field label="X"><Slider value={c.x ?? 0.5} min={-0.5} max={1.5} onChange={(v) => set({ x: v })} /></Field>
        <Field label="Y"><Slider value={c.y ?? 0.5} min={-0.5} max={1.5} onChange={(v) => set({ y: v })} /></Field>
        <Field label={t('Scale')}><Slider value={c.scale ?? 1} min={0.05} max={4} onChange={(v) => set({ scale: v })} /></Field>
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
      {(c.type === 'video' || c.type === 'image') && <>
        <Field label={t('Fit')}><select value={c.fit || 'cover'} onChange={(e) => set({ fit: e.target.value })}><option value="cover">{t('Fill (crop)')}</option><option value="contain">{t('Whole picture')}</option></select></Field>
        <Field label={t('Corners')}><Num value={c.radius || 0} min={0} step={4} onChange={(v) => set({ radius: v })} /></Field>
        <h4>{t('Motion')}</h4>
        <div className="chips">
          {Object.keys(motions).map((k) => <button key={k} className={(k === 'None') === !c.motion && k === 'None' ? 'on' : ''} onClick={() => edit((p) => void updateClip(p, c.id, { motion: motions[k] }))}>{t(k)}</button>)}
        </div>
      </>}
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

const PANELS: [string, string, string][] = [['media', 'media', 'Media'], ['text', 'text', 'Text'], ['captions', 'captions', 'Captions'], ['voice', 'voice', 'Voice'], ['history', 'history', 'History']];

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
        <button onClick={() => setState({ dialog: 'connect' })}><Icon name="plug" /> {t('Connect Claude')}</button>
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
          {panel === 'history' && <HistoryPanel project={project} />}
        </aside>
        <Preview />
        <aside className="right"><Inspector project={project} /></aside>
      </div>
      <Timeline />
    </div>
  );
}
