/**
 * SI-STUDIO // SysML `PAR` (Diagramme Paramétrique) — 8e diagramme SysML v1.6 / v2
 * Canevas interactif `@xyflow/react` v13 relié en temps réel au solveur `mathjs`,
 * aux valeurs BDD (`bddBlocks[].values`) et à l'analyse cinématique ISO 3952 (m, Ic, γ, h).
 */

import React, { useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type Node,
  type Edge,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Sigma,
  RotateCcw,
  SlidersHorizontal,
  Info,
} from 'lucide-react';
import type { MechanicalAnalysis, MechaProject } from '../../types/mecha';
import type { SysMLParametricConstraint } from '../../resources/sysml-templates';
import {
  evaluateParametricConstraints,
  type EvaluatedParametricResult,
} from './sysmlV2Engine';

interface ConstraintNodeData {
  [key: string]: unknown;
  constraint: SysMLParametricConstraint;
  evalRes: EvaluatedParametricResult;
  selected: boolean;
  lightMode: boolean;
}

interface ParamNodeData {
  [key: string]: unknown;
  symbol: string;
  label: string;
  value: number;
  unit: string;
  source: 'iso' | 'bdd' | 'default';
  lightMode: boolean;
}

const ConstraintBlockNode: React.FC<NodeProps> = ({ data }) => {
  const d = data as ConstraintNodeData;
  const { constraint, evalRes, selected, lightMode } = d;
  const statusBadge =
    evalRes.status === 'pass'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60'
      : evalRes.status === 'fail'
        ? 'bg-rose-500/20 text-rose-300 border-rose-400/60'
        : evalRes.status === 'error'
          ? 'bg-amber-500/20 text-amber-300 border-amber-400/60'
          : 'bg-sky-500/15 text-sky-300 border-sky-400/50';

  return (
    <div
      className={`min-w-[270px] max-w-[310px] rounded-xl border-2 px-3.5 py-2.5 shadow-xl transition ${
        lightMode
          ? selected
            ? 'border-indigo-500 bg-white text-slate-900'
            : 'border-slate-300 bg-white text-slate-900'
          : selected
            ? 'border-cyan-400 bg-[#071625]/96 text-slate-100 shadow-[0_0_24px_-6px_rgba(0,240,255,0.65)]'
            : 'border-violet-400/45 bg-[#091220]/94 text-slate-100'
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-violet-300 !bg-[#0a1322]"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-emerald-300 !bg-[#0a1322]"
      />

      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-violet-400">
          «constraint» {constraint.id}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold ${
            lightMode && evalRes.status === 'pass'
              ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
              : lightMode && evalRes.status === 'fail'
                ? 'border-rose-500 bg-rose-50 text-rose-700'
                : statusBadge
          }`}
        >
          {evalRes.status === 'pass' && <CheckCircle2 className="h-2.5 w-2.5" />}
          {evalRes.status === 'fail' && <AlertTriangle className="h-2.5 w-2.5" />}
          {evalRes.status === 'info' && <Info className="h-2.5 w-2.5" />}
          {evalRes.status === 'pass'
            ? 'CONFORME'
            : evalRes.status === 'fail'
              ? 'HORS CIBLE'
              : evalRes.status === 'error'
                ? 'ERREUR'
                : 'CALCULÉ'}
        </span>
      </div>

      <div className="mt-1 text-xs font-bold leading-snug">{constraint.name}</div>

      <div
        className={`mt-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${
          lightMode
            ? 'border-slate-200 bg-slate-50 text-indigo-700'
            : 'border-white/10 bg-black/45 text-cyan-200'
        }`}
      >
        {'{ '}
        {constraint.outputSymbol} = {constraint.expression}
        {' }'}
      </div>

      <div className="mt-2 flex items-baseline justify-between border-t border-white/10 pt-1.5 font-mono tabular-nums">
        <span className="text-[10px] opacity-70">Résultat mathjs :</span>
        <span
          className={`text-sm font-black ${
            evalRes.status === 'fail' || evalRes.status === 'error'
              ? 'text-rose-400'
              : 'text-emerald-400'
          }`}
        >
          {evalRes.formattedValue} <span className="text-[10px] font-medium">{constraint.unit}</span>
        </span>
      </div>
      {constraint.targetValue !== undefined && (
        <div className="mt-0.5 text-right font-mono text-[9.5px] opacity-65 tabular-nums">
          Cible : {constraint.comparator ?? '='} {constraint.targetValue} {constraint.unit}
        </div>
      )}
    </div>
  );
};

