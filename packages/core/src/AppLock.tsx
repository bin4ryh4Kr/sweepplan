import { useEffect, useState, type ReactNode } from 'react';
import './appLock.css';

type PinConfig = { salt: string; verifier: string };
const key = (app: string) => `${app}:security:v1`;

const readConfig = (app: string): PinConfig | null => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key(app)) || 'null');
    return value && typeof value === 'object' && typeof (value as PinConfig).salt === 'string' && typeof (value as PinConfig).verifier === 'string'
      ? value as PinConfig : null;
  } catch { return null; }
};
const randomSalt = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
};
const digest = async (pin: string, salt: string) => {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`)));
  return btoa(String.fromCharCode(...bytes));
};
const validPin = (pin: string) => /^\d{6,12}$/.test(pin);

export function AppLock({ app, children }: { app: string; children: ReactNode }) {
  const [config, setConfig] = useState(() => readConfig(app));
  const [pin, setPin] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const changed = () => { setConfig(readConfig(app)); setPin(''); setNotice(''); };
    window.addEventListener('cleaning:security-changed', changed);
    return () => window.removeEventListener('cleaning:security-changed', changed);
  }, [app]);
  if (!config) return <>{children}</>;
  const unlock = async () => {
    setBusy(true);
    try {
      if (await digest(pin, config.salt) === config.verifier) setConfig(null);
      else { setPin(''); setNotice('That PIN is not correct.'); }
    } catch { setNotice('Could not verify the PIN on this device.'); }
    finally { setBusy(false); }
  };
  return <main className="appLock"><section><span aria-hidden="true">⌁</span><h1>App locked</h1><p>Enter the PIN set for this app.</p><input aria-label="App PIN" type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]*" maxLength={12} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter' && pin) void unlock(); }} autoFocus /><button disabled={!pin || busy} onClick={() => void unlock()}>{busy ? 'Checking…' : 'Unlock'}</button>{notice && <p role="alert">{notice}</p>}</section></main>;
}

export function AppLockSettings({ app }: { app: string }) {
  const [configured, setConfigured] = useState(() => !!readConfig(app));
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!validPin(pin)) { setNotice('Choose a 6–12 digit PIN.'); return; }
    if (!configured && pin !== confirm) { setNotice('The PIN entries do not match.'); return; }
    setBusy(true);
    try {
      const salt = randomSalt();
      localStorage.setItem(key(app), JSON.stringify({ salt, verifier: await digest(pin, salt) }));
      setConfigured(true); setPin(''); setConfirm(''); setNotice('App lock saved. This app will lock now.');
      window.dispatchEvent(new Event('cleaning:security-changed'));
    } catch { setNotice('Could not save the app lock.'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    const config = readConfig(app);
    if (!config) return;
    setBusy(true);
    try {
      if (await digest(pin, config.salt) !== config.verifier) { setNotice('That PIN is not correct.'); return; }
      localStorage.removeItem(key(app)); setConfigured(false); setPin(''); setNotice('App lock removed.');
      window.dispatchEvent(new Event('cleaning:security-changed'));
    } catch { setNotice('Could not update the app lock.'); }
    finally { setBusy(false); }
  };
  return <section className="appLockSettings"><h2>App lock</h2><p>Keep this app’s local client and business records behind its own PIN. This is separate for each app.</p><label>{configured ? 'Current PIN' : 'New PIN'}<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]*" maxLength={12} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></label>{!configured && <label>Confirm PIN<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]*" maxLength={12} value={confirm} onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))} /></label>}<div>{configured ? <><button disabled={!pin || busy} onClick={() => void save()}>Change PIN</button><button className="quiet" disabled={!pin || busy} onClick={() => void remove()}>Remove lock</button></> : <button disabled={!pin || !confirm || busy} onClick={() => void save()}>Turn on app lock</button>}</div>{notice && <p role="status">{notice}</p>}</section>;
}
