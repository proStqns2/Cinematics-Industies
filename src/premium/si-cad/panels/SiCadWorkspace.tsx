/**
 * ============================================================================
 * SI-CAD V15 — CENTER WORKSPACE
 * 3D viewport · 2D sketcher · constraint graph · code preview, wrapped with the
 * parametric feature timeline, KPI strip and the Blender/STEP script console.
 * ============================================================================
 */

import React from 'react';
import { Download, Layers, Loader2 } from 'lucide-react';
import { SiCadViewport3D, type SiCadViewportStats } from '../viewport/SiCadViewport3D';
import { SiCadSketcher2D } from '../sketch/SiCadSketcher2D';
import { SiCadConstraintGraph } from '../graph/SiCadConstraintGraph';
import type { PhysicsStepTelemetry } from '../viewport/rapierPhysicsAdapter';
import type { WorkerCadMetricsOutput } from '../../../workers/cadMetrics.worker';
import type { MechaProject } from '../../../types/mecha';
import type {
  CadAssemblyMate,
  CadFeaturePart,
  CadSectionAxis,
  SketchProfile2D,
} from '../model/siCadSchema';
import type { SiCadScriptFormat, SiCadStudioState } from '../state/siCadStore';
import { EmptyHint, KpiTile, Panel } from './SiCadUi';

export interface SiCadWorkspaceProps {
  state: SiCadStudioState;
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  importedMeshes: SiCadStudioState['importedMeshes'];
  selectedPartId: string | null;
  collidingPartIds: Set<string>;
  linkedProject: MechaProject;
  metrics: WorkerCadMetricsOutput | null;
  script: { text: string; loading: boolean; format: SiCadScriptFormat };
  onSelectPart: (id: string | null) => void;
  onTransformPart: (
    id: string,
    position: [number, number, number],
    rotationDeg: [number, number, number]
  ) => void;
  onTogglePhysics: () => void;
  onResetPhysics: () => void;
  onPhysicsTelemetry: (t: PhysicsStepTelemetry) => void;
  onStatsChange: (s: SiCadViewportStats) => void;
  onExtrudeBoss: (profile: SketchProfile2D, depthMm: number, bevelMm: number, name: string) => void;
  onCutExtrude: (profile: SketchProfile2D, depthMm: number) => void;
  onRevolve: (profile: SketchProfile2D, angleDeg: number, name: string) => void;
  onScriptFormatChange: (f: SiCadScriptFormat) => void;
  onScriptDownload: () => void;
  /** Optional vertical workspace switcher rendered before the viewport. */
  centerNav?: React.ReactNode;
}

const SCRIPT_FORMATS: Array<{ id: SiCadScriptFormat; label: string }> = [
  { id: 'cadquery_py', label: 'CadQuery' },
  { id: 'build123d_py', label: 'build123d' },
  { id: 'step_ap214', label: 'STEP AP214' },
  { id: 'openscad', label: 'OpenSCAD' },
  { id: 'blender_py', label: 'Blender bpy' },
];

