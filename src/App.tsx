import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Editor } from './Editor';
import { fail, flushSave, openProject, refresh, setState, startEvents, toast, useStore } from './store';
import { openProjectFile } from './files';
import { SHORTCUTS } from './Editor';
import { UpdatePill, UpdateQuestion, UpdatesSection } from './Updates';
import { startUpdatePolling } from './update-state';
import { Field, Fold, Icon, Modal, fmt, useT } from './ui';
import { ClaudeButton, ElevenLabsStatus, MadeBy, StatusPanel, TeraburnLink } from './Status';
import { TranscriptionSection } from './Transcription';
import { ComputerDialog, gigabytes, spell } from './Computer';
import { exportSettings, FORMATS } from '../shared/model.js';

function Home() {
  const t = useT();
  const projects = useStore((s) => s.projects);
  const lang = useStore((s) => s.lang);
  const native = useStore((s) => s.native);
  const config = useStore((s) => s.config);
  const remove = async (id: string) => {
    if (!confirm(`${t('Move to trash?')}\n\n${t('The project folder is moved to the workspace trash, not erased.')}`)) return;
    await api.deleteProject(id).catch(fail);
    refresh().catch(fail);
  };
  const duplicate = async (id: string, name: string) => {
    await api.duplicateProject(id, name + ' — copy').catch(fail);
    refresh().catch(fail);
  };
  return (
    <div className="home">
      <header className="bar">
        <span className="logo"><i />Montaz</span>
        <span className="dim">{t('AI-first video editor')} · {t('by')} <TeraburnLink /></span>
        <span className="grow" />
        <UpdatePill />
        <button onClick={() => api.setConfig({ language: lang === 'el' ? 'en' : 'el' }).then(() => setState({ lang: lang === 'el' ? 'en' : 'el' }))}>{lang === 'el' ? 'EN' : 'ΕΛ'}</button>
        <ClaudeButton />
        <button onClick={() => setState({ dialog: 'computer' })}><Icon name="chip" /> {t('Computer')}</button>
        <button onClick={() => setState({ dialog: 'settings' })}><Icon name="gear" /> {t('Settings')}</button>
      </header>
      <main>
        <div className="home-head">
          <h1>{t('Projects')}</h1>
          <span className="grow" />
          {native.includes('pickOpen') && <button onClick={() => openProjectFile('project')} title={t('Open a .montaz file (it is copied in as a new project)')}><Icon name="folder" /> {t('Open file…')}</button>}
          <button className="primary" onClick={() => setState({ dialog: 'new' })}><Icon name="plus" /> {t('New project')}</button>
        </div>
        {config && (
          <p className="dim where">
            {t('Projects are saved automatically in')} <code>{config.workspace}</code>
            {native.includes('openPath') && <button className="link" onClick={() => api.native('openPath', { path: config.workspace }).catch(fail)}>{t('Show')}</button>}
          </p>
        )}
        <UpdateQuestion />
        {!projects.length && <p className="empty">{t('No projects yet. Create your first one, or ask Claude to create it.')}</p>}
        <div className="grid">
          {projects.map((p) => (
            <article key={p.id} onDoubleClick={() => openProject(p.id).catch(fail)}>
              <button className="cover" onClick={() => openProject(p.id).catch(fail)} aria-label={`${t('Open')} ${p.name}`}>
                <span style={{ aspectRatio: `${p.width} / ${p.height}` }} />
              </button>
              <b>{p.name}</b>
              <span className="dim">{p.width}×{p.height} · {fmt(p.duration)} · {new Date(p.modified).toLocaleDateString()}</span>
              <div>
                <button className="link" onClick={() => openProject(p.id).catch(fail)}>{t('Open')}</button>
                <button className="link" onClick={() => duplicate(p.id, p.name)}>{t('Duplicate')}</button>
                <button className="link danger" onClick={() => remove(p.id)}>{t('Delete')}</button>
              </div>
            </article>
          ))}
        </div>
        <MadeBy />
      </main>
    </div>
  );
}

