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
    <h2>On-phone AI</h2>
    <p>Read room photos and receipts, suggest home details, and draft estimate wording on this phone. Suggestions need your review; prices still come from your rates.</p>
    {!Capacitor.isNativePlatform() ? <p>Open the installed Android app to set up the model.</p>
      : checking ? <p>Checking the model…</p>
      : ready ? <p role="status">AI model ready on this phone.</p>
      : <><p>The private model download is about 2.8 GB per app. Use Wi-Fi and keep roughly 4 GB free for each app.</p>
          <button type="button" disabled={progress !== null} onClick={() => void install()}>{progress === null ? 'Download AI model' : `Downloading ${Math.round(progress * 100)}%`}</button></>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
