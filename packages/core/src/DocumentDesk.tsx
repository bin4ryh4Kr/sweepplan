import { applyContractTemplate, readContractTemplate, validContractTemplate } from "./contractTemplate";
import { useEffect, useState } from "react";
import {
  balance,
  blankInvoice,
  invoiceFromEstimate,
  money2,
  repeatInvoice,
  subtotal,
  taxOf,
  today,
  total,
  type Estimate,
  type Invoice,
  type Item,
} from "./docs";
import { blankContract, contractFromEstimate, renewContract, signContract, type Contract } from './contracts';
import { readEntities, upsertEntity } from "./storage";
import { suggestScope, scopeNotes } from './aiTasks';
import { aiProviders, useAiConsent } from './onlineAi';
import { readCompanyProfile } from './CompanyProfile';
import "./documentDesk.css";

async function shareText(title: string, text: string): Promise<string> {
  if (navigator.share) {
    await navigator.share({ title, text });
    return "Share sheet opened.";
  }
  await navigator.clipboard.writeText(text);
  return "Copied document summary to clipboard.";
}

export function DocumentDesk({
  namespace,
  label,
  canCreate,
  makeEstimate,
  showIntro = true,
}: {
  namespace: string;
  label: string;
  canCreate: boolean;
  makeEstimate: (existing: Estimate[]) => Estimate;
  showIntro?: boolean;
}) {
  const estimateKey = `${namespace}:estimates:v1`,
    invoiceKey = `${namespace}:invoices:v1`, contractKey = `${namespace}:contracts:v1`;
  const company = readCompanyProfile(namespace);
  const [estimates, setEstimates] = useState<Estimate[]>(() =>
    readEntities(estimateKey),
  );
  const [invoices, setInvoices] = useState<Invoice[]>(() =>
    readEntities(invoiceKey),
  );
  const [contracts, setContracts] = useState<Contract[]>(() => readEntities(contractKey));
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [signature, setSignature] = useState('');
  const [notice, setNotice] = useState("");
  const [aiNotes, setAiNotes] = useState('');
  const [aiScope, setAiScope] = useState('');
  const [aiCheck, setAiCheck] = useState<{ missing: string[]; added: string[] }>({ missing: [], added: [] });
  const [aiDocumentId, setAiDocumentId] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [consent, consentNote] = useAiConsent();
  useEffect(() => { setAiNotes(''); setAiScope(''); setAiDocumentId(''); }, [estimate?.id]);
  const number = (value: string) => Math.max(0, Number(value) || 0);
  const updateEstimateItem = (index: number, patch: Partial<Item>) =>
    setEstimate(e => e && ({ ...e, items: e.items.map((item, i) => i === index ? { ...item, ...patch } : item) }));
  const updateInvoiceItem = (index: number, patch: Partial<Item>) =>
    setInvoice(i => i && ({ ...i, items: i.items.map((item, n) => n === index ? { ...item, ...patch } : item) }));
  const nextInvoiceNumber = () => Math.max(1000, ...invoices.map(i => Number(i.number.replace(/\D/g, "")) || 0)) + 1;
  const saveEstimate = (value = estimate) => {
    if (!value) return;
    if (!value.client.name.trim()) {
      setNotice("Enter a client name first.");
      return;
    }
    setEstimates(upsertEntity(estimateKey, value));
    setEstimate(value);
    setNotice("Estimate saved on this device.");
  };
  const saveInvoice = (value = invoice) => {
    if (!value) return;
    if (!value.client.name.trim() || !value.items.some(item => item.name.trim() && item.qty > 0)) { setNotice('Enter a client and at least one service.'); return; }
    setInvoices(upsertEntity(invoiceKey, value));
    setInvoice(value);
    setNotice("Invoice saved on this device.");
  };
  const saveContract = (value = contract) => {
    if (!value) return;
    if (!value.client.name.trim() || !value.provider.trim() || !value.scope.trim()) { setNotice('Enter the client, provider, and scope before saving.'); return; }
    setContracts(upsertEntity(contractKey, value));
    setContract(value);
    setNotice('Agreement saved on this device.');
  };
  const createInvoice = () => {
    if (!estimate) return;
    saveEstimate(estimate);
    const value = invoiceFromEstimate(estimate, nextInvoiceNumber());
    saveInvoice(value);
    setEstimate(null);
  };
  const share = async () => {
    const doc = invoice || estimate;
    if (!doc) return;
    const amount = invoice ? balance(invoice) : total(estimate!);
    const lines = [
      `${invoice ? "Invoice" : "Estimate"} ${doc.number}`,
      `${doc.client.name}`,
      ...doc.items.map(
        (item) => `${item.name}: ${money2(item.qty * item.price)}`,
      ),
      `Amount: ${money2(amount)}`,
    ];
    try {
      setNotice(await shareText(`${label} ${doc.number}`, lines.join("\n")));
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Could not share.");
    }
  };
  const sharePdf = async () => {
    const doc = contract || invoice || estimate;
    if (!doc) return;
    try {
      const { shareDocumentPDF, shareContractPDF } = await import("./pdf");
      setNotice(
        contract ? await shareContractPDF(contract, namespace as "roomleaf" | "premisefield", company) : await shareDocumentPDF(doc as Estimate | Invoice, namespace as "roomleaf" | "premisefield", company),
      );
    } catch (cause) {
      setNotice(
        cause instanceof Error ? cause.message : "Could not create PDF.",
      );
    }
  };
  return (
    <div className="documentDesk">
      <div className={`documentHead${showIntro ? '' : ' documentHeadCompact'}`}>
        {showIntro && <div>
          <h2>{label} documents</h2>
          <p>Estimates, agreements, and invoices for your clients.</p>
        </div>}
        <div className="documentCreate"><button
          disabled={!canCreate}
          title={canCreate ? undefined : "Complete a priced quote first"}
          onClick={() => {
            setEstimate(makeEstimate(estimates));
            setInvoice(null);
            setContract(null);
            setNotice("");
          }}
        >
          + New estimate
        </button><button className="quiet" onClick={() => { setInvoice(blankInvoice(nextInvoiceNumber())); setEstimate(null); setContract(null); setNotice(''); }}>+ New invoice</button><button className="quiet" onClick={() => { setContract(applyContractTemplate({ ...blankContract(contracts, namespace === 'roomleaf' ? 'residential' : 'commercial'), provider: company.businessName }, readContractTemplate(namespace))); setEstimate(null); setInvoice(null); setNotice(''); }}>+ New agreement</button></div>
      </div>
      <label className="documentHint">Import your contract template (JSON)
        <input type="file" accept="application/json,.json" onChange={async e => {
          const file = e.target.files?.[0]; if (!file) return;
          try {
            if (file.size > 1000000) throw new Error('Choose a contract template file under 1 MB.');
            const parsed = JSON.parse(await file.text());
            const template = parsed?.contractWording?.[namespace === 'roomleaf' ? 'residential' : 'commercial'] || parsed;
            if (!validContractTemplate(template) || !template.terms.trim()) throw new Error('This file does not contain a valid contract template for this app.');
            localStorage.setItem(`${namespace}:contract-template:v1`, JSON.stringify(template));
            setNotice('Your contract template is imported. Choose New agreement to use it. Existing documents are unchanged.');
          } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not import the template.'); }
          e.target.value = '';
        }} />
      </label>
      {estimate && (
        <section className="documentPaper">
          <div className="documentTitle">
            <span>ESTIMATE</span>
            <strong>{estimate.number}</strong>
          </div>
          <label>
            Client name
            <input
              value={estimate.client.name}
              onChange={(e) =>
                setEstimate({
                  ...estimate,
                  client: { ...estimate.client, name: e.target.value },
                })
              }
            />
          </label>
          <label>
            Client email
            <input
              type="email"
              value={estimate.client.email}
              onChange={(e) =>
                setEstimate({
                  ...estimate,
                  client: { ...estimate.client, email: e.target.value },
                })
              }
            />
          </label>
          <label>
            Client phone
            <input
              type="tel"
              value={estimate.client.phone}
              onChange={(e) =>
                setEstimate({
                  ...estimate,
                  client: { ...estimate.client, phone: e.target.value },
                })
              }
            />
          </label>
          <label>Street address<input value={estimate.client.street} onChange={e => setEstimate({ ...estimate, client: { ...estimate.client, street: e.target.value } })} /></label>
          <label>City<input value={estimate.client.city} onChange={e => setEstimate({ ...estimate, client: { ...estimate.client, city: e.target.value } })} /></label>
          <div className="documentLine">
            <span>Valid through</span>
            <input aria-label="Valid through" type="date" value={estimate.validUntil} onChange={e => setEstimate({ ...estimate, validUntil: e.target.value })} />
          </div>
          {estimate.items.map((item, i) => (
            <div className="documentItem" key={i}>
              <label>Service<input value={item.name} onChange={e => updateEstimateItem(i, { name: e.target.value })} /></label>
              <label>Description<textarea value={item.desc} onChange={e => updateEstimateItem(i, { desc: e.target.value })} /></label>
              <label>Quantity<input type="number" min="0" value={item.qty} onChange={e => updateEstimateItem(i, { qty: number(e.target.value) })} /></label>
              <label>Unit price<input type="number" min="0" value={item.price} onChange={e => updateEstimateItem(i, { price: number(e.target.value) })} /></label>
              <strong>{money2(item.qty * item.price)}</strong>
              {estimate.items.length > 1 && <button className="quiet" onClick={() => setEstimate({ ...estimate, items: estimate.items.filter((_, n) => n !== i) })}>Remove line</button>}
            </div>
          ))}
          <button className="documentAdd" onClick={() => setEstimate({ ...estimate, items: [...estimate.items, { name: "", desc: "", qty: 1, price: 0 }] })}>+ Add service</button>
          <div className="documentLine"><span>Subtotal</span><b>{money2(subtotal(estimate))}</b></div>
          <div className="documentMoney"><label>Discount<input type="number" min="0" value={estimate.discount} onChange={e => setEstimate({ ...estimate, discount: number(e.target.value) })} /></label><label>Sales tax %<input type="number" min="0" value={estimate.taxPct || 0} onChange={e => setEstimate({ ...estimate, taxPct: number(e.target.value), tax: 0 })} /></label></div>
          <div className="documentLine"><span>Tax</span><b>{money2(taxOf(estimate))}</b></div>
          <div className="documentTotal">
            <span>Estimated total</span>
            <strong>{money2(total(estimate))}</strong>
          </div>
          {estimate.recurring && <p>{estimate.recurringRate}</p>}
          <label>Service duration<input value={estimate.duration} onChange={e => setEstimate({ ...estimate, duration: e.target.value })} /></label>
          <label>Scope of work<textarea value={estimate.scope || ""} onChange={e => setEstimate({ ...estimate, scope: e.target.value })} /></label>
          <div className="documentAi">
            <label>Notes for AI scope draft<textarea value={aiNotes} onChange={e => setAiNotes(e.target.value)} placeholder="Describe the work you saw" /></label>
            {consentNote}<button disabled={!consent || (!aiNotes.trim() && !estimate.scope?.trim() && !estimate.items.some(item => item.desc.trim())) || aiBusy} onClick={async () => {
              setAiBusy(true); setAiScope(''); setAiDocumentId(estimate.id);
              try {
                const draft = await suggestScope(await aiProviders(), estimate.kind === 'residential' ? 'Residential cleaning' : 'Commercial cleaning', scopeNotes(estimate, aiNotes));
                setAiScope(draft.text); setAiCheck(draft);
              }
              catch (cause) { setNotice(cause instanceof Error ? cause.message : 'AI scope failed.'); }
              finally { setAiBusy(false); }
            }}>{aiBusy ? 'Writing…' : 'Draft with AI'}</button>
            {aiScope && aiDocumentId === estimate.id && <div>
              {aiCheck.missing.length > 0 && <div className="documentAiCheck" role="alert"><b>In your notes, but not in this draft:</b><ul>{aiCheck.missing.map(line => <li key={line}>{line}</li>)}</ul><button onClick={() => { setAiScope(`${aiScope.trim()}\n\nAlso from your notes:\n${aiCheck.missing.map(line => `- ${line}`).join('\n')}`); setAiCheck({ ...aiCheck, missing: [] }); }}>Add these to the draft</button></div>}
              {aiCheck.added.length > 0 && <div className="documentAiCheck" role="alert"><b>Not in your notes. Check or remove:</b><ul>{aiCheck.added.map(line => <li key={line}>{line}</li>)}</ul></div>}
              <p>Review this draft:</p><textarea aria-label="Review AI scope draft" rows={10} value={aiScope} onChange={e => setAiScope(e.target.value)} /><button onClick={() => { setEstimate({ ...estimate, scope: aiScope }); setAiScope(''); }}>Use as scope of work</button></div>}
          </div>
          <label>Recurring terms<input value={estimate.recurringRate} onChange={e => setEstimate({ ...estimate, recurringRate: e.target.value })} /></label>
          <label>Deposit requested<input type="number" min="0" value={estimate.deposit} onChange={e => setEstimate({ ...estimate, deposit: number(e.target.value) })} /></label>
          {estimate.deposit > 0 && (
            <label className="documentCheck">
              <input
                type="checkbox"
                checked={estimate.depositPaid}
                onChange={(e) =>
                  setEstimate({ ...estimate, depositPaid: e.target.checked })
                }
              />{" "}
              Deposit received: {money2(estimate.deposit)}
            </label>
          )}
          <label>
            Scope / notes
            <textarea
              value={estimate.notes}
              onChange={(e) =>
                setEstimate({ ...estimate, notes: e.target.value })
              }
            />
          </label>
          <label>
            Status
            <select
              value={estimate.status}
              onChange={(e) =>
                setEstimate({
                  ...estimate,
                  status: e.target.value as Estimate["status"],
                })
              }
            >
              <option>Draft</option>
              <option>Sent</option>
              <option>Accepted</option>
              <option>Declined</option>
            </select>
          </label>
          <div className="documentActions">
            <button onClick={() => saveEstimate()}>Save estimate</button>
            <button className="quiet" onClick={() => void sharePdf()}>
              Share PDF
            </button>
            <button className="quiet" onClick={() => void share()}>
              Share summary
            </button>
            <button className="quiet" onClick={createInvoice}>
              Create invoice
            </button>
            <button className="quiet" onClick={() => { saveEstimate(estimate); setContract(applyContractTemplate({ ...contractFromEstimate(estimate, contracts), provider: company.businessName }, readContractTemplate(namespace))); setEstimate(null); setInvoice(null); }}>
              Create agreement
            </button>
          </div>
        </section>
      )}
      {invoice && (
        <section className="documentPaper">
          <div className="documentTitle">
            <span>INVOICE</span>
            <strong>{invoice.number}</strong>
          </div>
          <label>Client name<input value={invoice.client.name} onChange={e => setInvoice({ ...invoice, client: { ...invoice.client, name: e.target.value } })} /></label>
          <label>Client email<input type="email" value={invoice.client.email} onChange={e => setInvoice({ ...invoice, client: { ...invoice.client, email: e.target.value } })} /></label>
          <label>Client phone<input type="tel" value={invoice.client.phone} onChange={e => setInvoice({ ...invoice, client: { ...invoice.client, phone: e.target.value } })} /></label>
          <label>Service address<input value={invoice.client.street} onChange={e => setInvoice({ ...invoice, client: { ...invoice.client, street: e.target.value } })} /></label>
          <label>City<input value={invoice.client.city} onChange={e => setInvoice({ ...invoice, client: { ...invoice.client, city: e.target.value } })} /></label>
          <div className="documentLine">
            <span>Job reference</span>
            <input aria-label="Job reference" value={invoice.jobRef} onChange={e => setInvoice({ ...invoice, jobRef: e.target.value })} />
          </div>
          <div className="documentLine">
            <span>Due date</span>
            <input aria-label="Invoice due date" type="date" value={invoice.dueDate} onChange={e => setInvoice({ ...invoice, dueDate: e.target.value })} />
          </div>
          <label>Payment terms<input value={invoice.terms} onChange={e => setInvoice({ ...invoice, terms: e.target.value })} /></label>
          {invoice.items.map((item, i) => (
            <div className="documentItem" key={i}>
              <label>Service<input value={item.name} onChange={e => updateInvoiceItem(i, { name: e.target.value })} /></label>
              <label>Description<textarea value={item.desc} onChange={e => updateInvoiceItem(i, { desc: e.target.value })} /></label>
              <label>Quantity<input type="number" min="0" value={item.qty} onChange={e => updateInvoiceItem(i, { qty: number(e.target.value) })} /></label>
              <label>Unit price<input type="number" min="0" value={item.price} onChange={e => updateInvoiceItem(i, { price: number(e.target.value) })} /></label>
              <strong>{money2(item.qty * item.price)}</strong>
              {invoice.items.length > 1 && <button className="quiet" onClick={() => setInvoice({ ...invoice, items: invoice.items.filter((_, n) => n !== i) })}>Remove line</button>}
            </div>
          ))}
          <button className="documentAdd" onClick={() => setInvoice({ ...invoice, items: [...invoice.items, { name: "", desc: "", qty: 1, price: 0 }] })}>+ Add service</button>
          <div className="documentLine"><span>Subtotal</span><b>{money2(subtotal(invoice))}</b></div>
          <div className="documentMoney"><label>Discount<input type="number" min="0" value={invoice.discount} onChange={e => setInvoice({ ...invoice, discount: number(e.target.value) })} /></label><label>Sales tax %<input type="number" min="0" value={invoice.taxPct || 0} onChange={e => setInvoice({ ...invoice, taxPct: number(e.target.value), tax: 0 })} /></label></div>
          <div className="documentLine"><span>Tax</span><b>{money2(taxOf(invoice))}</b></div>
          {invoice.credit > 0 && (
            <div className="documentLine">
              <span>Deposit credit</span>
              <b>−{money2(invoice.credit)}</b>
            </div>
          )}
          <div className="documentTotal">
            <span>Balance due</span>
            <strong>{money2(balance(invoice))}</strong>
          </div>
          <label>
            Status
            <select
              value={invoice.status}
              onChange={(e) =>
                setInvoice({
                  ...invoice,
                  status: e.target.value as Invoice["status"],
                  paidDate: e.target.value === "Paid" ? today() : "",
                })
              }
            >
              <option>Unpaid</option>
              <option>Paid</option>
            </select>
          </label>
          {invoice.status === "Paid" && (
            <label>
              Payment method
              <input
                value={invoice.paidMethod}
                onChange={(e) =>
                  setInvoice({ ...invoice, paidMethod: e.target.value })
                }
              />
            </label>
          )}
          <label>Invoice notes<textarea value={invoice.notes} onChange={e => setInvoice({ ...invoice, notes: e.target.value })} /></label>
          <div className="documentActions">
            <button onClick={() => saveInvoice()}>Save invoice</button>
            <button className="quiet" onClick={() => { const value = repeatInvoice(invoice, nextInvoiceNumber()); saveInvoice(value); }}>Next visit invoice</button>
            <button className="quiet" onClick={() => void sharePdf()}>
              Share PDF
            </button>
            <button className="quiet" onClick={() => void share()}>
              Share summary
            </button>
          </div>
        </section>
      )}
      {contract && <section className="documentPaper">
        <div className="documentTitle"><span>AGREEMENT</span><strong>{contract.number}</strong></div>
        <p className="documentHint">Review and customize every term before signing. Once either party signs, use a revision for changes. Typed signatures are recorded on this device.</p>
        <fieldset className="documentFields" disabled={!!(contract.providerSignature || contract.clientSignature)}>
        <div className="documentMoney"><label>Effective date<input type="date" value={contract.date} onChange={e => setContract({ ...contract, date: e.target.value })} /></label><label>End date<input type="date" value={contract.endDate} onChange={e => setContract({ ...contract, endDate: e.target.value })} /></label></div>
        <label>Agreement title<input value={contract.title} onChange={e => setContract({ ...contract, title: e.target.value })} /></label>
        <label>Provider or business name<input value={contract.provider} onChange={e => setContract({ ...contract, provider: e.target.value })} /></label>
        <label>Client name<input value={contract.client.name} onChange={e => setContract({ ...contract, client: { ...contract.client, name: e.target.value } })} /></label>
        <label>Client email<input type="email" value={contract.client.email} onChange={e => setContract({ ...contract, client: { ...contract.client, email: e.target.value } })} /></label>
        <label>Service address<input value={contract.client.street} onChange={e => setContract({ ...contract, client: { ...contract.client, street: e.target.value } })} /></label>
        <label>City<input value={contract.client.city} onChange={e => setContract({ ...contract, client: { ...contract.client, city: e.target.value } })} /></label>
        <label>Scope of work<textarea rows={5} value={contract.scope} onChange={e => setContract({ ...contract, scope: e.target.value })} /></label>
        <label>Service frequency<input value={contract.frequency} onChange={e => setContract({ ...contract, frequency: e.target.value })} placeholder="Weekly, monthly, or one time" /></label>
        <div className="documentMoney"><label>Price $<input type="number" min="0" value={contract.price} onChange={e => setContract({ ...contract, price: number(e.target.value) })} /></label><label>Price basis<input value={contract.priceUnit} onChange={e => setContract({ ...contract, priceUnit: e.target.value })} /></label></div>
        <label>Payment terms<input value={contract.paymentTerms} onChange={e => setContract({ ...contract, paymentTerms: e.target.value })} /></label>
        <label>Opening wording<textarea rows={4} value={contract.intro || ""} onChange={e => setContract({ ...contract, intro: e.target.value })} /></label>
        <label>Custom terms<textarea rows={12} value={contract.terms} onChange={e => setContract({ ...contract, terms: e.target.value })} /></label>
        <label>After-signature wording<textarea rows={3} value={contract.afterSign || ""} onChange={e => setContract({ ...contract, afterSign: e.target.value })} /></label>
        <label>Status<select value={contract.status} disabled={contract.status === 'Signed'} onChange={e => setContract({ ...contract, status: e.target.value as Contract['status'] })}><option>Draft</option><option>Sent</option>{contract.status === 'Signed' && <option>Signed</option>}</select></label>
        </fieldset>
        <div className="documentSignatures"><p>Provider: <b>{contract.providerSignature || 'Awaiting signature'}</b></p><p>Client: <b>{contract.clientSignature || 'Awaiting signature'}</b></p></div>
        <label>Typed signature<input value={signature} onChange={e => setSignature(e.target.value)} placeholder="Full name of person signing" /></label>
        <div className="documentActions"><button className="quiet" onClick={() => { try { const next = signContract(contract, 'provider', signature); saveContract(next); setSignature(''); } catch (e) { setNotice((e as Error).message); } }}>Sign as provider</button><button className="quiet" onClick={() => { try { const next = signContract(contract, 'client', signature); saveContract(next); setSignature(''); } catch (e) { setNotice((e as Error).message); } }}>Sign as client</button></div>
        <div className="documentActions"><button onClick={() => saveContract()}>Save agreement</button><button className="quiet" onClick={() => { try { if (!contract.terms.trim()) { setNotice('Enter your contract wording first.'); return; } localStorage.setItem(`${namespace}:contract-template:v1`, JSON.stringify({ title: contract.title, intro: contract.intro || '', terms: contract.terms, after: contract.afterSign || '' })); setNotice('Your contract template is saved for new agreements in this app. Existing agreements are unchanged.'); } catch { setNotice('Could not save the template. Check device storage.'); } }}>Use wording for new contracts</button><button className="quiet" onClick={() => void sharePdf()}>Share PDF</button>{(contract.providerSignature || contract.clientSignature) && <button className="quiet" onClick={() => { const draft = blankContract(contracts, contract.kind); setContract({ ...contract, id: draft.id, number: draft.number, status: 'Draft', providerSignature: '', providerSignedAt: '', clientSignature: '', clientSignedAt: '' }); setNotice('Revision created. Review and save it as a new agreement.'); }}>Create revision</button>}{contract.status === 'Signed' && <button className="quiet" onClick={() => { saveContract(contract); setContract(renewContract(contract, contracts)); setNotice('Renewal created. Review the dates and price, then save it as a new agreement.'); }}>Create renewal</button>}</div>
      </section>}
      {notice && (
        <p role="status" className="documentNotice">
          {notice}
        </p>
      )}
      <div className="documentLists">
        <section>
          <h3>Estimates</h3>
          {estimates.length ? (
            estimates.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setEstimate(item);
                  setInvoice(null);
                  setContract(null);
                }}
              >
                <span>
                  {item.number}
                  <small>
                    {item.client.name} · {item.status}
                  </small>
                </span>
                <b>{money2(total(item))}</b>
              </button>
            ))
          ) : (
            <p>No estimates yet.</p>
          )}
        </section>
        <section>
          <h3>Invoices</h3>
          {invoices.length ? (
            invoices.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setInvoice(item);
                  setEstimate(null);
                  setContract(null);
                }}
              >
                <span>
                  {item.number}
                  <small>
                    {item.client.name} · {item.status}
                  </small>
                </span>
                <b>{money2(balance(item))}</b>
              </button>
            ))
          ) : (
            <p>No invoices yet.</p>
          )}
        </section>
        <section><h3>Contracts &amp; agreements</h3>{contracts.length ? contracts.map(item => <button key={item.id} onClick={() => { setContract(item); setEstimate(null); setInvoice(null); }}><span>{item.number}<small>{item.client.name} · {item.status}</small></span><b>{money2(item.price)}</b></button>) : <p>No saved contracts in this app yet. Import a BidBroom backup in Settings to bring over existing contracts and your saved wording, or create a new agreement here.</p>}</section>
      </div>
    </div>
  );
}
