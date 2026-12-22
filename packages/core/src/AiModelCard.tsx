import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import './aiModelCard.css';

export function AiModelCard() {
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!Capacitor.isNativePlatform()) { setChecking(false); return; }
    void import('./deviceAi').then(({ installed }) => installed()).then(ok => { if (active) setReady(ok); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not check the model.'); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);
  const install = async () => {
    setError(''); setProgress(0);
    try {
      const device = await import('./deviceAi');
      await device.install(setProgress);
      setReady(await device.installed());
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The model download failed.'); }
    finally { setProgress(null); }
  };
  return <section className="aiModelCard">
    <h2>AI</h2>
    <p>AI is ready to use, with nothing to download. It reads room photos and receipts, suggests home details and drafts estimate wording. It needs an internet connection and has a daily free limit shared by everyone using the app. Your rates set the prices, not the AI.</p>
    <p>Photos and notes you send to the AI are not stored or used to train AI. The rest of your records stay on this phone.</p>
    {Capacitor.isNativePlatform() && !checking && (ready ? <p role="status">The offline AI is also on this phone. It takes over when there is no signal.</p>
      : <details><summary>Work without signal? Add offline AI (optional)</summary><p>This is a 2.8 GB download. Use Wi-Fi and keep about 4 GB free.</p>
          <button type="button" disabled={progress !== null} onClick={() => void install()}>{progress === null ? 'Download offline AI' : `Downloading ${Math.round(progress * 100)}%`}</button></details>)}
    {error && <p role="alert">{error}</p>}
  </section>;
}
