/**
 * ============================================================================
 * SI-CAD V15 — COMMAND RIBBON
 * A single contextual command bar replacing the three overlapping sub-ribbons
 * of V14 (assembly name, add/mate/import/export, sketch/CSG/hole/mirror,
 * render/section/explode). Groups are collapsible and keyboard-first.
 * ============================================================================
 */

import React from 'react';
import {
  Box,
  Combine,
  Copy,
  CircleDot,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  FlipHorizontal2,
  GitBranch,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Lock,
  PenTool,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CAD_MATERIALS,
  CAD_PART_CATALOG,
  ISO_METRIC_HOLES,
  type CadRenderMode,
  type CadSectionAxis,
  type CadPartKind,
} from '../model/siCadSchema';
import { Chip, ToolButton, type Tone } from './SiCadUi';
import type { SiCadCenterView, SiCadStudioState } from '../state/siCadStore';

/** Export targets shared with the orchestrator (kept local to avoid a cycle). */
export type SiCadExportKind =
  | 'glb'
  | 'stl'
  | 'obj'
  | 'json'
  | 'step_ap214'
  | 'cadquery_py'
  | 'build123d_py'
  | 'openscad'
  | 'blender_py'
  | 'bom';

const RENDER_MODES: Array<{ id: CadRenderMode; label: string }> = [
  { id: 'pbr', label: 'PBR' },
  { id: 'wireframe', label: 'Fil' },
  { id: 'xray', label: 'X-Ray' },
  { id: 'glsl_zebra', label: 'Zebra' },
  { id: 'glsl_draft', label: 'Dépouille' },
  { id: 'glsl_curvature', label: 'GLSL' },
];

const CENTER_VIEWS: Array<{ id: SiCadCenterView; label: string; icon: React.ReactNode }> = [
  { id: 'viewport', label: 'Vue 3D', icon: <Box className="h-3 w-3" /> },
  { id: 'sketch', label: 'Esquisse', icon: <PenTool className="h-3 w-3" /> },
  { id: 'graph', label: 'Graphe', icon: <GitBranch className="h-3 w-3" /> },
  { id: 'script', label: 'Code', icon: <FileCode2 className="h-3 w-3" /> },
];

export interface SiCadRibbonProps {
  state: SiCadStudioState;
  busy: {
    csg: boolean;
    export: boolean;
    copilot: boolean;
  };
  onAssemblyNameChange: (name: string) => void;
  onAddPart: (kind: CadPartKind) => void;
  onOpenMate: () => void;
  onImportClick: () => void;
  onExport: (kind: SiCadExportKind) => void;
  onCsgToggle: () => void;
  onHoleToggle: () => void;
  onMirror: (axis: 'x' | 'z') => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onRunCsg: (op: 'union' | 'subtract' | 'intersect') => void;
  onApplyHole: () => void;
  onFocusCopilot: (prompt: string) => void;
  copilotAvailable: boolean;
}

