import { expect, it } from 'vitest';
import { estimateFromResidential, invoiceFromEstimate } from './docs';
import { SAMPLE_COSTS, SAMPLE_RATES, SAMPLE_RES } from './testData';
import { createDocumentPDF } from './pdf';

it('creates distinct estimate and invoice PDFs with valid file headers', () => {
  const estimate = estimateFromResidential({ ...SAMPLE_RES, client: 'Jane Example' }, SAMPLE_COSTS, SAMPLE_RATES(), []);
  const invoice = invoiceFromEstimate(estimate,1001);
  const home = createDocumentPDF(estimate,'roomleaf');
  const site = createDocumentPDF(invoice,'premisefield');
  expect(String.fromCharCode(...new Uint8Array(home.output('arraybuffer')).slice(0,5))).toBe('%PDF-');
  expect(String.fromCharCode(...new Uint8Array(site.output('arraybuffer')).slice(0,5))).toBe('%PDF-');
  expect(home.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  expect(site.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  estimate.notes = 'Detailed scope. '.repeat(450);
  expect(createDocumentPDF(estimate,'roomleaf').getNumberOfPages()).toBeGreaterThan(1);
});

it('uses the saved brand color and keeps long content across pages', async () => {
  const { vi } = await import('vitest');
  const { emptyCompanyProfile } = await import('./CompanyProfile');
  const { createContractPDF } = await import('./pdf');
  const { blankContract } = await import('./contracts');
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ accent: '#B45309' }) });
  try {
    const company = { ...emptyCompanyProfile(), businessName: 'Example Cleaning and Property Management Services for Homes and Offices', email: 'hello@example.test', phone: '(555) 010-0200' };
    const estimate = estimateFromResidential({ ...SAMPLE_RES, client: 'Sample Customer' }, SAMPLE_COSTS, SAMPLE_RATES(), []);
    estimate.items = [{ name: 'Detailed cleaning service with a long descriptive heading that must wrap before the amount column', desc: 'Clean the specified surfaces and floors. '.repeat(60), qty: 2, price: 250 }];
    estimate.scope = 'Kitchen: clean the counters and sink. Bathroom: clean fixtures.\n'.repeat(40) + 'END OF SCOPE';
    const pdf = createDocumentPDF(estimate, 'roomleaf', company);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(2);
    const stream = (pdf.internal as unknown as { pages: string[][] }).pages.flat().join('\n');
    expect(stream).toContain('0.71 0.33 0.04 rg');
    expect(stream).toContain('END OF SCOPE');
    const agreement = { ...blankContract([], 'commercial'), title: 'Detailed Commercial Cleaning Service Agreement', provider: company.businessName, scope: estimate.scope, terms: 'Keep this full paragraph intact across page breaks. '.repeat(180) + 'END OF TERMS' };
    const contractPdf = createContractPDF(agreement, 'premisefield', company);
    expect(contractPdf.getNumberOfPages()).toBeGreaterThan(3);
    expect((contractPdf.internal as unknown as { pages: string[][] }).pages.flat().join('\n')).toContain('END OF TERMS');
    if (process.env.PDF_PREVIEW_DIR) {
      const { writeFileSync } = await import('node:fs');
      for (const [name, result] of [['estimate', pdf], ['agreement', contractPdf], ['invoice', createDocumentPDF(invoiceFromEstimate(estimate, 1001), 'premisefield', company)]] as const)
        writeFileSync(`${process.env.PDF_PREVIEW_DIR}/${name}.pdf`, new Uint8Array(result.output('arraybuffer')));
    }
  } finally { vi.unstubAllGlobals(); }
});

it('prints the actual subtotal, discount, tax, invoice total and deposit balance', () => {
  const estimate = estimateFromResidential(SAMPLE_RES, SAMPLE_COSTS, SAMPLE_RATES(), []);
  estimate.items = [{ name: 'Cleaning', desc: '', qty: 2, price: 250 }];
  estimate.discount = 50; estimate.taxPct = 10; estimate.deposit = 100; estimate.depositPaid = true;
  const invoice = invoiceFromEstimate(estimate, 1001);
  const pdf = createDocumentPDF(invoice, 'roomleaf');
  const stream = (pdf.internal as unknown as { pages: string[][] }).pages.flat().join('\n');
  for (const value of ['Subtotal', '$500.00', 'Discount', '-$50.00', 'Tax', '$45.00', 'Invoice total', '$495.00', 'Deposit credit', '-$100.00', 'Balance due', '$395.00', 'PAYMENT TERMS']) expect(stream).toContain(value);
  // Keep the complete summary on one page.
  const summary = (pdf.internal as unknown as { pages: string[][] }).pages.find(page => page?.join('\n').includes('(SUMMARY)'))!.join('\n');
  expect(summary).toContain('Balance due');
});