const ParamValueNode: React.FC<NodeProps> = ({ data }) => {
  const d = data as ParamNodeData;
  const srcColor =
    d.source === 'iso'
      ? 'border-cyan-400/60 text-cyan-300'
      : d.source === 'bdd'
        ? 'border-emerald-400/60 text-emerald-300'
        : 'border-amber-400/50 text-amber-300';
  return (
    <div
      className={`min-w-[155px] rounded-lg border px-2.5 py-1.5 font-mono text-[10px] shadow ${
        d.lightMode
          ? 'border-slate-300 bg-amber-50/90 text-slate-800'
          : `bg-[#060d18]/92 text-slate-200 ${srcColor}`
      }`}
    >
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border !border-cyan-300 !bg-slate-900"
      />
      <div className="flex items-center justify-between gap-2 text-[8.5px] uppercase opacity-75">
        <span>{d.source === 'iso' ? 'ISO 3952' : d.source === 'bdd' ? 'BDD VALUE' : 'PARAM'}</span>
        <span>{d.unit}</span>
      </div>
      <div className="mt-0.5 flex items-baseline justify-between gap-2 tabular-nums">
        <strong className="text-[11px]">{d.symbol}</strong>
        <span className="font-bold">{Number(d.value.toFixed(4))}</span>
      </div>
    </div>
  );
};

const NODE_TYPES = {
  constraintBlock: ConstraintBlockNode,
  paramValue: ParamValueNode,
};

interface SysMLParametricCanvasProps {
  project: MechaProject;
  analysis?: MechanicalAnalysis;
  constraints: SysMLParametricConstraint[];
  onChangeConstraints: (next: SysMLParametricConstraint[]) => void;
  lightMode?: boolean;
}

export const SysMLParametricCanvas: React.FC<SysMLParametricCanvasProps> = ({
  project,
  analysis,
  constraints,
  onChangeConstraints,
  lightMode = false,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(constraints[0]?.id ?? null);
  const [overrides, setOverrides] = useState<Record<string, number>>({});

  const evaluated = useMemo(
    () => evaluateParametricConstraints(constraints, project, analysis, overrides),
    [constraints, project, analysis, overrides]
  );

  const selected = constraints.find((c) => c.id === selectedId) ?? null;
  const selectedEval = evaluated.find((e) => e.id === selectedId) ?? null;

  const { nodes, edges } = useMemo(() => {
    const ns: Node[] = [];
    const es: Edge[] = [];

    constraints.forEach((c, cIdx) => {
      const ev = evaluated[cIdx];
      const baseY = 48 + cIdx * 235;
      const cNodeId = `par-c-${c.id}`;
      ns.push({
        id: cNodeId,
        type: 'constraintBlock',
        position: { x: 350, y: baseY + Math.max(0, (c.parameters.length - 1) * 20) },
        data: { constraint: c, evalRes: ev, selected: selectedId === c.id, lightMode },
      });

      c.parameters.forEach((p, pIdx) => {
        const pNodeId = `par-p-${c.id}-${p.symbol}`;
        const resolved = ev.resolvedScope[p.symbol];
        ns.push({
          id: pNodeId,
          type: 'paramValue',
          position: { x: 60, y: baseY + pIdx * 64 },
          data: {
            symbol: p.symbol,
            label: p.label,
            value: resolved?.value ?? p.defaultValue,
            unit: resolved?.unit ?? p.unit,
            source: resolved?.source ?? 'default',
            lightMode,
          },
        });
        es.push({
          id: `par-e-${pNodeId}-${cNodeId}`,
          source: pNodeId,
          target: cNodeId,
          type: 'smoothstep',
          animated: resolved?.source === 'iso',
          label: `«bind» ${p.symbol}`,
          style: {
            stroke:
              resolved?.source === 'iso'
                ? '#00f0ff'
                : resolved?.source === 'bdd'
                  ? '#10b981'
                  : '#f59e0b',
            strokeWidth: 1.8,
          },
          labelStyle: {
            fontSize: 9,
            fontFamily: 'ui-monospace, monospace',
            fill: lightMode ? '#334155' : '#cbd5e1',
          },
          labelBgStyle: {
            fill: lightMode ? '#ffffff' : '#050b14',
            fillOpacity: 0.9,
          },
          markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: '#38bdf8' },
        });
      });
    });

    return { nodes: ns, edges: es };
  }, [constraints, evaluated, selectedId, lightMode]);

  const handleAddConstraint = () => {
    const id = `PAR-${String(constraints.length + 1).padStart(2, '0')}`;
    const next: SysMLParametricConstraint = {
      id,
      name: 'Nouvelle équation paramétrique',
      outputSymbol: 'v_out',
      expression: 'r * omega',
      unit: 'm/s',
      comparator: '<=',
      targetValue: 12,
      parameters: [
        { symbol: 'r', label: 'Rayon', defaultValue: 0.05, unit: 'm' },
        { symbol: 'omega', label: 'Vitesse angulaire', defaultValue: 120, unit: 'rad/s' },
      ],
    };
    onChangeConstraints([...constraints, next]);
    setSelectedId(id);
  };

  const passCount = evaluated.filter((e) => e.status === 'pass').length;
  const failCount = evaluated.filter((e) => e.status === 'fail' || e.status === 'error').length;

  return (
    <div className="relative flex h-full min-h-[540px] w-full overflow-hidden">
      {/* Main React Flow Parametric Canvas */}
      <div className={`relative flex-1 ${lightMode ? 'sysml-lucid-canvas' : 'bg-[#040913]'}`}>
        {/* Top compact floating status & add bar */}
        <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-white/12 bg-[#060e1c]/90 px-3 py-1.5 font-mono text-[10.5px] text-slate-200 shadow-lg backdrop-blur-xl">
          <Sigma className="h-3.5 w-3.5 text-violet-300" />
          <span className="font-bold text-white">PAR · Solveur mathjs</span>
          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[9.5px] text-emerald-300 tabular-nums">
            {passCount} OK
          </span>
          {failCount > 0 && (
            <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[9.5px] text-rose-300 tabular-nums">
              {failCount} alerte{failCount > 1 ? 's' : ''}
            </span>
          )}
          <button
            type="button"
            onClick={handleAddConstraint}
            className="ml-1 inline-flex items-center gap-1 rounded-lg bg-violet-500/25 px-2.5 py-1 text-[10px] font-bold text-violet-100 ring-1 ring-violet-400/50 transition hover:bg-violet-500/35 cursor-pointer"
          >
            <Plus className="h-3 w-3" />
            Contrainte
          </button>
          {Object.keys(overrides).length > 0 && (
            <button
              type="button"
              onClick={() => setOverrides({})}
              title="Réinitialiser les surcharges locales"
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[10px] text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>

        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          snapToGrid
          snapGrid={[16, 16]}
          onNodeClick={(_, node) => {
            if (node.id.startsWith('par-c-')) {
              setSelectedId(node.id.replace('par-c-', ''));
            }
          }}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={16} size={1} color={lightMode ? '#cbd5e1' : '#1e293b'} />
          <Controls className="!rounded-xl !border !border-white/15 !bg-[#060f1d]/90" />
          <MiniMap
            pannable
            zoomable
            className="!rounded-xl !border !border-white/15 !bg-[#060f1d]/85"
            nodeColor={(n) => (n.type === 'constraintBlock' ? '#8b5cf6' : '#00f0ff')}
          />
        </ReactFlow>
      </div>

      {/* Contextual Inspector (right 300px when a constraint is selected) */}
      {selected && selectedEval && (
        <aside className="flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-white/10 bg-[#060d19]/96 p-3.5 text-xs text-slate-200">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-violet-300">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {selected.id}
            </div>
            <button
              type="button"
              onClick={() => {
                const rest = constraints.filter((c) => c.id !== selected.id);
                onChangeConstraints(rest);
                setSelectedId(rest[0]?.id ?? null);
              }}
              className="rounded p-1 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              title="Supprimer la contrainte"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <label className="space-y-1">
            <span className="font-mono text-[9.5px] uppercase text-slate-400">Nom</span>
            <input
              value={selected.name}
              onChange={(e) =>
                onChangeConstraints(
                  constraints.map((c) => (c.id === selected.id ? { ...c, name: e.target.value } : c))
                )
              }
              className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white outline-none focus:border-violet-400"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Symbole sortie</span>
              <input
                value={selected.outputSymbol}
                onChange={(e) =>
                  onChangeConstraints(
                    constraints.map((c) =>
                      c.id === selected.id ? { ...c, outputSymbol: e.target.value } : c
                    )
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1 font-mono text-xs text-cyan-200 outline-none focus:border-violet-400"
              />
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Unité</span>
              <input
                value={selected.unit}
                onChange={(e) =>
                  onChangeConstraints(
                    constraints.map((c) =>
                      c.id === selected.id ? { ...c, unit: e.target.value } : c
                    )
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1 font-mono text-xs text-white outline-none focus:border-violet-400"
              />
            </label>
          </div>

          <label className="space-y-1">
            <span className="font-mono text-[9.5px] uppercase text-slate-400">
              Équation (syntaxe mathjs)
            </span>
            <input
              value={selected.expression}
              onChange={(e) =>
                onChangeConstraints(
                  constraints.map((c) =>
                    c.id === selected.id ? { ...c, expression: e.target.value } : c
                  )
                )
              }
              className="w-full rounded-lg border border-violet-400/40 bg-black/55 px-2.5 py-1.5 font-mono text-xs text-emerald-200 outline-none focus:border-cyan-400"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Comparateur</span>
              <select
                value={selected.comparator ?? '>='}
                onChange={(e) =>
                  onChangeConstraints(
                    constraints.map((c) =>
                      c.id === selected.id
                        ? { ...c, comparator: e.target.value as SysMLParametricConstraint['comparator'] }
                        : c
                    )
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-black/45 px-2 py-1 font-mono text-xs text-white"
              >
                <option value=">=">≥</option>
                <option value="<=">≤</option>
                <option value="=">=</option>
                <option value=">">&gt;</option>
                <option value="<">&lt;</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Cible</span>
              <input
                type="number"
                step="any"
                value={selected.targetValue ?? ''}
                onChange={(e) =>
                  onChangeConstraints(
                    constraints.map((c) =>
                      c.id === selected.id
                        ? { ...c, targetValue: e.target.value === '' ? undefined : Number(e.target.value) }
                        : c
                    )
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-black/45 px-2 py-1 font-mono text-xs text-white tabular-nums"
              />
            </label>
          </div>

          {/* Live parameter tweaking */}
          <div className="space-y-2 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9.5px] font-bold uppercase text-cyan-300">
                Paramètres liés (live)
              </span>
              <button
                type="button"
                onClick={() => {
                  const sym = `p${selected.parameters.length + 1}`;
                  onChangeConstraints(
                    constraints.map((c) =>
                      c.id === selected.id
                        ? {
                            ...c,
                            parameters: [
                              ...c.parameters,
                              { symbol: sym, label: sym, defaultValue: 1, unit: '-' },
                            ],
                          }
                        : c
                    )
                  );
                }}
                className="font-mono text-[9.5px] text-violet-300 hover:text-white cursor-pointer"
              >
                + Param
              </button>
            </div>
            {selected.parameters.map((p, idx) => {
              const res = selectedEval.resolvedScope[p.symbol];
              const ovKey = `${selected.id}.${p.symbol}`;
              const current = overrides[ovKey] ?? res?.value ?? p.defaultValue;
              return (
                <div
                  key={`${p.symbol}-${idx}`}
                  className="rounded-lg border border-white/10 bg-black/35 p-2 space-y-1"
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="font-bold text-white">{p.symbol}</span>
                    <span className="text-[9px] text-slate-400">
                      {res?.source === 'iso' ? 'AUTO ISO' : res?.source === 'bdd' ? 'AUTO BDD' : 'MANUEL'} · {p.unit}
                    </span>
                  </div>
                  <input
                    type="number"
                    step="any"
                    value={current}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setOverrides((prev) => ({ ...prev, [ovKey]: val }));
                      }
                    }}
                    className="w-full rounded border border-white/15 bg-[#040914] px-2 py-1 font-mono text-xs text-cyan-200 tabular-nums"
                  />
                </div>
              );
            })}
          </div>

          {selectedEval.errorMessage && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-2 font-mono text-[10px] text-rose-200">
              {selectedEval.errorMessage}
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
