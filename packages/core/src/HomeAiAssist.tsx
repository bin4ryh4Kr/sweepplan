import { useState } from 'react';
import type { ResBid } from './calc';
import { applyHomeGuess, suggestHome, type HomeGuess } from './aiTasks';
import { deviceProvider } from './vision';
import './homeAiAssist.css';

async function imageData(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPEG, PNG, or WebP photo.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.78);
}

export function HomeAiAssist({ bid, onApply }: { bid: ResBid; onApply: (patch: Partial<ResBid>) => void }) {
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [guess, setGuess] = useState<HomeGuess | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <section className="homeAi">
    <h2>AI walkthrough</h2>
    <p>Add notes or up to four photos. On-phone AI suggests visible details; you review them before they change the bid. Enter square footage yourself or use a reviewed room scan.</p>
    <label>Walkthrough notes<textarea value={notes} onChange={e => setNotes(e.target.value)} /></label>
    <label>Home photos<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple onChange={async e => {
      const files = [...(e.target.files || [])].slice(0, 4);
      setGuess(null); setError('');
      try { setPhotos(await Promise.all(files.map(imageData))); }
      catch (cause) { setPhotos([]); setError(cause instanceof Error ? cause.message : 'Could not open photos.'); }
    }} /></label>
    {photos.length > 0 && <small>{photos.length} photo{photos.length === 1 ? '' : 's'} ready; photos are not saved in the bid.</small>}
    <button type="button" disabled={busy || (!notes.trim() && !photos.length)} onClick={async () => {
      setBusy(true); setGuess(null); setError('');
      try { setGuess(await suggestHome([deviceProvider()], notes, photos)); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'AI walkthrough failed.'); }
      finally { setBusy(false); }
    }}>{busy ? 'Analyzing…' : 'Analyze on this phone'}</button>
    {guess && <div className="homeAiReview"><b>AI suggests</b><p>{guess.beds} bedrooms · {guess.full} full / {guess.half} half baths · condition +{guess.cond}%</p>
      {guess.addOns.length > 0 && <p>Extras: {guess.addOns.join(', ')}</p>}{guess.notes && <p>{guess.notes}</p>}
      <button type="button" onClick={() => { onApply(applyHomeGuess(bid, guess)); setGuess(null); }}>Use reviewed suggestions</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
