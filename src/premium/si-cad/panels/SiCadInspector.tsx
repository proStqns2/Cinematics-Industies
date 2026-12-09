/**
 * ============================================================================
 * SI-CAD V15 — INSPECTOR (right dock)
 * Properties · mass/audit · AI copilot · Blender export. Tabs are explicit so
 * the dock never grows into an unbounded scroll column again.
 * ============================================================================
 */

import React from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  ImagePlus,
  Layers,
  Loader2,
  Package,
  Scale,
  Send,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkerCadMetricsOutput } from '../../../workers/cadMetrics.worker';
import type { PhysicsStepTelemetry } from '../viewport/rapierPhysicsAdapter';
import {
  CAD_MATERIALS,
  type CadCopilotOperation,
  type CadCopilotApiResponse,
  type CadFeaturePart,
} from '../model/siCadSchema';
import type { SiCadRightTab, SiCadStudioState } from '../state/siCadStore';
import { Chip, EmptyHint, NumField, Panel, SectionTitle } from './SiCadUi';

export interface SiCadInspectorProps {
  state: SiCadStudioState;
  selectedPart: CadFeaturePart | null;
  metrics: WorkerCadMetricsOutput | null;
  physicsTelemetry: PhysicsStepTelemetry | null;
  copilot: {
    busy: boolean;
    result: CadCopilotApiResponse | null;
    onRun: () => void;
    onApply: (op: CadCopilotOperation) => void;
    onReject: (opId: string) => void;
    onImage: (file?: File) => void;
    onClearImage: () => void;
    onSuggestAudit: () => void;
  };
  blender: {
    configuredCollections: number;
    onExportPython: () => void;
    onOpenProbe: () => void;
    lastProbeSummary: string | null;
  };
}

const TABS: Array<{ id: SiCadRightTab; label: string; icon: React.ReactNode }> = [
  { id: 'props', label: 'Propriétés', icon: <Sliders className="h-3 w-3" /> },
  { id: 'mass', label: 'Masse', icon: <Scale className="h-3 w-3" /> },
  { id: 'copilot', label: 'IA', icon: <Bot className="h-3 w-3" /> },
  { id: 'blender', label: 'Blender', icon: <Package className="h-3 w-3" /> },
];

