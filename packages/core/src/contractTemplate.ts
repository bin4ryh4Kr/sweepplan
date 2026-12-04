import type { Contract } from './contracts';
export type ContractTemplate = { title: string; intro: string; terms: string; after: string };
export const validContractTemplate = (value: unknown): value is ContractTemplate => !!value && typeof value === 'object' && ['title', 'intro', 'terms', 'after'].every(key => typeof (value as Record<string, unknown>)[key] === 'string' && ((value as Record<string, string>)[key]).length <= 50000);
export function readContractTemplate(app: string): ContractTemplate | null {
  try { const value = JSON.parse(localStorage.getItem(`${app}:contract-template:v1`) || 'null'); return validContractTemplate(value) ? value : null; } catch { return null; }
}
export function applyContractTemplate(contract: Contract, template: ContractTemplate | null): Contract {
  if (!template?.terms.trim()) return contract;
  return { ...contract, title: template.title || contract.title, terms: template.terms, intro: template.intro, afterSign: template.after };
}
