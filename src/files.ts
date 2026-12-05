// File menu actions: open and save projects as files, subtitles in and out.
// In the desktop app they use the system's file dialogs; in a browser (npm run server) they fall back to
// downloads and file pickers where that is possible.
import { api } from './api';
import { fail, flushSave, getState, openProject, refresh, replaceProject, saveVersion, toast } from './store';

const el = () => getState().lang === 'el';
const has = (n: string) => getState().native.includes(n);
const safeName = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim() || 'project';

function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Open a .montaz file or a project folder. It becomes a new project; the original file is never changed. */
export async function openProjectFile(kind: 'project' | 'folder' = 'project') {
  if (!has('pickOpen')) return toast(el() ? 'Το άνοιγμα αρχείων γίνεται από την εφαρμογή Montaz.' : 'Opening files works in the Montaz desktop app.', 'error');
  try {
    const path = await api.native<string>('pickOpen', { kind });
    if (!path) return;
    await flushSave();
    const { project } = await api.open(path);
    await openProject(project.id);
    refresh().catch(() => {});
    toast(el() ? `Άνοιξε: ${project.name}` : `Opened: ${project.name}`);
  } catch (e) {
    fail(e);
  }
}

/** Save a copy of the open project as one .montaz file (with or without its media). */
export async function saveCopy(includeMedia = true) {
  const p = getState().project;
  if (!p) return;
  if (!has('pickSave')) return toast(el() ? 'Η αποθήκευση σε αρχείο γίνεται από την εφαρμογή Montaz.' : 'Saving to a file works in the Montaz desktop app.', 'error');
  try {
    await flushSave();
    const output = await api.native<string>('pickSave', { kind: 'montaz', defaultPath: safeName(p.name) + '.montaz' });
    if (!output) return;
    toast(el() ? 'Αποθήκευση…' : 'Saving…');
    const r = await api.saveBundle(p.id, output, includeMedia);
    const mb = (r.bytes / 1048576).toFixed(1);
    toast(el() ? `Αποθηκεύτηκε (${mb} MB): ${r.file}` : `Saved (${mb} MB): ${r.file}`);
    if (has('showItem')) api.native('showItem', { path: r.file }).catch(() => {});
  } catch (e) {
    fail(e);
  }
}

export async function saveNow() {
  try {
    await saveVersion();
    toast(el() ? 'Αποθηκεύτηκε · κρατήθηκε έκδοση στο Ιστορικό' : 'Saved · a version was kept in History');
  } catch (e) {
    fail(e);
  }
}

/** SRT / VTT subtitles or the transcript as text, to a file. */
export async function exportSubtitles(format: 'srt' | 'vtt' | 'txt') {
  const p = getState().project;
  if (!p) return;
  try {
    await flushSave();
    const name = `${safeName(p.name)}.${format}`;
    if (has('pickSave')) {
      const output = await api.native<string>('pickSave', { kind: format, defaultPath: name });
      if (!output) return;
      const { text } = await api.subtitles(p.id, format);
      if (!text?.trim()) return toast(el() ? 'Δεν υπάρχουν υπότιτλοι. Κάνε πρώτα μεταγραφή.' : 'No subtitles yet. Transcribe first.', 'error');
      await api.subtitles(p.id, format, output);
      toast((el() ? 'Αποθηκεύτηκε: ' : 'Saved: ') + output);
    } else {
      const { text } = await api.subtitles(p.id, format);
      if (!text?.trim()) return toast(el() ? 'Δεν υπάρχουν υπότιτλοι. Κάνε πρώτα μεταγραφή.' : 'No subtitles yet. Transcribe first.', 'error');
      download(name, text);
    }
  } catch (e) {
    fail(e);
  }
}

/** An SRT/VTT file becomes editable text clips on a "Subtitles" track. */
export async function importSubtitlesFile(file?: File) {
  const p = getState().project;
  if (!p) return;
  try {
    await flushSave();
    let body: { path?: string; text?: string };
    if (file) body = { text: await file.text() };
    else if (has('pickOpen')) {
      const path = await api.native<string>('pickOpen', { kind: 'subtitles' });
      if (!path) return;
      body = { path };
    } else return;
    const r = await api.importSubtitles(p.id, body);
    replaceProject(r.project, el() ? `${r.count} υπότιτλοι μπήκαν στο track «Subtitles»` : `${r.count} subtitles added on the "Subtitles" track`);
  } catch (e) {
    fail(e);
  }
}

export async function showProjectFolder() {
  const p = getState().project;
  const info = getState().projects.find((x) => x.id === p?.id);
  if (!p || !has('openPath')) return;
  const path = info?.path || '';
  if (path) api.native('openPath', { path }).catch(fail);
  else refresh().then(() => {
    const again = getState().projects.find((x) => x.id === p.id);
    if (again?.path) api.native('openPath', { path: again.path }).catch(fail);
  });
}
