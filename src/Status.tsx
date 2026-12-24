// Who is connected: the AI apps (Claude, ChatGPT or another one, through the MCP server) and ElevenLabs. The top bar shows
// a green dot and the app's name while one is connected and the Connect window says what it did last; Settings, under the
// ElevenLabs key, says whether the key works and how many characters are left (Montaz calls ElevenLabs itself, with that key).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { setState, useStore } from './store';
import { Icon, day, useT } from './ui';
import { version } from '../package.json';

export interface ClientInfo { client: string; started: string; last: string | null; tool: string | null }
interface Status { claude: ClientInfo[]; elevenLabs: { hasKey: boolean } }
interface Account { ok: boolean; tier?: string | null; used?: number | null; limit?: number | null; resets?: string | null; error?: string }

const token = () => new URLSearchParams(location.search).get('token') || '';
const get = (url: string) => fetch(url, { headers: { 'x-montaz-token': token() } }).then((r) => (r.ok ? r.json() : null));

let status: Status | null = null;
const subs = new Set<() => void>();
let timer = 0;
async function poll() {
  const s = await get('/api/status').catch(() => null);
  if (s && JSON.stringify(s) !== JSON.stringify(status)) {
    status = s;
    subs.forEach((f) => f());
  }
}
function subscribe(f: () => void) {
  subs.add(f);
  if (!timer) {
    poll();
    timer = window.setInterval(() => document.visibilityState === 'visible' && poll(), 4000);
  }
  return () => {
    subs.delete(f);
    if (!subs.size) clearInterval(timer), (timer = 0);
  };
}
export const useStatus = () => useSyncExternalStore(subscribe, () => status);

/** "2 λεπτά πριν" / "2 minutes ago" */
function ago(iso: string | null, el: boolean) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 50) return el ? 'μόλις τώρα' : 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return el ? `${m} λεπ. πριν` : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return el ? `${h} ώρ. πριν` : `${h} h ago`;
  return day(iso);
}

/** The connected apps by name, each once: "Claude Code" is Claude too. */
function byName(s: Status | null) {
  const all = new Map<string, ClientInfo[]>();
  for (const c of s?.claude || []) {
    const name = c.client.replace(/ Code$/, '');
    all.set(name, [...(all.get(name) || []), c]);
  }
  return [...all];
}

/** The top bar's button: "Connect AI", or a green dot and who is connected. */
export function AiButton({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const s = useStatus();
  const names = byName(s).map(([name]) => name).join(' + ');
  const last = s?.claude.find((c) => c.last);
  const lang = useStore((x) => x.lang);
  const title = names ? `${names}: ${t('connected')}${last ? ` · ${t('last action')}: ${last.tool} (${ago(last.last, lang === 'el')})` : ''}` : t('Connect an AI app');
  return (
    <button className={names ? 'claude on' : 'claude'} onClick={() => setState({ dialog: 'connect' })} title={title}>
      {names ? <i className="live" /> : <Icon name="plug" />} {names ? (compact ? names : `${names}: ${t('connected')}`) : t('Connect AI')}
    </button>
  );
}

/** At the top of the Connect window: which AI apps are connected now, and what each did last. */
export function StatusPanel() {
  const t = useT();
  const s = useStatus();
  const el = useStore((x) => x.lang) === 'el';
  const all = byName(s);
  return (
    <div className="connstatus">
      {all.map(([name, some]) => (
        <div key={name} className="cs-row ok">
          <i className="live" />
          <b>{name}</b>
          <span>
            {t('Connected')}{some.length > 1 ? ` (${some.length} ${t('conversations')})` : ''}
            <span className="dim"> · {some[0].last ? <>{t('last action')}: <code>{some[0].tool}</code> {ago(some[0].last, el)}</> : t('waiting for your request')}</span>
          </span>
        </div>
      ))}
      {!all.length && <div className="cs-row"><i className="off" /><span className="dim">{t('No AI app is connected now.')}</span></div>}
    </div>
  );
}

/** In Settings, under the key: does the key work, and how many characters are left this month. */
export function ElevenLabsStatus({ hasKey }: { hasKey: boolean }) {
  const t = useT();
  const lang = useStore((x) => x.lang);
  const [acc, setAcc] = useState<Account | null>(null);
  useEffect(() => {
    setAcc(null);
    if (hasKey) get('/api/elevenlabs/account').then(setAcc).catch(() => setAcc(null));
  }, [hasKey]);
  const num = (n: number) => n.toLocaleString(lang === 'el' ? 'el-GR' : 'en-US');
  return (
    <div className="connstatus">
      <div className={'cs-row ' + (acc?.ok ? 'ok' : '')}>
        <i className={acc?.ok ? 'live' : hasKey && acc && !acc.ok ? 'bad' : 'off'} />
        <b>ElevenLabs</b>
        {!hasKey ? (
          <span className="dim">{t('No key yet (voice, music, sounds).')}</span>
        ) : !acc ? (
          <span className="dim">{t('Checking…')}</span>
        ) : acc.ok ? (
          <span>
            {t('Key works')}
            {acc.limit != null && acc.used != null ? ` · ${num(Math.max(0, acc.limit - acc.used))} ${t('of')} ${num(acc.limit)} ${t('characters left')}` : ''}
            {acc.tier ? <span className="dim"> · {acc.tier}</span> : null}
            {acc.resets ? <span className="dim"> · {t('renews')} {day(acc.resets)}</span> : null}
          </span>
        ) : (
          <span className="error">{acc.error === 'The key was not accepted.' ? t('The key was not accepted.') : acc.error}</span>
        )}
      </div>
    </div>
  );
}

/** "Teraburn", linking to its site in the app's language. */
export function TeraburnLink({ bold = false }: { bold?: boolean }) {
  const lang = useStore((x) => x.lang);
  const name = bold ? <b>Teraburn</b> : 'Teraburn';
  return <a className="teraburn" href={lang === 'el' ? 'https://teraburn.com/' : 'https://teraburn.com/en'} target="_blank" rel="noreferrer">{name}</a>;
}

/** "Montaz 0.3.0 · made by Teraburn · open source" */
export function MadeBy() {
  const t = useT();
  return (
    <p className="madeby">
      Montaz {version} · {t('made by')} <TeraburnLink bold /> · <a href="https://github.com/TeraBurn/montaz" target="_blank" rel="noreferrer">{t('open source')}</a>
    </p>
  );
}
