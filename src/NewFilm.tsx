// "New video with AI": the person picks a kind, the folder with the footage and perhaps a few things more. Montaz keeps
// that for the AI app (the tool start_video reads it) and opens Claude or ChatGPT with one sentence written there, which
// the person sends themselves. While they choose, the folder is already being looked into.
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { CHOICES, orderOf } from '../shared/request.js';
import { api, desktop } from './api';
import { gigabytes } from './Computer';
import { fail, setState, toast, useStore } from './store';
import type { AiApp, Footage, Kind } from './types';
import { Field, Fold, Icon, Modal, copyText, useT } from './ui';

export const APPS: Record<AiApp, string> = { claude: 'Claude', chatgpt: 'ChatGPT' };

/** "41 videos, 52 minutes · 12 photographs" and what is worth knowing about them. */
function told(f: Footage, el: boolean) {
  const n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '');
  const minutes = f.seconds < 90 ? `${Math.round(f.seconds)} ${el ? 'δευτ.' : 's'}` : f.seconds < 5400 ? `${Math.round(f.seconds / 60)} ${el ? 'λεπτά' : 'minutes'}` : `${(f.seconds / 3600).toFixed(1)} ${el ? 'ώρες' : 'hours'}`;
  const has = [f.videos && `${n(f.videos, el ? 'βίντεο' : 'video', el ? 'βίντεο' : 'videos')}, ${minutes}`, n(f.photos, el ? 'φωτογραφία' : 'photograph', el ? 'φωτογραφίες' : 'photographs'), n(f.sounds, el ? 'αρχείο ήχου' : 'sound file', el ? 'αρχεία ήχου' : 'sound files')].filter(Boolean).join(' · ');
  const left = f.copies + f.pieces;
  return {
    has: has ? `${has} (${gigabytes(f.bytes)})` : '',
    left: left ? (el ? `${left} αντίγραφα ή κομμάτια από έτοιμα βίντεο μένουν έξω.` : `${left} copies or pieces of finished videos are left out.`) : '',
    away: f.away ? (el ? `${f.away} αρχεία είναι μόνο στο cloud: κατέβασέ τα πρώτα (δεξί κλικ στον φάκελο → «Να διατηρείται πάντα σε αυτή τη συσκευή»).` : `${f.away} files are only in the cloud: bring them down first (right-click the folder → "Always keep on this device").`) : '',
  };
}

