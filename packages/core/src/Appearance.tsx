import { Capacitor, registerPlugin } from "@capacitor/core";
const SystemAppearance = registerPlugin<{ appearance(options: { dark: boolean }): Promise<void> }>("BackupFiles");
import { useState } from "react";
import { ACCENTS, onBrand, readableAccent } from "./brand";
export { ACCENTS } from "./brand";
export type Appearance = { mode: "light" | "dark" | "system"; accent: keyof typeof ACCENTS | `#${string}` };
export function validAppearance(value: unknown): value is Appearance {
  if (!value || typeof value !== "object") return false;
  const v = value as Appearance;
  return ["light", "dark", "system"].includes(v.mode) && (Object.hasOwn(ACCENTS, v.accent) || /^#[0-9a-fA-F]{6}$/.test(v.accent));
}
function read(app: string): Appearance {
  try { const v = JSON.parse(localStorage.getItem(`${app}:appearance:v1`) || "null"); if (validAppearance(v)) return v; } catch {}
  return { mode: "system", accent: app === "roomleaf" ? "forest" : "ocean" };
}
function apply(value: Appearance) {
  const dark = value.mode === "dark" || (value.mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  if (Capacitor.isNativePlatform()) void SystemAppearance.appearance({ dark }).catch(() => {});
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  const accent = (ACCENTS as Record<string, string>)[value.accent] || value.accent;
  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--on-accent", onBrand(accent));
  document.documentElement.style.setProperty("--accent-text", readableAccent(accent, dark));
}
export function initializeAppearance(app: string) {
  apply(read(app));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => apply(read(app)));
}
export function AppearanceSettings({ app }: { app: string }) {
  const [value, setValue] = useState(() => read(app));
  const [hexDraft, setHexDraft] = useState(value.accent.startsWith("#") ? value.accent : "");
  const [notice, setNotice] = useState("");
  const update = (next: Appearance) => {
    try { localStorage.setItem(`${app}:appearance:v1`, JSON.stringify(next)); setValue(next); apply(next); setNotice("Appearance saved. Brand color also applies to PDFs."); }
    catch { setNotice("Could not save appearance. Free some device storage and try again."); }
  };
  return <section className="appearanceSettings"><h2>Appearance</h2><label>Display mode<select value={value.mode} onChange={e => update({ ...value, mode: e.target.value as Appearance["mode"] })}><option value="system">Use device setting</option><option value="light">Light</option><option value="dark">Dark</option></select></label><fieldset><legend>Accent color</legend><div className="accentChoices">{Object.entries(ACCENTS).map(([name, color]) => <button key={name} aria-pressed={value.accent === name} onClick={() => { setHexDraft(""); update({ ...value, accent: name as keyof typeof ACCENTS }); }}><span style={{ background: color }} />{name}{value.accent === name ? " ✓" : ""}</button>)}</div><label className="customHex">Your brand hex color<input type="text" inputMode="text" maxLength={7} placeholder="#1A5E45" value={hexDraft} onChange={e => { const hex = e.target.value; setHexDraft(hex); if (/^#[0-9a-fA-F]{6}$/.test(hex)) update({ ...value, accent: hex.toUpperCase() as `#${string}` }); }} onBlur={() => { if (!/^#[0-9a-fA-F]{6}$/.test(hexDraft) && hexDraft) setNotice("Enter a six-digit hex color, such as #1A5E45."); }} /></label></fieldset><p role="status">{notice}</p></section>;
}
