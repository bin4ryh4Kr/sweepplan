import { useEffect, useState } from "react";
import { Capacitor } from '@capacitor/core';
import { analyzeRoomPhoto, newSurveyRoom, type VisionSettings } from "./vision";
import { ROOM_KINDS, roomArea, type SurveyRoom } from "./roomSurvey";
import { measureRoomFloor } from "./ar";
import "./photoSurvey.css";

async function resizePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a room image.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.78);
}

export function PhotoSurvey({
  rooms,
  onChange,
  onApply,
}: {
  rooms: SurveyRoom[];
  onChange: (rooms: SurveyRoom[]) => void;
  onApply: (rooms: SurveyRoom[]) => void;
}) {
  const [settings, setSettings] = useState<VisionSettings>({
    mode: 'device',
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "",
    key: "",
  });
  const [photo, setPhoto] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [download, setDownload] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<SurveyRoom>(newSurveyRoom);
  useEffect(() => {
    let live = true;
    void import('./deviceAi').then(({ installed }) => installed()).then(ok => { if (live) setModelReady(ok); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const installModel = async () => {
    setBusy(true); setError(''); setDownload(0);
    try {
      const { install, installed } = await import('./deviceAi');
      await install(setDownload);
      setModelReady(await installed());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not download the AI model.');
    } finally { setBusy(false); setDownload(null); }
  };
  const update = (patch: Partial<SurveyRoom>) =>
    setDraft((d) => ({ ...d, ...patch }));
  const add = () => {
    onChange([...rooms, draft]);
    setDraft(newSurveyRoom());
    setPhoto("");
    setNotes("");
    setError("");
  };
  const analyze = async () => {
    if (!photo) {
      setError("Take or choose a room photo first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const guess = await analyzeRoomPhoto(photo, notes, settings);
      update(guess);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Room analysis failed.",
      );
    } finally {
      setBusy(false);
    }
  };
  const measure = async () => {
    setBusy(true);
    setError("");
    try {
      update(await measureRoomFloor());
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "AR measurement failed. Enter dimensions manually.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="photoSurvey">
      <div className="surveyIntro">
        <h2>Room scan</h2>
        <p>
          Photo AI suggests a scope. Measure the floor with AR or enter
          dimensions, then review every detail before it reaches the quote.
        </p>
      </div>
      <div className="surveyConfig">
        <label>AI runs on
          <select value={settings.mode} onChange={e => setSettings(s => ({ ...s, mode: e.target.value as VisionSettings['mode'] }))}>
            <option value="device">This phone (private, free)</option>
            <option value="endpoint">My AI service</option>
          </select>
        </label>
        {settings.mode === 'device' ? <div>
          <p>{!Capacitor.isNativePlatform() ? 'On-phone AI is available in the installed app.' : modelReady ? 'On-phone AI is ready.' : 'Download the 2.8 GB model once. Photos and notes stay on this phone.'}</p>
          {Capacitor.isNativePlatform() && !modelReady && <button type="button" onClick={() => void installModel()} disabled={busy}>{download === null ? 'Download on-phone AI' : `Downloading ${Math.round(download * 100)}%`}</button>}
        </div> : <>
        <label>
          Vision API endpoint
          <input
            type="url"
            value={settings.endpoint}
            onChange={(e) =>
              setSettings((s) => ({ ...s, endpoint: e.target.value }))
            }
          />
        </label>
        <label>
          Vision model
          <input
            value={settings.model}
            placeholder="Your model name"
            onChange={(e) =>
              setSettings((s) => ({ ...s, model: e.target.value }))
            }
          />
        </label>
        <label>
          API key for this session
          <input
            type="password"
            autoComplete="off"
            value={settings.key}
            onChange={(e) =>
              setSettings((s) => ({ ...s, key: e.target.value }))
            }
          />
        </label>
        <small>
          Photo leaves this device only when you tap Analyze. The key and photo
          are not saved with the estimate.
        </small>
        </>}
      </div>
      <div className="surveyCapture">
        <input
          aria-label="Room photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              setPhoto(await resizePhoto(file));
              setError("");
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Could not open photo.",
              );
            }
          }}
        />
        {photo && <img src={photo} alt="Selected room" />}
        <textarea
          aria-label="Room notes"
          placeholder="Anything the photo misses?"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <button type="button" onClick={() => void analyze()} disabled={busy}>
          {busy ? "Analyzing…" : "Analyze photo"}
        </button>
      </div>
      {error && (
        <p className="surveyError" role="alert">
          {error}
        </p>
      )}
      <div className="surveyReview">
        <h3>Review this room</h3>
        <label>
          Room name
          <input
            value={draft.name}
            onChange={(e) => update({ name: e.target.value.slice(0, 60) })}
          />
        </label>
        <label>
          Room type
          <select
            value={draft.kind}
            onChange={(e) =>
              update({ kind: e.target.value as SurveyRoom["kind"] })
            }
          >
            {ROOM_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Floor
          <select
            value={draft.floor}
            onChange={(e) =>
              update({ floor: e.target.value as SurveyRoom["floor"] })
            }
          >
            <option value="">Unspecified</option>
            <option value="carpet">Carpet</option>
            <option value="tile">Tile</option>
            <option value="wood">Wood</option>
            <option value="concrete">Concrete</option>
          </select>
        </label>
        <label>
          Condition adjustment
          <select
            value={draft.condition}
            onChange={(e) =>
              update({
                condition: Number(e.target.value) as SurveyRoom["condition"],
              })
            }
          >
            {[0, 25, 35, 50].map((n) => (
              <option value={n} key={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
        <div className="surveyArHelp">
          <b>AR floor measurement</b>
          <p>Walk the room once, then aim the center + at each floor corner and mark all four corners in order. This measures a rectangular floor footprint—use the manual fields for irregular rooms.</p>
          <button type="button" onClick={() => void measure()} disabled={busy}>
            Open four-corner AR measure
          </button>
        </div>
        <div className="surveyDimensions">
          <label>
            Length, ft
            <input
              type="number"
              min="0"
              value={draft.lengthFt || ""}
              onChange={(e) =>
                update({
                  lengthFt: Math.max(0, Number(e.target.value) || 0),
                  measurementSource: "manual",
                  areaSqft: 0,
                })
              }
            />
          </label>
          <label>
            Width, ft
            <input
              type="number"
              min="0"
              value={draft.widthFt || ""}
              onChange={(e) =>
                update({
                  widthFt: Math.max(0, Number(e.target.value) || 0),
                  measurementSource: "manual",
                  areaSqft: 0,
                })
              }
            />
          </label>
        </div>
        <p>
          {roomArea(draft).toLocaleString()} sq ft{" "}
          {draft.measurementSource === "arcore-floor-plane"
            ? "from four AR floor corners; verify with a tape measure"
            : "from entered dimensions"}
        </p>
        <label>
          Visible cleaning tasks
          <textarea
            value={draft.observations.join("\n")}
            onChange={(e) =>
              update({
                observations: e.target.value
                  .split("\n")
                  .slice(0, 5)
                  .map((v) => v.slice(0, 100)),
              })
            }
          />
        </label>
        <button
          type="button"
          onClick={add}
          disabled={!draft.name.trim() || !roomArea(draft)}
        >
          Add reviewed room
        </button>
      </div>
      <div className="surveyRooms">
        <h3>Surveyed rooms</h3>
        {rooms.length ? (
          rooms.map((r) => (
            <div key={r.id}>
              <span>
                <b>{r.name}</b> · {roomArea(r)} sq ft
              </span>
              <button
                aria-label={`Remove ${r.name}`}
                onClick={() => onChange(rooms.filter((x) => x.id !== r.id))}
              >
                Remove
              </button>
            </div>
          ))
        ) : (
          <p>No rooms added yet.</p>
        )}
        <button
          type="button"
          disabled={!rooms.length || rooms.some((r) => !roomArea(r))}
          onClick={() => onApply(rooms)}
        >
          Use these rooms in estimate
        </button>
      </div>
    </div>
  );
}
