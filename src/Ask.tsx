// Ready requests for the open project. A click copies the request, with the project's name in it, to the clipboard; you
// paste it into Claude or ChatGPT. Your own requests are kept in the settings file (~/.montaz). A new video has a window
// of its own (NewFilm.tsx).
import { useState } from 'react';
import { api } from './api';
import { fail, setState, toast, useStore } from './store';
import type { Project } from './types';
import { Icon, copyText, useT } from './ui';
import { useStatus } from './Status';

/** [English title, Greek title, English request, Greek request]; {project} becomes the project's name. */
const READY: [string, string, string, string][] = [
  [
    'Check it before export', 'Έλεγχος πριν την εξαγωγή',
    'In Montaz, project "{project}": check the layout and the voice, look at the frame at the end of every sentence, and fix what you find. Tell me what you changed.',
    'Στο Montaz, project «{project}»: έλεγξε τη διάταξη και τη φωνή, κοίτα το καρέ στο τέλος κάθε πρότασης και διόρθωσε ό,τι βρεις. Πες μου τι άλλαξες.',
  ],
  [
    'The same video in English', 'Το ίδιο βίντεο στα αγγλικά',
    'In Montaz, make the project "{project}" in English too, with the same voice. First tell me how many ElevenLabs characters it needs and wait for my yes.',
    'Στο Montaz, φτιάξε το project «{project}» και στα αγγλικά, με την ίδια φωνή. Πες μου πρώτα πόσους χαρακτήρες ElevenLabs χρειάζεται και περίμενε το ναι μου.',
  ],
  [
    'A 16:9 version for YouTube', 'Εκδοχή 16:9 για YouTube',
    'In Montaz, make a copy of the project "{project}" in 16:9 for YouTube. Move the texts and pictures so nothing is cut off, and show me a few frames.',
    'Στο Montaz, φτιάξε αντίγραφο του project «{project}» σε 16:9 για YouTube. Μετακίνησε κείμενα και εικόνες ώστε να μην κόβεται τίποτα και δείξε μου μερικά καρέ.',
  ],
  [
    'A vertical version (9:16)', 'Κάθετη εκδοχή (9:16)',
    'In Montaz, make a copy of the project "{project}" in 9:16 for Shorts, Reels and TikTok. Keep the texts out of the buttons\' area and show me a few frames.',
    'Στο Montaz, φτιάξε αντίγραφο του project «{project}» σε 9:16 για Shorts, Reels και TikTok. Κράτα τα κείμενα έξω από την περιοχή των κουμπιών και δείξε μου μερικά καρέ.',
  ],
  [
    'Remove silences and mistakes', 'Βγάλε παύσεις και λάθη',
    'In Montaz, project "{project}": transcribe the recording, remove the silences and my mistakes (keep the last good take of each sentence), and read the result back to check it.',
    'Στο Montaz, project «{project}»: απομαγνητοφώνησε την ηχογράφηση, βγάλε τις παύσεις και τα λάθη μου (κράτα την τελευταία καλή λήψη κάθε πρότασης) και ξαναδιάβασε το αποτέλεσμα για έλεγχο.',
  ],
  [
    'Add captions', 'Βάλε υπότιτλους',
    'In Montaz, project "{project}": add captions that follow the voice, in a style that suits the video, and show me two frames.',
    'Στο Montaz, project «{project}»: βάλε υπότιτλους που ακολουθούν τη φωνή, σε στυλ που ταιριάζει στο βίντεο, και δείξε μου δύο καρέ.',
  ],
  [
    'Add music under the voice', 'Βάλε μουσική κάτω από τη φωνή',
    'In Montaz, project "{project}": add calm music under the voice, low enough that every word stays clear, with a fade at the end. Tell me how many ElevenLabs credits it needs first.',
    'Στο Montaz, project «{project}»: βάλε ήρεμη μουσική κάτω από τη φωνή, τόσο χαμηλά που να ακούγεται καθαρά κάθε λέξη, με σβήσιμο στο τέλος. Πες μου πρώτα πόσα credits ElevenLabs χρειάζεται.',
  ],
  [
    'Export with subtitles', 'Εξαγωγή με υπότιτλους',
    'In Montaz, export the project "{project}" in high quality, with an .srt file next to it, and tell me where the files are.',
    'Στο Montaz, κάνε εξαγωγή του project «{project}» σε υψηλή ποιότητα, με αρχείο .srt δίπλα του, και πες μου πού είναι τα αρχεία.',
  ],
  [
    'Undo the AI\'s last change', 'Αναίρεση της τελευταίας αλλαγής του AI',
    'In Montaz, project "{project}": go back to the version before your last change.',
    'Στο Montaz, project «{project}»: γύρνα στην έκδοση πριν από την τελευταία σου αλλαγή.',
  ],
];

const fill = (text: string, project: Project) => text.replaceAll('{project}', project.name);

export function AskPanel({ project }: { project: Project }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const config = useStore((s) => s.config)!;
  const connected = !!useStatus()?.claude.length;
  const el = lang === 'el';
  const [draft, setDraft] = useState('');
  const own = config.prompts || [];
  const copy = async (text: string) => {
    try {
      await copyText(fill(text, project));
      toast(t('Copied. Paste it into your AI app.'));
    } catch {
      fail(new Error(t('Could not copy. Select the text and copy it yourself.')));
    }
  };
  const save = async (prompts: string[]) => {
    try {
      const { config: c } = await api.setConfig({ prompts });
      setState({ config: c });
    } catch (e) {
      fail(e);
    }
  };
  const row = (key: string, title: string, text: string, remove?: () => void) => (
    <div className="ask-row" key={key}>
      <button className="ask" onClick={() => copy(text)} title={fill(text, project)}>
        <Icon name="copy" size={14} /> <span>{title}</span>
      </button>
      {remove && <button className="link" onClick={remove} title={t('Remove')}>×</button>}
    </div>
  );
  return (
    <div className="panel-body">
      <button className="block" onClick={() => setState({ dialog: 'film' })}><Icon name="anim" /> {t('New video with AI')}</button>
      <p className="hint">
        {t('Click a request to copy it, then paste it into your AI app.')}{' '}
        {!connected && <button className="link" onClick={() => setState({ dialog: 'connect' })}>{t('Connect an AI app')}</button>}
      </p>
      <h4>{t('For this project')}</h4>
      {READY.map(([en, gr, ten, tgr]) => row(en, el ? gr : en, el ? tgr : ten))}
      <h4>{t('Your own')}</h4>
      {own.map((p, i) => row('own' + i, p.length > 60 ? p.slice(0, 58) + '…' : p, p, () => save(own.filter((_, j) => j !== i))))}
      <textarea rows={3} value={draft} placeholder={t('Write a request you use often. {project} becomes the project\'s name.')} onChange={(e) => setDraft(e.target.value)} />
      <button className="block" disabled={!draft.trim() || own.length >= 30} onClick={() => save([...own, draft.trim()]).then(() => setDraft(''))}>{t('Keep it')}</button>
    </div>
  );
}
