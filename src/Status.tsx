// Who is connected: Claude (or another AI app, through the MCP server) and ElevenLabs. The top bar shows a green
// dot while Claude is connected and the Connect window says what it did last; Settings, under the ElevenLabs key,
// says whether the key works and how many characters are left (Montaz calls ElevenLabs itself, with that key).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { setState, useStore } from './store';
import { Icon, useT } from './ui';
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
  return new Date(iso).toLocaleDateString();
}

/** The top bar's button: "Connect Claude", or a green dot and "Claude connected". */
export function ClaudeButton({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const s = useStatus();
  const on = !!s?.claude.length;
  const last = s?.claude.find((c) => c.last);
  const lang = useStore((x) => x.lang);
  const title = on ? `${s!.claude.map((c) => c.client).join(', ')}${last ? ` · ${t('last action')}: ${last.tool} (${ago(last.last, lang === 'el')})` : ''}` : t('Connect Claude');
  return (
    <button className={on ? 'claude on' : 'claude'} onClick={() => setState({ dialog: 'connect' })} title={title}>
      {on ? <i className="live" /> : <Icon name="plug" />} {on ? (compact ? 'Claude' : t('Claude connected')) : t('Connect Claude')}
    </button>
  );
}

/** At the top of the Connect window: is Claude connected now. */
export function StatusPanel() {
  const t = useT();
  const s = useStatus();
  const lang = useStore((x) => x.lang);
  const el = lang === 'el';
  return (
    <div className="connstatus">
      <div className={'cs-row ' + (s?.claude.length ? 'ok' : '')}>
        <i className={s?.claude.length ? 'live' : 'off'} />
        <b>Claude</b>
        {s?.claude.length ? (
          <span>
            {t('Connected')}: {s.claude.map((c) => c.client).join(', ')}
            {s.claude.length > 1 ? ` (${s.claude.length} ${t('sessions')})` : ''}
            {s.claude[0].last ? <span className="dim"> · {t('last action')}: <code>{s.claude[0].tool}</code> {ago(s.claude[0].last, el)}</span> : <span className="dim"> · {t('waiting for your request')}</span>}
          </span>
        ) : (
          <span className="dim">{t('Not connected yet: follow the steps below.')}</span>
        )}
      </div>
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
          <span className="dim">{t('No key yet (voice, music, sounds, transcription).')}</span>
        ) : !acc ? (
          <span className="dim">{t('Checking…')}</span>
        ) : acc.ok ? (
          <span>
            {t('Key works')}
            {acc.limit != null && acc.used != null ? ` · ${num(Math.max(0, acc.limit - acc.used))} ${t('of')} ${num(acc.limit)} ${t('characters left')}` : ''}
            {acc.tier ? <span className="dim"> · {acc.tier}</span> : null}
            {acc.resets ? <span className="dim"> · {t('renews')} {new Date(acc.resets).toLocaleDateString()}</span> : null}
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
