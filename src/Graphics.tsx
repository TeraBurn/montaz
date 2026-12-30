// The ready graphics in the window: the panel where one is picked, and its fields once it is on the timeline.
// What there is and what each can take comes from shared/graphics.js.
import { useEffect, useMemo, useRef, useState } from 'react';
import { GraphicEl } from './Stage';
import { edit, getState, seek, setState, useStore } from './store';
import type { Clip, Project } from './types';
import { Color, Field, Icon, Num, Slider, useT } from './ui';
import { addClip, updateClip } from '../shared/model.js';
import { PIECES, PIECE_GROUPS, pieceValues, samplePiece } from '../shared/graphics.js';
import { iconSvg, pieceProblem } from '../shared/graphics-draw.js';
import { ICONS } from '../shared/icon-data.js';

type Piece = NonNullable<Clip['piece']>;
type Pair = [string, string];
interface FieldDef {
  type: 'text' | 'lines' | 'number' | 'colour' | 'choice' | 'icon' | 'check';
  name: Pair;
  value?: string | number | boolean;
  hint?: Pair;
  options?: Record<string, Pair>;
  min?: number;
  max?: number;
  step?: number;
}
interface PieceDef { name: Pair; group: string; duration: number; track?: string; fields: Record<string, FieldDef> }
const pieces = PIECES as unknown as Record<string, PieceDef>;

/** Picks the person's language from a pair of texts. */
function usePair() {
  const lang = useStore((s) => s.lang);
  return (p: Pair) => p[lang === 'el' ? 1 : 0];
}

/** The track for a new graphic: the piece's own, or the first one above it that is free for as long as it lasts. */
function freeTrack(p: Project, first: string, start: number, duration: number) {
  for (let n = Number(first.slice(1)); n < 20; n++) {
    const track = p.tracks.find((t) => t.id === `V${n}`);
    if (!track || !track.clips.some((c) => c.start < start + duration - 0.001 && c.start + c.duration > start + 0.001)) return `V${n}`;
  }
  return first;
}

function addPiece(id: string) {
  edit((p) => {
    const { time, lang } = getState();
    const c = addClip(p, { type: 'graphic', piece: samplePiece(id, lang === 'el'), start: time, name: pieces[id].name[lang === 'el' ? 1 : 0] }, freeTrack(p, pieces[id].track || 'V2', time, pieces[id].duration));
    // Its first moment is empty, because it only begins to come in: go to where it can be seen.
    setTimeout(() => {
      setState({ selection: [c.id] });
      if (!getState().playing) seek(c.start + restOf(id));
    });
  });
}

/** The moment that shows best what a piece is. */
const restOf = (id: string) => pieces[id].duration * (id === 'countdown' ? 0.3 : id === 'confetti' ? 0.25 : 0.6);

/** A piece in small: still, and moving while the pointer is on it. Drawn only once it has been scrolled into view. */
function Sample({ id }: { id: string }) {
  const greek = useStore((s) => s.lang === 'el');
  const box = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  const { duration, fields } = pieces[id];
  const rest = restOf(id);
  const [time, setTime] = useState(rest);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      setWidth(box.current?.clientWidth || 0);
    });
    if (box.current) seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    if (!moving) return setTime(rest);
    const from = performance.now();
    let frame = 0;
    const step = () => {
      setTime(((performance.now() - from) / 1000) % duration);
      frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [moving, duration, rest]);
  // The words are larger than on the picture: this one is as wide as a thumb.
  const clip = useMemo(() => ({ id: `sample-${id}`, type: 'graphic', start: 0, duration, piece: { ...samplePiece(id, greek), ...('size' in fields ? { size: fields.place && fields.sub ? 2.2 : 1.6 } : {}) } }) as Clip, [id, greek, duration, fields]);
  return (
    <span ref={box} className="sample" onPointerEnter={() => setMoving(true)} onPointerLeave={() => setMoving(false)}>
      {width > 0 && <GraphicEl clip={clip} local={time} width={width} height={(width * 9) / 16} />}
    </span>
  );
}

const SAMPLE_GRAPHIC = `<style>
  .tag { position:absolute; left:6vw; bottom:24vh; padding:2.4vw 4vw; border-radius:2vw;
         background:#0e7490; color:#fff; font:700 5vw 'Manrope Variable', system-ui, sans-serif;
         animation: in .5s cubic-bezier(.2,.9,.3,1.2) both; }
  @keyframes in { from { opacity:0; transform:translateY(6vh) scale(.9); } }
</style>
<div class="tag">Motion graphic</div>`;