function NewProject({ close }: { close: () => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [format, setFormat] = useState('9:16');
  const create = async () => {
    try {
      const { project } = await api.createProject(name.trim() || 'Untitled', format);
      close();
      await openProject(project.id);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Modal title={t('New project')} onClose={close}>
      <Field label={t('Name')} wide><input autoFocus type="text" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} /></Field>
      <div className="formats">
        {Object.entries(FORMATS).map(([k, [w, h]]) => (
          <button key={k} className={format === k ? 'on' : ''} onClick={() => setFormat(k)}>
            <span style={{ width: (w / Math.max(w, h)) * 44, height: (h / Math.max(w, h)) * 44 }} />
            {k}
          </button>
        ))}
      </div>
      <footer><button onClick={close}>{t('Cancel')}</button><button className="primary" onClick={create}>{t('Create')}</button></footer>
    </Modal>
  );
}

function Settings({ close }: { close: () => void }) {
  const t = useT();
  const config = useStore((s) => s.config)!;
  const lang = useStore((s) => s.lang);
  const native = useStore((s) => s.native);
  const [key, setKey] = useState('');
  const save = async () => {
    try {
      const patch: Record<string, string> = { language: lang };
      if (key.trim()) patch.elevenLabsKey = key.trim();
      const { config: c } = await api.setConfig(patch);
      setState({ config: c });
      close();
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Modal title={t('Settings')} onClose={close}>
      <Field label={t('Language')}><select value={lang} onChange={(e) => setState({ lang: e.target.value as 'en' | 'el' })}><option value="el">Ελληνικά</option><option value="en">English</option></select></Field>
      <Fold title={t('Voice, music and sounds')} state={t(config.hasElevenLabsKey ? 'ElevenLabs, key saved' : 'ElevenLabs, no key yet')} open={!config.hasElevenLabsKey || undefined}>
        <Field label={t('ElevenLabs API key')} wide>
          <input type="password" autoComplete="off" value={key} placeholder={config.hasElevenLabsKey ? t('Paste a new key to replace it') : t('Paste your key')} onChange={(e) => setKey(e.target.value)} />
        </Field>
        <ElevenLabsStatus hasKey={config.hasElevenLabsKey} />
        <p className="hint">{t('The key stays on this computer (in your user folder). It is only sent to ElevenLabs.')}</p>
      </Fold>
      <TranscriptionSection />
      <Fold title={t('Projects folder')} state={config.workspace}>
        <input type="text" readOnly value={config.workspace} />
        <div className="chips">
          {native.includes('openPath') && <button onClick={() => api.native('openPath', { path: config.workspace }).catch(fail)}><Icon name="folder" /> {t('Show')}</button>}
          {native.includes('pickOpen') && <button onClick={async () => {
            const dir = await api.native<string>('pickOpen', { kind: 'folder', title: t('Choose where Montaz keeps projects') }).catch(() => '');
            if (!dir) return;
            try {
              const { config: c } = await api.setConfig({ workspace: dir });
              setState({ config: c });
              refresh().catch(fail);
              toast(t('Projects folder changed. Restart Montaz so live updates from Claude follow it.'));
            } catch (e) {
              fail(e);
            }
          }}>{t('Change…')}</button>}
        </div>
        <p className="hint">{t('Each project is a folder there (project.json, media, versions). To move a project to another computer use File → Save a copy as…')}</p>
      </Fold>
      <UpdatesSection />
      <MadeBy />
      <footer><button onClick={close}>{t('Cancel')}</button><button className="primary" onClick={save}>{t('Save')}</button></footer>
    </Modal>
  );
}

function Connect({ close }: { close: () => void }) {
  const lang = useStore((s) => s.lang);
  const t = useT();
  const [info, setInfo] = useState<{ appRoot: string; mcp: { command: string; args: string[]; env?: Record<string, string> } } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    fetch('/api/state', { headers: { 'x-montaz-token': new URLSearchParams(location.search).get('token') || '' } }).then((r) => r.json()).then(setInfo).catch(fail);
  }, []);
  const snippet = info ? JSON.stringify({ mcpServers: { montaz: info.mcp } }, null, 2) : '…';
  const el = lang === 'el';
  return (
    <Modal title={t('Connect Claude')} onClose={close} width={620}>
      <StatusPanel />
      <ol className="steps">
        <li>{el ? 'Άνοιξε την εφαρμογή Claude στον υπολογιστή και πήγαινε στην καρτέλα Code.' : 'Open the Claude desktop app and go to the Code tab.'}</li>
        <li>{el ? 'Άνοιξε εκεί τον φάκελο του Montaz:' : 'Open the Montaz folder there:'} <code>{info?.appRoot}</code></li>
        <li>{el ? 'Το Claude βρίσκει μόνο του τη σύνδεση (αρχείο .mcp.json) — αποδέξου την όταν ρωτήσει.' : 'Claude finds the connection by itself (the .mcp.json file) — accept it when asked.'}</li>
        <li>{el ? 'Ρώτα: «Βλέπεις τα projects μου στο Montaz;»' : 'Ask: "Can you see my Montaz projects?"'}</li>
      </ol>
      <p className="hint">{el ? 'Για άλλες εφαρμογές AI με MCP (Claude Desktop chat, ChatGPT, Cursor…) πρόσθεσε αυτή τη ρύθμιση:' : 'For other AI apps that support MCP (Claude Desktop chat, ChatGPT, Cursor…) add this configuration:'}</p>
      <pre className="code">{snippet}</pre>
      <p className="hint">{el ? 'Το Montaz δεν χρειάζεται να είναι ανοιχτό για να δουλέψει το Claude. Αν είναι, βλέπεις τις αλλαγές ζωντανά — και κάθε αλλαγή του AI μπαίνει στο Ιστορικό για αναίρεση.' : 'Montaz does not have to be open for Claude to work. If it is, you watch the changes live — and every AI change lands in History so you can undo it.'}</p>
      <footer>
        <button onClick={() => navigator.clipboard.writeText(snippet).then(() => setCopied(true))}><Icon name="copy" /> {copied ? t('Copied') : t('Copy')}</button>
        <button className="primary" onClick={close}>{t('Close')}</button>
      </footer>
    </Modal>
  );
}

