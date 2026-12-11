import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type {
  CustomerRecord,
  RagHit,
  SopDocument,
  SopDomain,
  TransactionRecord,
} from '../shared/types.ts';

interface KnowledgeAndDbViewProps {
  customers: CustomerRecord[];
  transactions: TransactionRecord[];
  sops: SopDocument[];
  onAddSop: (sop: SopDocument) => Promise<void>;
  onSearchSops: (query: string, domain: SopDomain | 'ALL') => Promise<{
    hits: RagHit[];
    usedVectorEmbeddings: boolean;
  }>;
}

export function KnowledgeAndDbView({
  customers,
  transactions,
  sops,
  onAddSop,
  onSearchSops,
}: KnowledgeAndDbViewProps) {
  const [searchQuery, setSearchQuery] = useState('duplicate debit settled refund tier cap');
  const [domainFilter, setDomainFilter] = useState<SopDomain | 'ALL'>('ALL');
  const [ragHits, setRagHits] = useState<RagHit[] | null>(null);
  const [usedVector, setUsedVector] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Add SOP Form
  const [showAddForm, setShowAddForm] = useState(false);
  const [docId, setDocId] = useState('');
  const [sectionTitle, setSectionTitle] = useState('');
  const [domain, setDomain] = useState<SopDomain>('PAYMENT_DISPUTES');
  const [policyVersion, setPolicyVersion] = useState('v1.0');
  const [content, setContent] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchError('Enter a policy query to test hybrid retrieval.');
      return;
    }
    setSearchError(null);
    setSearching(true);
    try {
      const res = await onSearchSops(searchQuery.trim(), domainFilter);
      setRagHits(res.hits);
      setUsedVector(res.usedVectorEmbeddings);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Policy retrieval failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleCreateSop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docId.trim() || !sectionTitle.trim() || content.trim().length < 15) {
      setFormError('Provide a valid Doc ID, section title, and policy content (min 15 chars).');
      return;
    }
    setFormError(null);
    await onAddSop({
      docId: docId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-'),
      sectionTitle: sectionTitle.trim(),
      policyVersion: policyVersion.trim() || 'v1.0',
      domain,
      isActive: true,
      content: content.trim(),
      createdAt: new Date().toISOString(),
    });
    setDocId('');
    setSectionTitle('');
    setContent('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Policy RAG & Context Database
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Test hybrid vector + BM25 policy retrieval (RRF), ingest new SOPs, and inspect the read-only customer and transaction context tables.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {showAddForm ? 'Close SOP Form' : 'Ingest Policy SOP'}
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreateSop}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">New Policy SOP Chunk</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="sop-doc-id" className="block text-xs font-medium text-slate-700 mb-1">
                Document ID
              </label>
              <input
                id="sop-doc-id"
                type="text"
                value={docId}
                onChange={(e) => setDocId(e.target.value)}
                placeholder="SOP-FIN-07"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="sop-title" className="block text-xs font-medium text-slate-700 mb-1">
                Section Title
              </label>
              <input
                id="sop-title"
                type="text"
                value={sectionTitle}
                onChange={(e) => setSectionTitle(e.target.value)}
                placeholder="Cross-Border FX Dispute Fee Waiver Policy"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="sop-domain" className="block text-xs font-medium text-slate-700 mb-1">
                Domain & Version
              </label>
              <div className="flex gap-2">
                <select
                  id="sop-domain"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value as SopDomain)}
                  className="w-full px-2 py-2 text-xs border border-slate-300 rounded-md"
                >
                  <option value="PAYMENT_DISPUTES">PAYMENT_DISPUTES</option>
                  <option value="FRAUD_SECURITY">FRAUD_SECURITY</option>
                  <option value="KYC_COMPLIANCE">KYC_COMPLIANCE</option>
                  <option value="IT_OPERATIONS">IT_OPERATIONS</option>
                </select>
                <input
                  aria-label="Policy Version"
                  type="text"
                  value={policyVersion}
                  onChange={(e) => setPolicyVersion(e.target.value)}
                  className="w-20 px-2 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="sop-content" className="block text-xs font-medium text-slate-700 mb-1">
              Policy Rule Text
            </label>
            <textarea
              id="sop-content"
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Specify exact refund caps, eligibility criteria, and HITL escalation rules..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          {formError && <p className="text-xs text-red-700">{formError}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Save & Index SOP
            </button>
          </div>
        </form>
      )}

      {/* Hybrid RAG Retrieval Tester */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Hybrid Policy RAG Retriever (Gemini Embeddings + BM25 RRF)
          </h2>
          <span className="text-xs font-mono text-slate-500">
            {sops.filter((s) => s.isActive).length} Active SOP Chunks
          </span>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <input
            aria-label="Policy retrieval query"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search internal SOP policies..."
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <select
            aria-label="Filter SOP domain"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value as SopDomain | 'ALL')}
            className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">ALL DOMAINS</option>
            <option value="PAYMENT_DISPUTES">PAYMENT_DISPUTES</option>
            <option value="FRAUD_SECURITY">FRAUD_SECURITY</option>
            <option value="KYC_COMPLIANCE">KYC_COMPLIANCE</option>
            <option value="IT_OPERATIONS">IT_OPERATIONS</option>
          </select>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            {searching ? 'Retrieving...' : 'Test Retrieval'}
          </button>
        </form>

        {searchError && <p className="text-xs text-red-700">{searchError}</p>}

        {ragHits && (
          <div className="space-y-3 pt-2">
            <p className="text-xs font-mono text-slate-500">
              Ranking mode: {usedVector ? 'Gemini Embedding + BM25 Reciprocal Rank Fusion' : 'BM25 Lexical RRF'}
            </p>
            <div className="divide-y divide-slate-100 border-t border-slate-200">
              {ragHits.map((hit) => (
                <div key={hit.docId} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900">
                      {hit.docId} · {hit.sectionTitle} ({hit.policyVersion})
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      RRF {hit.rrfScore.toFixed(4)} · Vec {hit.vectorScore.toFixed(3)} · BM25{' '}
                      {hit.bm25Score.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{hit.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active SOP Catalog */}
        <div className="pt-4 border-t border-slate-200">
          <h3 className="text-xs font-semibold text-slate-500 mb-2">Indexed SOP Corpus</h3>
          <div className="divide-y divide-slate-100">
            {sops.map((sop) => (
              <div key={sop.docId} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    <span className="font-mono">{sop.docId}</span> · {sop.sectionTitle}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{sop.content}</p>
                </div>
                <div className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
                  {sop.domain} · {sop.policyVersion}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Parameterized Context Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 overflow-x-auto">
          <h2 className="text-base font-semibold text-slate-900">Customers Context Table</h2>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Customer ID</th>
                <th className="py-2 pr-3 font-medium">Tier</th>
                <th className="py-2 pr-3 font-medium">KYC</th>
                <th className="py-2 pr-3 font-medium text-right">Disputes (90d)</th>
                <th className="py-2 font-medium text-right">Region</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {customers.map((c) => (
                <tr key={c.customerId} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{c.customerId}</td>
                  <td className="py-2.5 pr-3 text-slate-700">{c.tier}</td>
                  <td className="py-2.5 pr-3 text-slate-700">{c.kycStatus}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-900">{c.disputeCount90d}</td>
                  <td className="py-2.5 text-right text-slate-600">{c.region}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 overflow-x-auto">
          <h2 className="text-base font-semibold text-slate-900">Transactions Context Table</h2>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Transaction ID</th>
                <th className="py-2 pr-3 font-medium">Customer</th>
                <th className="py-2 pr-3 font-medium">Merchant</th>
                <th className="py-2 pr-3 font-medium text-right">Amount</th>
                <th className="py-2 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {transactions.map((t) => (
                <tr key={t.transactionId} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{t.transactionId}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{t.customerId}</td>
                  <td className="py-2.5 pr-3 font-sans text-slate-800">{t.merchantName}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-900">${t.amountUsd.toFixed(2)}</td>
                  <td className="py-2.5 text-right text-slate-700">{t.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