export const SiCadInspector: React.FC<SiCadInspectorProps> = ({
  state,
  selectedPart,
  metrics,
  physicsTelemetry,
  copilot,
  blender,
}) => {
  const imageInput = React.useRef<HTMLInputElement>(null);

  return (
    <Panel as="aside" className="flex min-h-0 flex-col overflow-hidden">
      <div className="grid grid-cols-4 border-b border-white/[0.07] bg-black/40 p-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => state.setRightTab(tab.id)}
            aria-pressed={state.rightTab === tab.id}
            className={`inline-flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 font-mono text-[8.5px] font-semibold transition cursor-pointer ${
              state.rightTab === tab.id
                ? 'bg-emerald-500/20 text-white ring-1 ring-emerald-400/30'
                : 'text-slate-500 hover:text-white'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-xs">
        {state.rightTab === 'props' && (
          <PropertiesTab state={state} selectedPart={selectedPart} />
        )}

        {state.rightTab === 'mass' && (
          <MassTab metrics={metrics} physicsTelemetry={physicsTelemetry} onAudit={copilot.onSuggestAudit} />
        )}

        {state.rightTab === 'copilot' && (
          <CopilotTab state={state} copilot={copilot} imageInput={imageInput} />
        )}

        {state.rightTab === 'blender' && (
          <BlenderTab blender={blender} parts={state.parts} />
        )}
      </div>
    </Panel>
  );
};

/* ── Properties ───────────────────────────────────────────────────────────── */

const PropertiesTab: React.FC<{
  state: SiCadStudioState;
  selectedPart: CadFeaturePart | null;
}> = ({ state, selectedPart }) => {
  if (!selectedPart) {
    return (
      <EmptyHint>
        Sélectionnez une pièce dans la vue 3D ou l’arbre de conception pour éditer ses cotes
        paramétriques.
      </EmptyHint>
    );
  }
  const kind = selectedPart.kind;
  const isPrismatic = kind === 'extrude_box' || kind === 'chamfer_block' || kind === 'bracket_l';
  const hasBore =
    kind === 'tube_bore' ||
    kind === 'flange_ring' ||
    kind === 'spur_gear' ||
    kind === 'revolve_pulley' ||
    kind === 'cone_taper';

  return (
    <>
      <input
        type="text"
        value={selectedPart.name}
        onChange={(e) => state.updatePart(selectedPart.id, (p) => ({ ...p, name: e.target.value }))}
        aria-label="Nom de la pièce"
        className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 font-semibold text-white outline-none transition focus:border-[#00F0FF]/70"
      />

      <div>
        <SectionTitle>Matériau industriel</SectionTitle>
        <select
          value={selectedPart.materialId}
          onChange={(e) => state.updatePart(selectedPart.id, (p) => ({ ...p, materialId: e.target.value }))}
          aria-label="Matériau"
          className="w-full rounded-lg border border-white/10 bg-black/60 px-2.5 py-1.5 font-mono text-[11px] text-white outline-none focus:border-emerald-400 cursor-pointer"
        >
          {Object.values(CAD_MATERIALS).map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} · {m.densityKgM3} kg/m³ · E={m.youngGPa} GPa
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2 rounded-xl border border-white/[0.07] bg-black/30 p-2.5">
        <SectionTitle>Cotes paramétriques</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {isPrismatic && (
            <>
              <NumField
                label="Largeur W"
                value={selectedPart.dimensions.width}
                min={4}
                max={600}
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({
                    ...p,
                    dimensions: { ...p.dimensions, width: v },
                  }))
                }
              />
              <NumField
                label="Profondeur D"
                value={selectedPart.dimensions.depth}
                min={4}
                max={600}
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({
                    ...p,
                    dimensions: { ...p.dimensions, depth: v },
                  }))
                }
              />
            </>
          )}
          <NumField
            label="Hauteur / Ép."
            value={selectedPart.dimensions.height}
            min={2}
            max={500}
            onChange={(v) =>
              state.updatePart(selectedPart.id, (p) => ({
                ...p,
                dimensions: { ...p.dimensions, height: v },
              }))
            }
          />
          {!isPrismatic && kind !== 'spur_gear' && (
            <NumField
              label="Rayon ext. R"
              value={selectedPart.dimensions.radius}
              min={2}
              max={300}
              onChange={(v) =>
                state.updatePart(selectedPart.id, (p) => ({
                  ...p,
                  dimensions: { ...p.dimensions, radius: v },
                }))
              }
            />
          )}
          {hasBore && (
            <NumField
              label="Rayon int. Ri"
              value={selectedPart.dimensions.innerRadius}
              min={0}
              max={280}
              onChange={(v) =>
                state.updatePart(selectedPart.id, (p) => ({
                  ...p,
                  dimensions: { ...p.dimensions, innerRadius: v },
                }))
              }
            />
          )}
          {kind === 'spur_gear' && (
            <>
              <NumField
                label="Dents Z"
                value={selectedPart.dimensions.teeth}
                min={6}
                max={96}
                unit="dents"
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({
                    ...p,
                    dimensions: { ...p.dimensions, teeth: Math.round(v) },
                  }))
                }
              />
              <NumField
                label="Module m"
                value={selectedPart.dimensions.moduleMm}
                min={0.5}
                max={12}
                step={0.5}
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({
                    ...p,
                    dimensions: { ...p.dimensions, moduleMm: v },
                  }))
                }
              />
            </>
          )}
          {(kind === 'chamfer_block' || kind === 'flange_ring') && (
            <>
              <NumField
                label="Chanfrein"
                value={selectedPart.dimensions.chamferMm}
                min={0}
                max={18}
                step={0.5}
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({
                    ...p,
                    dimensions: { ...p.dimensions, chamferMm: v },
                  }))
                }
              />
              <NumField
                label="Perçages"
                value={selectedPart.dimensions.boltCount}
                min={0}
                max={16}
                unit="trous"
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({
                    ...p,
                    dimensions: { ...p.dimensions, boltCount: Math.round(v) },
                  }))
                }
              />
            </>
          )}
        </div>
        {kind === 'spur_gear' && (
          <p className="font-mono text-[8.5px] text-slate-500">
            Ø primitif = m·Z ={' '}
            {(selectedPart.dimensions.moduleMm * selectedPart.dimensions.teeth).toFixed(2)} mm ·
            entraxe = m(Z₁+Z₂)/2
          </p>
        )}
      </div>

      <div className="space-y-2 rounded-xl border border-white/[0.07] bg-black/30 p-2.5">
        <SectionTitle>Position & orientation</SectionTitle>
        <div className="grid grid-cols-3 gap-1.5">
          {(['X', 'Y', 'Z'] as const).map((axis, i) => (
            <NumField
              key={axis}
              label={axis}
              value={selectedPart.position[i]}
              min={-400}
              max={400}
              onChange={(v) =>
                state.updatePart(selectedPart.id, (p) => {
                  const next: [number, number, number] = [...p.position];
                  next[i] = v;
                  return { ...p, position: next };
                })
              }
            />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['Rx', 'Ry', 'Rz'] as const).map((axis, i) => (
            <NumField
              key={axis}
              label={axis}
              value={selectedPart.rotationDeg[i]}
              min={-180}
              max={180}
              step={5}
              unit="°"
              onChange={(v) =>
                state.updatePart(selectedPart.id, (p) => {
                  const next: [number, number, number] = [...p.rotationDeg];
                  next[i] = v;
                  return { ...p, rotationDeg: next };
                })
              }
            />
          ))}
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-white/[0.07] bg-black/30 p-2.5">
        <SectionTitle>Répétition géométrique</SectionTitle>
        <select
          value={selectedPart.patternMode}
          onChange={(e) =>
            state.updatePart(selectedPart.id, (p) => ({
              ...p,
              patternMode: e.target.value as 'none' | 'circular' | 'linear',
            }))
          }
          aria-label="Mode de répétition"
          className="w-full rounded border border-white/12 bg-black/60 px-2 py-1 font-mono text-[10px] text-white outline-none cursor-pointer"
        >
          <option value="none">Aucune (1×)</option>
          <option value="circular">Circulaire</option>
          <option value="linear">Linéaire (+X)</option>
        </select>
        {selectedPart.patternMode !== 'none' && (
          <div className="grid grid-cols-2 gap-2">
            <NumField
              label="Instances"
              value={selectedPart.patternCount}
              min={2}
              max={12}
              unit="×"
              onChange={(v) =>
                state.updatePart(selectedPart.id, (p) => ({
                  ...p,
                  patternCount: Math.max(2, Math.min(12, Math.round(v))),
                }))
              }
            />
            {selectedPart.patternMode === 'circular' ? (
              <NumField
                label="Rayon"
                value={selectedPart.patternRadius}
                min={10}
                max={250}
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({ ...p, patternRadius: v }))
                }
              />
            ) : (
              <NumField
                label="Pas"
                value={selectedPart.patternStep}
                min={10}
                max={250}
                onChange={(v) =>
                  state.updatePart(selectedPart.id, (p) => ({ ...p, patternStep: v }))
                }
              />
            )}
          </div>
        )}
      </div>

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => state.duplicatePart(selectedPart)}
          className="flex-1 rounded-lg border border-white/12 bg-white/[0.04] py-1.5 font-mono text-[9.5px] text-slate-300 transition hover:border-emerald-400/40 hover:text-white cursor-pointer"
        >
          Dupliquer
        </button>
        <button
          type="button"
          onClick={() => state.deletePart(selectedPart.id)}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/10 py-1.5 font-mono text-[9.5px] text-rose-200 transition hover:bg-rose-500/20 cursor-pointer"
        >
          <Trash2 className="h-3 w-3" /> Supprimer
        </button>
      </div>

      {selectedPart.notes && (
        <p className="rounded-lg border border-white/[0.06] bg-black/30 p-2 font-mono text-[8.5px] leading-relaxed text-slate-500">
          {selectedPart.notes}
        </p>
      )}
    </>
  );
};

/* ── Mass & audit ─────────────────────────────────────────────────────────── */

const MassTab: React.FC<{
  metrics: WorkerCadMetricsOutput | null;
  physicsTelemetry: PhysicsStepTelemetry | null;
  onAudit: () => void;
}> = ({ metrics, physicsTelemetry, onAudit }) => {
  if (!metrics) {
    return (
      <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
        <Loader2 className="h-3 w-3 animate-spin" /> Calcul des propriétés massiques…
      </div>
    );
  }
  return (
    <div className="space-y-3 font-mono text-[10.5px]">
      <div className="space-y-1.5 rounded-xl border border-emerald-400/20 bg-black/40 p-3">
        <SectionTitle icon={<Scale className="h-3 w-3" />}>Propriétés massiques</SectionTitle>
        <Metric label="Masse totale" value={`${metrics.totalMassKg.toFixed(4)} kg`} strong />
        <Metric label="Volume net" value={`${metrics.totalVolumeCm3} cm³`} tone="emerald" />
        <Metric label="Centre de gravité" value={`(${metrics.centerOfGravityMm.join(', ')}) mm`} />
        <Metric
          label="Inertie Ixx/Iyy/Izz"
          value={`${metrics.inertiaKgMm2.map((v) => v.toFixed(0)).join(' / ')} kg·mm²`}
        />
        <Metric label="Instances actives" value={`${metrics.totalInstances} / ${metrics.activePartsCount}`} />
        <p className="text-[8.5px] text-slate-600">
          Calculé en {metrics.computedInMs} ms · {metrics.viaWorker ? 'Web Worker Comlink' : 'repli synchrone'}
        </p>
      </div>

      {physicsTelemetry && (
        <div className="rounded-xl border border-white/10 bg-black/40 p-3">
          <SectionTitle icon={<Cpu className="h-3 w-3" />}>
            Physique 3D · {physicsTelemetry.engine}
          </SectionTitle>
          <Metric
            label="Temps / contacts"
            value={`${physicsTelemetry.simTimeSec}s · ${physicsTelemetry.activeContacts}`}
          />
          <Metric
            label="Ec / Ep"
            value={`${physicsTelemetry.kineticEnergyJ} / ${physicsTelemetry.potentialEnergyJ} J`}
          />
          <p className="text-[8.5px] text-slate-600">{physicsTelemetry.note}</p>
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-black/40 p-3">
        <SectionTitle icon={<Layers className="h-3 w-3" />}>
          Interférences AABB
        </SectionTitle>
        {metrics.interferences.length === 0 ? (
          <div className="inline-flex items-center gap-1.5 text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> Aucune collision détectée.
          </div>
        ) : (
          <div className="space-y-1.5">
            {metrics.interferences.map((hit, i) => (
              <div
                key={`${hit.partAId}-${hit.partBId}-${i}`}
                className={`rounded-lg border p-2 text-[9.5px] ${
                  hit.severity === 'collision'
                    ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                    : 'border-amber-400/35 bg-amber-950/25 text-amber-200'
                }`}
              >
                <strong>{hit.partAName}</strong> ↔ <strong>{hit.partBName}</strong>
                <div className="mt-0.5 text-[8.5px] opacity-80">
                  Pénétration {hit.penetrationMm} mm · ΔV = {hit.overlapVolumeCm3} cm³
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onAudit}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/12 py-2 font-bold text-emerald-200 transition hover:bg-emerald-500/20 cursor-pointer"
      >
        <Sparkles className="h-3.5 w-3.5" /> Audit & allègement IA
      </button>
    </div>
  );
};

const Metric: React.FC<{ label: string; value: string; strong?: boolean; tone?: string }> = ({
  label,
  value,
  strong,
  tone,
}) => (
  <div className="flex items-baseline justify-between gap-2">
    <span className="text-slate-500">{label}</span>
    <strong className={strong ? 'text-white' : tone === 'emerald' ? 'text-emerald-300' : 'text-slate-200'}>
      {value}
    </strong>
  </div>
);

/* ── AI copilot ───────────────────────────────────────────────────────────── */

const CopilotTab: React.FC<{
  state: SiCadStudioState;
  copilot: SiCadInspectorProps['copilot'];
  imageInput: React.RefObject<HTMLInputElement | null>;
}> = ({ state, copilot, imageInput }) => (
  <div className="space-y-3">
    <div className="space-y-2">
      <SectionTitle icon={<Bot className="h-3 w-3" />}>Copilote CAO multimodal</SectionTitle>
      <textarea
        rows={3}
        value={state.copilot.prompt}
        onChange={(e) => state.setCopilotPrompt(e.target.value)}
        placeholder="Ex. « Ajouter un réducteur à engrenages droits m=2,5 Z1=16 Z2=28 », « Percer la bride en M8 », « Proposer un allègement »…"
        aria-label="Invite du copilote"
        className="w-full rounded-xl border border-emerald-400/25 bg-black/55 p-2.5 text-[11.5px] text-white outline-none transition placeholder:text-slate-600 focus:border-amber-300/70"
      />
      <div className="flex items-center justify-between gap-2">
        <input
          ref={imageInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            copilot.onImage(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => imageInput.current?.click()}
          className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 font-mono text-[9.5px] text-slate-200 transition hover:border-amber-300/60 cursor-pointer"
        >
          <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
          {state.copilot.image ? 'Plan prêt' : 'Croquis / plan'}
        </button>
        <button
          type="button"
          onClick={copilot.onRun}
          disabled={copilot.busy || state.copilot.prompt.trim().length < 2}
          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-3 py-1.5 font-mono text-[9.5px] font-bold text-white transition disabled:opacity-40 cursor-pointer"
        >
          {copilot.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Analyser
        </button>
      </div>
      {state.copilot.image && (
        <div className="flex items-center justify-between rounded-lg border border-amber-300/30 bg-black/40 p-1.5 font-mono text-[9px] text-amber-200">
          <span className="truncate">{state.copilot.image.name}</span>
          <button
            type="button"
            onClick={copilot.onClearImage}
            aria-label="Retirer l’image"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>

    <div className="flex flex-wrap gap-1">
      {[
        'Proposer un allègement massique',
        'Auditer les interférences',
        'Ajouter une bride percée Ø92',
        'Dimensionner un réducteur m=2,5',
      ].map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          onClick={() => state.setCopilotPrompt(suggestion)}
          className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[8.5px] text-slate-400 transition hover:border-emerald-400/40 hover:text-white cursor-pointer"
        >
          {suggestion}
        </button>
      ))}
    </div>

    {copilot.result && (
      <div className="space-y-2 border-t border-white/[0.07] pt-2.5">
        <div className="flex items-center justify-between font-mono text-[8.5px]">
          <Chip tone={copilot.result.mode === 'live-ai' ? 'emerald' : 'amber'}>
            {copilot.result.mode === 'live-ai' ? `LIVE · ${copilot.result.model}` : 'ANALYTIQUE LOCAL'}
          </Chip>
          <span className="text-slate-500">{copilot.result.latencyMs} ms</span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-200">{copilot.result.data.summary}</p>

        {copilot.result.data.proposedOperations.map((op) => {
          const handled = state.handledOps[op.id];
          return (
            <div
              key={op.id}
              className="space-y-1.5 rounded-xl border border-emerald-400/25 bg-black/45 p-2.5"
            >
              <div className="font-mono text-[8.5px] uppercase tracking-wider text-amber-300">
                {op.tool}
              </div>
              <div className="text-[11.5px] font-bold text-white">{op.title}</div>
              {op.rationale && <p className="text-[10px] text-slate-400">{op.rationale}</p>}
              {handled ? (
                <div
                  className={`font-mono text-[9px] font-bold ${
                    handled === 'approved' ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  {handled === 'approved' ? '✓ Appliqué au modèle' : '✕ Rejeté'}
                </div>
              ) : (
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => copilot.onApply(op)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 font-mono text-[9px] font-bold text-emerald-200 transition hover:bg-emerald-500/30 cursor-pointer"
                  >
                    <Check className="h-3 w-3" /> Approuver
                  </button>
                  <button
                    type="button"
                    onClick={() => copilot.onReject(op.id)}
                    className="rounded-lg border border-white/12 px-2 py-1 font-mono text-[9px] text-slate-300 transition hover:text-white cursor-pointer"
                  >
                    Rejeter
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {copilot.result.data.warnings.length > 0 && (
          <div className="rounded-lg border border-amber-400/25 bg-amber-950/20 p-2 font-mono text-[9px] text-amber-200/90">
            {copilot.result.data.warnings.map((w, i) => (
              <div key={i}>• {w}</div>
            ))}
          </div>
        )}
      </div>
    )}
  </div>
);

/* ── Blender interop ──────────────────────────────────────────────────────── */

const BlenderTab: React.FC<{
  blender: SiCadInspectorProps['blender'];
  parts: CadFeaturePart[];
}> = ({ blender, parts }) => (
  <div className="space-y-3 font-mono text-[10px]">
    <div className="space-y-1.5 rounded-xl border border-orange-400/25 bg-black/40 p-3">
      <SectionTitle icon={<Package className="h-3 w-3" />}>Interopérabilité Blender</SectionTitle>
      <p className="text-[9.5px] leading-relaxed text-slate-400">
        L’assemblage est converti en script <strong className="text-white">bpy</strong> fidèle à
        l’architecture Blender : géométrie construite via <code>bmesh</code>, soustractions laissées
        en modificateurs booléens non destructifs, collections par sous-ensemble et limites de
        contraintes issues des liaisons ISO 3952.
      </p>
      <Metric label="Pièces exportables" value={`${parts.filter((p) => !p.suppressed).length}`} />
      <Metric label="Collections Blender" value={`${blender.configuredCollections}`} />
      {blender.lastProbeSummary && (
        <p className="rounded-lg border border-white/[0.06] bg-black/40 p-2 text-[8.5px] text-slate-400">
          {blender.lastProbeSummary}
        </p>
      )}
    </div>

    <button
      type="button"
      onClick={blender.onExportPython}
      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-orange-400/45 bg-orange-500/12 py-2 font-bold text-orange-200 transition hover:bg-orange-500/20 cursor-pointer"
    >
      <Download className="h-3.5 w-3.5" /> Générer le script bpy (.py)
    </button>
    <button
      type="button"
      onClick={blender.onOpenProbe}
      className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 font-mono text-[9.5px] text-slate-200 transition hover:border-[#00F0FF]/50 cursor-pointer"
    >
      Sonder un fichier .blend
    </button>
    <div className="rounded-lg border border-white/[0.06] bg-black/30 p-2 text-[8.5px] leading-relaxed text-slate-500">
      <strong className="text-slate-300">Aller-retour recommandé :</strong> SI-CAD → glTF 2.0 (.glb)
      ⇄ Blender. Le format .blend reste le conteneur de travail Blender ; glTF transporte
      géométrie, matériaux PBR et transformations sans perte de structure.
      {parts.length === 0 && (
        <div className="mt-1 flex items-center gap-1 text-amber-300">
          <AlertTriangle className="h-3 w-3" /> Ajoutez des pièces avant l’export.
        </div>
      )}
    </div>
  </div>
);
