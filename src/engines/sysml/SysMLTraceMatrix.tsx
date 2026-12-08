/**
 * ============================================================================
 * SI-STUDIO V14 — INTERACTIVE SYSML TRACEABILITY MATRIX
 * Rows: All Requirements (`REQ-1.0`, `REQ-2.0`…)
 * Columns: All BDD Blocks **AND** All ISO 3952 Solids & Joints (`S0, S1, L01…`)
 * Click any cell to cycle: `—` → `«satisfy»` → `«verify»` → `«allocate»` → `—`
 * Live updates `COHÉRENCE SYSML (XX/100)` & Agent 4 `TRAÇABILITÉ SYSML`.
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  Search,
  Wand2,
  Zap,
  Droplets,
  Radio,
} from 'lucide-react';
import type { MechaProject } from '../../types/mecha';
import { runSysMLQualityAudit } from '../../engine/sysmlAuditor';
import type { MatrixRelationKind } from './useSysMLStore';

interface SysMLTraceMatrixProps {
  project: MechaProject;
  matrixLinks?: Record<string, MatrixRelationKind>;
  onToggleMatrixCell?: (reqId: string, colId: string, explicit?: MatrixRelationKind | null) => MatrixRelationKind | null;
  onUpdateProject: (updater: (prev: MechaProject) => MechaProject) => void;
  onAutoRepair: () => void;
  onAddRequirement?: () => void;
  onNotify: (msg: string) => void;
}

type ColumnGroupFilter = 'all' | 'bdd' | 'iso';

interface MatrixColumn {
  id: string;
  group: 'bdd' | 'solid' | 'joint';
  title: string;
  subtitle: string;
  isOrphan?: boolean;
}

const REL_BADGE: Record<
  MatrixRelationKind,
  { short: string; label: string; cls: string }
> = {
  satisfy: {
    short: '«sat»',
    label: '«satisfy»',
    cls: 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200',
  },
  verify: {
    short: '«ver»',
    label: '«verify»',
    cls: 'border-cyan-400/55 bg-cyan-500/20 text-cyan-200',
  },
  allocate: {
    short: '«alloc»',
    label: '«allocate»',
    cls: 'border-amber-400/55 bg-amber-500/20 text-amber-200',
  },
};

export const SysMLTraceMatrix: React.FC<SysMLTraceMatrixProps> = ({
  project,
  matrixLinks = {},
  onToggleMatrixCell,
  onUpdateProject,
  onAutoRepair,
  onAddRequirement,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [onlyUncovered, setOnlyUncovered] = useState(false);
  const [colFilter, setColFilter] = useState<ColumnGroupFilter>('all');

  const audit = useMemo(() => runSysMLQualityAudit(project, false), [project]);

  const getCellRel = (reqId: string, col: MatrixColumn): MatrixRelationKind | null => {
    const key = `${reqId}::${col.id}`;
    const explicit = matrixLinks[key];
    if (explicit) return explicit;
    if (col.group === 'bdd') {
      const req = project.requirements.find((r) => r.id === reqId);
      if (req?.satisfiedBy.includes(col.id)) return 'satisfy';
    }
    return null;
  };

  const orphanBlockIds = useMemo(() => {
    const linked = new Set<string>();
    for (const r of project.requirements) {
      for (const id of r.satisfiedBy) linked.add(id);
    }
    for (const key of Object.keys(matrixLinks)) {
      const [, colId] = key.split('::');
      if (colId) linked.add(colId);
    }
    return new Set(
      project.bddBlocks
        .filter((b) => b.stereotype !== 'system' && !linked.has(b.id))
        .map((b) => b.id)
    );
  }, [project.requirements, project.bddBlocks, matrixLinks]);

  const columns = useMemo<MatrixColumn[]>(() => {
    const out: MatrixColumn[] = [];
    if (colFilter === 'all' || colFilter === 'bdd') {
      for (const b of project.bddBlocks) {
        out.push({
          id: b.id,
          group: 'bdd',
          title: b.name,
          subtitle: `«${b.stereotype}»`,
          isOrphan: orphanBlockIds.has(b.id),
        });
      }
    }
    if (colFilter === 'all' || colFilter === 'iso') {
      for (const s of project.solids) {
        out.push({
          id: `ISO:${s.id}`,
          group: 'solid',
          title: `${s.id} · ${s.shortName}`,
          subtitle: s.isGround ? 'Bâti ISO' : 'Solide ISO',
        });
      }
      for (const j of project.joints) {
        out.push({
          id: `ISO:${j.id}`,
          group: 'joint',
          title: `${j.id} · ${j.centerLabel || j.name}`,
          subtitle: `Liaison ${j.type}`,
        });
      }
    }
    return out;
  }, [colFilter, project.bddBlocks, project.solids, project.joints, orphanBlockIds]);

  const filteredReqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return project.requirements.filter((r) => {
      const hasAny =
        r.satisfiedBy.length > 0 ||
        Object.keys(matrixLinks).some((k) => k.startsWith(`${r.id}::`));
      if (onlyUncovered && hasAny) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q)
      );
    });
  }, [project.requirements, matrixLinks, query, onlyUncovered]);

  const stats = useMemo(() => {
    const total = project.requirements.length;
    const covered = project.requirements.filter(
      (r) =>
        r.satisfiedBy.length > 0 ||
        Object.keys(matrixLinks).some((k) => k.startsWith(`${r.id}::`))
    ).length;
    const pct = total === 0 ? 100 : Math.round((covered / total) * 100);
    const energy = project.ibd.connectors.filter((c) => c.nature === 'energy').length;
    const matter = project.ibd.connectors.filter((c) => c.nature === 'matter').length;
    const info = project.ibd.connectors.filter((c) => c.nature === 'information').length;
    return { total, covered, uncovered: total - covered, pct, energy, matter, info };
  }, [project.requirements, project.ibd.connectors, matrixLinks]);

  const handleCycleCell = (reqId: string, col: MatrixColumn) => {
    const cur = getCellRel(reqId, col);
    const next: MatrixRelationKind | null =
      cur === null
        ? 'satisfy'
        : cur === 'satisfy'
          ? 'verify'
          : cur === 'verify'
            ? 'allocate'
            : null;

    if (onToggleMatrixCell) {
      onToggleMatrixCell(reqId, col.id, next);
    }

    // Keep MechaProject `requirements.satisfiedBy` seamlessly in sync for Agent 4 & audit score!
    if (col.group === 'bdd') {
      const shouldBeSatisfied = next === 'satisfy' || next === 'verify';
      onUpdateProject((p) => ({
        ...p,
        updatedAt: new Date().toISOString(),
        requirements: p.requirements.map((r) => {
          if (r.id !== reqId) return r;
          const exists = r.satisfiedBy.includes(col.id);
          if (shouldBeSatisfied && !exists) {
            return { ...r, satisfiedBy: [...r.satisfiedBy, col.id] };
          }
          if (!shouldBeSatisfied && exists) {
            return { ...r, satisfiedBy: r.satisfiedBy.filter((x) => x !== col.id) };
          }
          return r;
        }),
      }));
    }

    onNotify(
      next
        ? `${REL_BADGE[next].label} : ${col.title} → ${reqId}`
        : `Lien retiré : ${col.title} × ${reqId}`
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#040812] text-slate-100">
      {/* Live Coherence & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#070e1c] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px]">
            <span className="text-slate-300">COHÉRENCE SYSML</span>
            <strong className="text-emerald-300 tabular-nums">{audit.score}/100</strong>
          </div>

          <div className="flex items-center gap-2">
            <div className="h-2 w-28 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#00F5D4] to-emerald-400 transition-all"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
            <span className="font-mono text-[11px] font-bold text-[#00F5D4] tabular-nums">
              {stats.pct}% ({stats.covered}/{stats.total})
            </span>
          </div>

          <div className="hidden items-center gap-2 font-mono text-[10px] text-slate-400 xl:flex">
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Zap className="h-3 w-3" /> E:{stats.energy}
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <Droplets className="h-3 w-3" /> M:{stats.matter}
            </span>
            <span className="inline-flex items-center gap-1 text-cyan-300">
              <Radio className="h-3 w-3" /> I:{stats.info}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/10 bg-black/40 p-0.5 font-mono text-[10px]">
            {(
              [
                ['all', 'Tous'],
                ['bdd', `BDD (${project.bddBlocks.length})`],
                ['iso', `ISO (${project.solids.length + project.joints.length})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setColFilter(k)}
                className={`rounded-md px-2 py-1 transition cursor-pointer ${
                  colFilter === k ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-xs">
            <Search className="h-3.5 w-3.5 text-slate-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer REQ…"
              className="w-32 bg-transparent text-[11px] text-white outline-none placeholder:text-slate-500"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyUncovered}
              onChange={(e) => setOnlyUncovered(e.target.checked)}
              className="accent-amber-400"
            />
            Non couvertes ({stats.uncovered})
          </label>

          {onAddRequirement && (
            <button
              type="button"
              onClick={onAddRequirement}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
            >
              <Plus className="h-3 w-3" /> REQ
            </button>
          )}

          <button
            type="button"
            onClick={onAutoRepair}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-200 ring-1 ring-inset ring-emerald-400/40 hover:bg-emerald-500/30 cursor-pointer"
          >
            <Wand2 className="h-3 w-3" />
            Auto-lier
          </button>
        </div>
      </div>

      {/* Legend strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] bg-[#050a14] px-4 py-1.5 font-mono text-[9.5px] text-slate-400">
        <span>Clic cellule = basculer le cycle : vide → «satisfy» → «verify» → «allocate» → vide</span>
        <div className="flex items-center gap-2">
          <span className="rounded border border-emerald-400/45 bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200">«sat» satisfy</span>
          <span className="rounded border border-cyan-400/45 bg-cyan-500/15 px-1.5 py-0.5 text-cyan-200">«ver» verify</span>
          <span className="rounded border border-amber-400/45 bg-amber-500/15 px-1.5 py-0.5 text-amber-200">«alloc» allocate</span>
        </div>
      </div>

      {/* Matrix Grid */}
      {project.requirements.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-xs text-slate-400">
          <p>Aucune exigence définie dans ce modèle vierge. Ajoutez des exigences dans l’onglet REQ ou cliquez ci-dessous.</p>
          {onAddRequirement && (
            <button
              type="button"
              onClick={onAddRequirement}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00F5D4] px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Créer REQ-1.0
            </button>
          )}
        </div>
      ) : columns.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-8 text-xs text-slate-400">
          Aucune colonne BDD/ISO disponible pour ce filtre. Créez des blocs dans BDD ou cliquez sur Auto-lier.
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-20 bg-[#081020]">
              <tr>
                <th className="sticky left-0 z-30 min-w-[270px] border-b border-r border-white/10 bg-[#081020] px-3.5 py-2.5 text-left font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Exigence (Lignes) × Blocs &amp; ISO (Col.)
                </th>
                {columns.map((col) => (
                  <th
                    key={col.id}
                    className="min-w-[118px] max-w-[152px] border-b border-r border-white/[0.07] px-2 py-2 text-center align-bottom"
                  >
                    <div
                      className={`font-mono text-[8.5px] uppercase ${
                        col.group === 'bdd'
                          ? 'text-[#00F5D4]'
                          : col.group === 'solid'
                            ? 'text-sky-300'
                            : 'text-amber-300'
                      }`}
                    >
                      {col.subtitle}
                    </div>
                    <div className="mt-0.5 truncate text-[10.5px] font-semibold text-white" title={col.title}>
                      {col.title}
                    </div>
                    {col.isOrphan && (
                      <span className="mt-0.5 inline-block rounded bg-amber-500/20 px-1 font-mono text-[8px] text-amber-300">
                        orphelin
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredReqs.map((req) => {
                const isCovered =
                  req.satisfiedBy.length > 0 ||
                  Object.keys(matrixLinks).some((k) => k.startsWith(`${req.id}::`));
                return (
                  <tr
                    key={req.id}
                    className="border-b border-white/[0.06] transition hover:bg-white/[0.02]"
                  >
                    <td className="sticky left-0 z-10 border-r border-white/10 bg-[#060c18] px-3.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] font-bold text-cyan-300">
                          {req.id}
                        </span>
                        {!isCovered && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[8.5px] text-rose-300">
                            <AlertTriangle className="h-2.5 w-2.5" /> Non couvert
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] font-medium text-slate-100" title={req.title}>
                        {req.title}
                      </div>
                      <div className="font-mono text-[9px] text-slate-500">
                        {req.type} {req.criterion ? `· ${req.criterion}` : ''}
                      </div>
                    </td>
                    {columns.map((col) => {
                      const rel = getCellRel(req.id, col);
                      const badge = rel ? REL_BADGE[rel] : null;
                      return (
                        <td
                          key={col.id}
                          className="border-r border-white/[0.05] p-1 text-center"
                        >
                          <button
                            type="button"
                            onClick={() => handleCycleCell(req.id, col)}
                            title={
                              badge
                                ? `${badge.label} — cliquer pour changer`
                                : `Lier ${col.title} → ${req.id}`
                            }
                            className={`flex h-9 w-full items-center justify-center rounded-md border font-mono text-[9.5px] font-bold transition cursor-pointer ${
                              badge
                                ? badge.cls
                                : 'border-transparent bg-transparent text-slate-700 hover:border-white/15 hover:bg-white/[0.04] hover:text-slate-400'
                            }`}
                          >
                            {badge ? badge.short : '·'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
