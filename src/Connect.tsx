// "Connect": Claude or ChatGPT, with one button. It makes the projects' folder ready (the connection and the ready
// commands, core/assistants.mjs) and opens the app there with a first message written. The ways by hand are folded away.
import { useEffect, useState } from 'react';
import { api } from './api';
import { APPS } from './NewFilm';
import { fail, setState, toast, useStore } from './store';
import { StatusPanel } from './Status';
import type { AiApp, Assistants } from './types';
import { Fold, Icon, Modal, copyText, useT } from './ui';

const GET: Record<AiApp, string> = { claude: 'https://claude.com/download', chatgpt: 'https://chatgpt.com/download' };

export function Connect({ close }: { close: () => void }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const config = useStore((s) => s.config)!;
  const el = lang === 'el';
  const [info, setInfo] = useState<Assistants | null>(null);
  const [app, setApp] = useState<AiApp | 'other'>(config.assistant || 'claude');
  const [done, setDone] = useState<{ app: AiApp; kept: string[] } | null>(null);
  useEffect(() => void api.assistants().then(setInfo).catch(fail), []);
  const open = async (which: AiApp) => {
    try {
      const r = await api.openAssistant(which, { lang });
      setState({ config: { ...config, assistant: which } });
      setDone({ app: which, kept: r.kept });
    } catch (e) {
      fail(e);
    }
  };
  const json = info ? JSON.stringify({ mcpServers: { montaz: info.mcp } }, null, 2) : '…';
  const code = (text: string) => (
    <div className="copyable">
      <pre className="code">{text}</pre>
      <button onClick={() => copyText(text).then(() => toast(t('Copied')), fail)}><Icon name="copy" /> {t('Copy')}</button>
    </div>
  );
  const folder = <code>{info?.folder || '…'}</code>;
  const missing = app !== 'other' && info?.apps && !info.apps[app];
  return (
    <Modal title={t('Connect an AI app')} onClose={close} width={600}>
      <StatusPanel />
      <div className="seg" role="tablist">
        {(['claude', 'chatgpt', 'other'] as const).map((a) => <button key={a} role="tab" aria-selected={app === a} className={app === a ? 'on' : ''} onClick={() => setApp(a)}>{a === 'other' ? t('Another app') : APPS[a]}</button>)}
      </div>

      {app === 'claude' && <>
        <ol className="steps">
          <li>{el ? 'Πάτα «Άνοιγμα στο Claude»: ανοίγει η καρτέλα Code στον φάκελο του Montaz.' : 'Press "Open in Claude": its Code tab opens in the Montaz folder.'}</li>
          <li>{el ? 'Πες ναι όταν ρωτήσει για τον φάκελο και για τη σύνδεση «montaz».' : 'Say yes when it asks about the folder and about the "montaz" connection.'}</li>
          <li>{el ? <>Στείλε το μήνυμα που είναι γραμμένο. Μετά ζήτα ό,τι θέλεις, ή γράψε <code>/hunting</code>, <code>/family</code>, <code>/travel</code>…</> : <>Send the message that is written there. Then ask for anything, or type <code>/hunting</code>, <code>/family</code>, <code>/travel</code>…</>}</li>
        </ol>
        <Fold title={t('By hand')} state={t('for the chat of Claude, or for every folder')}>
          <p className="hint">{el ? 'Στη συνομιλία του Claude: Ρυθμίσεις → Developer → Edit Config, και πρόσθεσε αυτό. Μετά κλείσε και ξανάνοιξε το Claude.' : 'In the chat of Claude: Settings → Developer → Edit Config, and add this. Then quit Claude and open it again.'}</p>
          {code(json)}
          {info && <><p className="hint">{el ? 'Στο Claude Code για όλους τους φακέλους, μία εντολή στο τερματικό:' : 'In Claude Code for every folder, one command in a terminal:'}</p>{code(info.claudeCommand)}</>}
        </Fold>
      </>}

      {app === 'chatgpt' && <>
        <ol className="steps">
          <li>{el ? 'Πάτα «Άνοιγμα στο ChatGPT»: ανοίγει στον φάκελο του Montaz.' : 'Press "Open in ChatGPT": it opens in the Montaz folder.'}</li>
          <li>{el ? 'Πες ναι όταν ρωτήσει αν εμπιστεύεσαι τον φάκελο: εκεί είναι η σύνδεση.' : 'Say yes when it asks whether you trust the folder: the connection is there.'}</li>
          <li>{el ? <>Στείλε το μήνυμα που είναι γραμμένο. Για έτοιμη εντολή πάτα <code>@</code> και διάλεξε <code>hunting-video</code>, <code>family-video</code>…</> : <>Send the message that is written there. For a ready command press <code>@</code> and choose <code>hunting-video</code>, <code>family-video</code>…</>}</li>
        </ol>
        <p className="hint">{el ? 'Θέλει την εφαρμογή ChatGPT για υπολογιστή. Το chatgpt.com και το κινητό δεν φτάνουν προγράμματα του υπολογιστή σου.' : 'It needs the ChatGPT app for computers. The website and the phone cannot reach programs on your computer.'}</p>
        <Fold title={t('By hand')} state={t('for every folder')}>
          <p className="hint">{el ? <>Στο ChatGPT: Settings → MCP servers → Add server → STDIO. Ή πρόσθεσε αυτό στο αρχείο <code>~/.codex/config.toml</code> και ξανάνοιξέ το:</> : <>In ChatGPT: Settings → MCP servers → Add server → STDIO. Or add this to the file <code>~/.codex/config.toml</code> and open it again:</>}</p>
          {code(info?.codex || '…')}
        </Fold>
      </>}

      {app === 'other' && <>
        <p className="hint">{el ? 'Κάθε εφαρμογή AI με MCP (Cursor, VS Code, Gemini CLI…) δέχεται αυτή τη ρύθμιση:' : 'Any AI app with MCP (Cursor, VS Code, Gemini CLI…) takes this setting:'}</p>
        {code(json)}
      </>}

      {done && done.app === app && (
        <p className="ok">✓ {el ? `Το ${APPS[done.app]} άνοιξε. Συνέχισε εκεί.` : `${APPS[done.app]} is open. Go on there.`}{done.kept.length > 0 && <span className="hint"> {t('Left as they were, because Montaz did not write them:')} {done.kept.join(', ')}</span>}</p>
      )}
      {app !== 'other' && !done && <p className="hint">{el ? <>Το κουμπί γράφει τη σύνδεση και τις έτοιμες εντολές στον φάκελο {folder} και πουθενά αλλού.</> : <>The button writes the connection and the ready commands into the folder {folder} and nowhere else.</>}</p>}
      {missing && <p className="care">{el ? `Δεν βρήκα την εφαρμογή ${APPS[app]} σε αυτόν τον υπολογιστή.` : `The ${APPS[app]} app was not found on this computer.`} <a href={GET[app]} target="_blank" rel="noreferrer">{t('Get it')}</a></p>}
      <footer>
        <button onClick={close}>{t('Close')}</button>
        {app !== 'other' && <button className="primary" disabled={!info} onClick={() => open(app)}><Icon name="plug" /> {t('Open in')} {APPS[app]}</button>}
      </footer>
    </Modal>
  );
}
