import { validContractTemplate } from "./contractTemplate";
import { useState } from "react";
import { validAppearance } from "./Appearance";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { applyLegacyMigration, previewLegacyMigration, type LegacyMigration } from "./legacyMigration";
import "./dataVault.css";

export type AppKind = "roomleaf" | "premisefield";
type Backup = {
  format: "cleaning-duo";
  app: AppKind;
  version: 1;
  createdAt: string;
  values: Record<string, unknown>;
};
const BackupFiles = registerPlugin<{ save(options: { name: string; data: string }): Promise<void>; open(): Promise<{ data: string }> }>("BackupFiles");
const operational = [
  "contract-template:v1",
  "appearance:v1",
  "leads:v1",
  "workers:v1",
  "visits:v1",
  "punches:v1",
  "expenses:v1",
  "trips:v1",
];
const allowed = (app: AppKind) =>
  app === "roomleaf"
    ? [
        "homes:v1",
        "sites:v1",
        "rates:v1",
        "costs:v1",
        "company:v1",
        "security:v1",
        "estimates:v1",
        "invoices:v1",
        "contracts:v1",
        ...operational,
      ]
    : ["sites:v1", "homes:v1", "rates:v1", "costs:v1", "company:v1", "security:v1", "estimates:v1", "invoices:v1", "contracts:v1", ...operational];
const backupName = (app: AppKind) =>
  `${app === 'roomleaf' ? 'roomleaf' : 'sweepplan'}-backup-${new Date().toISOString().slice(0, 10)}.json`;
const appName = (app: AppKind) => app === 'roomleaf' ? 'Roomleaf' : 'SweepPlan';

function snapshot(app: AppKind): Backup {
  const values: Record<string, unknown> = {};
  for (const name of allowed(app)) {
    const raw = localStorage.getItem(`${app}:${name}`);
    if (raw) values[name] = JSON.parse(raw);
  }
  return {
    format: "cleaning-duo",
    app,
    version: 1,
    createdAt: new Date().toISOString(),
    values,
  };
}

async function shareBackup(app: AppKind): Promise<void> {
  const name = backupName(app),
    data = JSON.stringify(snapshot(app));
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      data,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: `${appName(app)} backup`,
      files: [uri],
      dialogTitle: "Save your backup",
    });
    return;
  }
  const url = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const validRecord = (v: unknown) =>
  object(v) &&
  typeof v.id === "string" &&
  typeof v.updatedAt === "string" &&
  object(v.value) &&
  typeof v.value.client === "string" &&
  finite(v.value.sqft);
const validDocument = (v: unknown) =>
  object(v) &&
  typeof v.id === "string" &&
  typeof v.number === "string" &&
  object(v.client) &&
  typeof v.client.name === "string" &&
  Array.isArray(v.items) &&
  v.items.every(
    (x: unknown) =>
      object(x) &&
      typeof x.name === "string" &&
      finite(x.qty) &&
      finite(x.price),
  );
const validContract = (v: unknown) =>
  object(v) && typeof v.id === 'string' && typeof v.number === 'string' &&
  object(v.client) && typeof v.client.name === 'string' &&
  typeof v.provider === 'string' && typeof v.scope === 'string' &&
  typeof v.terms === 'string' && finite(v.price);
const validCompany = (v: unknown) =>
  object(v) && ["businessName", "contactName", "email", "phone", "website", "address", "cityStateZip", "taxId", "logoDataUrl"].every((key) => typeof v[key] === "string") &&
  (v.logoDataUrl as string).length <= 2_000_000;
const validSecurity = (v: unknown) =>
  object(v) && typeof v.salt === "string" && v.salt.length <= 100 &&
  typeof v.verifier === "string" && v.verifier.length <= 100;
const validOperational = (key: string, v: unknown) => {
  if (!object(v) || typeof v.id !== "string") return false;
  if (key.startsWith("leads:"))
    return (
      typeof v.name === "string" &&
      typeof v.stage === "string" &&
      finite(v.sqft) &&
      finite(v.monthly)
    );
  if (key.startsWith("workers:"))
    return (
      typeof v.name === "string" && finite(v.hourlyPay) && finite(v.weeklyHours)
    );
  if (key.startsWith("visits:"))
    return (
      typeof v.client === "string" &&
      finite(v.day) &&
      typeof v.start === "string" &&
      finite(v.hours) &&
      Array.isArray(v.workerIds) &&
      v.workerIds.every((x: unknown) => typeof x === "string")
    );
  if (key.startsWith("punches:"))
    return (
      typeof v.workerId === "string" &&
      typeof v.client === "string" &&
      typeof v.date === "string" &&
      typeof v.start === "string" &&
      typeof v.end === "string" &&
      finite(v.breakMin)
    );
  if (key.startsWith("expenses:"))
    return (
      typeof v.merchant === "string" &&
      typeof v.date === "string" &&
      finite(v.amount) &&
      typeof v.category === "string"
    );
  if (key.startsWith("trips:"))
    return (
      typeof v.date === "string" &&
      typeof v.purpose === "string" &&
      finite(v.miles) &&
      finite(v.rate)
    );
  return false;
};