export const SiCadWorkspace: React.FC<SiCadWorkspaceProps> = ({
  state,
  parts,
  mates,
  importedMeshes,
  selectedPartId,
  collidingPartIds,
  linkedProject,
  metrics,
  script,
  onSelectPart,
  onTransformPart,
  onTogglePhysics,
  onResetPhysics,
  onPhysicsTelemetry,
  onStatsChange,
  onExtrudeBoss,
  onCutExtrude,
  onRevolve,
  onScriptFormatChange,
  onScriptDownload,
  centerNav,
}) => {
  const featureTag = (p: CadFeaturePart): string => {
    switch (p.featureOrigin) {
      case 'csg_cut':
        return '−';
      case 'csg_union':
        return '∪';
      case 'csg_intersect':
        return '∩';
      case 'hole_iso':
        return 'Ø';
      case 'sketch':
        return '✎';
      case 'revolve':
        return '↻';
      case 'mirror':
        return '⇄';
      case 'ide3d':
        return 'C#';
      default:
        return '■';
    }
  };

  return (
    <div className="flex flex-col gap-2.5 sm:flex-row">
      {centerNav && <div className="shrink-0 sm:w-14">{centerNav}</div>}
      <div className="min-w-0 flex-1 space-y-2.5">
      {state.centerView === 'viewport' && (
        <SiCadViewport3D
          parts={parts}
          importedMeshes={importedMeshes}
          selectedPartId={selectedPartId}
          collidingPartIds={collidingPartIds}
          renderMode={state.renderMode}
          explodeFactor={state.explodeFactor}
          sectionAxis={state.sectionAxis as CadSectionAxis}
          sectionOffset={state.sectionOffset}
          physicsRunning={state.physicsRunning}
          physicsResetToken={state.physicsResetToken}
          onSelectPart={onSelectPart}
          onTransformPart={onTransformPart}
          onTogglePhysics={onTogglePhysics}
          onResetPhysics={onResetPhysics}
          onPhysicsTelemetry={onPhysicsTelemetry}
          onStatsChange={onStatsChange}
        />
      )}

      {state.centerView === 'sketch' && (
        <SiCadSketcher2D
          targetPartName={parts.find((p) => p.id === selectedPartId)?.name ?? null}
          onExtrudeBoss={onExtrudeBoss}
          onCutExtrude={selectedPartId ? onCutExtrude : undefined}
          onRevolve={onRevolve}
          onClose={() => state.setCenterView('viewport')}
        />
      )}

      {state.centerView === 'graph' && (
        <SiCadConstraintGraph
          parts={parts}
          mates={mates}
          selectedPartId={selectedPartId}
          linkedProject={linkedProject}
          onSelectPart={onSelectPart}
        />
      )}

      {state.centerView === 'script' && (
        <Panel className="flex h-[520px] flex-col overflow-hidden xl:h-[580px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-black/45 px-3 py-2">
            <div className="flex flex-wrap gap-1">
              {SCRIPT_FORMATS.map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => onScriptFormatChange(fmt.id)}
                  aria-pressed={script.format === fmt.id}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[9.5px] transition cursor-pointer ${
                    script.format === fmt.id
                      ? 'bg-emerald-500/25 font-bold text-white'
                      : 'text-slate-500 hover:text-white'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onScriptDownload}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-500/12 px-2.5 py-1 font-mono text-[9.5px] text-amber-200 transition hover:bg-amber-500/20 cursor-pointer"
            >
              <Download className="h-3 w-3" /> Télécharger
            </button>
          </div>
          <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-emerald-100/85">
            {script.loading ? 'Génération du code paramétrique…' : script.text}
          </pre>
        </Panel>
      )}

      {/* Parametric feature timeline (Fusion 360 style rollback) */}
      {parts.length > 0 && (
        <Panel className="px-3 py-2">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#00F0FF]">
              <Layers className="h-3 w-3" /> Timeline ({parts.length} fonctions)
            </span>
            <div className="flex items-center gap-2 font-mono text-[9px] text-slate-500">
              <span>Rollback</span>
              <input
                type="range"
                min={0}
                max={parts.length}
                value={state.timelineLimit ?? parts.length}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  state.setTimelineLimit(v >= parts.length ? null : v);
                }}
                aria-label="Curseur de rollback"
                className="h-1 w-24 cursor-pointer accent-[#00F0FF]"
              />
              {state.timelineLimit !== null && (
                <button
                  type="button"
                  onClick={() => state.setTimelineLimit(null)}
                  className="rounded border border-[#00F0FF]/40 px-1.5 py-0.5 text-[8.5px] text-[#00F0FF] transition hover:bg-[#00F0FF]/15 cursor-pointer"
                >
                  Fin
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {parts.map((p, idx) => {
              const rolledBack = state.timelineLimit !== null && idx >= state.timelineLimit;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelectPart(p.id);
                    if (rolledBack) state.setTimelineLimit(idx + 1);
                  }}
                  title={`${idx + 1}. ${p.name} (${p.kind})`}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[9px] transition cursor-pointer ${
                    rolledBack
                      ? 'border-white/5 bg-white/[0.02] text-slate-600 opacity-50'
                      : selectedPartId === p.id
                        ? 'border-[#00F0FF]/55 bg-[#00F0FF]/12 font-bold text-white'
                        : 'border-white/10 bg-black/45 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span className="text-[#00F0FF]">{featureTag(p)}</span>
                  <span className="max-w-[80px] truncate">{p.name}</span>
                </button>
              );
            })}
          </div>
        </Panel>
      )}

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <KpiTile label="Masse" value={metrics ? `${metrics.totalMassKg.toFixed(3)} kg` : '…'} />
        <KpiTile
          label="Volume"
          value={metrics ? `${metrics.totalVolumeCm3} cm³` : '…'}
          tone="cyan"
        />
        <KpiTile
          label="Grübler 3D"
          value={
            metrics ? `m=${metrics.grubler.estimatedMobility} · h=${metrics.grubler.hyperstatism3D}` : '…'
          }
          tone="violet"
          hint="mobilité / hyperstatisme"
        />
        <KpiTile
          label="Interférences"
          value={metrics ? `${metrics.interferences.length} détectée(s)` : '…'}
          tone={(metrics?.interferences.length ?? 0) > 0 ? 'rose' : 'emerald'}
        />
      </div>

      {parts.length === 0 && (
        <EmptyHint>
          Assemblage vide — ajoutez une pièce via le ruban « Pièce », esquissez un profil puis
          extrudez-le, ou importez un maillage.
        </EmptyHint>
      )}
      {script.loading && (
        <span className="inline-flex items-center gap-1.5 font-mono text-[9px] text-slate-500">
          <Loader2 className="h-3 w-3 animate-spin" /> Préparation du code paramétrique…
        </span>
      )}
      </div>
    </div>
  );
};
