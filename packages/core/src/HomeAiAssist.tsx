import { useState } from 'react';
import type { ResBid } from './calc';
import { applyHomeGuess, suggestHome, type HomeGuess } from './aiTasks';
import { aiProviders, useAiConsent } from './onlineAi';
import { PhotoPicker } from './photos';
import './homeAiAssist.css';

export function HomeAiAssist({ bid, onApply }: { bid: ResBid; onApply: (patch: Partial<ResBid>) => void }) {
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [guess, setGuess] = useState<HomeGuess | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [consent, consentNote] = useAiConsent();
  return <section className="homeAi">
    <h2>AI walkthrough</h2>
    <p>Add notes or up to four photos. AI suggests visible details; you review them before they change the bid. Enter square footage yourself or use a reviewed room scan.</p>
    {consentNote}
    <label>Walkthrough notes<textarea value={notes} onChange={e => setNotes(e.target.value)} /></label>
    <PhotoPicker label="Home photo" photos={photos} limit={4} disabled={busy} onChange={next => { setPhotos(next); setGuess(null); }} onError={setError} />
    {photos.length > 0 && <small>{photos.length} photo{photos.length === 1 ? '' : 's'} ready; photos are not saved in the bid.</small>}
    <button type="button" disabled={busy || !consent || (!notes.trim() && !photos.length)} onClick={async () => {
      setBusy(true); setGuess(null); setError('');
      try { setGuess(await suggestHome(await aiProviders(), notes, photos)); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'AI walkthrough failed.'); }
      finally { setBusy(false); }
    }}>{busy ? 'Analyzing…' : 'Get AI suggestions'}</button>
    {guess && <div className="homeAiReview"><b>AI suggests</b><p>{guess.beds} bedrooms · {guess.full} full / {guess.half} half baths · condition +{guess.cond}%</p>
      {guess.addOns.length > 0 && <p>Extras: {guess.addOns.join(', ')}</p>}{guess.notes && <p style={{ whiteSpace: 'pre-line' }}>{guess.notes}</p>}
      <button type="button" onClick={() => { onApply(applyHomeGuess(bid, guess)); setGuess(null); }}>Use reviewed suggestions</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