function ExportDialog({ close }: { close: () => void }) {
  const t = useT();
  const project = useStore((s) => s.project)!;
  const native = useStore((s) => s.native);
  const [quality, setQuality] = useState('standard');
  const [withSrt, setWithSrt] = useState(false);
  const hasWords = Object.values(project.assets).some((a) => a.transcript?.words?.length) || project.tracks.some((tr) => tr.role === 'subtitles' && tr.clips.length);
  const [job, setJob] = useState<any>(null);
  const [jobId, setJobId] = useState('');
  // How long it will take on this computer, told before it starts.
  const [guess, setGuess] = useState<Awaited<ReturnType<typeof api.estimate>> | null>(null);
  useEffect(() => {
    let on = true;
    setGuess(null);
    api.estimate(project.id, exportSettings(quality, project)).then((g) => on && setGuess(g)).catch(() => {});
    return () => void (on = false);
  }, [quality, project.id]);
  const timer = useRef(0);
  useEffect(() => () => clearInterval(timer.current), []);
  const start = async () => {
    try {
      await flushSave();
      let output: string | undefined;
      if (native.includes('pickSavePath')) {
        output = await api.native<string>('pickSavePath', { defaultPath: `${project.name}.mp4` });
        if (!output) return;
      }
      const q = exportSettings(quality, project);
      const r = await api.exportVideo(project.id, { output, subtitles: withSrt, ...q });
      setJobId(r.jobId);
      setJob({ state: 'starting', progress: 0, output: r.output });
      timer.current = window.setInterval(async () => {
        const st = await api.job(r.jobId).catch(() => null);
        if (!st) return;
        setJob(st);
        if (st.state === 'done' || st.state === 'error' || st.state === 'cancelled') clearInterval(timer.current);
      }, 500);
    } catch (e) {
      fail(e);
    }
  };
  const running = job && job.state !== 'done' && job.state !== 'error' && job.state !== 'cancelled';
  const sizeOf = (k: number) => `${Math.max(2, Math.round((project.width * k) / 2) * 2)}×${Math.max(2, Math.round((project.height * k) / 2) * 2)}`;
  const cancel = () => {
    if (running) api.cancelJob(jobId).catch(() => {});
    close();
  };
  return (
    <Modal title={t('Export video')} onClose={cancel}>
      {!job && <>
        <Field label={t('Quality')} wide>
          <select value={quality} onChange={(e) => setQuality(e.target.value)}>
            <option value="draft">{t('Draft (half size, fast)')}</option>
            <option value="standard">{t('Standard')}</option>
            <option value="high">{t('High')}</option>
            <option value="4k">{t('4K (drawn at 4K, slower)')}</option>
          </select>
        </Field>
        <p className="hint">{sizeOf(exportSettings(quality, project).scale || 1)} · {project.fps} fps · MP4 (H.264 + AAC)</p>
        {guess && <p className="hint">{t('On this computer about')} <b>{spell(guess.seconds, t)}</b>{guess.length > 20 && <>, {gigabytes(guess.bytes)}</>}{!guess.sure && <> ({t('a first guess')})</>}</p>}
        {guess && !guess.room.ok && <p className="error">{t('There is not enough room for it on')} {guess.room.disk}: {gigabytes(guess.room.need)} {t('are needed,')} {gigabytes(guess.room.free)} {t('are free.')}</p>}
        {hasWords && <label className="check"><input type="checkbox" checked={withSrt} onChange={(e) => setWithSrt(e.target.checked)} /> {t('Also save subtitles (.srt) next to the video')}</label>}
        <footer><button onClick={close}>{t('Cancel')}</button><button className="primary" onClick={start}><Icon name="download" /> {t('Start export')}</button></footer>
      </>}
      {running && <>
        <p>{t('Rendering…')} {Math.round((job.progress || 0) * 100)}%{job.eta != null ? ` · ${job.eta}s ${t('left')}` : ''}</p>
        <div className="progress"><i style={{ width: `${(job.progress || 0) * 100}%` }} /></div>
        <footer><button onClick={cancel}>{t('Cancel')}</button></footer>
      </>}
      {job?.state === 'done' && <>
        <p className="ok">✓ {t('Your video is ready.')}</p>
        {job.missing && <p className="error">{t('These files were not found, so their clips are empty:')} {job.missing.join(', ')}</p>}
        <p className="hint ellipsis" title={job.output}>{job.output}</p>
        <p className="hint">{job.width}×{job.height} · {fmt(job.duration)} · {(job.bytes / 1048576).toFixed(1)} MB</p>
        <footer>
          {native.includes('showItem') && <button onClick={() => api.native('showItem', { path: job.output })}><Icon name="folder" /> {t('Show in folder')}</button>}
          {native.includes('openPath') && <button onClick={() => api.native('openPath', { path: job.output })}><Icon name="play" /> {t('Play video')}</button>}
          <button className="primary" onClick={close}>{t('Close')}</button>
        </footer>
      </>}
      {job?.state === 'error' && <>
        <p className="error">{job.error}</p>
        <footer><button className="primary" onClick={close}>{t('Close')}</button></footer>
      </>}
    </Modal>
  );
}