export const SiCadRibbon: React.FC<SiCadRibbonProps> = ({
  state,
  busy,
  onAssemblyNameChange,
  onAddPart,
  onOpenMate,
  onImportClick,
  onExport,
  onCsgToggle,
  onHoleToggle,
  onMirror,
  onUndo,
  onRedo,
  onReset,
  onRunCsg,
  onApplyHole,
  onFocusCopilot,
  copilotAvailable,
}) => {
  const [addOpen, setAddOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [csgOpen, setCsgOpen] = React.useState(false);
  const [holeOpen, setHoleOpen] = React.useState(false);

  const selected = state.parts.find((p) => p.id === state.selectedPartId) ?? null;
  const meta = selected ? CAD_MATERIALS[selected.materialId] ?? CAD_MATERIALS.alu_6061 : null;

  const closeAll = () => {
    setAddOpen(false);
    setExportOpen(false);
    setCsgOpen(false);
    setHoleOpen(false);
  };

  return (
    <div className="sticky top-0 z-30 space-y-2 rounded-2xl border border-amber-300/25 bg-[#050c0e]/95 p-2.5 shadow-[0_18px_48px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl">
      {/* ── Row 1 · Identity, feature creation, export ─────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="amber">
          <Sparkles className="h-2.5 w-2.5" /> SI-CAD V15
        </Chip>
        <input
          type="text"
          value={state.assemblyName}
          onChange={(e) => onAssemblyNameChange(e.target.value)}
          aria-label="Nom de l’assemblage"
          className="min-w-[180px] flex-1 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 font-display text-sm font-bold text-white outline-none transition focus:border-emerald-400"
        />
        <span className="hidden items-center gap-1.5 font-mono text-[9px] text-slate-500 lg:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {state.parts.length} pièces · {state.mates.length} contraintes · {state.variables.length} variables
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {/* Add part */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !addOpen;
                closeAll();
                setAddOpen(next);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-2.5 py-1.5 font-mono text-[10px] font-bold text-white shadow transition hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Pièce
            </button>
            {addOpen && (
              <div className="absolute left-0 top-10 z-50 grid w-[340px] grid-cols-2 gap-1 rounded-2xl border border-emerald-400/35 bg-[#061410]/98 p-2 shadow-2xl backdrop-blur-2xl">
                {CAD_PART_CATALOG.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      onAddPart(item.kind);
                      setAddOpen(false);
                    }}
                    className="rounded-xl border border-white/[0.07] bg-white/[0.04] px-2.5 py-2 text-left transition hover:border-emerald-400/60 hover:bg-emerald-500/15 cursor-pointer"
                  >
                    <div className="font-mono text-[11px] font-bold text-white">{item.short}</div>
                    <div className="font-mono text-[8.5px] uppercase tracking-wider text-slate-500">
                      {item.category}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <ToolButton onClick={onOpenMate} title="Créer une contrainte d’assemblage">
            <Link2 className="h-3 w-3 text-cyan-300" /> Contrainte
          </ToolButton>
          <ToolButton onClick={onImportClick} title="Importer STL / OBJ / GLB / .blend / .sicad.json">
            <Upload className="h-3 w-3 text-amber-300" /> Importer
          </ToolButton>

          {/* Export */}
          <div className="relative">
            <ToolButton
              tone="amber"
              onClick={() => {
                const next = !exportOpen;
                closeAll();
                setExportOpen(next);
              }}
              title="Exporter le modèle"
            >
              <Download className="h-3 w-3" /> Exporter
            </ToolButton>
            {exportOpen && (
              <div className="absolute right-0 top-10 z-50 w-64 space-y-0.5 rounded-2xl border border-amber-300/35 bg-[#061410]/98 p-2 shadow-2xl backdrop-blur-2xl">
                {[
                  { k: 'glb' as const, label: 'glTF binaire (.glb)', tag: 'PBR' },
                  { k: 'stl' as const, label: 'Maillage (.stl)', tag: 'CNC/3DP' },
                  { k: 'obj' as const, label: 'Wavefront (.obj)', tag: 'Mesh' },
                ].map((item) => (
                  <ExportRow
                    key={item.k}
                    label={item.label}
                    tag={item.tag}
                    onClick={() => {
                      onExport(item.k);
                      setExportOpen(false);
                    }}
                  />
                ))}
                <div className="my-1 h-px bg-white/10" />
                {[
                  { k: 'step_ap214' as const, label: 'STEP AP214 (.step)', tag: 'ISO' },
                  { k: 'cadquery_py' as const, label: 'CadQuery (.py)', tag: 'OCCT' },
                  { k: 'build123d_py' as const, label: 'build123d (.py)', tag: 'OCCT' },
                  { k: 'openscad' as const, label: 'OpenSCAD (.scad)', tag: 'CSG' },
                  { k: 'blender_py' as const, label: 'Blender bpy (.py)', tag: 'bmesh' },
                ].map((item) => (
                  <ExportRow
                    key={item.k}
                    label={item.label}
                    tag={item.tag}
                    amber
                    onClick={() => {
                      onExport(item.k);
                      setExportOpen(false);
                    }}
                  />
                ))}
                <div className="my-1 h-px bg-white/10" />
                <ExportRow
                  label="Nomenclature BOM (.csv)"
                  tag="CSV"
                  onClick={() => {
                    onExport('bom');
                    setExportOpen(false);
                  }}
                />
                <ExportRow
                  label="Projet SI-CAD (.json)"
                  tag="Save"
                  onClick={() => {
                    onExport('json');
                    setExportOpen(false);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Row 2 · Viewport mode, modelling tools, render ─────────────────── */}
      <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-2 font-mono text-[10px]">
        {/* Center view switch */}
        <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/45 p-0.5">
          {CENTER_VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => state.setCenterView(v.id)}
              aria-pressed={state.centerView === v.id}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold transition cursor-pointer ${
                state.centerView === v.id
                  ? 'bg-[#00F0FF]/18 text-[#00F0FF] ring-1 ring-[#00F0FF]/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {v.icon}
              {v.label}
            </button>
          ))}
        </div>

        <span className="h-4 w-px bg-white/10" />

        {/* Modelling tools */}
        <div className="relative flex items-center gap-1">
          <ToolButton
            tone="violet"
            active={csgOpen}
            disabled={state.parts.length < 2 || !state.selectedPartId}
            onClick={() => {
              const next = !csgOpen;
              closeAll();
              setCsgOpen(next);
              onCsgToggle();
            }}
            title="Opérations booléennes CSG (three-bvh-csg)"
          >
            <Combine className="h-3 w-3" /> Booléen
          </ToolButton>
          <ToolButton
            tone="amber"
            active={holeOpen}
            disabled={!state.selectedPartId}
            onClick={() => {
              const next = !holeOpen;
              closeAll();
              setHoleOpen(next);
              onHoleToggle();
            }}
            title="Assistant perçage ISO M3–M24"
          >
            <CircleDot className="h-3 w-3" /> Perçage
          </ToolButton>
          <ToolButton
            disabled={!state.selectedPartId}
            onClick={() => onMirror('x')}
            title="Symétrie miroir (plan YZ / XZ)"
          >
            <FlipHorizontal2 className="h-3 w-3" /> Symétrie
          </ToolButton>

          {csgOpen && (
            <Popover onClose={() => setCsgOpen(false)} tone="violet" title="Booléen CSG (three-bvh-csg)">
              <div className="font-mono text-[9.5px] text-slate-400">
                Cible (A) :{' '}
                <strong className="text-white">{selected?.name ?? '—'}</strong>
              </div>
              <label className="block font-mono text-[9.5px] text-slate-400">
                Outil (B)
                <select
                  value={state.csgToolPartId}
                  onChange={(e) => state.setCsgToolPartId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white outline-none cursor-pointer"
                >
                  <option value="">— Choisir un corps —</option>
                  {state.parts
                    .filter((p) => p.id !== state.selectedPartId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-mono text-[9.5px] text-slate-300">
                <input
                  type="checkbox"
                  checked={state.csgKeepOriginals}
                  onChange={(e) => state.setCsgKeepOriginals(e.target.checked)}
                  className="accent-violet-500"
                />
                Conserver les corps d’origine
              </label>
              {busy.csg ? (
                <div className="flex items-center gap-2 py-1 font-mono text-[10px] text-violet-200">
                  <Loader2 className="h-3 w-3 animate-spin" /> Calcul BVH-CSG…
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  <CsgBtn tone="emerald" onClick={() => onRunCsg('union')}>
                    A ∪ B
                  </CsgBtn>
                  <CsgBtn tone="rose" onClick={() => onRunCsg('subtract')}>
                    A − B
                  </CsgBtn>
                  <CsgBtn tone="cyan" onClick={() => onRunCsg('intersect')}>
                    A ∩ B
                  </CsgBtn>
                </div>
              )}
            </Popover>
          )}

          {holeOpen && (
            <Popover onClose={() => setHoleOpen(false)} tone="amber" title="Assistant perçage ISO">
              <div className="grid grid-cols-2 gap-2">
                <label className="font-mono text-[9.5px] text-slate-400">
                  Norme
                  <select
                    value={state.holeIsoCode}
                    onChange={(e) => state.setHoleIsoCode(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white cursor-pointer"
                  >
                    {ISO_METRIC_HOLES.map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.code} (Ø{state.holeFit === 'clearance' ? h.clearanceMm : h.tapDrillMm})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="font-mono text-[9.5px] text-slate-400">
                  Axe
                  <select
                    value={state.holeAxis}
                    onChange={(e) => state.setHoleAxis(e.target.value as 'x' | 'y' | 'z')}
                    className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white cursor-pointer"
                  >
                    <option value="y">Y vertical</option>
                    <option value="x">X</option>
                    <option value="z">Z</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-black/40 p-0.5 font-mono text-[9.5px]">
                <button
                  type="button"
                  onClick={() => state.setHoleFit('clearance')}
                  className={`rounded py-1 cursor-pointer ${
                    state.holeFit === 'clearance' ? 'bg-amber-400/25 font-bold text-amber-200' : 'text-slate-400'
                  }`}
                >
                  Passage
                </button>
                <button
                  type="button"
                  onClick={() => state.setHoleFit('tap')}
                  className={`rounded py-1 cursor-pointer ${
                    state.holeFit === 'tap' ? 'bg-amber-400/25 font-bold text-amber-200' : 'text-slate-400'
                  }`}
                >
                  Avant-trou
                </button>
              </div>
              <button
                type="button"
                disabled={busy.csg}
                onClick={onApplyHole}
                className="w-full rounded-xl bg-amber-400 px-3 py-1.5 font-mono text-[10px] font-bold text-[#030508] transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
              >
                Percer {state.holeIsoCode} (CSG)
              </button>
            </Popover>
          )}
        </div>

        <span className="h-4 w-px bg-white/10" />

        <ToolButton onClick={onUndo} disabled={state.undoStack.length === 0} title="Annuler (Ctrl+Z)">
          <Undo2 className="h-3.5 w-3.5" />
        </ToolButton>
        <ToolButton onClick={onRedo} disabled={state.redoStack.length === 0} title="Rétablir (Ctrl+Y)">
          <Redo2 className="h-3.5 w-3.5" />
        </ToolButton>
        <ToolButton onClick={onReset} title="Nouvel assemblage vierge" tone="rose">
          <RotateCcw className="h-3.5 w-3.5" />
        </ToolButton>

        {selected && (
          <>
            <span className="h-4 w-px bg-white/10" />
            <ToolButton
              active={selected.locked}
              tone="amber"
              onClick={() => state.updatePart(selected.id, (p) => ({ ...p, locked: !p.locked }))}
              title={selected.locked ? 'Pièce fixe (bâti)' : 'Pièce mobile'}
            >
              {selected.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {selected.locked ? 'Fixe' : 'Mobile'}
            </ToolButton>
            <ToolButton
              active={selected.visible}
              tone="cyan"
              onClick={() => state.updatePart(selected.id, (p) => ({ ...p, visible: !p.visible }))}
              title={selected.visible ? 'Masquer la pièce' : 'Afficher la pièce'}
            >
              {selected.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            </ToolButton>
            <ToolButton
              onClick={() => state.duplicatePart(selected)}
              title="Dupliquer la pièce sélectionnée"
            >
              <Copy className="h-3 w-3" />
            </ToolButton>
            {meta && (
              <Chip tone="neutral" title={`Densité ${meta.densityKgM3} kg/m³`}>
                {meta.label}
              </Chip>
            )}
          </>
        )}

        {/* Render & inspection */}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/45 p-0.5">
            {RENDER_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => state.setRenderMode(m.id)}
                aria-pressed={state.renderMode === m.id}
                className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                  state.renderMode === m.id
                    ? 'bg-[#00F0FF]/18 font-bold text-[#00F0FF]'
                    : 'text-slate-500 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Scissors className="h-3 w-3 text-amber-300" />
            <select
              value={state.sectionAxis}
              onChange={(e) => state.setSectionAxis(e.target.value as CadSectionAxis)}
              aria-label="Plan de coupe"
              className="rounded border border-white/12 bg-black/55 px-1.5 py-0.5 text-slate-200 outline-none cursor-pointer"
            >
              <option value="none">Coupe OFF</option>
              <option value="x">Coupe X</option>
              <option value="y">Coupe Y</option>
              <option value="z">Coupe Z</option>
            </select>
            {state.sectionAxis !== 'none' && (
              <input
                type="range"
                min={-120}
                max={120}
                value={state.sectionOffset}
                onChange={(e) => state.setSectionOffset(Number(e.target.value))}
                aria-label="Position du plan de coupe"
                className="h-1 w-20 cursor-pointer accent-amber-400"
              />
            )}
          </div>
          <label className="flex items-center gap-1.5 text-slate-400">
            <Layers className="h-3 w-3" />
            Éclaté
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(state.explodeFactor * 100)}
              onChange={(e) => state.setExplodeFactor(Number(e.target.value) / 100)}
              aria-label="Vue éclatée"
              className="h-1 w-16 cursor-pointer accent-[#20B879]"
            />
            <strong className="w-8 text-right text-emerald-300">
              {Math.round(state.explodeFactor * 100)}%
            </strong>
          </label>
          <ToolButton
            tone="cyan"
            onClick={() => {
              state.setRightTab('copilot');
              onFocusCopilot('Auditer la conception et optimiser la masse');
            }}
            disabled={!copilotAvailable}
            title="Copilote IA CAO (plan ou croquis + texte)"
          >
            <ImagePlus className="h-3 w-3" /> Copilote
          </ToolButton>
        </div>
      </div>

      {/* Hidden helper to keep the Play icon imported for future simulation CTA */}
      <span className="hidden">
        <Play className="h-3 w-3" />
        <FileSpreadsheet className="h-3 w-3" />
        <X className="h-3 w-3" />
      </span>
    </div>
  );
};

const ExportRow: React.FC<{
  label: string;
  tag: string;
  onClick: () => void;
  amber?: boolean;
}> = ({ label, tag, onClick, amber }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-mono text-[10px] transition hover:bg-emerald-500/15 cursor-pointer ${
      amber ? 'text-amber-100' : 'text-slate-200'
    }`}
  >
    <span>{label}</span>
    <span className="text-[8.5px] uppercase tracking-wider text-slate-500">{tag}</span>
  </button>
);

const Popover: React.FC<{
  title: string;
  tone: Tone;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, tone, onClose, children }) => {
  const border: Record<string, string> = {
    violet: 'border-violet-400/45',
    amber: 'border-amber-400/45',
    cyan: 'border-[#00F0FF]/45',
  };
  return (
    <div
      className={`absolute left-0 top-9 z-50 w-72 space-y-2.5 rounded-2xl border ${
        border[tone] ?? 'border-white/20'
      } bg-[#050812]/98 p-3 shadow-2xl backdrop-blur-2xl`}
    >
      <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-slate-200">
        {title}
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {children}
    </div>
  );
};

const CsgBtn: React.FC<{
  tone: 'emerald' | 'rose' | 'cyan';
  onClick: () => void;
  children: React.ReactNode;
}> = ({ tone, onClick, children }) => {
  const map = {
    emerald: 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/40',
    rose: 'bg-rose-500/20 text-rose-200 ring-rose-400/40',
    cyan: 'bg-cyan-500/20 text-cyan-200 ring-cyan-400/40',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-2 py-1.5 font-mono text-[10px] font-bold ring-1 transition hover:brightness-125 cursor-pointer ${map[tone]}`}
    >
      {children}
    </button>
  );
};
