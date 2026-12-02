import { expect, it } from 'vitest';
import { blankContract } from './contracts';
import { applyContractTemplate, validContractTemplate } from './contractTemplate';
it('applies all saved wording to a new contract without changing the source', () => {
  const draft = blankContract([], 'residential');
  const template = { title: 'My agreement', intro: 'Opening', terms: 'My terms', after: 'Closing' };
  expect(applyContractTemplate(draft, template)).toMatchObject({ title: template.title, intro: template.intro, terms: template.terms, afterSign: template.after });
  expect(draft.terms).not.toBe(template.terms);
  expect(applyContractTemplate(draft, null)).toBe(draft);
  expect(validContractTemplate({ terms: 123 })).toBe(false);
});
