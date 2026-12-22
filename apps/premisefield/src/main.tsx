import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AppearanceSettings,
  initializeAppearance,
  AiModelCard,
  AppLock,
  AppLockSettings,
  CompanyProfileSettings,
  applyCommercialSurvey,
  DataVault,
  DocumentDesk,
  OperationsDesk,
  estimateFromCommercial,
  commercial,
  comparePlans,
  DEFAULT_COM,
  DEFAULT_COSTS,
  INDUSTRY_COSTS,
  PhotoSurvey,
  readRecords,
  saveRecord,
  SPACE_TYPES,
  type ComBid,
  type Costs,
  type SurveyRoom,
} from "@cleaning/core";
import "./style.css";
import "../../../packages/core/src/appearance.css";
initializeAppearance("premisefield");

const siteKey = "premisefield:sites:v1";
const costKey = "premisefield:costs:v1";
const cash = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
function loadCosts(): Costs {
  try {
    return {
      ...INDUSTRY_COSTS(),
      ...JSON.parse(localStorage.getItem(costKey) || "{}"),
    };
  } catch {
    return INDUSTRY_COSTS();
  }
}
function Field({
  label,
  value,
  onChange,
  type = "number",
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        aria-label={label}
        type={type}
        min={type === "number" ? 0 : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function App() {
  const [tab, setTab] = useState<
    | "sites"
    | "survey"
    | "scan"
    | "model"
    | "documents"
    | "operations"
    | "preferences"
    | "settings"
  >("sites");
  const [moreOpen, setMoreOpen] = useState(false);
  const [bid, setBid] = useState<ComBid>(() => {
    const fresh = { ...DEFAULT_COM, visits: 5, crew: 1 };
    try { return { ...fresh, ...JSON.parse(localStorage.getItem("premisefield:in-progress:v1") || "{}") }; }
    catch { return fresh; }
  });
  const [costs, setCosts] = useState<Costs>(loadCosts);
  const [records, setRecords] = useState(() => readRecords<ComBid>(siteKey));
  const [notice, setNotice] = useState("");
  // Android can close the app while the camera is open, so keep the estimate in progress on the phone.
  useEffect(() => { try { localStorage.setItem("premisefield:in-progress:v1", JSON.stringify(bid)); } catch { /* storage full: the Save button reports it */ } }, [bid]);
  useEffect(() => {
    const pricing = () => setCosts(loadCosts());
    const recordsChanged = () => setRecords(readRecords<ComBid>(siteKey));
    window.addEventListener("cleaning:pricing-changed", pricing);
    window.addEventListener("cleaning:records-changed", recordsChanged);
    return () => { window.removeEventListener("cleaning:pricing-changed", pricing); window.removeEventListener("cleaning:records-changed", recordsChanged); };
  }, []);
  useEffect(() => { setMoreOpen(false); window.scrollTo(0, 0); }, [tab]);
  const quote = commercial(bid, costs);
  const ratesReady =
    costs.wage > 0 &&
    costs.profit > 0 &&
    costs.round > 0 &&
    costs.profit + costs.overhead < 95;
  const configured = ratesReady && bid.sqft > 0 && bid.visits > 0;
  const setNum = (key: keyof ComBid, v: string) =>
    setBid((b) => ({ ...b, [key]: Math.max(0, Number(v) || 0) }));
  const setCost = (key: keyof Costs, v: string) =>
    setCosts((c) => ({ ...c, [key]: Math.max(0, Number(v) || 0) }));
  const save = () => {
    if (!configured) {
      setNotice(
        "Complete the site survey and cost settings before saving a price.",
      );
      return;
    }
    if (!bid.client.trim()) {
      setNotice("Enter a site name first.");
      return;
    }
    const next = saveRecord(siteKey, bid);
    setBid(next[0].value);
    setRecords(next);
    setNotice("Site model saved on this device.");
  };
  return (
    <div className="workspace">
      <aside>
        <div className="brand">
          <div className="symbol"><img src="/sweepplan-mark.svg" alt="" /></div>
          <div>
            <strong>SWEEP<span>PLAN</span></strong>
            <small>COMMERCIAL OPERATIONS</small>
          </div>
        </div>
        <div className="sideLabel">WORKSPACE</div>
        <button
          className={tab === "sites" ? "selected" : ""}
          onClick={() => setTab("sites")}
        >
          ▦ <span>Sites</span>
          <b>{records.length}</b>
        </button>
        <button
          className={tab === "survey" ? "selected" : ""}
          onClick={() => setTab("survey")}
        >
          ⌗ <span>Site survey</span>
        </button>
        <button
          className={tab === "scan" ? "selected" : ""}
          onClick={() => setTab("scan")}
        >
          ◎ <span>Room scan</span>
        </button>
        <button
          className={tab === "model" ? "selected" : ""}
          onClick={() => setTab("model")}
        >
          ◫ <span>Cost model</span>
        </button>
        <button
          className={tab === "documents" ? "selected" : ""}
          onClick={() => setTab("documents")}
        >
          ▤ <span>Proposals & invoices</span>
        </button>
        <button
          className={tab === "operations" ? "selected" : ""}
          onClick={() => setTab("operations")}
        >
          ☷ <span>Operations</span>
        </button>
        <div className="sideLabel lower">CONFIGURATION</div>
        <button
          className={tab === "settings" ? "selected" : ""}
          onClick={() => setTab("preferences")}
        >
          ⚙ <span>Settings</span>
        </button>
        <div className="asideFoot">FIELD QUOTING / v0.1</div>
      </aside>
      <div className="content">
        <header>
          <div className="mobileBrand">
            <img src="/sweepplan-mark.svg" alt="" /> SWEEPPLAN
          </div>
          <span>COMMERCIAL / FIELD DESK</span>
          <span className="live">● OFFLINE READY</span>
        </header>
        <main>
          {tab === "sites" && (
            <>
              <div className="eyebrow">SITE PORTFOLIO / OVERVIEW</div>
              <div className="pageHead">
                <div>
                  <h1>
                    Sites under review<span>.</span>
                  </h1>
                  <p>Turn a walkthrough into a defensible service price.</p>
                </div>
                <button
                  className="action"
                  onClick={() => {
                    setBid({ ...DEFAULT_COM, visits: 5, crew: 1 });
                    setTab("survey");
                  }}
                >
                  + New site
                </button>
              </div>
              {(!!bid.survey?.length || !!bid.client.trim() || bid.sqft > 0) && <p><button className="outline" onClick={() => setTab("survey")}>Continue {bid.client.trim() || "the site in progress"}</button></p>}
              <div className="metrics">
                <div>
                  <small>ACTIVE MODELS</small>
                  <strong>{records.length.toString().padStart(2, "0")}</strong>
                </div>
                <div>
                  <small>MONTHLY VALUE</small>
                  <strong>
                    {cash(
                      records.reduce(
                        (n, r) => n + commercial(r.value, costs).monthly,
                        0,
                      ),
                    )}
                  </strong>
                </div>
                <div>
                  <small>RATE STATUS</small>
                  <strong className="status">
                    {ratesReady ? "READY" : "SETUP NEEDED"}
                  </strong>
                </div>
              </div>
              <div className="panel">
                <div className="panelTitle">
                  <h2>Site models</h2>
                  <span>SELECT TO CONTINUE →</span>
                </div>
                {records.length ? (
                  records.map((r) => (
                    <button
                      className="site"
                      key={r.id}
                      onClick={() => {
                        setBid(r.value);
                        setTab("survey");
                      }}
                    >
                      <div>
                        <b>{r.value.client}</b>
                        <small>
                          {SPACE_TYPES[r.value.space]?.name} ·{" "}
                          {r.value.sqft.toLocaleString()} sq ft
                        </small>
                      </div>
                      <span>
                        {cash(commercial(r.value, costs).monthly)} / MO
                      </span>
                      <i>↗</i>
                    </button>
                  ))
                ) : (
                  <div className="empty">
                    No sites yet. Create a survey to start your first model.
                  </div>
                )}
              </div>
            </>
          )}
          {tab === "survey" && (
            <>
              <div className="eyebrow">SITE / 01 SURVEY</div>
              <div className="pageHead">
                <div>
                  <h1>
                    Map the operation<span>.</span>
                  </h1>
                  <p>Capture the building, workload, and service rhythm.</p>
                </div>
                <button className="outline" onClick={() => setTab("sites")}>
                  All sites
                </button>
              </div>
              <div className="panel form">
                <div className="panelTitle">
                  <h2>01 / Facility</h2>
                  <span>REQUIRED INPUTS</span>
                </div>
                <Field
                  label="Site / client name"
                  type="text"
                  value={bid.client}
                  onChange={(v) => setBid((b) => ({ ...b, client: v }))}
                />
                <label className="field">
                  <span>Space type</span>
                  <select
                    value={bid.space}
                    onChange={(e) => setNum("space", e.target.value)}
                  >
                    {SPACE_TYPES.map((x, i) => (
                      <option value={i} key={x.name}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid">
                  <Field
                    label="Cleanable sq ft"
                    value={bid.sqft || ""}
                    onChange={(v) => { setNum("sqft", v); setBid((b) => ({ ...b, rooms: [] })); }}
                  />
                  <Field
                    label="Visits per week"
                    value={bid.visits || ""}
                    onChange={(v) => setNum("visits", v)}
                  />
                  <Field
                    label="Restrooms"
                    value={bid.restrooms || ""}
                    onChange={(v) => setNum("restrooms", v)}
                  />
                  <Field
                    label="Kitchens / breakrooms"
                    value={bid.kitchens || ""}
                    onChange={(v) => setNum("kitchens", v)}
                  />
                  <Field
                    label="Crew size"
                    value={bid.crew || ""}
                    onChange={(v) => setNum("crew", v)}
                  />
                  <Field
                    label="Drive minutes"
                    value={bid.drive || ""}
                    onChange={(v) => setNum("drive", v)}
                  />
                </div>
                <div className="footerActions">
                  <button className="outline" onClick={() => setTab("scan")}>
                    Scan rooms
                  </button>
                  <button className="action" onClick={() => setTab("model")}>
                    Build cost model →
                  </button>
                </div>
              </div>
            </>
          )}
          {tab === "scan" && (
            <>
              <div className="eyebrow">SITE / ROOM SCAN</div>
              <div className="pageHead">
                <div>
                  <h1>
                    Survey by room<span>.</span>
                  </h1>
                  <p>
                    Review the visible scope and measured area before costing.
                  </p>
                </div>
              </div>
              <div className="panel form">
                <PhotoSurvey
                  rooms={bid.survey || []}
                  onChange={(rooms: SurveyRoom[]) =>
                    setBid((b) => ({
                      ...b,
                      survey: rooms,
                      surveyComplete: false,
                    }))
                  }
                  onApply={(rooms: SurveyRoom[]) => {
                    setBid((b) => ({
                      ...b,
                      ...applyCommercialSurvey(b, rooms, true),
                    }));
                    setTab("model");
                  }}
                />
              </div>
            </>
          )}
          {tab === "model" && (
            <>
              <div className="eyebrow">SITE / 02 COST MODEL</div>
              <div className="pageHead">
                <div>
                  <h1>
                    {bid.client || "Untitled site"}
                    <span>.</span>
                  </h1>
                  <p>
                    {SPACE_TYPES[bid.space]?.name} · {bid.sqft.toLocaleString()}{" "}
                    sq ft · {bid.visits} visits / week
                  </p>
                </div>
                <button className="outline" onClick={() => setTab("survey")}>
                  Edit survey
                </button>
              </div>
              <div className="resultGrid">
                <div className="darkResult">
                  <small>RECOMMENDED / PER VISIT</small>
                  <strong>
                    {configured ? cash(quote.price) : "Set costs"}
                  </strong>
                  <span>
                    {configured
                      ? `${cash(quote.monthly)} per month · ${cash(quote.yearly)} per year`
                      : "Enter site area and visits, then set labor and profit targets."}
                  </span>
                </div>
                <div className="result">
                  <small>ESTIMATED LABOR</small>
                  <strong>
                    {quote.hours.toFixed(1)} <em>hours</em>
                  </strong>
                  <span>
                    {quote.crew} crew · {quote.onsite.toFixed(1)} on site
                  </span>
                </div>
                <div className="result">
                  <small>PROFIT MARGIN</small>
                  <strong>
                    {configured ? `${quote.margin.toFixed(1)}%` : "—"}
                  </strong>
                  <span>After direct cost and overhead</span>
                </div>
              </div>
              <div className="panel">
                <div className="panelTitle">
                  <h2>Model assumptions</h2>
                  <span>PER VISIT</span>
                </div>
                <div className="detail">
                  <span>Labor</span>
                  <b>{cash(quote.labor)}</b>
                </div>
                <div className="detail">
                  <span>Drive & supplies</span>
                  <b>{cash(quote.drive + quote.supplies)}</b>
                </div>
                <div className="detail">
                  <span>Total direct cost</span>
                  <b>{cash(quote.direct)}</b>
                </div>
                <div className="detail">
                  <span>10% profit floor</span>
                  <b>{cash(quote.floor)}</b>
                </div>
                {configured && quote.margin < 10 && (
                  <p className="warning">
                    Margin is below 10%. Review rates and workload.
                  </p>
                )}
              </div>
              <div className="panel">
                <div className="panelTitle">
                  <h2>Schedule comparison</h2>
                  <span>AT CURRENT COSTS</span>
                </div>
                {comparePlans(bid, costs)
                  .slice(0, 4)
                  .map((plan) => (
                    <div className="detail" key={plan.name}>
                      <span>{plan.name}</span>
                      <b>{configured ? `${cash(plan.monthly)} / mo` : "—"}</b>
                    </div>
                  ))}
              </div>
              {notice && <p role="status">{notice}</p>}
              <div className="footerActions">
                <button className="action save" onClick={save}>
                  Save site model
                </button>
                <button className="outline" onClick={() => setTab("documents")}>
                  Create proposal →
                </button>
              </div>
            </>
          )}
          {tab === "documents" && (
            <>
              <div className="eyebrow">SITE / 03 PROPOSAL</div>
              <div className="pageHead">
                <div>
                  <h1>
                    Client documents<span>.</span>
                  </h1>
                  <p>Turn the cost model into a proposal and invoice.</p>
                </div>
              </div>
              <DocumentDesk
                namespace="premisefield"
                label="Commercial"
                showIntro={false}
                canCreate={configured && !!bid.client.trim()}
                makeEstimate={(existing) =>
                  estimateFromCommercial(bid, costs, existing)
                }
              />
            </>
          )}
          {tab === "operations" && (
            <>
              <div className="eyebrow">FIELD / OPERATIONS</div>
              <div className="pageHead">
                <div>
                  <h1>
                    Service operations<span>.</span>
                  </h1>
                  <p>
                    Pipeline, weekly schedule, crew capacity, time, and costs.
                  </p>
                </div>
              </div>
              <OperationsDesk
                app="premisefield"
                onUseLead={(lead) => {
                  setBid({
                    ...DEFAULT_COM,
                    client: lead.name,
                    sqft: lead.sqft,
                    visits: 5,
                    crew: 1,
                    leadId: lead.id,
                  });
                  setTab("survey");
                }}
              />
            </>
          )}
          {tab === "preferences" && <><h1>Settings</h1><AppearanceSettings app="premisefield" /><button className="settingsBusiness" onClick={() => setTab("settings")}>Business profile, pricing and app lock →</button><DataVault app="premisefield" /></>}
          {tab === "settings" && (
            <>
              <div className="eyebrow">CONFIGURATION / PRICING ENGINE</div>
              <div className="pageHead">
                <div>
                  <h1>
                    Cost settings<span>.</span>
                  </h1>
                  <p>
                    Example starting costs are prefilled. Replace them with your actual local costs; the model works offline.
                  </p>
                  <button className="outline" onClick={() => { setCosts(INDUSTRY_COSTS()); setNotice('Example costs loaded. Review them, then save.'); }}>Load example starting costs</button>
                </div>
              </div>
              <CompanyProfileSettings namespace="premisefield" />
              <AppLockSettings app="premisefield" />
              <div className="panel form">
                <div className="panelTitle">
                  <h2>Labor and margin</h2>
                  <span>YOUR BUSINESS</span>
                </div>
                <div className="grid">
                  <Field
                    label="Hourly wage"
                    value={costs.wage || ""}
                    onChange={(v) => setCost("wage", v)}
                  />
                  <Field
                    label="Payroll burden %"
                    value={costs.burden || ""}
                    onChange={(v) => setCost("burden", v)}
                  />
                  <Field
                    label="Target profit %"
                    value={costs.profit || ""}
                    onChange={(v) => setCost("profit", v)}
                  />
                  <Field
                    label="Overhead %"
                    value={costs.overhead || ""}
                    onChange={(v) => setCost("overhead", v)}
                  />
                  <Field
                    label="Supplies %"
                    value={costs.supplies || ""}
                    onChange={(v) => setCost("supplies", v)}
                  />
                  <Field label="Mileage per mile $" value={costs.mileRate} onChange={v => setCost('mileRate', v)} />
                  <Field label="Trash minutes" value={costs.trashMin} onChange={v => setCost('trashMin', v)} />
                  <Field label="Glass minutes" value={costs.glassMin} onChange={v => setCost('glassMin', v)} />
                  <Field label="Stair minutes" value={costs.stairsMin} onChange={v => setCost('stairsMin', v)} />
                  <Field label="Elevator minutes" value={costs.elevatorMin} onChange={v => setCost('elevatorMin', v)} />
                  <Field label="Door minutes" value={costs.doorMin} onChange={v => setCost('doorMin', v)} />
                  <Field
                    label="Round price to $"
                    value={costs.round || ""}
                    onChange={(v) => setCost("round", v)}
                  />
                  <Field
                    label="Minimum per visit"
                    value={costs.minimum || ""}
                    onChange={(v) => setCost("minimum", v)}
                  />
                  <Field
                    label="Restroom minutes"
                    value={costs.restroomMin || ""}
                    onChange={(v) => setCost("restroomMin", v)}
                  />
                  <Field
                    label="Kitchen minutes"
                    value={costs.kitchenMin || ""}
                    onChange={(v) => setCost("kitchenMin", v)}
                  />
                </div>
                <div className="footerActions">
                  <button
                    className="action"
                    onClick={() => {
                      localStorage.setItem(costKey, JSON.stringify(costs));
                      setNotice("Cost settings saved.");
                      setTab("sites");
                    }}
                  >
                    Save cost settings
                  </button>
                </div>
              </div>
              <AiModelCard />

            </>
          )}
        </main>
        <nav aria-label="Main navigation">
          <button
            className={tab === "sites" ? "active" : ""}
            onClick={() => setTab("sites")}
          >
            ▦<small>Sites</small>
          </button>
          <button
            className={tab === "survey" ? "active" : ""}
            onClick={() => setTab("survey")}
          >
            ⌗<small>Survey</small>
          </button>
          <button
            className={tab === "model" ? "active" : ""}
            onClick={() => setTab("model")}
          >
            ◫<small>Model</small>
          </button>
          <button
            className={tab === "documents" ? "active" : ""}
            onClick={() => setTab("documents")}
          >
            ▤<small>Docs</small>
          </button>
          <button className={moreOpen || ["scan", "operations", "settings", "preferences"].includes(tab) ? "active" : ""} aria-expanded={moreOpen} aria-controls="premisefield-more" onClick={() => setMoreOpen(open => !open)}>⋯<small>More</small></button>
        </nav>
        {moreOpen && <div className="mobileMore" id="premisefield-more">
          <button className="mobileMoreBackdrop" aria-label="Close more menu" onClick={() => setMoreOpen(false)} />
          <div className="mobileMoreSheet" role="dialog" aria-modal="true" aria-label="More sections">
            <div className="mobileMoreHeading"><strong>More in SweepPlan</strong><button aria-label="Close more menu" onClick={() => setMoreOpen(false)}>×</button></div>
            <button onClick={() => { setTab("scan"); setMoreOpen(false); }}><span>◎</span><b>Room scan</b><small>Capture a space</small></button>
            <button onClick={() => { setTab("operations"); setMoreOpen(false); }}><span>☷</span><b>Operations</b><small>Schedule, crew and costs</small></button>
            <button onClick={() => { setTab("preferences"); setMoreOpen(false); }}><span>⚙</span><b>Settings</b><small>Appearance, backup and pricing</small></button>
          </div>
        </div>}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppLock app="premisefield"><App /></AppLock>
  </React.StrictMode>,
);
