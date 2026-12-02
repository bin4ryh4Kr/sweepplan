import { jsPDF } from "jspdf";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { balance, money2, subtotal, taxOf, total, type Estimate, type Invoice } from "./docs";
import type { Contract } from './contracts';
import { emptyCompanyProfile, type CompanyProfile } from './CompanyProfile';
import { brandColor, onBrand, rgb } from './brand';

type Brand = 'roomleaf' | 'premisefield';
type ClientDocument = Estimate | Invoice;
const isInvoice = (d: ClientDocument): d is Invoice => 'dueDate' in d;

/** A single flowing column: every line is measured and styled again after page breaks. */
function layout(brand: Brand, company: CompanyProfile, label: string, number: string) {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const accent = brandColor(brand);
  const name = company.businessName || (brand === 'roomleaf' ? 'Roomleaf' : 'SweepPlan');
  const left = 48, right = 564, width = right - left, bottom = 718;
  let y = 48;
  const style = (size = 10, bold = false, color = '#233645') => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size); pdf.setTextColor(...rgb(color));
  };
  const newPage = () => {
    pdf.addPage();
    pdf.setFillColor(...rgb(accent)); pdf.rect(0, 0, 612, 8, 'F');
    style(9, true); pdf.text(`${label} · continued`, left, 35);
    y = 65;
  };
  const ensure = (height: number) => { if (y + height > bottom) newPage(); };
  const text = (value: string, size = 10, bold = false, color = '#233645', x = left, maxWidth = width) => {
    style(size, bold, color);
    const lines = pdf.splitTextToSize(value || '—', maxWidth) as string[];
    for (const line of lines) {
      ensure(size * 1.45);
      style(size, bold, color);
      pdf.text(line, x, y); y += size * 1.45;
    }
    y += 6;
  };
  const section = (value: string, followingHeight = 30) => {
    ensure(55 + followingHeight); y += 8;
    pdf.setDrawColor(...rgb(accent)); pdf.setLineWidth(2); pdf.line(left, y, right, y);
    y += 22; text(value.toUpperCase(), 9, true);
  };
  const pair = (label: string, value: string, bold = false) => {
    // Reserve a separate amount column, even for long labels and large amounts.
    style(11, bold); const amountLines = pdf.splitTextToSize(value, 160) as string[];
    const labelLines = pdf.splitTextToSize(label, 330) as string[];
    const rowHeight = Math.max(labelLines.length, amountLines.length) * 17 + 8;
    ensure(Math.min(rowHeight, 100));
    for (let i = 0; i < Math.max(labelLines.length, amountLines.length); i++) {
      ensure(17); style(11, bold);
      if (labelLines[i]) pdf.text(labelLines[i], left, y);
      if (amountLines[i]) pdf.text(amountLines[i], right, y, { align: 'right' });
      y += 17;
    }
    y += 8;
  };
  pdf.setFillColor(...rgb(accent)); pdf.rect(0, 0, 612, 12, 'F');
  // Logo sits in its own column and keeps its original aspect ratio.
  let titleX = left;
  if (company.logoDataUrl) {
    const props = pdf.getImageProperties(company.logoDataUrl);
    const scale = Math.min(58 / props.width, 58 / props.height);
    pdf.addImage(company.logoDataUrl, props.fileType, left, 35, props.width * scale, props.height * scale);
    titleX = 122;
  }
  text(name, 20, true, '#233645', titleX, right - titleX);
  y = Math.max(y, company.logoDataUrl ? 108 : 80);
  const contact = [company.address, company.cityStateZip, [company.phone, company.email].filter(Boolean).join(' · '), company.website].filter(Boolean);
  contact.forEach(value => text(value, 9));
  y += 8; ensure(42);
  pdf.setFillColor(...rgb(accent)); pdf.roundedRect(left, y - 14, width, 32, 4, 4, 'F');
  style(12, true, onBrand(accent)); pdf.text(label, left + 12, y + 7); y += 48;
  const finish = () => {
    const pages = pdf.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      pdf.setPage(i); pdf.setDrawColor(...rgb(accent)); pdf.setLineWidth(1); pdf.line(left, 746, right, 746);
      style(8);
      // Footer uses the document number; long business names belong in the header.
      let footer = `${label} · ${number}`;
      while (pdf.getTextWidth(footer) > 440) footer = footer.slice(0, -2) + '…';
      pdf.text(footer, left, 764);
      pdf.text(`${i} / ${pages}`, right, 764, { align: 'right' });
    }
    return pdf;
  };
  return { text, section, pair, finish };
}