export function parseBackup(raw: string, app: AppKind): Backup {
  if (raw.length > 10_000_000) throw new Error("Backup is too large.");
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object")
    throw new Error("This is not a valid backup.");
  const b = value as Partial<Backup>;
  if (b.format !== "cleaning-duo" || b.version !== 1 || b.app !== app)
    throw new Error(`Choose a ${appName(app)} backup from this app.`);
  if (
    typeof b.createdAt !== "string" ||
    !Number.isFinite(Date.parse(b.createdAt))
  )
    throw new Error("Backup date is invalid.");
  if (!b.values || typeof b.values !== "object" || Array.isArray(b.values))
    throw new Error("Backup data is missing.");
  const keys = Object.keys(b.values);
  if (keys.some((k) => !allowed(app).includes(k)))
    throw new Error("Backup contains unknown data fields.");
  for (const key of keys) {
    const item = b.values[key];
    if (key === "contract-template:v1") {
      if (!validContractTemplate(item)) throw new Error("Invalid contract template.");
    } else if (key === "appearance:v1") {
      if (!validAppearance(item)) throw new Error("Invalid appearance settings.");
    } else if (key.startsWith("rates:")) {
      if (
        !object(item) ||
        !Array.isArray(item.tiers) ||
        item.tiers.length !== 5 ||
        item.tiers.some(
          (tier: unknown) =>
            !Array.isArray(tier) ||
            tier.length !== 4 ||
            tier.some((n: unknown) => !finite(n)),
        )
      )
        throw new Error("Invalid rate settings.");
    } else if (key.startsWith("costs:")) {
      if (!object(item) || Object.values(item).some((v) => !finite(v)))
        throw new Error("Invalid cost settings.");
    } else if (key.startsWith("company:")) {
      if (!validCompany(item)) throw new Error("Invalid business profile.");
    } else if (key.startsWith("security:")) {
      if (!validSecurity(item)) throw new Error("Invalid app lock settings.");
    } else if (
      !Array.isArray(item) ||
      item.length > 5000 ||
      item.some((x) =>
        key.startsWith("homes:") || key.startsWith("sites:")
          ? !validRecord(x)
          : key.startsWith("contracts:") ? !validContract(x)
          : key.startsWith("estimates:") || key.startsWith("invoices:")
            ? !validDocument(x)
            : !validOperational(key, x),
      )
    )
      throw new Error(`Invalid ${key} records.`);
  }
  return b as Backup;
}

