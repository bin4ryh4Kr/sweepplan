import { expect, it, vi } from 'vitest';
import { ACCENTS, brandColor, luminance, onBrand } from './brand';
it('keeps foreground contrast at least 4.5:1 for presets and custom colors', () => {
  for (const hex of [...Object.values(ACCENTS), '#FFFFFF', '#FFFF00', '#000000', '#777777', '#00FFFF']) {
    const l = luminance(hex);
    const ratio = onBrand(hex) === '#000000' ? (l + .05) / .05 : 1.05 / (l + .05);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  }
});
it('uses each app’s saved color with safe defaults for old or malformed settings', () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key.startsWith('roomleaf') ? '{"accent":"rose"}' : '{"accent":"#FFFF00"}' });
  expect(brandColor('roomleaf')).toBe(ACCENTS.rose);
  expect(brandColor('premisefield')).toBe('#FFFF00');
  vi.stubGlobal('localStorage', { getItem: () => '{"accent":"constructor"}' });
  expect(brandColor('roomleaf')).toBe(ACCENTS.forest);
  vi.stubGlobal('localStorage', { getItem: () => '{bad' });
  expect(brandColor('roomleaf')).toBe(ACCENTS.forest);
  vi.unstubAllGlobals();
});

it('keeps accent links readable against light and dark surfaces', async () => {
  const { readableAccent } = await import('./brand');
  for (const dark of [false, true]) for (const hex of [...Object.values(ACCENTS), '#FFFFFF', '#FFFF00', '#000000']) {
    const bg = luminance(dark ? '#22313d' : '#e4ebed');
    const fg = luminance(readableAccent(hex, dark));
    expect((Math.max(bg, fg) + .05) / (Math.min(bg, fg) + .05)).toBeGreaterThanOrEqual(4.5);
  }
});