export function createDocumentPDF(document: ClientDocument, brand: Brand, company: CompanyProfile = emptyCompanyProfile()): jsPDF {
  const invoice = isInvoice(document);
  const flow = layout(brand, company, invoice ? 'INVOICE' : brand === 'roomleaf' ? 'HOME ESTIMATE' : 'SERVICE PROPOSAL', document.number);
  flow.text(`Document ${document.number}`, 11, true);
  flow.text(`Issued ${document.date}  ·  ${invoice ? `Due ${document.dueDate}` : `Valid through ${document.validUntil}`}`);
  flow.section('Prepared for');
  flow.text(document.client.name, 13, true);
  [document.client.street, document.client.city, document.client.email, document.client.phone].filter(Boolean).forEach(value => flow.text(value));
  flow.section('Services');
  for (const item of document.items) {
    flow.pair(item.name || 'Service', money2(item.qty * item.price), true);
    flow.text(`${item.qty} × ${money2(item.price)}`, 9);
    if (item.desc) flow.text(item.desc);
  }
  if (!invoice && document.recurringRate) { flow.section('Service schedule'); flow.text(document.recurringRate); }
  if (!invoice && document.duration) flow.text(document.duration, 9);
  if (invoice && document.terms) { flow.section('Payment terms'); flow.text(document.terms); }
  if (!invoice && document.scope) { flow.section('Scope of work'); flow.text(document.scope); }
  if (document.notes) { flow.section('Notes'); flow.text(document.notes); }
  const summaryRows = 2 + Number(document.discount > 0) + Number(taxOf(document) !== 0) + Number(invoice) + Number(invoice && document.credit > 0) + Number(!invoice && document.deposit > 0);
  flow.section('Summary', summaryRows * 25 + 10);
  flow.pair('Subtotal', money2(subtotal(document)));
  if (document.discount > 0) flow.pair('Discount', `-${money2(document.discount)}`);
  if (taxOf(document) !== 0) flow.pair('Tax', money2(taxOf(document)));
  if (invoice) flow.pair('Invoice total', money2(total(document)), true);
  if (invoice && document.credit > 0) flow.pair('Deposit credit', `-${money2(document.credit)}`);
  flow.pair(invoice ? 'Balance due' : 'Estimate total', money2(invoice ? balance(document) : total(document)), true);
  if (!invoice && document.deposit > 0) flow.pair(document.depositPaid ? 'Deposit paid' : 'Deposit requested', money2(document.deposit));
  if (invoice && document.status === 'Paid') flow.text(`Marked paid${document.paidDate ? ` on ${document.paidDate}` : ''}${document.paidMethod ? ` · ${document.paidMethod}` : ''}`, 10, true);
  return flow.finish();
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
  const flow = layout(brand, company, 'SERVICE AGREEMENT', contract.number);
  flow.text(contract.title, 20, true);
  flow.text(`${contract.number} · Effective ${contract.date} · Ends ${contract.endDate}`);
  if (contract.intro) flow.text(contract.intro);
  flow.section('Parties');
  flow.text(`Provider: ${contract.provider}`, 11, true);
  flow.text(`Client: ${contract.client.name}`, 11, true);
  if (contract.client.email) flow.text(contract.client.email);
  flow.text(`Service location: ${[contract.client.street, contract.client.city].filter(Boolean).join(', ')}`);
  flow.section('Scope of work'); flow.text(contract.scope);
  flow.section('Schedule and payment');
  flow.text(`Schedule: ${contract.frequency || 'As agreed'}`);
  flow.text(`Price: ${money2(contract.price)} ${contract.priceUnit}`, 11, true);
  flow.text(`Payment: ${contract.paymentTerms}`);
  flow.section('Terms'); flow.text(contract.terms);
  flow.section('Signatures', 110);
  flow.text(`Provider: ${contract.providerSignature || '________________________'}`);
  if (contract.providerSignedAt) flow.text(`Signed ${contract.providerSignedAt.slice(0, 10)}`, 9);
  flow.text(`Client: ${contract.clientSignature || '________________________'}`);
  if (contract.clientSignedAt) flow.text(`Signed ${contract.clientSignedAt.slice(0, 10)}`, 9);
  if (contract.afterSign) flow.text(contract.afterSign);
  return flow.finish();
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
