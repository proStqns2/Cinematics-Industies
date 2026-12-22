import React, { useMemo, useState } from 'react';
import { Bot, ExternalLink, Plus, Search, Sparkles } from 'lucide-react';
import data from '../../data/modelingAgents.json';

interface ModelingAgentsPanelProps {
  onAddAgentNode: (tpl: { name: string; category: string; nodeCount: number; nodeTypes: string[] }) => void;
}

/**
 * Sous-page « Modeling Agents » du System Design (PROMPT_TOTAL).
 * Données réelles extraites au build des dépôts open source :
 *  - enescingoz/awesome-n8n-templates → workflows agents/IA (drag-free, ajout au canevas)
 *  - mnfst/awesome-free-llm-apis (CC0) → 19 fournisseurs d'API LLM gratuites
 *  - TocharianOU/newflow → fork n8n agent-first (contexte, sans extraction de code)
 * Aucun code copié : métadonnées + liens seulement, attribution complète.
 */
export function ModelingAgentsPanel({ onAddAgentNode }: ModelingAgentsPanelProps) {
  const [query, setQuery] = useState('');
  const [openSection, setOpenSection] = useState<'workflows' | 'apis'>('workflows');

  const templates = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.n8nAgentTemplates;
    return data.n8nAgentTemplates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [query]);

  const apis = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.freeLlmApis;
    return data.freeLlmApis.filter((a) => a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q));
  }, [query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-slate-800 p-2">
        <label className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/80 px-2 py-1.5">
          <Search className="h-3 w-3 shrink-0 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrer agents / APIs…"
            aria-label="Filtrer les modèles d’agents"
            className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-slate-200 outline-none placeholder:text-slate-600"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {/* ── Workflows agents n8n ── */}
        <button
          type="button"
          onClick={() => setOpenSection((s) => (s === 'workflows' ? 'apis' : 'workflows'))}
          className="mb-1.5 flex w-full items-center justify-between rounded-lg border border-violet-400/25 bg-violet-500/10 px-2.5 py-2 text-left"
        >
          <span className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-violet-200">
            <Bot className="h-3.5 w-3.5" /> Workflows agents · {data.n8nAgentTemplates.length}
          </span>
          <span className="font-mono text-[9px] text-violet-300/70">awesome-n8n-templates</span>
        </button>

        {openSection === 'workflows' && (
          <ul className="space-y-1.5">
            {templates.map((t) => (
              <li key={t.name} className="group rounded-xl border border-slate-800 bg-slate-950/80 p-2 transition hover:border-violet-400/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-slate-100">{t.name}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span className="rounded bg-violet-500/15 px-1 font-mono text-[8px] uppercase tracking-wide text-violet-300">
                        {t.category.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono text-[8px] text-slate-500">{t.nodeCount} nœuds</span>
                      {t.nodeTypes.slice(0, 3).map((nt) => (
                        <span key={nt} className="rounded bg-slate-800/80 px-1 font-mono text-[8px] text-slate-400">
                          {nt}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    title={`Ajouter « ${t.name} » au canevas`}
                    onClick={() => onAddAgentNode(t)}
                    className="shrink-0 rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-400 transition hover:border-violet-400 hover:text-violet-200"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
            {templates.length === 0 && (
              <li className="rounded-lg border border-dashed border-slate-700 p-3 text-center font-mono text-[9.5px] text-slate-500">
                Aucun workflow ne correspond à « {query} ».
              </li>
            )}
          </ul>
        )}

        {/* ── APIs LLM gratuites (CC0) ── */}
        <button
          type="button"
          onClick={() => setOpenSection((s) => (s === 'apis' ? 'workflows' : 'apis'))}
          className="mb-1.5 mt-3 flex w-full items-center justify-between rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-2 text-left"
        >
          <span className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-emerald-200">
            <Sparkles className="h-3.5 w-3.5" /> API LLM gratuites · {data.freeLlmApis.length}
          </span>
          <span className="font-mono text-[9px] text-emerald-300/70">CC0 · awesome-free-llm-apis</span>
        </button>

        {openSection === 'apis' && (
          <ul className="space-y-1.5">
            {apis.map((a) => (
              <li key={a.name} className="rounded-xl border border-slate-800 bg-slate-950/80 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-semibold text-slate-100">{a.name}</span>
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    title="Page d’inscription du fournisseur"
                    className="shrink-0 rounded-md border border-slate-700 p-1 text-slate-500 transition hover:border-emerald-400 hover:text-emerald-300"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                {a.baseUrl && <div className="truncate font-mono text-[8.5px] text-emerald-400/80">{a.baseUrl}</div>}
                <p className="mt-1 line-clamp-2 text-[9.5px] leading-4 text-slate-500">{a.description}</p>
              </li>
            ))}
            {apis.length === 0 && (
              <li className="rounded-lg border border-dashed border-slate-700 p-3 text-center font-mono text-[9.5px] text-slate-500">
                Aucune API ne correspond à « {query} ».
              </li>
            )}
          </ul>
        )}

        <footer className="mt-3 border-t border-slate-800 pt-2 font-mono text-[8px] leading-4 text-slate-600">
          Sources : enescingoz/awesome-n8n-templates · mnfst/awesome-free-llm-apis (CC0-1.0) · TocharianOU/newflow (contexte).
          Métadonnées extraites le {data.generatedFrom.extractedAt} — aucun code copié.
        </footer>
      </div>
    </div>
  );
}

export default ModelingAgentsPanel;