export function GraphicsPanel() {
  const t = useT();
  const say = usePair();
  return (
    <div className="panel-body">
      <p className="hint">{t('Click one to put it at the playhead; its words and colours are on the right.')}</p>
      {Object.entries(PIECE_GROUPS as unknown as Record<string, Pair>).map(([group, name]) => (
        <div key={group}>
          <h4>{say(name)}</h4>
          <div className="samples">
            {Object.keys(pieces).filter((id) => pieces[id].group === group).map((id) => (
              <button key={id} onClick={() => addPiece(id)}><Sample id={id} /><b>{say(pieces[id].name)}</b></button>
            ))}
          </div>
        </div>
      ))}
      <h4>{t('Your own (HTML)')}</h4>
      <button className="block" onClick={() => edit((p) => {
        const c = addClip(p, { type: 'graphic', html: SAMPLE_GRAPHIC, start: getState().time, duration: 4, name: 'Graphic' }, 'V2');
        setTimeout(() => setState({ selection: [c.id] }));
      })}>
        <Icon name="plus" /> {t('Motion graphic (HTML)')}
      </button>
    </div>
  );
}

function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const say = usePair();
  const [open, setOpen] = useState(false);
  const all = ICONS as unknown as Record<string, [string, string, string]>;
  const svg = (n: string) => ({ __html: iconSvg(n, `p-${n}-`) });
  return (
    <div className="icon-picker">
      <button onClick={() => setOpen(!open)}>
        {value ? <><i dangerouslySetInnerHTML={svg(value)} /> {say([all[value][0], all[value][1]])}</> : t('None')}
      </button>
      {open && (
        <div className="icons">
          <button className={value ? '' : 'on'} title={t('None')} onClick={() => (onChange(''), setOpen(false))}>—</button>
          {Object.keys(all).map((n) => <button key={n} className={n === value ? 'on' : ''} title={say([all[n][0], all[n][1]])} onClick={() => (onChange(n), setOpen(false))} dangerouslySetInnerHTML={svg(n)} />)}
        </div>
      )}
    </div>
  );
}

/** The fields of a ready graphic on the timeline. */
export function PieceInspector({ clip }: { clip: Clip }) {
  const t = useT();
  const say = usePair();
  const piece = clip.piece as Piece;
  const def = pieces[piece.id];
  const values = pieceValues(piece) as Record<string, any> | null;
  if (!def || !values) return <p className="hint">{t('This graphic comes from a newer Montaz: update to see it.')}</p>;
  const set = (k: string, v: string | number | boolean) => edit((p) => void updateClip(p, clip.id, { piece: { [k]: v } }), { key: `${clip.id}piece${k}` });
  const wrong = pieceProblem(piece) as { code: string; field: string; names?: string[] } | null;
  const control = (k: string, f: FieldDef) => {
    if (f.type === 'number') return (f.max! - f.min! <= 40 ? <Slider value={values[k]} min={f.min} max={f.max} step={f.step} onChange={(v) => set(k, v)} /> : <Num value={values[k]} min={f.min} max={f.max} step={f.step} digits={3} onChange={(v) => set(k, v)} />);
    if (f.type === 'colour') return <Colour value={values[k]} onChange={(v) => set(k, v)} />;
    if (f.type === 'choice') return <select value={values[k]} onChange={(e) => set(k, e.target.value)}>{Object.entries(f.options!).map(([o, n]) => <option key={o} value={o}>{say(n)}</option>)}</select>;
    return <input type="text" value={values[k]} onChange={(e) => set(k, e.target.value)} />;
  };
  return (
    <>
      <h4>{say(def.name)}</h4>
      {Object.entries(def.fields).map(([k, f]) => {
        const hint = wrong?.field === k && (
          <p className="hint error">
            {wrong.code === 'places' ? `${t('The map does not know')}: ${wrong.names!.join(', ')}.` : wrong.code === 'off' ? `${t('Outside the map')}: ${wrong.names!.join(', ')}.` : wrong.code === 'rows' ? t('No row with a number yet.') : t('Nothing is written here yet.')}
          </p>
        );
        if (f.type === 'check') return <label key={k} className="check"><input type="checkbox" checked={values[k]} onChange={(e) => set(k, e.target.checked)} /> {say(f.name)}</label>;
        if (f.type === 'icon') return <div key={k} className="field"><span>{say(f.name)}</span><IconPicker value={values[k]} onChange={(v) => set(k, v)} /></div>;
        if (f.type === 'lines') {
          return (
            <div key={k}>
              <Field label={say(f.name)} wide><textarea rows={4} value={values[k]} onChange={(e) => set(k, e.target.value)} /></Field>
              {hint}
              <p className="hint">{say(f.hint!)}</p>
            </div>
          );
        }
        return <div key={k}><Field label={say(f.name)}>{control(k, f)}</Field>{hint}</div>;
      })}
    </>
  );
}

/** A colour that is written: only one that is whole changes the graphic. */
function Colour({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <Color value={draft} onChange={(v) => {
    setDraft(v);
    if (CSS.supports('color', v)) onChange(v);
  }} />;
}
