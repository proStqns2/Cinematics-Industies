import React, { useMemo, useState } from 'react';
import { Copy, ExternalLink, Network } from 'lucide-react';
import { analyzeGraphPFN, type GraphPFNGraph } from '../../core/graph/GraphPFNEngine';

interface GraphPFNPanelProps {
  graph: GraphPFNGraph;
  onNotify: (message: string) => void;
}

export const GraphPFNPanel: React.FC<GraphPFNPanelProps> = ({ graph, onNotify }) => {
  const [activeFilter, setActiveFilter] = useState<'all' | 'critical'>('all');
  const scores = useMemo(() => analyzeGraphPFN(graph), [graph]);
  const copyClone = async () => {
    await navigator.clipboard?.writeText('git@github.com:yandex-research/graphpfn.git');
    onNotify('Commande clone GraphPFN copiée.');
  };
  return (
    <div className="rounded-2xl border border-violet-400/20 bg-[#090b14]/95 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-violet-100"><Network className="h-4 w-4" />Aperçu structurel local · heuristique</div>
        <div className="flex items-center gap-1.5">
          <a href="https://github.com/yandex-research/graphpfn" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-violet-400/25 px-2 py-1.5 text-[9px] text-violet-200"><ExternalLink className="h-3 w-3" />GitHub</a>
          <button type="button" onClick={() => void copyClone()} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1.5 font-mono text-[9px] text-slate-300"><Copy className="h-3 w-3" />git clone</button>
        </div>
      </div>
      <p className="mb-3 text-[10px] leading-relaxed text-slate-400">Score fondé uniquement sur le degré du graphe, sans modèle IA ni inférence GraphPFN. Il ne représente pas une probabilité de panne. L’inférence GraphPFN supervisée est disponible uniquement si le worker GPU est configuré et alimenté avec des exemples étiquetés.</p>
      <div className="mb-2 flex gap-2">
        {(['all', 'critical'] as const).map((filter) => <button key={filter} type="button" onClick={() => setActiveFilter(filter)} className={`rounded-md px-2 py-1 text-[9px] ${activeFilter === filter ? 'bg-violet-500/25 text-violet-100' : 'text-slate-400'}`}>{filter === 'all' ? 'Tous' : 'Critiques'}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {scores.filter((node) => activeFilter === 'all' || node.criticality >= 0.6).map((node) => (
          <div key={node.id} className="rounded-xl border border-white/[0.08] p-2" style={{ background: `rgba(244,63,94,${Math.max(.04, node.criticality * .18)})` }}>
            <div className="text-[10px] font-bold text-white">{node.label}</div>
            <div className="mt-1 font-mono text-[9px] text-slate-300">Degré relatif {(node.criticality * 100).toFixed(0)}%</div>
          </div>
        ))}
      </div>
    </div>
  );
};