export function DataVault({ app }: { app: AppKind }) {
  const [candidate, setCandidate] = useState<Backup | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [migration, setMigration] = useState<LegacyMigration | null>(null);
  const [migrationConfirmed, setMigrationConfirmed] = useState(false);
  const [includeSettings, setIncludeSettings] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const drive = async (restoreFile: boolean) => {
    setBusy(true);
    try {
      if (restoreFile) {
        const result = await BackupFiles.open();
        setCandidate(parseBackup(result.data, app)); setConfirmed(false);
        setNotice("Review this backup before restoring. Your data has not changed.");
      } else {
        await BackupFiles.save({ name: backupName(app), data: JSON.stringify(snapshot(app)) });
        setNotice("Backup written to your chosen location. Google Drive handles upload and sync.");
      }
    } catch(cause) { if (restoreFile) { setCandidate(null); setConfirmed(false); } setNotice(cause instanceof Error ? cause.message : "Backup action failed."); }
    finally { setBusy(false); }
  };
  const exportNow = async () => {
    try {
      await shareBackup(app);
      setNotice(
        "Backup share opened. Save the file somewhere you can find it.",
      );
    } catch (cause) {
      setNotice(
        cause instanceof Error ? cause.message : "Could not make backup.",
      );
    }
  };
  const choose = async (file?: File) => {
    if (!file) return;
    try {
      setCandidate(parseBackup(await file.text(), app));
      setConfirmed(false);
      setNotice("Review this backup before restoring.");
    } catch (cause) {
      setCandidate(null);
      setNotice(
        cause instanceof Error ? cause.message : "Could not open backup.",
      );
    }
  };
  const chooseLegacy = async (file?: File) => {
    if (!file) return;
    try {
      setMigration(previewLegacyMigration(await file.text(), app));
      setMigrationConfirmed(false);
      setNotice("Review the filtered B&M Bids records before importing.");
    } catch (cause) {
      setMigration(null);
      setNotice(cause instanceof Error ? cause.message : "Could not open B&M Bids backup.");
    }
  };
  const restore = () => {
    if (!candidate || !confirmed) return;
    const before = new Map<string, string | null>();
    for (const name of allowed(app))
      before.set(name, localStorage.getItem(`${app}:${name}`));
    try {
      for (const name of allowed(app)) {
        const key = `${app}:${name}`;
        if (Object.prototype.hasOwnProperty.call(candidate.values, name))
          localStorage.setItem(key, JSON.stringify(candidate.values[name]));
        else localStorage.removeItem(key);
      }
      window.location.reload();
    } catch {
      for (const [name, value] of before) {
        const key = `${app}:${name}`;
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      setNotice("Restore failed. Original app data was kept.");
    }
  };
  const migrate = async () => {
    if (!migration || !migrationConfirmed) return;
    const safetyKey = `${app}:migration-safety:v1`;
    const before = new Map<string, string | null>();
    for (const name of Object.keys(migration.values))
      before.set(name, localStorage.getItem(`${app}:${name}`));
    try {
      // This is kept on-device even if the Android share sheet is dismissed.
      localStorage.setItem(safetyKey, JSON.stringify(snapshot(app)));
      setNotice("Recovery snapshot saved. Save the external backup, then close the share sheet to import.");
      await shareBackup(app);
      applyLegacyMigration(app, migration, includeSettings);
      window.location.reload();
    } catch (cause) {
      for (const [name, value] of before) {
        const key = `${app}:${name}`;
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      setNotice(cause instanceof Error ? cause.message : "Import failed. Original app data was kept.");
    }
  };
  return (
    <div className="dataVault">
      <h2>Backup and restore</h2>
      {Capacitor.isNativePlatform() && <section><h3>Google Drive backup</h3><p>Choose Google Drive in the file picker’s menu, then select your account and folder. Install and sign in to the Drive app if it is missing. Backups are manual; they contain your business records. AI model downloads are not included.</p><div className="vaultActions"><button disabled={busy} onClick={() => void drive(false)}>Back up to Google Drive / Files</button><button disabled={busy} onClick={() => void drive(true)}>Restore from Google Drive / Files</button></div></section>}
      <p>
        Save a backup before replacing this app’s records. Each app has its own
        backup format and storage.
      </p>
      <div className="vaultActions">
        <button onClick={() => void exportNow()}>Save backup</button>
        <label>
          Choose backup to restore
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
        </label>
        <label>
          Migrate B&amp;M Bids backup
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void chooseLegacy(e.target.files?.[0])}
          />
        </label>
      </div>
      {candidate && (
        <div className="vaultPreview">
          <h3>Restore preview</h3>
          <p>
            {appName(candidate.app)} · Created{" "}
            {new Date(candidate.createdAt).toLocaleString()}
          </p>
          {allowed(app).map((name) => (
            <div key={name}>
              <span>{name.replace(":v1", "")}</span>
              <b>
                {Array.isArray(candidate.values[name])
                  ? `${(candidate.values[name] as unknown[]).length} records`
                  : candidate.values[name]
                    ? "Settings included"
                    : "Empty"}
              </b>
            </div>
          ))}
          <label className="vaultConfirm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{" "}
            I saved my current backup and want to replace this app’s data.
          </label>
          <button disabled={!confirmed} onClick={restore}>
            Restore this backup
          </button>
        </div>
      )}
      {migration && (
        <div className="vaultPreview migrationPreview">
          <h3>Migrate from B&amp;M Bids</h3>
          {migration.values["contract-template:v1"] ? <p>Your saved contract template is included. An existing template is kept unless you select replacement below.</p> : null}
          <p>
            Only {app === "roomleaf" ? "residential" : "commercial"} bids,
            documents, agreements, and leads will enter {appName(app)}. Existing
            records stay unless they have the same ID.
          </p>
          {Object.entries(migration.counts).map(([name, count]) => (
            <div key={name}>
              <span>{name.replace(":v1", "")}</span>
              <b>{count} records</b>
            </div>
          ))}
          <label className="vaultConfirm">
            <input
              type="checkbox"
              checked={includeSettings}
              onChange={(e) => setIncludeSettings(e.target.checked)}
            />
            Replace existing pricing, cost settings, and contract template with the B&amp;M Bids settings.
          </label>
          {(migration.skippedContracts > 0 || migration.skippedReceiptPhotos > 0) && (
            <p className="migrationNote">
              {migration.skippedContracts > 0 ? `${migration.skippedContracts} agreement(s) could not be safely converted. ` : ""}
              {migration.skippedReceiptPhotos > 0 ? `${migration.skippedReceiptPhotos} receipt photo(s) stay in B&amp;M Bids; their expense records will import.` : ""}
            </p>
          )}
          <label className="vaultConfirm">
            <input
              type="checkbox"
              checked={migrationConfirmed}
              onChange={(e) => setMigrationConfirmed(e.target.checked)}
            />
            I understand this imports only the {app === "roomleaf" ? "residential" : "commercial"} side into this app.
          </label>
          <button disabled={!migrationConfirmed} onClick={() => void migrate()}>
            Save backup and import
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