export function NewFilm({ close }: { close: () => void }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const native = useStore((s) => s.native);
  const config = useStore((s) => s.config)!;
  const el = lang === 'el';
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [apps, setApps] = useState<Record<AiApp, boolean> | null>(null);
  const [kind, setKind] = useState('');
  const [folder, setFolder] = useState('');
  const [facts, setFacts] = useState<Footage | null>(null);
  const [why, setWhy] = useState('');
  const [looking, setLooking] = useState(false);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [wishes, setWishes] = useState('');
  const [adding, setAdding] = useState<{ name: string; notes: string } | null>(null);
  const [opened, setOpened] = useState<AiApp | null>(null);
  const asked = useRef('');
  const turn = useRef(0); // which look is the newest: the server may spell the folder differently from what was asked
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => void (box.current && (box.current.scrollLeft = box.current.scrollWidth)), [facts]); // the folder's name is at the end of its path
  const readKinds = () => api.kinds().then((r) => setKinds(r.kinds)).catch(fail);
  useEffect(() => {
    readKinds();
    api.assistants().then((a) => setApps(a.apps)).catch(fail);
    return () => void api.leaveFootage().catch(() => {}); // nobody waits for the folder any more
  }, []);

  const look = async (path: string) => {
    const at = path.trim().replace(/^"(.*)"$/, '$1');
    setFolder(at);
    if (at === asked.current) return;
    asked.current = at;
    const mine = ++turn.current;
    setFacts(null);
    setWhy('');
    setLooking(!!at);
    if (!at) return;
    try {
      const f = await api.lookAtFootage(at);
      if (turn.current !== mine) return;
      setFacts(f);
      setFolder(f.folder);
      asked.current = f.folder;
    } catch (e) {
      if (turn.current === mine) setWhy(e instanceof Error ? e.message : String(e));
    } finally {
      if (turn.current === mine) setLooking(false);
    }
  };
  const pick = async () => {
    const at = await api.native<string>('pickOpen', { kind: 'folder', title: t('Where is the footage?') }).catch(() => '');
    if (at) look(at);
  };
  const drop = (e: DragEvent) => {
    const file = e.dataTransfer.files[0];
    e.preventDefault();
    const at = file && desktop?.pathForFile(file);
    if (at) look(at);
  };

  const chosen = kinds.find((k) => k.id === kind);
  const request = { kind, name: chosen?.own ? chosen.name.en : '', footage: folder ? [folder] : [], ...picks, wishes };
  const ready = !!(kind || folder || wishes.trim());
  const copy = () => copyText(orderOf(request, lang)).then(() => toast(t('Copied. Paste it into your AI app.')), () => fail(new Error(t('Could not copy. Select the text and copy it yourself.'))));
  const open = async (app: AiApp) => {
    try {
      await api.openAssistant(app, { request, lang });
      setState({ config: { ...config, assistant: app } });
      setOpened(app);
    } catch (e) {
      fail(e);
    }
  };
  const notes = async (text: string) => {
    if (!chosen || text.trim() === chosen.notes.trim()) return;
    await api.saveKindNotes(chosen.id, text).then(readKinds).catch(fail);
  };
  const add = async () => {
    if (!adding?.name.trim()) return;
    try {
      const { id } = await api.newKind(adding.name, adding.notes);
      await readKinds();
      setKind(id);
      setAdding(null);
    } catch (e) {
      fail(e);
    }
  };
  const remove = async () => {
    if (!chosen?.own || !confirm(`${t('Remove this kind and its notes?')}\n\n${chosen.name[lang]}`)) return;
    await api.removeKind(chosen.id).then(readKinds).catch(fail);
    setKind('');
  };

  if (opened) {
    return (
      <Modal title={`${t('Go on in')} ${APPS[opened]}`} onClose={close} width={520}>
        <ol className="steps">
          <li>{el ? `Το ${APPS[opened]} άνοιξε στον φάκελο του Montaz, με το μήνυμα γραμμένο. Πάτα αποστολή.` : `${APPS[opened]} opened in the Montaz folder with the message written. Press send.`}</li>
          <li>{el ? 'Την πρώτη φορά ρωτά αν εμπιστεύεσαι τον φάκελο και τη σύνδεση «montaz»: πες ναι.' : 'The first time it asks whether you trust the folder and the "montaz" connection: say yes.'}</li>
          <li>{el ? 'Το βίντεο εμφανίζεται εδώ όσο φτιάχνεται.' : 'The video appears here while it is being made.'}</li>
        </ol>
        <p className="hint">{t('Nothing opened, or the message is not there? Copy it and paste it yourself.')}</p>
        <footer>
          <button onClick={copy}><Icon name="copy" /> {t('Copy the message')}</button>
          <button className="primary" onClick={close}>{t('Close')}</button>
        </footer>
      </Modal>
    );
  }

  const facts2 = facts && told(facts, el);
  const here = (Object.keys(APPS) as AiApp[]).filter((a) => apps?.[a]);
  const first = here.includes(config.assistant || 'claude') ? config.assistant || 'claude' : here[0];
  return (
    <Modal title={t('New video with AI')} onClose={close} width={620}>
      <div className="newfilm" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
        <div className="kinds" role="radiogroup" aria-label={t('Kind of video')}>
          {kinds.map((k) => (
            <button key={k.id} role="radio" aria-checked={kind === k.id} className={kind === k.id ? 'on' : ''} title={k.what?.[lang] || ''} onClick={() => setKind(kind === k.id ? '' : k.id)}>
              <Icon name={k.icon} size={20} /> <span>{k.name[lang]}</span>
            </button>
          ))}
          <button className="add" onClick={() => setAdding(adding ? null : { name: '', notes: '' })}><Icon name="plus" size={20} /> <span>{t('A kind of mine')}</span></button>
        </div>
        {adding && (
          <div className="ownkind">
            <input autoFocus type="text" value={adding.name} placeholder={t('Name, for example: Beekeeping')} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
            <textarea rows={2} value={adding.notes} placeholder={t('What such a video needs: what to show, what to leave out, music, length…')} onChange={(e) => setAdding({ ...adding, notes: e.target.value })} />
            <button disabled={!adding.name.trim()} onClick={add}>{t('Keep it')}</button>
          </div>
        )}
        {chosen?.what && <p className="hint">{chosen.what[lang]} {t('Montaz tells the AI how such a video is made: you need not explain it.')}</p>}

        <h4>{t('Footage')}</h4>
        <div className="pickrow">
          <input ref={box} type="text" value={folder} spellCheck={false} placeholder={native.includes('pickOpen') ? t('Drop a folder here, or choose it') : t('The folder\'s full path')} onChange={(e) => setFolder(e.target.value)} onBlur={(e) => look(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && look(e.currentTarget.value)} />
          {native.includes('pickOpen') && <button onClick={pick}><Icon name="folder" /> {t('Choose…')}</button>}
        </div>
        {looking && <p className="hint">{t('Looking into the folder…')}</p>}
        {why && <p className="error">{t(why)}</p>}
        {facts2 && <p className={facts2.has ? 'hint' : 'error'}>{facts2.has ? <><span className="ok">✓</span> {facts2.has} {facts2.left}</> : t('No videos or pictures in this folder.')}</p>}
        {facts2?.away && <p className="care">{facts2.away}</p>}

        <div className="choices">
          {CHOICES.map((c) => (
            <Field key={c.id} label={c.name[lang]}>
              <select value={picks[c.id] || ''} onChange={(e) => setPicks({ ...picks, [c.id]: e.target.value })}>
                {c.options.map((o) => <option key={o.id} value={o.id}>{o.name[lang]}</option>)}
              </select>
            </Field>
          ))}
        </div>
        <textarea rows={3} value={wishes} placeholder={t('Anything else you want, in your own words (you may leave it empty)')} onChange={(e) => setWishes(e.target.value)} />
        {chosen && (
          <Fold key={chosen.id} title={t('What I always like in these videos')} state={chosen.notes ? chosen.notes.replace(/^- /gm, '').replace(/\n/g, ' · ') : t('nothing yet')}>
            <textarea rows={4} defaultValue={chosen.notes} placeholder={t('For example: up to ten minutes, calm music, few titles')} onBlur={(e) => notes(e.target.value)} />
            <p className="hint">{t('It stays on this computer. Your AI app reads it when it begins such a video, and adds to it when you correct its taste.')} {chosen.own && <button className="link danger" onClick={remove}>{t('Remove this kind')}</button>}</p>
          </Fold>
        )}
      </div>
      {apps && !here.length && <p className="hint">{t('Claude or ChatGPT was not found on this computer.')} <button className="link" onClick={() => setState({ dialog: 'connect' })}>{t('How to connect')}</button></p>}
      <footer>
        <button onClick={copy} disabled={!ready}><Icon name="copy" /> {t('Copy')}</button>
        {here.filter((a) => a !== first).map((a) => <button key={a} disabled={!ready || looking} onClick={() => open(a)}>{t('Open in')} {APPS[a]}</button>)}
        {first && <button className="primary" disabled={!ready || looking} onClick={() => open(first)}><Icon name="anim" /> {t('Open in')} {APPS[first]}</button>}
      </footer>
    </Modal>
  );
}
