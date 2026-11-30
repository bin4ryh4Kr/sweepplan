import { describe, expect, it } from 'vitest';
import { blankContract, contractFromEstimate, renewContract, signContract } from './contracts';
import { blankEstimate } from './docs';
import { createContractPDF } from './pdf';
import { INDUSTRY_COSTS, INDUSTRY_RATES } from './industry';

describe('agreements and starting prices', () => {
  it('carries client, scope and price from an estimate into a separate agreement', () => {
    const estimate = blankEstimate([], 'residential');
    estimate.client.name = 'Alex Client';
    estimate.items = [{ name: 'Deep clean', desc: 'Kitchen and bathrooms', qty: 1, price: 250 }];
    const agreement = contractFromEstimate(estimate, []);
    expect(agreement.client.name).toBe('Alex Client');
    expect(agreement.scope).toContain('Kitchen and bathrooms');
    expect(agreement.price).toBe(250);
    expect(agreement.id).not.toBe(estimate.id);
  });

  it('records both typed signatures and creates a PDF', () => {
    const agreement = blankContract([], 'commercial');
    const provider = signContract(agreement, 'provider', '  Sam Service  ', '2026-11-30T10:00:00Z');
    const signed = signContract(provider, 'client', 'Chris Client', '2026-11-30T10:05:00Z');
    expect(signed.status).toBe('Signed');
    expect(signed.providerSignature).toBe('Sam Service');
    expect(signed.clientSignedAt).toBe('2026-11-30T10:05:00Z');
    expect(createContractPDF(signed, 'premisefield').output('arraybuffer').byteLength).toBeGreaterThan(500);
  });

  it('creates an unsigned renewal with the client and terms retained', () => {
    const signed = { ...blankContract([], 'commercial'), date: '2026-01-01', endDate: '2026-12-31', status: 'Signed' as const, client: { name: 'Office', phone: '', email: '', street: '', city: '' }, scope: 'Nightly service', providerSignature: 'Provider', providerSignedAt: '2026-01-01', clientSignature: 'Client', clientSignedAt: '2026-01-01' };
    const renewal = renewContract(signed, [signed]);
    expect(renewal.id).not.toBe(signed.id);
    expect(renewal.date).toBe('2027-01-01');
    expect(renewal.endDate).toBe('2028-01-01');
    expect(renewal.status).toBe('Draft');
    expect(renewal.client.name).toBe('Office');
    expect(renewal.providerSignature).toBe('');
  });

  it('provides nonzero editable examples for both pricing engines', () => {
    expect(INDUSTRY_RATES().tiers[0][1]).toBeGreaterThan(0);
    expect(INDUSTRY_COSTS().wage).toBeGreaterThan(0);
  });
});
