export const ACCENTS = { forest: "#236447", ocean: "#245fc1", violet: "#7042b5", rose: "#ae365d", amber: "#885508" };
export function brandColor(app: string): string {
  const fallback = app === 'roomleaf' ? ACCENTS.forest : ACCENTS.ocean;
  try {
    const value = JSON.parse(localStorage.getItem(`${app}:appearance:v1`) || '{}').accent;
    return Object.hasOwn(ACCENTS, value) ? (ACCENTS as Record<string, string>)[value] : (/^#[0-9a-f]{6}$/i.test(value) ? value : fallback);
  } catch { return fallback; }
}
export function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}
export function luminance(hex: string): number {
  const c = rgb(hex).map(n => { const s = n / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; });
  return c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
}
export function onBrand(hex: string): string { return luminance(hex) > .179 ? '#000000' : '#ffffff'; }

/** Keep brand-colored links readable on both theme surfaces. */
export function readableAccent(hex: string, dark: boolean): string {
  const bg = luminance(dark ? '#22313d' : '#e4ebed');
  const source = rgb(hex);
  for (let step = 0; step <= 20; step++) {
    const mix = step / 20;
    const value = '#' + source.map(c => Math.round(c * (1 - mix) + (dark ? 255 : 0) * mix).toString(16).padStart(2, '0')).join('');
    const l = luminance(value);
    if ((Math.max(bg, l) + .05) / (Math.min(bg, l) + .05) >= 4.5) return value;
  }
  return dark ? '#ffffff' : '#000000';
}
