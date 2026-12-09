/**
 * ============================================================================
 * SI-CAD V15 — OUTLINER (left dock)
 * Feature tree · assembly mates · global parametric variables · honest runtime
 * telemetry · labelled feature history. Replaces four ad-hoc blocks.
 * ============================================================================
 */

import React from 'react';
import {
  AlertTriangle,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  History,
  Layers,
  Link2,
  Plus,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  CAD_MATERIALS,
  type CadFeaturePart,
  type CadParamVariable,
} from '../model/siCadSchema';
import type { SiCadStudioState } from '../state/siCadStore';
import { EmptyHint, PANEL_SOFT, Panel, SectionTitle, SliderRow } from './SiCadUi';

export interface SiCadOutlinerProps {
  state: SiCadStudioState;
  collidingPartIds: Set<string>;
  runtime: {
    workerNative: boolean;
    workerJobs: number;
    wasmMode: string;
    triangles: number;
    drawCalls: number;
    lastSavedAt: string | null;
  };
  onSelect: (id: string) => void;
  onAddMate: () => void;
  onLinkVariable: () => void;
  onRequestMateDeletion: (id: string) => void;
}

const FEATURE_TAG: Record<string, string> = {
  primitive: '■',
  sketch: '✎',
  revolve: '↻',
  csg_union: '∪',
  csg_cut: '−',
  csg_intersect: '∩',
  hole_iso: 'Ø',
  mirror: '⇄',
  shell: '◫',
  ide3d: 'C#',
};

