import { useEffect, useRef, useState } from "react";
import { analyzeRoomPhotos, newSurveyRoom } from "./vision";
import { aiProviders, useAiConsent } from "./onlineAi";
import { PhotoPicker } from "./photos";
import { ROOM_KINDS, roomArea, type SurveyRoom } from "./roomSurvey";
import { measureRoomFloor } from "./ar";
import "./photoSurvey.css";

export function PhotoSurvey({
  rooms,
  onChange,
  onApply,
}: {
  rooms: SurveyRoom[];
  onChange: (rooms: SurveyRoom[]) => void;
  onApply: (rooms: SurveyRoom[]) => void;
}) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filled, setFilled] = useState(false);
  const [draft, setDraft] = useState<SurveyRoom>(newSurveyRoom);
  const [consent, consentNote] = useAiConsent();
  // The AR button sits below the message, so bring the message into view.
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: "center" }); }, [error]);
  const update = (patch: Partial<SurveyRoom>) =>
    setDraft((d) => ({ ...d, ...patch }));
  const add = () => {
    onChange([...rooms, draft]);
    setDraft(newSurveyRoom());
    setPhotos([]);
    setFilled(false);
    setNotes("");
    setError("");
  };
  const analyze = async () => {
    setBusy(true);
    setError("");
    try {
      const guess = await analyzeRoomPhotos(await aiProviders(), photos, notes);
      update({ ...guess, name: guess.name || draft.name });
      setFilled(true);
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
      <div className="surveyCapture">
        {consentNote}
        <p>Take one to four photos of the same room. Stand in a corner so the floor shows.</p>
        <PhotoPicker label="Room photo" photos={photos} limit={4} disabled={busy} onChange={setPhotos} onError={setError} />
        <textarea
          aria-label="Room notes"
          placeholder="Anything the photo misses?"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <button type="button" onClick={() => void analyze()} disabled={busy || !consent || !photos.length}>
          {busy ? "Working…" : photos.length > 1 ? "Analyze photos" : "Analyze photo"}
        </button>
      </div>
      {error && (
        <p ref={errorRef} className="surveyError" role="alert">
          {error}
        </p>
      )}
      <div className="surveyReview">
        <h3>Review this room</h3>
        {filled && <p role="status">The AI filled in this room. Check each field, then add the size.</p>}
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
          <p>Walk the room once, then aim the center + where the floor meets the walls and mark all four corners in order. Use the length and width boxes for rooms that are not rectangular.</p>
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
                  .slice(0, 8)
                  .map((v) => v.slice(0, 240)),
              })
            }
          />
        </label>
        {!roomArea(draft) && <p>Enter the length and width, or use AR, to add this room.</p>}
        <button
          type="button"
          onClick={add}
          disabled={busy || !draft.name.trim() || !roomArea(draft)}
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
