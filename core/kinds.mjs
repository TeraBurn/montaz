// What a person wants for their kinds of video: notes of their own ("up to ten minutes", "no loud music") and kinds
// they made themselves. One small text file for each in ~/.montaz/kinds, on this computer only: never in a project, a
// .montaz file, an export or the repository. Only the AI app they work with reads them, when it begins a video.
import fs from 'node:fs';
import path from 'node:path';
import { HOME_DIR } from './config.mjs';
import { HOW, KINDS, findKind, guideOf, kindById } from '../shared/kinds.js';

export const ALL = 'all'; // the notes for every video, whatever its kind
const LONGEST = 6000; // characters: they are read at the start of every video
const dir = () => path.join(HOME_DIR, 'kinds');
const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const idOk = (id) => /^[\p{L}\p{N}][\p{L}\p{N}-]{0,39}$/u.test(String(id || ''));

function fileOf(id) {
  if (!idOk(id)) throw new Error('That is not a kind of video.');
  return path.join(dir(), `${id}.md`);
}

function read(id) {
  try {
    return fs.readFileSync(fileOf(id), 'utf8').replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
}

/** A person's own notes for a kind ('' when there are none). A kind of their own has its name in the first line. */
export const notesOf = (id) => read(id).replace(/^# .*\n?/, '').trim();

/** Writes the notes of a kind anew; empty notes of a built-in kind take the file away. */
export function setNotes(id, notes, name = null) {
  const text = String(notes || '').replace(/\r\n/g, '\n').trim();
  if (text.length > LONGEST) throw new Error(`Notes may be up to ${LONGEST} characters: keep what matters most.`);
  const title = name ?? /^# (.*)/.exec(read(id))?.[1] ?? null;
  const file = fileOf(id);
  if (!text && !title) return void fs.rmSync(file, { force: true });
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(file, `${title ? `# ${title}\n` : ''}${text}\n`);
}

/** Adds one line to the notes of a kind. What is there already is not written twice. */
export function addNote(id, note) {
  const line = String(note || '').replace(/\s+/g, ' ').replace(/^[-•*]\s*/, '').trim();
  if (!line) throw new Error('What should be remembered?');
  const now = notesOf(id);
  if (now.split('\n').some((l) => plain(l.replace(/^[-•*]\s*/, '')) === plain(line))) return now;
  setNotes(id, `${now}${now ? '\n' : ''}- ${line}`);
  return notesOf(id);
}

/** The kinds a person made: [{ id, name }]. */
export function ownKinds() {
  let files = [];
  try {
    files = fs.readdirSync(dir());
  } catch {
    /* none yet */
  }
  return files
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.slice(0, -3).normalize('NFC'))
    .filter((id) => idOk(id) && id !== ALL && !kindById(id))
    .map((id) => ({ id, name: /^# (.*)/.exec(read(id))?.[1]?.trim() || id }));
}

/** A new kind with a name and notes. Returns its id. */
export function newKind(name, notes = '') {
  const title = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const id = title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!idOk(id) || id === ALL) throw new Error('Give the kind a name with letters.');
  const there = KINDS.find((k) => k.id === id || Object.values(k.name).some((n) => plain(n) === plain(title)));
  if (there) throw new Error(`Montaz has that kind already (${there.name.en}): add notes to it instead.`);
  if (ownKinds().some((k) => k.id === id)) throw new Error(`There is a kind named "${title}" already.`);
  setNotes(id, notes, title);
  return id;
}

/** Takes away a kind a person made, with its notes. */
export function removeKind(id) {
  if (kindById(id) || id === ALL) throw new Error('Only kinds of your own can be removed.');
  fs.rmSync(fileOf(id), { force: true });
}

/** What some words mean: { id, kind (built in, else null), name }, own kinds first; null when nothing fits. */
export function whichKind(words) {
  const said = plain(words);
  if (!said) return null;
  const own = ownKinds();
  const mine = own.find((k) => plain(k.id) === said || plain(k.name) === said) || own.find((k) => said.includes(plain(k.name)));
  if (mine) return { id: mine.id, kind: null, name: mine.name };
  const kind = findKind(words);
  return kind ? { id: kind.id, kind, name: kind.name.en } : null;
}

// ---------- a video prepared in the Montaz window ----------

const requestFile = () => path.join(HOME_DIR, 'request.json');
const KEEPS = 24 * 36e5; // a request not picked up by then was given up

/** Keeps what the person chose in the window, for start_video: { kind, footage: [paths], wishes }. */
export function saveRequest({ kind = '', footage = [], wishes = '' }) {
  const r = { kind: String(kind).slice(0, 60), footage: footage.filter((f) => typeof f === 'string' && path.isAbsolute(f)).slice(0, 20), wishes: String(wishes).trim().slice(0, 4000), time: Date.now() };
  fs.mkdirSync(HOME_DIR, { recursive: true });
  fs.writeFileSync(requestFile(), JSON.stringify(r));
  return r;
}

/** The request waiting there, or null. It stays for a day: the AI app may have to ask again in the same conversation. */
export function readRequest() {
  try {
    const r = JSON.parse(fs.readFileSync(requestFile(), 'utf8'));
    return Date.now() - r.time < KEEPS ? r : null;
  } catch {
    return null;
  }
}

// ---------- telling the AI app ----------

/** Everything about a kind in words: its guide, the way to go about it and what this person likes. `silent`: files without sound. */
export function briefOf(which, { silent = false } = {}) {
  const notes = [notesOf(ALL), which && notesOf(which.id)].filter(Boolean).join('\n');
  return [
    which?.kind ? guideOf(which.kind, { silent }) : which ? `${which.name}: a kind this person made; their notes below say what it needs.` : '',
    `How to go about it\n${HOW.map((x, i) => `${i + 1}. ${x}`).join('\n')}`,
    notes ? `What this person likes (their own notes; they come before everything above)\n${notes}` : 'What this person likes: nothing is known yet.',
  ].filter(Boolean).join('\n\n');
}

/** The kinds in one line each. */
export const kindList = () => [...KINDS.map((k) => `- ${k.id}: ${k.what.en}`), ...ownKinds().map((k) => `- ${k.id}: "${k.name}", a kind of their own`)].join('\n');
