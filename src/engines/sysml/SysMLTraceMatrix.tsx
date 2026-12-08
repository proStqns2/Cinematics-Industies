/**
 * ============================================================================
 * SI-STUDIO — INTERACTIVE SYSML TRACEABILITY MATRIX (REQ × BDD)
 * Développement de RYAD YAZIDI
 *
 * Click any cell to toggle <<satisfy>> immediately. Zero walls of text.
 * ========================================================================== */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Search,
  Wand2,
  Zap,
  Droplets,
  Radio,
} from 'lucide-react';
import type { MechaProject } from '../../types/mecha';

interface SysMLTraceMatrixProps {
  project: MechaProject;
  onUpdateProject: (updater: (prev: MechaProject) => MechaProject) => void;
  onAutoRepair: () => void;
  onNotify: (msg: string) => void;
}

export const SysMLTraceMatrix: React.FC<SysMLTraceMatrixProps> = ({
  project,
  onUpdateProject,
  onAutoRepair,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [onlyUncovered, setOnlyUncovered] = useState(false);

  const filteredReqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return project.requirements.filter((r) => {
      if (onlyUncovered && r.satisfiedBy.length > 0) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q)
      );
    });
  }, [project.requirements, query, onlyUncovered]);

  const orphanBlockIds = useMemo(() => {
    const linked = new Set<string>();
    for (const r of project.requirements) {
      for (const id of r.satisfiedBy) linked.add(id);
    }
    return new Set(
      project.bddBlocks
        .filter((b) => b.stereotype !== 'system' && !linked.has(b.id))
        .map((b) => b.id)
    );
  }, [project.requirements, project.bddBlocks]);

  const stats = useMemo(() => {
    const total = project.requirements.length;
    const covered = project.requirements.filter((r) => r.satisfiedBy.length > 0).length;
    const pct = total === 0 ? 100 : Math.round((covered / total) * 100);
    const energy = project.ibd.connectors.filter((c) => c.nature === 'energy').length;
    const matter = project.ibd.connectors.filter((c) => c.nature === 'matter').length;
    const info = project.ibd.connectors.filter((c) => c.nature === 'information').length;
    return { total, covered, uncovered: total - covered, pct, energy, matter, info };
  }, [project.requirements, project.ibd.connectors]);

  const toggleSatisfy = (reqId: string, blockId: string) => {
    let added = false;
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: p.requirements.map((r) => {
        if (r.id !== reqId) return r;
        const exists = r.satisfiedBy.includes(blockId);
        added = !exists;
        return {
          ...r,
          satisfiedBy: exists
            ? r.satisfiedBy.filter((id) => id !== blockId)
            : [...r.satisfiedBy, blockId],
        };
      }),
    }));
    onNotify(added ? `«satisfy» lié : ${blockId} → ${reqId}` : `«satisfy» retiré : ${blockId} × ${reqId}`);
  };

  return (
    <div className="flex h-full flex-col bg-[#030508]">
      {/* Slim control strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#070a10] px-4 py-2">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer REQ…"
              className="h-7 w-48 rounded-md border border-white/10 bg-[#0c111b] pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00F5D4]/60 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyUncovered((v) => !v)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[11px] transition cursor-pointer ${
              onlyUncovered
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                : 'border-white/10 bg-[#0c111b] text-slate-400 hover:text-slate-200'
            }`}
          >
            <AlertTriangle className="h-3 w-3" />
            Non couvertes ({stats.uncovered})
          </button>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className="text-slate-400">
            Couverture{' '}
            <strong className={stats.pct === 100 ? 'text-emerald-400' : 'text-amber-300'}>
              {stats.pct}%
            </strong>
            <span className="text-slate-600"> ({stats.covered}/{stats.total})</span>
          </span>

          <span className="hidden items-center gap-2 border-l border-white/10 pl-3 text-[10.5px] sm:inline-flex">
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Zap className="h-3 w-3" /> {stats.energy}
            </span>
            <span className="inline-flex items-center gap-1 text-sky-300">
              <Droplets className="h-3 w-3" /> {stats.matter}
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <Radio className="h-3 w-3" /> {stats.info}
            </span>
          </span>

          {(stats.uncovered > 0 || orphanBlockIds.size > 0) && (
            <button
              type="button"
              onClick={onAutoRepair}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#10b981]/50 bg-[#10b981]/15 px-2.5 text-[11px] font-semibold text-emerald-200 hover:bg-[#10b981]/25 cursor-pointer"
            >
              <Wand2 className="h-3 w-3" />
              Auto-lier
            </button>
          )}
        </div>
      </div>

      {/* Interactive Matrix Table */}
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {project.requirements.length === 0 || project.bddBlocks.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <div className="rounded-xl border border-white/10 bg-[#090d16] px-6 py-5 text-center">
              <p className="text-sm font-medium text-slate-200">
                Ajoutez au moins une exigence (REQ) et un bloc (BDD) pour activer la matrice.
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Cliquez sur n’importe quelle cellule pour lier «satisfy» instantanément.
              </p>
            </div>
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-20 min-w-[260px] border-b border-r border-white/10 bg-[#080c14] px-3 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Exigence (REQ) \ Bloc (BDD)
                </th>
                {project.bddBlocks.map((b) => {
                  const isOrphan = orphanBlockIds.has(b.id);
                  return (
                    <th
                      key={b.id}
                      title={`${b.id} · «${b.stereotype}»${isOrphan ? ' (non lié à une REQ)' : ''}`}
                      className="sticky top-0 z-10 min-w-[110px] border-b border-white/10 bg-[#080c14] px-2.5 py-2 text-center"
                    >
                      <div className="font-mono text-[9px] text-slate-500">«{b.stereotype}»</div>
                      <div className="truncate max-w-[120px] mx-auto text-[11px] font-semibold text-slate-100">
                        {b.name}
                      </div>
                      {isOrphan && (
                        <span className="mt-0.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
                      )}
                    </th>
                  );
                })}
                <th className="sticky top-0 z-10 w-16 border-b border-l border-white/10 bg-[#080c14] px-2 py-2 text-center font-mono text-[10px] text-slate-500">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredReqs.map((r) => {
                const count = r.satisfiedBy.length;
                return (
                  <tr
                    key={r.id}
                    className="group border-b border-white/[0.05] hover:bg-white/[0.02]"
                  >
                    <td className="sticky left-0 z-10 border-r border-white/10 bg-[#05080f] px-3 py-2 group-hover:bg-[#090e18]">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            count === 0
                              ? 'bg-rose-400'
                              : r.status === 'Vérifié'
                                ? 'bg-emerald-400'
                                : 'bg-sky-400'
                          }`}
                        />
                        <span className="font-mono text-[10px] font-semibold text-[#00F5D4]">
                          {r.id}
                        </span>
                        <span className="truncate max-w-[200px] text-xs text-slate-100">
                          {r.title}
                        </span>
                      </div>
                    </td>
                    {project.bddBlocks.map((b) => {
                      const active = r.satisfiedBy.includes(b.id);
                      return (
                        <td key={b.id} className="px-1.5 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => toggleSatisfy(r.id, b.id)}
                            title={`${b.name} «satisfy» ${r.id}`}
                            className={`mx-auto flex h-7 w-7 items-center justify-center rounded-md border transition cursor-pointer ${
                              active
                                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300 shadow-[0_0_12px_-4px_rgba(16,185,129,0.7)]'
                                : 'border-white/[0.07] bg-white/[0.015] text-transparent hover:border-[#00F5D4]/40 hover:bg-[#00F5D4]/10 hover:text-[#00F5D4]/50'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      );
                    })}
                    <td className="border-l border-white/10 px-2 py-2 text-center font-mono text-[11px]">
                      <span className={count === 0 ? 'font-bold text-rose-400' : 'text-emerald-300'}>
                        {count}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
