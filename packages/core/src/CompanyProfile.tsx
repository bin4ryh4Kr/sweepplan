import { useState } from "react";
import "./companyProfile.css";

export type CompanyProfile = {
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  cityStateZip: string;
  taxId: string;
  logoDataUrl: string;
};

export const emptyCompanyProfile = (): CompanyProfile => ({
  businessName: "", contactName: "", email: "", phone: "", website: "",
  address: "", cityStateZip: "", taxId: "", logoDataUrl: "",
});

const key = (namespace: string) => `${namespace}:company:v1`;

export function readCompanyProfile(namespace: string): CompanyProfile {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key(namespace)) || "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved)
      ? { ...emptyCompanyProfile(), ...saved }
      : emptyCompanyProfile();
  } catch { return emptyCompanyProfile(); }
}

export function saveCompanyProfile(namespace: string, profile: CompanyProfile) {
  localStorage.setItem(key(namespace), JSON.stringify(profile));
  window.dispatchEvent(new Event("cleaning:company-changed"));
}

export function CompanyProfileSettings({ namespace }: { namespace: string }) {
  const [profile, setProfile] = useState(() => readCompanyProfile(namespace));
  const [notice, setNotice] = useState("");
  const update = (name: keyof CompanyProfile, value: string) =>
    setProfile((current) => ({ ...current, [name]: value }));
  const chooseLogo = (file?: File) => {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) { setNotice("Use a PNG or JPEG logo so it can be included in PDFs."); return; }
    if (file.size > 1_500_000) { setNotice("Keep the logo below 1.5 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => { update("logoDataUrl", String(reader.result || "")); setNotice("Logo ready. Save business profile to use it on documents."); };
    reader.onerror = () => setNotice("Could not read that logo file.");
    reader.readAsDataURL(file);
  };
  return (
    <section className="companyProfile">
      <div className="companyProfileHead"><div><h2>Business profile</h2><p>Used on estimates, invoices, agreements, and PDFs from this app.</p></div>{profile.logoDataUrl ? <img src={profile.logoDataUrl} alt="Business logo preview" /> : null}</div>
      <div className="companyProfileGrid">
        <label>Business name<input value={profile.businessName} onChange={(e) => update("businessName", e.target.value)} placeholder="Your business name" /></label>
        <label>Contact name<input value={profile.contactName} onChange={(e) => update("contactName", e.target.value)} placeholder="Your name" /></label>
        <label>Business email<input type="email" value={profile.email} onChange={(e) => update("email", e.target.value)} /></label>
        <label>Business phone<input type="tel" value={profile.phone} onChange={(e) => update("phone", e.target.value)} /></label>
        <label>Website<input type="url" value={profile.website} onChange={(e) => update("website", e.target.value)} placeholder="https://example.com" /></label>
        <label>Tax ID / license (optional)<input value={profile.taxId} onChange={(e) => update("taxId", e.target.value)} /></label>
        <label>Street address<input value={profile.address} onChange={(e) => update("address", e.target.value)} /></label>
        <label>City, state, ZIP<input value={profile.cityStateZip} onChange={(e) => update("cityStateZip", e.target.value)} /></label>
      </div>
      <div className="companyLogo"><label>Logo (PNG or JPEG, up to 1.5 MB)<input type="file" accept="image/png,image/jpeg" onChange={(e) => chooseLogo(e.target.files?.[0])} /></label>{profile.logoDataUrl ? <button type="button" onClick={() => update("logoDataUrl", "")}>Remove logo</button> : null}</div>
      <div className="companyProfileActions"><button type="button" onClick={() => { saveCompanyProfile(namespace, profile); setNotice("Business profile saved for documents in this app."); }}>Save business profile</button>{notice ? <span role="status">{notice}</span> : null}</div>
    </section>
  );
}