export const SiCadOutliner: React.FC<SiCadOutlinerProps> = ({
  state,
  collidingPartIds,
  runtime,
  onSelect,
  onAddMate,
  onLinkVariable,
  onRequestMateDeletion,
}) => {
  const [filter, setFilter] = React.useState('');

  const filtered = state.parts.filter((p) =>
    filter.trim().length === 0 ? true : p.name.toLowerCase().includes(filter.trim().toLowerCase())
  );

  return (
    <Panel as="aside" className="flex flex-col gap-3 p-3">
      {/* Feature tree */}
      <div>
        <SectionTitle
          icon={<Layers className="h-3.5 w-3.5" />}
          right={
            <span className="font-mono text-[9px] text-slate-500">{state.parts.length}</span>
          }
        >
          Arbre de conception
        </SectionTitle>
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrer les pièces…"
          aria-label="Filtrer les pièces"
          className="mb-1.5 w-full rounded-lg border border-white/[0.07] bg-black/45 px-2 py-1 font-mono text-[10px] text-slate-200 outline-none transition placeholder:text-slate-600 focus:border-emerald-400/60"
        />
        <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
          {filtered.map((part) => (
            <FeatureRow
              key={part.id}
              part={part}
              active={part.id === state.selectedPartId}
              colliding={collidingPartIds.has(part.id)}
              onSelect={() => onSelect(part.id)}
              onToggleVisible={() =>
                state.updatePart(part.id, (p) => ({ ...p, visible: !p.visible }))
              }
              onDuplicate={() => state.duplicatePart(part)}
              onDelete={() => state.deletePart(part.id)}
            />
          ))}
          {filtered.length === 0 && <EmptyHint>Aucune pièce ne correspond au filtre.</EmptyHint>}

          {state.importedMeshes.map((mesh) => (
            <div
              key={mesh.id}
              className="flex items-center justify-between rounded-lg border border-sky-400/25 bg-sky-950/30 px-2 py-1.5 font-mono text-[10px] text-sky-200"
            >
              <span className="truncate">
                [{mesh.format.toUpperCase()}] {mesh.name} · {mesh.triangles.toLocaleString('fr-FR')} tris
              </span>
              <button
                type="button"
                onClick={() => state.removeImportedMesh(mesh.id)}
                aria-label={`Retirer ${mesh.name}`}
                className="text-slate-400 transition hover:text-rose-300 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Mates */}
      <div className="border-t border-white/[0.07] pt-2.5">
        <SectionTitle
          icon={<Link2 className="h-3.5 w-3.5 text-cyan-300" />}
          right={
            <button
              type="button"
              onClick={onAddMate}
              className="rounded border border-cyan-400/35 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200 transition hover:bg-cyan-500/20 cursor-pointer"
            >
              + Ajouter
            </button>
          }
        >
          Contraintes · {state.mates.length}
        </SectionTitle>
        {state.mates.length === 0 ? (
          <EmptyHint>
            Aucune contrainte. Reliez deux pièces (coaxialité, pivot ISO 3952, engrenage…).
          </EmptyHint>
        ) : (
          <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
            {state.mates.map((mate) => (
              <div
                key={mate.id}
                className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-black/40 px-2 py-1 font-mono text-[9.5px]"
              >
                <span className="truncate text-slate-200">
                  {mate.name} · <strong className="text-cyan-300">{mate.dof} DDL</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onRequestMateDeletion(mate.id)}
                  aria-label={`Supprimer ${mate.name}`}
                  className="text-slate-500 transition hover:text-rose-300 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Variables */}
      <div className="border-t border-white/[0.07] pt-2.5">
        <SectionTitle
          icon={<Sliders className="h-3.5 w-3.5 text-amber-300" />}
          right={
            <button
              type="button"
              onClick={onLinkVariable}
              disabled={!state.selectedPartId}
              className="rounded border border-amber-300/35 px-1.5 py-0.5 font-mono text-[9px] text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-30 cursor-pointer"
            >
              + Lier H
            </button>
          }
        >
          Variables · {state.variables.length}
        </SectionTitle>
        {state.variables.length === 0 ? (
          <EmptyHint>
            Liez une hauteur de pièce à une variable pour piloter l’assemblage au curseur.
          </EmptyHint>
        ) : (
          <div className="space-y-1.5">
            {state.variables.map((v) => (
              <VariableRow
                key={v.id}
                variable={v}
                onChange={(value) => state.updateVariable(v.id, value)}
                onRemove={() => state.deleteVariable(v.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Labelled history */}
      <div className="border-t border-white/[0.07] pt-2.5">
        <SectionTitle icon={<History className="h-3.5 w-3.5 text-slate-400" />}>
          Historique · {state.undoStack.length}
        </SectionTitle>
        {state.undoStack.length === 0 ? (
          <EmptyHint>Les opérations apparaîtront ici (Ctrl+Z pour annuler).</EmptyHint>
        ) : (
          <ol className="max-h-28 space-y-0.5 overflow-y-auto pr-1 font-mono text-[9px] text-slate-400">
            {[...state.undoStack]
              .slice(-8)
              .reverse()
              .map((entry, idx) => (
                <li key={`${entry.at}-${idx}`} className="flex justify-between gap-2 truncate">
                  <span className="truncate">{entry.label}</span>
                  <span className="shrink-0 text-slate-600">
                    {new Date(entry.at).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
          </ol>
        )}
      </div>

      {/* Honest runtime telemetry */}
      <div className="mt-auto space-y-1 border-t border-white/[0.07] pt-2.5 font-mono text-[8.5px] text-slate-500">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1">
            <Cpu className="h-3 w-3 text-emerald-400" /> Worker Comlink
          </span>
          <span className="text-emerald-400">
            {runtime.workerNative ? 'NATIF' : 'SYNC'} · {runtime.workerJobs} jobs
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Noyau Rust/Wasm</span>
          <span className="text-amber-300">{runtime.wasmMode}</span>
        </div>
        <div className="flex items-center justify-between">
          <span>GPU</span>
          <span className="text-slate-300">
            {runtime.triangles.toLocaleString('fr-FR')} tris · {runtime.drawCalls} DC
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Sauvegarde locale</span>
          <span className="text-slate-300">
            {runtime.lastSavedAt
              ? new Date(runtime.lastSavedAt).toLocaleTimeString('fr-FR')
              : 'en attente'}
          </span>
        </div>
      </div>
    </Panel>
  );
};

const FeatureRow: React.FC<{
  part: CadFeaturePart;
  active: boolean;
  colliding: boolean;
  onSelect: () => void;
  onToggleVisible: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}> = ({ part, active, colliding, onSelect, onToggleVisible, onDuplicate, onDelete }) => {
  const material = CAD_MATERIALS[part.materialId] ?? CAD_MATERIALS.alu_6061;
  return (
    <div
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 transition ${
        active
          ? 'border-[#00F0FF]/60 bg-[#00F0FF]/10 text-white'
          : 'border-white/[0.06] bg-black/35 text-slate-300 hover:border-emerald-400/35'
      } ${part.suppressed ? 'opacity-45' : ''}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25"
          style={{ backgroundColor: part.customColor || material.color }}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1 truncate text-[11.5px] font-semibold">
            <span className="font-mono text-[9px] text-[#00F0FF]">
              {FEATURE_TAG[part.featureOrigin ?? 'primitive'] ?? '■'}
            </span>
            <span className="truncate">{part.name}</span>
            {colliding && <AlertTriangle className="h-3 w-3 shrink-0 text-rose-400" />}
            {part.locked && <span className="shrink-0 text-[8px] text-amber-300">FIXE</span>}
          </div>
          <div className="truncate font-mono text-[8.5px] text-slate-500">
            {part.kind.replace(/_/g, ' ')}
            {part.patternMode !== 'none' ? ` ×${part.patternCount}` : ''} · {material.label}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <RowBtn label={part.visible ? 'Masquer' : 'Afficher'} onClick={onToggleVisible}>
          {part.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
        </RowBtn>
        <RowBtn label="Dupliquer" onClick={onDuplicate}>
          <Copy className="h-3 w-3" />
        </RowBtn>
        <RowBtn label="Supprimer" danger onClick={onDelete}>
          <Trash2 className="h-3 w-3" />
        </RowBtn>
      </div>
    </div>
  );
};

const RowBtn: React.FC<{
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}> = ({ label, onClick, danger, children }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    className={`rounded p-1 transition cursor-pointer ${
      danger ? 'text-slate-500 hover:text-rose-400' : 'text-slate-500 hover:text-white'
    }`}
  >
    {children}
  </button>
);

const VariableRow: React.FC<{
  variable: CadParamVariable;
  onChange: (v: number) => void;
  onRemove: () => void;
}> = ({ variable, onChange, onRemove }) => (
  <div className={`${PANEL_SOFT} p-2`}>
    <div className="mb-1 flex items-center justify-between">
      <span className="font-mono text-[9.5px] text-slate-300">{variable.name}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Supprimer ${variable.name}`}
        className="text-slate-600 transition hover:text-rose-300 cursor-pointer"
      >
        <X className="h-2.5 w-2.5" />
      </button>
    </div>
    <SliderRow
      label={variable.targetField ? `→ ${variable.targetField}` : 'libre'}
      value={variable.value}
      min={variable.min}
      max={variable.max}
      step={variable.step}
      unit={variable.unit}
      onChange={onChange}
    />
  </div>
);

export function makeLinkedVariable(part: CadFeaturePart): CadParamVariable {
  return {
    id: `var-${Date.now().toString(36)}`,
    name: `H_${part.name.replace(/\W+/g, '').slice(0, 8)}`,
    value: part.dimensions.height,
    unit: 'mm',
    min: 4,
    max: 200,
    step: 2,
    targetPartId: part.id,
    targetField: 'height',
  };
}

export const PlusIcon = Plus;
