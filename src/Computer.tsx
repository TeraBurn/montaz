// "This computer", a window of its own beside the settings: what the computer has, what it can do with video and how it
// is right now (core/machine.mjs looks). The export window tells time and size with the same words.
import { useEffect, useState } from 'react';
import { api } from './api';
import { fail } from './store';
import type { Computer } from './types';
import { Icon, Modal, useT } from './ui';

const GB = 1024 ** 3;
export const gigabytes = (b: number) => (b >= 1000 * GB ? `${(b / GB / 1024).toFixed(1)} TB` : b >= 10 * GB ? `${Math.round(b / GB)} GB` : b >= GB / 10 ? `${(b / GB).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`);
/** "40 seconds", "1½ minutes", "12 minutes", "1.6 hours" */
export const spell = (s: number, t: (k: string) => string) => {
  if (s < 55) return `${Math.max(5, Math.round(s / 5) * 5)} ${t('seconds')}`;
  if (s >= 5400) return `${(s / 3600).toFixed(1)} ${t('hours')}`;
  const half = s < 570 ? Math.max(2, Math.round(s / 30)) : 2 * Math.round(s / 60); // halves of a minute, up to ten minutes
  if (half === 3) return t('1½ minutes');
  return `${Math.floor(half / 2)}${half % 2 ? '½' : ''} ${t(half === 2 ? 'minute' : 'minutes')}`;
};

const FIT = { all: 'Comfortable with 1080p and 4K videos.', hd: 'Comfortable with 1080p. 4K videos take patience.', small: 'Best with 1080p videos, one long job at a time.' };

function Part({ name, what, now, full }: { name: string; what: string; now?: string; full?: number }) {
  return (
    <div>
      <span>{name}</span>
      <b title={what}>{what}</b>
      {now && <em>{now}</em>}
      {full != null && <i className={full > 0.85 ? 'high' : ''}><u style={{ width: `${Math.round(Math.min(1, full) * 100)}%` }} /></i>}
    </div>
  );
}

export function ComputerDialog({ close }: { close: () => void }) {
  const t = useT();
  const [c, setC] = useState<Computer | null>(null);
  const [looking, setLooking] = useState(true);
  const look = (again: boolean) => {
    setLooking(true);
    api.computer(again).then(setC).catch(fail).finally(() => setLooking(false));
  };
  useEffect(() => look(false), []);
  const care = c ? ([
    c.jobs.length > 0 && t('An export is running now.'),
    !c.jobs.length && c.busy > 0.6 && t('Another program keeps the processor busy: long work will take longer.'),
    c.memory < 2 * GB && t('Little memory is free: close other programs before a long export.'),
    ...c.disks.filter((d) => d.free < 10 * GB).map((d) => `${t('Little room is left on')} ${d.disk}: ${gigabytes(d.free)}.`),
    c.battery && t('It runs on battery, which makes it slower.'),
  ].filter(Boolean) as string[]) : [];
  const h = c?.hardware;
  return (
    <Modal title={t('This computer')} onClose={close} width={520}>
      <div className={'computer' + (looking ? ' looking' : '')}>
        {!c || !h ? <p className="hint">{t('Looking…')}</p> : <>
          <div className="parts">
            <Part name={t('Processor')} what={h.cpu} now={`${h.cores} ${t('cores')} · ${Math.round(c.busy * 100)}% ${t('in use now')}`} full={c.busy} />
            <Part name={t('Memory')} what={gigabytes(h.memory)} now={`${gigabytes(c.memory)} ${t('free now')}`} full={1 - c.memory / h.memory} />
            <Part name={t('Graphics card')} what={h.graphics.join(' + ') || '—'} />
            <Part name={t('Room on disk')} what={c.disks.map((d) => gigabytes(d.free)).join(' · ')} now={`${t('free on')} ${c.disks.map((d) => d.disk).join(' · ')}`} />
          </div>
          <h4>{t('What it can do')}</h4>
          <p><b>{t(FIT[c.fit])}</b></p>
          <table>
            <thead><tr><td>{t('One finished minute is exported in about')}</td><th>{t('plain footage')}</th><th>{t('with titles or graphics')}</th></tr></thead>
            <tbody>{c.can.map((x) => <tr key={x.name}><td>{x.name}</td><td>{spell(x.plain, t)}</td><td>{spell(x.drawn, t)}</td></tr>)}</tbody>
          </table>
          <p className="hint">{t(c.speeds.known ? 'Measured on this computer, from your earlier exports.' : 'A first guess from a short measurement. It becomes exact after your first export.')}</p>
          {care.length ? care.map((x) => <p key={x} className="care">{x}</p>) : <p className="ok">✓ {t('Ready for work.')}</p>}
        </>}
      </div>
      <footer>
        <button onClick={() => look(true)} disabled={looking}><Icon name="chip" /> {looking ? t('Measuring…') : t('Measure again')}</button>
        <button className="primary" onClick={close}>{t('Close')}</button>
      </footer>
    </Modal>
  );
}