function Keys({ close }: { close: () => void }) {
  const t = useT();
  return (
    <Modal title={t('Keyboard shortcuts')} onClose={close}>
      <table className="keys">
        <tbody>{SHORTCUTS.map(([k, what]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{t(what)}</td></tr>)}</tbody>
      </table>
      <p className="hint">{t('On a Mac use Cmd instead of Ctrl.')}</p>
      <footer><button className="primary" onClick={close}>{t('Close')}</button></footer>
    </Modal>
  );
}

export function App() {
  const view = useStore((s) => s.view);
  const dialog = useStore((s) => s.dialog);
  const note = useStore((s) => s.toast);
  const ready = useStore((s) => !!s.config);
  const lang = useStore((s) => s.lang);
  useEffect(() => void (document.documentElement.lang = lang), [lang]); // capitals drop their accents in Greek
  useEffect(() => {
    refresh().then(startUpdatePolling).catch(fail);
    const stop = startEvents();
    const onLeave = () => void flushSave();
    window.addEventListener('beforeunload', onLeave);
    return () => {
      stop();
      window.removeEventListener('beforeunload', onLeave);
    };
  }, []);
  const close = () => setState({ dialog: '' });
  return (
    <>
      {ready && (view === 'home' ? <Home /> : <Editor />)}
      {dialog === 'new' && <NewProject close={close} />}
      {dialog === 'settings' && <Settings close={close} />}
      {dialog === 'computer' && <ComputerDialog close={close} />}
      {dialog === 'connect' && <Connect close={close} />}
      {dialog === 'export' && <ExportDialog close={close} />}
      {dialog === 'keys' && <Keys close={close} />}
      {note && <div className={'toast ' + note.kind} role="status" onClick={() => setState({ toast: null })}>{note.text}</div>}
    </>
  );
}
