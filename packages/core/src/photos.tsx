import { useRef } from 'react';

/** Shrinks a camera or gallery photo so it uploads quickly and stays under the AI service's size limit. */
export async function loadPhoto(file: File, max = 1280, quality = 0.78): Promise<string> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('That photo could not be opened. Choose a JPEG, PNG or WebP photo.'); }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', quality);
}

/** Camera and gallery buttons. Android's file input opens only one or the other, so each gets its own. */
export function PhotoPicker({ label, photos, limit, disabled, onChange, onError, max, quality }: {
  label: string; photos: string[]; limit: number; disabled?: boolean;
  onChange: (photos: string[]) => void; onError: (message: string) => void; max?: number; quality?: number;
}) {
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  const pick = async (input: HTMLInputElement) => {
    const files = [...(input.files || [])];
    input.value = ''; // so the same photo can be picked again
    if (!files.length) return;
    try {
      const added: string[] = [];
      for (const file of files.slice(0, limit)) added.push(await loadPhoto(file, max, quality));
      onChange(limit === 1 ? added : [...photos, ...added].slice(0, limit));
      onError(limit > 1 && photos.length + files.length > limit ? `Only ${limit} photos can be used at once.` : '');
    } catch (cause) { onError(cause instanceof Error ? cause.message : 'Could not open that photo.'); }
  };
  const full = limit > 1 && photos.length >= limit;
  return <div className="photoPicker">
    <div className="photoPickerButtons">
      <button type="button" disabled={disabled || full} onClick={() => camera.current?.click()}>Take photo</button>
      <button type="button" disabled={disabled || full} onClick={() => gallery.current?.click()}>Choose from gallery</button>
    </div>
    <input ref={camera} hidden aria-label={`${label}: camera`} type="file" accept="image/*" capture="environment" onChange={e => void pick(e.currentTarget)} />
    <input ref={gallery} hidden aria-label={`${label}: gallery`} type="file" accept="image/*" multiple={limit > 1} onChange={e => void pick(e.currentTarget)} />
    {photos.length > 0 && <div className="photoPickerThumbs">{photos.map((photo, i) => <span key={`${i}-${photo.length}`}>
      <img src={photo} alt={`${label} ${i + 1}`} />
      <button type="button" disabled={disabled} aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(photos.filter((_, n) => n !== i))}>×</button>
    </span>)}</div>}
  </div>;
}
