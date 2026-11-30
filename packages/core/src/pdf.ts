import { jsPDF } from "jspdf";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { balance, money2, total, type Estimate, type Invoice } from "./docs";
import type { Contract } from './contracts';
import { emptyCompanyProfile, type CompanyProfile } from './CompanyProfile';

type Brand = "roomleaf" | "premisefield";
type ClientDocument = Estimate | Invoice;
const isInvoice = (d: ClientDocument): d is Invoice => "dueDate" in d;

export function createDocumentPDF(
  document: ClientDocument,
  brand: Brand,
  company: CompanyProfile = emptyCompanyProfile(),
): jsPDF {
  const pdf = new jsPDF({ unit: "pt", format: "letter", compress: true });
  const home = brand === "roomleaf";
  const ink = home ? ([31, 79, 61] as const) : ([19, 47, 76] as const);
  const accent = home ? ([183, 119, 79] as const) : ([39, 120, 232] as const);
  const pale = home ? ([247, 243, 233] as const) : ([238, 244, 250] as const);
  const pageWidth = 612,
    left = 48,
    right = 564;
  let y = 0;
  const header = (continued = false) => {
    pdf.setFillColor(ink[0], ink[1], ink[2]);
    pdf.rect(0, 0, pageWidth, 115, "F");
    const companyName = company.businessName || (home ? "ROOMLEAF" : "SWEEPPLAN");
    const titleX = company.logoDataUrl ? 104 : left;
    if (company.logoDataUrl) pdf.addImage(company.logoDataUrl, company.logoDataUrl.startsWith("data:image/jpeg") ? "JPEG" : "PNG", left, 20, 38, 38);
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(20);
    pdf.text(companyName, titleX, 53);
    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    pdf.text([company.phone, company.email].filter(Boolean).join(" · ") || (home ? "HOME CLEANING" : "COMMERCIAL OPERATIONS"), titleX, 72);
    pdf.setTextColor(accent[0], accent[1], accent[2]);
    pdf.setFontSize(10);
    pdf.text(
      continued
        ? "CONTINUED"
        : isInvoice(document)
          ? "INVOICE"
          : home
            ? "HOME ESTIMATE"
            : "SERVICE PROPOSAL",
      right,
      53,
      { align: "right" },
    );
    y = 148;
  };
  const ensure = (height: number) => {
    if (y + height > 718) {
      pdf.addPage();
      header(true);
    }
  };
  const rule = () => {
    pdf.setDrawColor(220, 229, 232);
    pdf.line(left, y, right, y);
    y += 17;
  };
  const text = (
    value: string,
    x: number,
    width: number,
    size = 10,
    color: readonly [number, number, number] = [35, 54, 69],
  ) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color[0], color[1], color[2]);
    const lines = pdf.splitTextToSize(value || "—", width) as string[];
    for (const line of lines) {
      ensure(size + 5);
      pdf.text(line, x, y);
      y += size + 5;
    }
  };
  header();
  pdf.setTextColor(ink[0], ink[1], ink[2]);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(26);
  pdf.text(
    isInvoice(document)
      ? "Invoice"
      : home
        ? "Your home estimate"
        : "Service proposal",
    left,
    y,
  );
  y += 28;
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(100, 118, 128);
  pdf.setFontSize(10);
  pdf.text(`# ${document.number}`, left, y);
  pdf.text(`Date ${document.date}`, right, y, { align: "right" });
  y += 18;
  pdf.text(
    isInvoice(document)
      ? `Due ${document.dueDate}`
      : `Valid through ${document.validUntil}`,
    left,
    y,
  );
  y += 25;
  rule();
  pdf.setTextColor(accent[0], accent[1], accent[2]);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text("PREPARED FOR", left, y);
  y += 17;
  text(document.client.name, left, 460, 13);
  if (document.client.street) text(document.client.street, left, 460);
  if (document.client.city) text(document.client.city, left, 460);
  if (document.client.email) text(document.client.email, left, 460);
  if (document.client.phone) text(document.client.phone, left, 460);
  y += 9;
  rule();
  for (const item of document.items) {
    ensure(65);
    pdf.setTextColor(ink[0], ink[1], ink[2]);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text(item.name || "Service", left, y);
    pdf.text(money2(item.qty * item.price), right, y, { align: "right" });
    y += 17;
    if (item.desc) text(item.desc, left, 425, 9, [94, 113, 124]);
    y += 8;
    rule();
  }
  if (!isInvoice(document) && document.recurringRate) {
    ensure(45);
    text(document.recurringRate, left, 500, 10);
    y += 8;
  }
  if (!isInvoice(document) && document.scope) {
    ensure(60);
    text(document.scope, left, 500, 9);
    y += 8;
  }
  if (document.notes) {
    ensure(60);
    pdf.setTextColor(accent[0], accent[1], accent[2]);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.text("NOTES", left, y);
    y += 15;
    text(document.notes, left, 500, 9);
    y += 7;
  }
  ensure(108);
  pdf.setFillColor(pale[0], pale[1], pale[2]);
  pdf.roundedRect(325, y, 239, isInvoice(document) ? 84 : 69, 8, 8, "F");
  pdf.setTextColor(80, 100, 110);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text("Subtotal", 340, y + 21);
  pdf.text(money2(total(document)), 549, y + 21, { align: "right" });
  if (isInvoice(document) && document.credit > 0) {
    pdf.text("Deposit credit", 340, y + 39);
    pdf.text(`-${money2(document.credit)}`, 549, y + 39, { align: "right" });
  }
  pdf.setTextColor(ink[0], ink[1], ink[2]);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(12);
  pdf.text(
    isInvoice(document) ? "Balance due" : "Estimate total",
    340,
    y + (isInvoice(document) ? 65 : 52),
  );
  pdf.text(
    money2(isInvoice(document) ? balance(document) : total(document)),
    549,
    y + (isInvoice(document) ? 65 : 52),
    { align: "right" },
  );
  y += isInvoice(document) ? 105 : 90;
  if (!isInvoice(document) && document.deposit > 0)
    text(`Deposit: ${money2(document.deposit)}`, left, 500, 10);
  const count = pdf.getNumberOfPages();
  for (let i = 1; i <= count; i++) {
    pdf.setPage(i);
    pdf.setDrawColor(accent[0], accent[1], accent[2]);
    pdf.line(left, 750, right, 750);
    pdf.setTextColor(120, 135, 143);
    pdf.setFontSize(8);
    pdf.text(
      `${company.businessName || (home ? "Roomleaf" : "SweepPlan")} · ${document.number}`,
      left,
      768,
    );
    pdf.text(`${i} / ${count}`, right, 768, { align: "right" });
  }
  return pdf;
}

