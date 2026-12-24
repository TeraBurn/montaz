import { api } from './api';
import { fail, setState, useStore } from './store';
import { checkForUpdates, downloadUpdate, installUpdate, openUpdatePage, updateWaiting } from './update-state';
import { Fold, Icon, useT } from './ui';

/** Small notice in the top bar when a new version is out; opens Settings, where the buttons are. */
export function UpdatePill() {
  const t = useT();
  const u = useStore((s) => s.update);
  if (!updateWaiting(u)) return null;
  const text = u!.state === 'ready' ? t('Restart to update') : u!.state === 'downloading' ? `${t('Downloading update')} ${u!.percent}%` : `${t('Update available')} · v${u!.latest}`;
  return <button className="update-pill" onClick={() => setState({ dialog: 'settings' })}><Icon name="download" /> {text}</button>;
}

/** Asked once, on the home screen: may Montaz look for new versions by itself? Nothing is sent before a yes. */
export function UpdateQuestion() {
  const t = useT();
  const config = useStore((s) => s.config);
  const u = useStore((s) => s.update);
  if (!u || !config || config.autoUpdate !== null) return null;
  const answer = (on: boolean) =>
    api.setConfig({ autoUpdate: on }).then(({ config: c }) => {
      setState({ config: c });
      if (on) checkForUpdates();
    }).catch(fail);
  return (
    <div className="ask-updates">
      <span><b>{t('Tell you when a new Montaz is out?')}</b> {t('Montaz would look at its public GitHub page at start and every 6 hours. Nothing about you or your projects is sent.')}</span>
      <button className="primary" onClick={() => answer(true)}>{t('Yes, check')}</button>
      <button onClick={() => answer(false)}>{t('No, thanks')}</button>
    </div>
  );
}

/** The "Updates" part of Settings. */
export function UpdatesSection() {
  const t = useT();
  const u = useStore((s) => s.update);
  const config = useStore((s) => s.config)!;
  if (!u) return null;
  const setAuto = (on: boolean) => api.setConfig({ autoUpdate: on }).then(({ config: c }) => {
    setState({ config: c, update: { ...u, automatic: on } });
    if (on && !u.checkedAt) checkForUpdates();
  }).catch(fail);
  return (
    <Fold title={t('Updates')} open={updateWaiting(u) || undefined} state={u.state === 'none' ? `v${u.current}, ${t('newest')}` : updateWaiting(u) ? `${t('Version')} v${u.latest} ${t('is out.')}` : `v${u.current}`}>
      <p className="hint">{t('You have Montaz')} <b>v{u.current}</b>.{' '}
        {u.state === 'checking' && t('Checking GitHub…')}
        {u.state === 'none' && <span className="ok">✓ {t('This is the newest version.')}</span>}
        {u.state === 'available' && <b className="ok">{t('Version')} v{u.latest} {t('is out.')}</b>}
        {u.state === 'downloading' && <>{t('Downloading')} v{u.latest}… {u.percent}%</>}
        {u.state === 'ready' && <b className="ok">{t('Version')} v{u.latest} {t('is downloaded and ready.')}</b>}
        {u.state === 'error' && <span className="error">{t(u.error)}</span>}
      </p>
      {u.state === 'downloading' && <div className="progress"><i style={{ width: `${u.percent}%` }} /></div>}
      <div className="chips">
        {u.state === 'available' && u.installable && <button className="primary" onClick={downloadUpdate}><Icon name="download" /> {t('Download and install')}</button>}
        {u.state === 'ready' && <button className="primary" onClick={installUpdate}>{t('Restart to update')}</button>}
        {u.state === 'available' && !u.installable && <button className="primary" onClick={openUpdatePage}><Icon name="download" /> {t('Open the download page')}</button>}
        {(u.state === 'available' || u.state === 'ready') && u.installable && <button onClick={openUpdatePage}>{t('What is new')}</button>}
        <button onClick={checkForUpdates} disabled={u.state === 'checking' || u.state === 'downloading'}>{t('Check now')}</button>
      </div>
      <label className="check"><input type="checkbox" checked={config.autoUpdate === true} onChange={(e) => setAuto(e.target.checked)} /> {t('Check for updates automatically (at start and every 6 hours)')}</label>
      <p className="hint">
        {u.installable
          ? t('Updates come from the official Montaz page on GitHub. The installer is checked before it runs; your projects and settings are kept.')
          : t('This copy of Montaz cannot replace itself (portable zip, Mac or source). It tells you when a new version is out and opens the download page.')}
        {u.checkedAt > 0 && <> {t('Last check')}: {new Date(u.checkedAt).toLocaleString()}.</>}
      </p>
    </Fold>
  );
}
