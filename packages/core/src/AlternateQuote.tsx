import { useState } from "react";
import { ADD_ONS, DEFAULT_RATES, SPACE_TYPES, type Rates } from "./rates";
import { commercial, DEFAULT_COM, DEFAULT_COSTS, DEFAULT_RES, FLOORS, residential, type ComBid, type Costs, type ResBid } from "./calc";
import { estimateFromCommercial, estimateFromResidential } from "./docs";
import { readRecords, saveRecord } from "./storage";
import { DocumentDesk } from "./DocumentDesk";
import { PhotoSurvey } from "./PhotoSurvey";
import { applyCommercialSurvey, applyResidentialSurvey, type SurveyRoom } from "./roomSurvey";
import { HomeAiAssist } from './HomeAiAssist';
import { INDUSTRY_COSTS, INDUSTRY_RATES } from './industry';
import "./alternateQuote.css";

type App = "roomleaf" | "premisefield";
type Kind = "residential" | "commercial";
const num = (value: string) => Math.max(0, Number(value) || 0);
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
function load<T>(key: string, fallback: T): T {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) || "{}") }; }
  catch { return fallback; }
}
function NumberField({ label, value, change }: { label: string; value: number; change: (value: number) => void }) {
  return <label><span>{label}</span><input type="number" min="0" value={value || ""} onChange={event => change(num(event.target.value))} /></label>;
}
function TextField({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return <label><span>{label}</span><input value={value} onChange={event => change(event.target.value)} /></label>;
}

export function AlternateQuote({ app, kind }: { app: App; kind: Kind }) {
  const isHome = kind === "residential";
  const recordKey = `${app}:${isHome ? "homes" : "sites"}:v1`;
  const ratesKey = `${app}:rates:v1`;
  const costsKey = `${app}:costs:v1`;
  const [home, setHome] = useState<ResBid>({ ...DEFAULT_RES, job: "standard" });
  const [site, setSite] = useState<ComBid>({ ...DEFAULT_COM, crew: 1, visits: 5 });
  const [rates, setRates] = useState<Rates>(() => load(ratesKey, INDUSTRY_RATES()));
  const [costs, setCosts] = useState<Costs>(() => load(costsKey, INDUSTRY_COSTS()));
  const [saved, setSaved] = useState(() => readRecords<ResBid | ComBid>(recordKey));
  const [section, setSection] = useState<"quote" | "scan" | "documents" | "settings">("quote");
  const [notice, setNotice] = useState("");
  const h = residential(home, costs, rates), s = commercial(site, costs);
  const homeTier = rates.tiers.find(t => home.sqft <= t[0]) || rates.tiers.at(-1)!;
  const homeReady = home.job === "hourly" ? rates.hourly > 0 : home.sqft > 0 && homeTier[home.job === "deep" ? 2 : home.job === "move" ? 3 : 1] > 0;
  const siteReady = s.sqft > 0 && site.visits > 0 && costs.wage > 0 && costs.round > 0 && costs.profit + costs.overhead < 95;
  const ready = isHome ? homeReady : siteReady;
  const setH = (key: keyof ResBid, value: number) => setHome(current => ({ ...current, [key]: value }));
  const setS = (key: keyof ComBid, value: number) => setSite(current => ({ ...current, [key]: value }));
  const setC = (key: keyof Costs, value: number) => setCosts(current => ({ ...current, [key]: value }));
  const save = () => {
    if (!ready || !(isHome ? home.client : site.client).trim()) { setNotice("Enter a client, area, and your rates before saving."); return; }
    const rows = saveRecord(recordKey, isHome ? home : site);
    if (isHome) setHome(rows[0].value as ResBid);
    else setSite(rows[0].value as ComBid);
    setSaved(rows);
    window.dispatchEvent(new CustomEvent("cleaning:records-changed", { detail: { app, kind } }));
    setNotice("Quote saved on this device.");
  };
  const applySurvey = (rooms: SurveyRoom[]) => {
    if (isHome) setHome(current => ({ ...current, ...applyResidentialSurvey(current, rooms, true) }));
    else setSite(current => ({ ...current, ...applyCommercialSurvey(current, rooms, true) }));
    setSection("quote");
  };
  return <div className="alternateQuote">
    <div className="alternateHeader"><div><small>{isHome ? "HOME ESTIMATE" : "COMMERCIAL SITE"}</small><h1>{isHome ? "Price a home." : "Price a facility."}</h1><p>Build and review the scope before sharing a price.</p></div></div>
    <div className="alternateTabs">
      {(["quote", "scan", "documents", "settings"] as const).map(item => <button key={item} className={section === item ? "active" : ""} onClick={() => setSection(item)}>{item === "scan" ? "Room scan" : item === "settings" ? "Rates & costs" : item[0].toUpperCase() + item.slice(1)}</button>)}
    </div>
    {section === "quote" && <>
      <section className="alternateCard"><h2>{isHome ? "Home details" : "Site details"}</h2>
        {isHome ? <>
          <TextField label="Client" value={home.client} change={value => setHome(current => ({ ...current, client: value }))} />
          <label><span>Service</span><select value={home.job} onChange={event => setHome(current => ({ ...current, job: event.target.value as ResBid["job"] }))}>{["standard", "deep", "move", "weekly", "biweekly", "monthly", "hourly"].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <div className="alternateGrid">{([ ["Square feet", "sqft"], ["Bedrooms", "beds"], ["Full baths", "full"], ["Half baths", "half"], ["Crew", "crew"], ["Condition %", "cond"], ["Drive minutes", "drive"], ["Round trip miles", "miles"], ["Quoted extras $", "extras"], ["Hourly hours", "hours"] ] as const).map(([label,key]) => <NumberField key={key} label={label} value={home[key]} change={value => setH(key,value)} />)}</div>
          <div className="alternateChecks"><label><input type="checkbox" checked={home.rush} onChange={event => setHome(current => ({ ...current, rush: event.target.checked }))} /> Rush service</label><label><input type="checkbox" checked={home.sunday} onChange={event => setHome(current => ({ ...current, sunday: event.target.checked }))} /> Sunday</label><label><input type="checkbox" checked={home.repeat} onChange={event => setHome(current => ({ ...current, repeat: event.target.checked }))} /> Repeat add-ons</label></div>
          <details><summary>Add-ons</summary><div className="alternateGrid">{ADD_ONS.map(add => <NumberField key={add.id} label={add.name} value={home.addOns[add.id] || 0} change={value => setHome(current => ({ ...current, addOns: { ...current.addOns, [add.id]: value } }))} />)}</div></details>
          <HomeAiAssist bid={home} onApply={patch => setHome(current => ({ ...current, ...patch }))} />
        </> : <>
          <TextField label="Client / site" value={site.client} change={value => setSite(current => ({ ...current, client: value }))} />
          <label><span>Space type</span><select value={site.space} onChange={event => setS("space", num(event.target.value))}>{SPACE_TYPES.map((space,index) => <option key={space.name} value={index}>{space.name}</option>)}</select></label>
          <div className="alternateGrid">{([ ["Cleanable sq ft", "sqft"], ["Visits weekly", "visits"], ["Restrooms", "restrooms"], ["Kitchens", "kitchens"], ["Crew", "crew"], ["Traffic adjustment %", "traffic"], ["Trash stations", "trash"], ["Glass areas", "glass"], ["Stair flights", "stairs"], ["Elevators", "elevators"], ["Door sets", "doors"], ["Drive minutes", "drive"], ["Round trip miles", "miles"], ["Supplies per visit $", "suppliesVisit"], ["Tax %", "taxPct"], ["Hours override", "hoursOverride"], ["Price per sq ft override", "sqftPrice"] ] as const).map(([label,key]) => <NumberField key={key} label={label} value={site[key]} change={value => setS(key,value)} />)}</div>
          <details><summary>Rooms and floor types</summary>{site.rooms.map((room,index) => <div className="alternateRoom" key={index}><TextField label="Room" value={room.name} change={value => setSite(current => ({ ...current, rooms: current.rooms.map((r,i) => i === index ? { ...r, name: value } : r) }))} /><NumberField label="Sq ft" value={room.sqft} change={value => setSite(current => ({ ...current, rooms: current.rooms.map((r,i) => i === index ? { ...r, sqft: value } : r) }))} /><label><span>Floor</span><select value={room.floor} onChange={event => setSite(current => ({ ...current, rooms: current.rooms.map((r,i) => i === index ? { ...r, floor: event.target.value as typeof r.floor } : r) }))}>{FLOORS.map(floor => <option key={floor.id} value={floor.id}>{floor.name}</option>)}</select></label><button onClick={() => setSite(current => ({ ...current, rooms: current.rooms.filter((_,i) => i !== index) }))}>Remove</button></div>)}<button onClick={() => setSite(current => ({ ...current, rooms: [...current.rooms, { name: "", sqft: 0, floor: "" }] }))}>Add room</button></details>
          <details><summary>Recurring extras</summary>{site.extras.map((extra,index) => <div className="alternateRoom" key={index}><TextField label="Service" value={extra.name} change={value => setSite(current => ({ ...current, extras: current.extras.map((e,i) => i === index ? { ...e, name: value } : e) }))} /><NumberField label="Price $" value={extra.price} change={value => setSite(current => ({ ...current, extras: current.extras.map((e,i) => i === index ? { ...e, price: value } : e) }))} /><NumberField label="Times per year" value={extra.perYear} change={value => setSite(current => ({ ...current, extras: current.extras.map((e,i) => i === index ? { ...e, perYear: value } : e) }))} /><button onClick={() => setSite(current => ({ ...current, extras: current.extras.filter((_,i) => i !== index) }))}>Remove</button></div>)}<button onClick={() => setSite(current => ({ ...current, extras: [...current.extras, { name: "", price: 0, perYear: 0 }] }))}>Add extra</button></details>
        </>}
      </section>
      <section className="alternateCard alternateResult"><span>{isHome ? "Price per visit" : "Price per service visit"}</span><strong>{ready ? money(isHome ? h.main.price : s.price) : "Set rates & costs"}</strong><p>{isHome ? `${h.main.hours.toFixed(1)} labor hours · ${money(h.direct)} direct cost` : `${money(s.monthly)} monthly · ${s.hours.toFixed(1)} labor hours`}</p>{isHome && h.first && <p>First deep clean: {money(h.first.price)}</p>}{ready && (isHome ? h.main.price < h.floor : s.margin < 10) && <p className="alternateWarning">Review margin before sending.</p>}<button onClick={save}>Save quote</button><button onClick={() => setSection("documents")}>Create document</button></section>
      {saved.length > 0 && <section className="alternateCard"><h2>Saved {isHome ? "homes" : "sites"}</h2>{saved.map(row => <button className="alternateSaved" key={row.id} onClick={() => isHome ? setHome(row.value as ResBid) : setSite(row.value as ComBid)}>{row.value.client} · {row.value.sqft.toLocaleString()} sq ft</button>)}</section>}
    </>}
    {section === "scan" && <section className="alternateCard"><PhotoSurvey rooms={(isHome ? home : site).survey || []} onChange={rooms => isHome ? setHome(current => ({ ...current, survey: rooms, surveyComplete: false })) : setSite(current => ({ ...current, survey: rooms, surveyComplete: false }))} onApply={applySurvey} /></section>}
    {section === "documents" && <DocumentDesk namespace={app} label={isHome ? "Home" : "Commercial"} canCreate={ready && !!(isHome ? home.client : site.client).trim()} makeEstimate={existing => isHome ? estimateFromResidential(home, costs, rates, existing) : estimateFromCommercial(site, costs, existing)} />}
    {section === "settings" && <section className="alternateCard"><h2>Shared pricing settings</h2><p>These settings belong to this app and apply to its home and site quotes.</p><div className="alternateGrid">{([ ["Hourly wage", "wage"], ["Payroll burden %", "burden"], ["Mileage rate $", "mileRate"], ["Supplies %", "supplies"], ["Overhead %", "overhead"], ["Target profit %", "profit"], ["Minimum price $", "minimum"], ["Round to $", "round"], ["Standard sq ft / hour", "speedStd"], ["Deep sq ft / hour", "speedDeep"], ["Move sq ft / hour", "speedMove"], ["Minimum labor hours", "minHours"], ["Restroom minutes", "restroomMin"], ["Kitchen minutes", "kitchenMin"], ["Trash minutes", "trashMin"], ["Glass minutes", "glassMin"], ["Stair minutes", "stairsMin"], ["Elevator minutes", "elevatorMin"], ["Door minutes", "doorMin"], ["Carpet sq ft / hour", "floorCarpet"], ["Tile sq ft / hour", "floorTile"], ["Wood sq ft / hour", "floorWood"], ["Concrete sq ft / hour", "floorConcrete"] ] as const).map(([label,key]) => <NumberField key={key} label={label} value={costs[key]} change={value => setC(key,value)} />)}</div><h2>Home rate sheet</h2>{rates.tiers.map((tier,index) => <div className="alternateGrid" key={tier[0]}>{[1,2,3].map(col => <NumberField key={col} label={`${tier[0]} sq ft ${["", "standard", "deep", "move"][col]}`} value={tier[col]} change={value => setRates(current => ({ ...current, tiers: current.tiers.map((row,i) => i === index ? row.map((n,j) => j === col ? value : n) : row) }))} />)}</div>)}<div className="alternateGrid">{([ ["Hourly rate", "hourly"], ["Minimum hourly hours", "hourlyMin"], ["Deposit %", "depositPct"], ["Rush %", "rush"], ["Sunday %", "sunday"], ["Carpet minimum $", "carpetMin"] ] as const).map(([label,key]) => <NumberField key={key} label={label} value={rates[key]} change={value => setRates(current => ({ ...current, [key]: value }))} />)}</div><button onClick={() => { localStorage.setItem(ratesKey, JSON.stringify(rates)); localStorage.setItem(costsKey, JSON.stringify(costs)); window.dispatchEvent(new CustomEvent("cleaning:pricing-changed", { detail: { app } })); setNotice("Pricing settings saved."); }}>Save pricing settings</button></section>}
    {notice && <p role="status" className="alternateNotice">{notice}</p>}
  </div>;
}
