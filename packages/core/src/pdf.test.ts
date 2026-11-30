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
