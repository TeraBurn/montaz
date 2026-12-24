// Transcription settings: free on this computer (whisper.cpp) or ElevenLabs, and the one-time download.
import { useEffect, useState } from 'react';
import { api } from './api';
import { fail, getState, setState, useStore } from './store';
import type { WhisperStatus } from './types';
import { Field, Fold, Icon, useT } from './ui';

const mb = (n: number) => Math.round(n / 1e6);

/** While a transcription runs, what the server is doing (a download or the transcription itself). */
export function useWhisperProgress(active: boolean) {
  const [st, setSt] = useState<WhisperStatus | null>(null);
  useEffect(() => {
    if (!active) return setSt(null);
    let live = true;
    const tick = () => api.whisper().then((s) => live && setSt(s)).catch(() => {});
    tick();
    const id = setInterval(tick, 700);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [active]);
  return st;
}

export function progressText(st: WhisperStatus | null, t: (s: string) => string) {
  const p = st?.progress;
  if (!p) return '';
  if (p.stage === 'download') return `${t('Downloading')} ${p.total ? Math.floor((100 * p.done) / p.total) : 0}%`;
  return `${t('Transcribing')} ${p.done}%`;
}

/** Before the first free transcription: say what is downloaded, once, and ask. False when the person says no. */
export async function readyToTranscribe(t: (s: string) => string) {
  const config = getState().config;
  const engine = config?.transcribeEngine || (config?.hasElevenLabsKey ? 'elevenlabs' : 'local');
  if (engine !== 'local') return true;
  const st = await api.whisper();
  const need = (st.program ? 0 : st.programSize) + (st.modelReady ? 0 : st.modelSize);
  if (!need) return true; // ready, or a Mac without whisper.cpp: the server's answer says what to install
  return confirm(`${t('Free transcription on this computer downloads whisper.cpp and its speech model once, from their official pages:')} ${mb(need)} MB.\n\n${t('Go on?')}`);
}

export function TranscriptionSection() {
  const t = useT();
  const config = useStore((s) => s.config)!;
  const engine = config.transcribeEngine || (config.hasElevenLabsKey ? 'elevenlabs' : 'local');
  const [st, setSt] = useState<WhisperStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  useEffect(() => {
    api.whisper().then(setSt).catch(() => {});
  }, [config.whisperModel]);
  const moving = installing || !!st?.progress;
  useEffect(() => {
    if (!moving) return;
    const id = setInterval(() => {
      api.whisper().then((s) => {
        setSt(s);
        if (!s.progress && (s.error || (s.program && s.modelReady))) setInstalling(false);
      }).catch(() => {});
    }, 700);
    return () => clearInterval(id);
  }, [moving]);
  const set = (patch: Record<string, string>) => api.setConfig(patch).then(({ config: c }) => setState({ config: c })).catch(fail);
  const ready = !!st && st.program && st.modelReady;
  const need = st ? (st.program ? 0 : st.programSize) + (st.modelReady ? 0 : st.modelSize) : 0;
  const p = st?.progress;
  return (
    <Fold title={t('Transcription')} state={p ? progressText(st, t) : engine === 'local' ? t('On this computer (free)') : 'ElevenLabs'} open={moving || undefined}>
      <Field label={t('Speech to text')} wide>
        <select value={engine} onChange={(e) => set({ transcribeEngine: e.target.value })}>
          <option value="local">{t('On this computer (free)')}</option>
          <option value="elevenlabs">{t('ElevenLabs (most accurate, uses credits)')}</option>
        </select>
      </Field>
      {engine === 'local' && (
        <>
          <Field label={t('Speech model')} wide>
            <select value={config.whisperModel} onChange={(e) => set({ whisperModel: e.target.value })}>
              <option value="turbo">{t('Best for Greek (about 575 MB)')}</option>
              <option value="small">{t('Smaller and faster (about 190 MB)')}</option>
            </select>
          </Field>
          {st && (
            <p className="hint">
              {p ? progressText(st, t)
                : ready ? <span className="ok">✓ {t('Ready. The sound never leaves this computer.')}</span>
                : !st.program && !st.canInstallProgram ? <>{t('Install whisper.cpp once (in Terminal):')} <code>{st.howToInstall}</code></>
                : <>{t('Downloads once, the first time:')} {mb(need)} MB.</>}
            </p>
          )}
          {p?.stage === 'download' && <div className="progress"><i style={{ width: `${p.total ? (100 * p.done) / p.total : 0}%` }} /></div>}
          {st?.error && !p && <p className="hint error">{st.error}</p>}
          {st && !ready && !moving && (st.program || st.canInstallProgram) && (
            <div className="chips">
              <button onClick={() => { setInstalling(true); api.installWhisper().then(setSt).catch((e) => { setInstalling(false); fail(e); }); }}>
                <Icon name="download" /> {t('Download now')}
              </button>
            </div>
          )}
        </>
      )}
    </Fold>
  );
}
