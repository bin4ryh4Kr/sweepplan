import { addDays, emptyClient, today, total, uid, type Client, type Estimate, type Kind } from './docs';

export type Contract = {
  id: string; number: string; date: string; endDate: string; kind: Kind;
  client: Client; provider: string; title: string; scope: string; frequency: string;
  price: number; priceUnit: string; paymentTerms: string; terms: string;
  intro?: string; afterSign?: string;
  status: 'Draft' | 'Sent' | 'Signed';
  providerSignature: string; providerSignedAt: string;
  clientSignature: string; clientSignedAt: string;
};

export const STARTER_TERMS = `Access and scheduling: The client will provide safe access at the agreed time. Schedule changes will be confirmed by both parties.\n\nChanges to work: Added tasks or changes to the service area require agreement on the new scope and price before work begins.\n\nSupplies: The provider will supply cleaning labor and standard supplies unless the parties agree otherwise.\n\nService concerns: The client will report concerns promptly so the provider can review and address them.\n\nEnding service: Either party may end recurring service by giving written notice. Charges for completed work remain due.`;

export function blankContract(existing: Contract[], kind: Kind): Contract {
  const date = today();
  const prefix = `SA-${date.slice(0, 4)}-`;
  const number = Math.max(0, ...existing.filter(c => c.number.startsWith(prefix)).map(c => Number(c.number.slice(prefix.length)) || 0)) + 1;
  return {
    id: uid(), number: `${prefix}${String(number).padStart(3, '0')}`, date,
    endDate: addDays(date, 365), kind, client: emptyClient(), provider: '',
    title: kind === 'residential' ? 'Home Cleaning Service Agreement' : 'Commercial Cleaning Service Agreement',
    scope: '', frequency: '', price: 0, priceUnit: kind === 'residential' ? 'per visit' : 'per month',
    paymentTerms: kind === 'residential' ? 'Due on completion' : 'Net 15', terms: STARTER_TERMS,
    status: 'Draft', providerSignature: '', providerSignedAt: '', clientSignature: '', clientSignedAt: '',
  };
}

export function contractFromEstimate(estimate: Estimate, existing: Contract[]): Contract {
  return {
    ...blankContract(existing, estimate.kind),
    client: { ...estimate.client },
    scope: estimate.scope || estimate.items.map(i => [i.name, i.desc].filter(Boolean).join(': ')).join('\n'),
    frequency: estimate.recurringRate,
    price: estimate.kind === 'commercial' && estimate.monthly ? estimate.monthly : estimate.perVisit ?? total(estimate),
    priceUnit: estimate.kind === 'commercial' && estimate.monthly ? 'per month' : 'per visit',
  };
}

/** Starts a new unsigned term while preserving the commercial agreement details. */
export function renewContract(contract: Contract, existing: Contract[]): Contract {
  const next = blankContract(existing, contract.kind);
  const start = addDays(contract.endDate || today(), 1);
  return {
    ...contract,
    id: next.id,
    number: next.number,
    date: start,
    endDate: addDays(start, 365),
    status: 'Draft',
    providerSignature: '',
    providerSignedAt: '',
    clientSignature: '',
    clientSignedAt: '',
  };
}

export function signContract(contract: Contract, party: 'provider' | 'client', signature: string, at = new Date().toISOString()): Contract {
  const name = signature.trim();
  if (!name) throw new Error('Enter the signer’s name.');
  const next = party === 'provider'
    ? { ...contract, providerSignature: name, providerSignedAt: at }
    : { ...contract, clientSignature: name, clientSignedAt: at };
  return { ...next, status: next.providerSignature && next.clientSignature ? 'Signed' : contract.status };
}