export async function shareDocumentPDF(
  document: ClientDocument,
  brand: Brand,
  company: CompanyProfile,
): Promise<string> {
  const pdf = createDocumentPDF(document, brand, company);
  const filename = `${brand === 'roomleaf' ? 'roomleaf' : 'sweepplan'}-${isInvoice(document) ? "invoice" : "estimate"}-${document.number.replace(/[^a-zA-Z0-9-]/g, "")}.pdf`;
  if (Capacitor.isNativePlatform()) {
    const data = pdf.output("datauristring").split(",")[1];
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: filename,
      files: [uri],
      dialogTitle: "Share PDF",
    });
    return "PDF share sheet opened.";
  }
  pdf.save(filename);
  return "PDF downloaded.";
}

export function createContractPDF(contract: Contract, brand: Brand, company: CompanyProfile = emptyCompanyProfile()): jsPDF {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const home = brand === 'roomleaf';
  const ink = home ? [31, 79, 61] : [19, 47, 76];
  let y = 0;
  const page = () => {
    pdf.setFillColor(ink[0], ink[1], ink[2]); pdf.rect(0, 0, 612, 82, 'F');
    const companyName = company.businessName || (home ? 'ROOMLEAF' : 'SWEEPPLAN');
    const titleX = company.logoDataUrl ? 104 : 48;
    if (company.logoDataUrl) pdf.addImage(company.logoDataUrl, company.logoDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', 48, 19, 38, 38);
    pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(19);
    pdf.text(companyName, titleX, 48); y = 113;
  };
  const line = (value: string, bold = false) => {
    pdf.setTextColor(30, 45, 54); pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(bold ? 11 : 10);
    const lines = pdf.splitTextToSize(value || '—', 516) as string[];
    for (const text of lines) { if (y > 724) { pdf.addPage(); page(); } pdf.text(text, 48, y); y += bold ? 17 : 15; }
    y += 8;
  };
  page();
  pdf.setTextColor(ink[0], ink[1], ink[2]); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(20);
  for (const titleLine of pdf.splitTextToSize(contract.title, 516) as string[]) { pdf.text(titleLine, 48, y); y += 25; }
  y += 7;
  line(`${contract.number}  ·  Effective ${contract.date}  ·  Ends ${contract.endDate}`);
  line(`Provider: ${contract.provider}`, true);
  line(`Client: ${contract.client.name}${contract.client.email ? `  ·  ${contract.client.email}` : ''}`, true);
  line(`Service location: ${[contract.client.street, contract.client.city].filter(Boolean).join(', ')}`);
  line('Scope of work', true); line(contract.scope);
  line(`Schedule: ${contract.frequency || 'As agreed'}`);
  line(`Price: ${money2(contract.price)} ${contract.priceUnit}. Payment: ${contract.paymentTerms}.`, true);
  line('Additional terms', true);
  for (const paragraph of contract.terms.split(/\n\s*\n/)) line(paragraph);
  line(`Provider signature: ${contract.providerSignature || '________________________'}  ${contract.providerSignedAt ? contract.providerSignedAt.slice(0, 10) : ''}`);
  line(`Client signature: ${contract.clientSignature || '________________________'}  ${contract.clientSignedAt ? contract.clientSignedAt.slice(0, 10) : ''}`);
  return pdf;
}

export async function shareContractPDF(contract: Contract, brand: Brand, company: CompanyProfile): Promise<string> {
  const pdf = createContractPDF(contract, brand, company);
  const filename = `${brand === 'roomleaf' ? 'roomleaf' : 'sweepplan'}-agreement-${contract.number.replace(/[^a-zA-Z0-9-]/g, '')}.pdf`;
  if (Capacitor.isNativePlatform()) {
    const data = pdf.output('datauristring').split(',')[1];
    const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
    await Share.share({ title: filename, files: [uri], dialogTitle: 'Share agreement' });
    return 'Agreement share sheet opened.';
  }
  pdf.save(filename);
  return 'Agreement PDF downloaded.';
}
