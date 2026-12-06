import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Undo2,
  Redo2,
  FilePlus2,
  MousePointer2,
  Sparkles,
  Check,
  X,
  Link2,
  Magnet,
  Wrench,
  Search,
  AlertTriangle,
} from 'lucide-react';
import type { AxisName, JointType, KinematicJoint, MechaProject, SolidClass } from '../../types/mecha';
import { JOINT_CATALOG, createJoint } from '../../utils/mechanicalCalc';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';
import {
  auditJointAttachments,
  autoRepairJointAttachments,
} from './attachmentEngine';

const PALETTE_COLORS = [
  '#00F5D4',
  '#F59E0B',
  '#10B981',
  '#F43F5E',
  '#A78BFA',
  '#38BDF8',
  '#FB923C',
  '#E879F9',
];

const JOINT_ORDER: JointType[] = [
  'pivot',
  'glissiere',
  'helicoidale',
  'pivot_glissant',
  'rotule',
  'rotule_doigt',
  'appui_plan',
  'lineaire_annulaire',
  'lineaire_rectiligne',
  'ponctuelle',
  'engrenage',
  'encastrement',
  'courroie_poulie',
  'chaine_pignon',
  'came_galet',
  'cremaillere',
  'cardan',
  'ressort',
  'amortisseur',
  'verin',
];

export interface BuilderToolState {
  mode: 'select' | 'place_joint' | 'connect_bar';
  jointType: JointType;
  solid1: string;
  solid2: string;
  axis: AxisName;
  autoChain?: boolean;
  magneticSnap?: boolean;
  connectFromJointId?: string | null;
}

interface IsoBuilderDockProps {
  project: MechaProject;
  tool: BuilderToolState;
  selectedJointId: string | null;
  selectedSolidId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onChangeTool: (patch: Partial<BuilderToolState>) => void;
  onUndo: () => void;
  onRedo: () => void;
  onNewBlank: () => void;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onSelectJoint: (id: string | null) => void;
  onSelectSolid: (id: string | null) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const IsoBuilderDock: React.FC<IsoBuilderDockProps> = ({
  project,
  tool,
  selectedJointId,
  selectedSolidId,
  canUndo,
  canRedo,
  onChangeTool,
  onUndo,
  onRedo,
  onNewBlank,
  onUpdateProject,
  onSelectJoint,
  onSelectSolid,
  onClose,
  onNotify,
}) => {
  const [newSolidName, setNewSolidName] = useState('');
  const [tab, setTab] = useState<'symbols' | 'solids' | 'inspector'>('symbols');
  const [symbolCat, setSymbolCat] = useState<'all' | 'iso_base' | 'transmission' | 'actionneur'>('all');
  const [symbolQuery, setSymbolQuery] = useState('');

  const attachmentAudit = useMemo(() => auditJointAttachments(project), [project]);
  const filteredJoints = useMemo(() => {
    const q = symbolQuery.trim().toLowerCase();
    return JOINT_ORDER.filter((type) => {
      const meta = JOINT_CATALOG[type];
      const cat = meta.category ?? 'iso_base';
      if (symbolCat !== 'all' && cat !== symbolCat) return false;
      if (!q) return true;
      return (
        meta.label.toLowerCase().includes(q) ||
        meta.isoCode.toLowerCase().includes(q) ||
        type.toLowerCase().includes(q)
      );
    });
  }, [symbolCat, symbolQuery]);

  const handleAutoRepairAttachments = () => {
    const { nextProject, repairedCount } = autoRepairJointAttachments(project);
    onUpdateProject(() => nextProject);
    onNotify(
      repairedCount > 0
        ? `${repairedCount} liaison(s) ré-attachée(s) et barres reconstruites !`
        : 'Tous les attachements sont déjà cohérents et ancrés à S0.'
    );
  };

  const selectedJoint = selectedJointId
    ? project.joints.find((j) => j.id === selectedJointId) ?? null
    : null;

  const solid1Obj = project.solids.find((s) => s.id === tool.solid1) ?? project.solids[0];
  const solid2Obj =
    project.solids.find((s) => s.id === tool.solid2 && s.id !== solid1Obj?.id) ??
    project.solids[1] ??
    project.solids[0];

  const handleAddSolid = (e: React.FormEvent) => {
    e.preventDefault();
    const nextIdx = project.solids.length;
    let id = `S${nextIdx}`;
    let k = nextIdx;
    while (project.solids.some((s) => s.id === id)) {
      k++;
      id = `S${k}`;
    }
    const color = PALETTE_COLORS[(k - 1 + PALETTE_COLORS.length) % PALETTE_COLORS.length];
    const labelName = newSolidName.trim() || `Solide ${id}`;
    const solid: SolidClass = {
      id,
      name: labelName,
      shortName: labelName.slice(0, 12),
      color,
      isGround: false,
      role: 'Classe d’équivalence cinématique',
      parts: [newSolidName.trim() || `Pièce ${id}`],
      material: 'Acier / Alu',
    };
    onUpdateProject((p) => ({
      ...p,
      solids: [...p.solids, solid],
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    onChangeTool({ solid2: id });
    setNewSolidName('');
    onNotify(`Classe d’équivalence ${id} ajoutée !`);
  };

  const handleDeleteSolid = (solidId: string) => {
    const target = project.solids.find((s) => s.id === solidId);
    if (!target || target.isGround) {
      onNotify('Le bâti fixe S0 ne peut pas être supprimé.');
      return;
    }
    onUpdateProject((p) => ({
      ...p,
      kinematics: { ...p.kinematics, preset: 'generic' },
      solids: p.solids.filter((s) => s.id !== solidId),
      joints: p.joints.filter((j) => j.solid1 !== solidId && j.solid2 !== solidId),
    }));
    if (selectedSolidId === solidId) onSelectSolid(null);
    onNotify(`Solide ${solidId} et ses liaisons retirés.`);
  };

  const handlePatchJoint = (jId: string, patch: Partial<KinematicJoint>) => {
    onUpdateProject((p) => ({
      ...p,
      joints: p.joints.map((j) => {
        if (j.id !== jId) return j;
        if (patch.type && patch.type !== j.type) {
          return createJoint({
            ...j,
            ...patch,
            type: patch.type,
          });
        }
        return { ...j, ...patch };
      }),
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
  };

  const handleDeleteJoint = (jId: string) => {
    onUpdateProject((p) => ({
      ...p,
      kinematics: { ...p.kinematics, preset: 'generic' },
      joints: p.joints.filter((j) => j.id !== jId),
    }));
    onSelectJoint(null);
    onNotify(`Liaison ${jId} supprimée.`);
  };

  const handleConvertToFreeCanvas = () => {
    if (project.kinematics.preset === 'generic') return;
    onUpdateProject((p) => ({
      ...p,
      kinematics: { ...p.kinematics, preset: 'generic' },
    }));
    onNotify('Mode géométrie libre activé : glissez les liaisons sur la grille !');
  };

  return (
    <aside className="flex h-full w-[292px] shrink-0 flex-col border-r border-cyan-500/25 bg-[#080d1a]/95 backdrop-blur-xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F5D4]">
            Éditeur ISO 3952
          </div>
          <div className="text-[11px] text-slate-400">Construire par symboles</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="rounded-lg border border-slate-800 p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            title="Annuler (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            className="rounded-lg border border-slate-800 p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            title="Rétablir (Ctrl+Y)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onNewBlank}
            className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-1.5 text-amber-300 hover:bg-amber-500/20"
            title="Nouveau schéma vierge"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-white"
            title="Fermer la palette"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Switch Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-slate-800 p-2 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => setTab('symbols')}
          className={`rounded-lg py-1.5 transition ${
            tab === 'symbols'
              ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          20 Symboles
        </button>
        <button
          type="button"
          onClick={() => setTab('solids')}
          className={`rounded-lg py-1.5 transition ${
            tab === 'solids'
              ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          Solides ({project.solids.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('inspector')}
          className={`rounded-lg py-1.5 transition ${
            tab === 'inspector'
              ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          Propriétés
        </button>
      </div>

      {/* Analytical preset hint */}
      {project.kinematics.preset !== 'generic' && (
        <div className="mx-2.5 mt-2 rounded-xl border border-amber-500/30 bg-amber-950/25 p-2 text-[10px] text-amber-200">
          <div className="flex items-center justify-between gap-1.5">
            <span>
              Solveur analytique actif (<strong>{project.kinematics.preset}</strong>). Poser ou déplacer une liaison bascule en mode libre.
            </span>
          </div>
          <button
            type="button"
            onClick={handleConvertToFreeCanvas}
            className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-200 hover:bg-amber-500/25"
          >
            <Sparkles className="h-2.5 w-2.5" />
            Déverrouiller drag libre
          </button>
        </div>
      )}

      {/* Scroll Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {tab === 'symbols' && (
          <>
            {/* Attachment health quick alert */}
            {attachmentAudit.issueCount > 0 && (
              <div className="rounded-xl border border-amber-400/45 bg-amber-950/35 p-2 text-[10px] text-amber-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{attachmentAudit.issueCount} liaison(s) non attachée(s) / isolée(s)</span>
                </div>
                <button
                  type="button"
                  onClick={handleAutoRepairAttachments}
                  className="mt-1.5 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-amber-400/20 px-2 py-1 font-mono text-[9.5px] font-bold text-amber-100 ring-1 ring-amber-400/50 hover:bg-amber-400/30"
                >
                  <Wrench className="h-3 w-3" />
                  Ré-attacher automatiquement
                </button>
              </div>
            )}

            {/* Pointer vs Connect Bar modes */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeTool({ mode: 'select', connectFromJointId: null })}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                  tool.mode === 'select'
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                }`}
                title="Sélectionner et déplacer une liaison (les barres suivent !)"
              >
                <MousePointer2 className="h-3.5 w-3.5" />
                Déplacer
                {tool.mode === 'select' && <Check className="h-3 w-3" />}
              </button>
              <button
                type="button"
                onClick={() => onChangeTool({ mode: 'connect_bar', connectFromJointId: null })}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                  tool.mode === 'connect_bar'
                    ? 'border-cyan-400/75 bg-cyan-500/20 text-cyan-100 shadow-[0_0_16px_-6px_rgba(0,245,212,0.7)]'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-cyan-400/40'
                }`}
                title="Cliquez 2 liaisons pour tracer une barre solide et les attacher ensemble"
              >
                <Link2 className="h-3.5 w-3.5" />
                Relier Barre
              </button>
            </div>

            {tool.mode === 'connect_bar' && (
              <div className="rounded-xl border border-cyan-400/40 bg-cyan-950/30 px-2.5 py-1.5 text-[10px] text-cyan-200">
                {tool.connectFromJointId
                  ? `Origine : ${tool.connectFromJointId} → cliquez la 2e liaison à attacher (Échap pour annuler).`
                  : 'Cliquez la 1re liaison sur le canvas, puis la 2e pour créer une barre rigide.'}
              </div>
            )}

            {/* Smart Magnet + Auto-Chain toggles */}
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <button
                type="button"
                onClick={() => onChangeTool({ magneticSnap: !(tool.magneticSnap ?? true) })}
                className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 font-mono font-semibold transition ${
                  (tool.magneticSnap ?? true)
                    ? 'border-cyan-400/45 bg-cyan-500/12 text-cyan-200'
                    : 'border-slate-800 bg-slate-900/60 text-slate-500'
                }`}
                title="Aimantation sur les nœuds voisins + guides H/V"
              >
                <Magnet className="h-3 w-3" />
                Aimant {(tool.magneticSnap ?? true) ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => onChangeTool({ autoChain: !(tool.autoChain ?? true) })}
                className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 font-mono font-semibold transition ${
                  (tool.autoChain ?? true)
                    ? 'border-emerald-400/45 bg-emerald-500/12 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/60 text-slate-500'
                }`}
                title="Chaque liaison posée crée/chaîne automatiquement le solide suivant et sa barre"
              >
                <Sparkles className="h-3 w-3" />
                Chaîner {(tool.autoChain ?? true) ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Category filter & quick search */}
            <div className="space-y-1.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                <input
                  value={symbolQuery}
                  onChange={(e) => setSymbolQuery(e.target.value)}
                  placeholder="Filtrer : pivot, cardan, vérin…"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950/90 py-1 pl-7 pr-2 text-[11px] text-white outline-none focus:border-cyan-400"
                />
              </div>
              <div className="grid grid-cols-4 gap-1 text-[9.5px] font-mono">
                {(
                  [
                    ['all', 'Tous 20'],
                    ['iso_base', 'ISO 12'],
                    ['transmission', 'Trans. 5'],
                    ['actionneur', 'Act. 3'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSymbolCat(k)}
                    className={`rounded-md border py-0.5 transition ${
                      symbolCat === k
                        ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 font-bold'
                        : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Connecting solids & axis selector for new joint placement */}
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 text-[11px]">
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                Paramètres de pose (clic sur grille)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[9px] text-slate-500">Solide 1</span>
                  <select
                    value={solid1Obj?.id ?? 'S0'}
                    onChange={(e) => onChangeTool({ solid1: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white outline-none focus:border-cyan-400"
                  >
                    {project.solids.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} · {s.name.slice(0, 12)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] text-slate-500">Solide 2</span>
                  <select
                    value={solid2Obj?.id ?? 'S1'}
                    onChange={(e) => onChangeTool({ solid2: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white outline-none focus:border-cyan-400"
                  >
                    {project.solids.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} · {s.name.slice(0, 12)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] text-slate-400">Axe / Normale :</span>
                <div className="flex gap-1">
                  {(['x', 'y', 'z'] as AxisName[]).map((ax) => (
                    <button
                      key={ax}
                      type="button"
                      onClick={() => onChangeTool({ axis: ax })}
                      className={`rounded-md border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase transition ${
                        tool.axis === ax
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      {ax}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 20 Live ISO 3952 & Mechanical Symbol Cards (Click OR Drag-and-Drop!) */}
            <div className="text-[9.5px] font-mono text-slate-500 px-0.5">
              Cliquez pour poser ou <span className="text-cyan-300">glissez-déposez</span> sur le canvas :
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {filteredJoints.map((type) => {
                const meta = JOINT_CATALOG[type];
                const active = tool.mode === 'place_joint' && tool.jointType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    draggable
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData('application/x-si-joint', type);
                      ev.dataTransfer.effectAllowed = 'copy';
                      onChangeTool({ mode: 'place_joint', jointType: type });
                    }}
                    onClick={() => onChangeTool({ mode: 'place_joint', jointType: type })}
                    className={`group flex cursor-grab active:cursor-grabbing flex-col items-center rounded-xl border p-2 text-center transition ${
                      active
                        ? 'border-[#00F5D4] bg-[#00F5D4]/15 shadow-[0_0_16px_-4px_rgba(0,245,212,0.5)]'
                        : 'border-slate-800 bg-slate-950/70 hover:border-cyan-400/45 hover:bg-slate-900'
                    }`}
                  >
                    <svg viewBox="-34 -24 68 48" className="h-10 w-16 overflow-visible">
                      <Iso3952Symbol
                        type={type}
                        color1={solid1Obj?.color ?? '#94A3B8'}
                        color2={solid2Obj?.color ?? '#00F5D4'}
                        angleDeg={0}
                        orientation={tool.axis === 'z' ? 'end' : 'axial'}
                      />
                    </svg>
                    <span className={`mt-1 line-clamp-1 text-[10px] font-semibold ${active ? 'text-white' : 'text-slate-200'}`}>
                      {meta.shortLabel}
                    </span>
                    <span className="font-mono text-[8.5px] text-slate-500">
                      {meta.isoCode} · {meta.ddl} ddl
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {tab === 'solids' && (
          <div className="space-y-2.5">
            <form onSubmit={handleAddSolid} className="flex gap-1.5">
              <input
                value={newSolidName}
                onChange={(e) => setNewSolidName(e.target.value)}
                placeholder="Ex. Bielle, Piston, Rotor…"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-[#00F5D4] px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300"
              >
                <Plus className="h-3.5 w-3.5" />
                S+
              </button>
            </form>

            <div className="space-y-1.5">
              {project.solids.map((s) => (
                <div
                  key={s.id}
                  onClick={() => onSelectSolid(s.id)}
                  className={`cursor-pointer rounded-xl border p-2.5 text-xs transition ${
                    selectedSolidId === s.id
                      ? 'border-cyan-400/70 bg-cyan-950/30'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={s.color}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          solids: p.solids.map((x) => (x.id === s.id ? { ...x, color: e.target.value } : x)),
                        }))
                      }
                      className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px] font-bold text-white">{s.id}</span>
                    <input
                      value={s.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          solids: p.solids.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)),
                        }))
                      }
                      className="min-w-0 flex-1 rounded bg-transparent px-1 text-xs text-slate-200 outline-none focus:bg-slate-900"
                    />
                    {s.isGround ? (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[8px] text-slate-400">
                        BÂTI
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSolid(s.id);
                        }}
                        className="text-slate-600 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'inspector' && (
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">Nom du schéma</span>
              <input
                value={project.name}
                onChange={(e) => onUpdateProject((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
              />
            </label>

            {selectedJoint ? (
              <div className="space-y-2.5 rounded-xl border border-cyan-500/35 bg-slate-950/90 p-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="font-mono text-xs font-bold text-[#00F5D4]">
                    {selectedJoint.id} · {selectedJoint.centerLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteJoint(selectedJoint.id)}
                    className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                    title="Supprimer cette liaison"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <label className="block space-y-0.5">
                  <span className="text-[10px] text-slate-400">Type ISO 3952</span>
                  <select
                    value={selectedJoint.type}
                    onChange={(e) => handlePatchJoint(selectedJoint.id, { type: e.target.value as JointType })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                  >
                    {JOINT_ORDER.map((t) => (
                      <option key={t} value={t}>
                        {JOINT_CATALOG[t].label} ({JOINT_CATALOG[t].ddl} ddl)
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-slate-400">Centre</span>
                    <input
                      value={selectedJoint.centerLabel}
                      onChange={(e) => handlePatchJoint(selectedJoint.id, { centerLabel: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-slate-400">Axe</span>
                    <select
                      value={selectedJoint.axis}
                      onChange={(e) => handlePatchJoint(selectedJoint.id, { axis: e.target.value as AxisName })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white"
                    >
                      {(['x', 'y', 'z', '-x', '-y', '-z'] as AxisName[]).map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-slate-400">Solide 1</span>
                    <select
                      value={selectedJoint.solid1}
                      onChange={(e) => handlePatchJoint(selectedJoint.id, { solid1: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white"
                    >
                      {project.solids.map((s) => (
                        <option key={s.id} value={s.id}>{s.id}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-slate-400">Solide 2</span>
                    <select
                      value={selectedJoint.solid2}
                      onChange={(e) => handlePatchJoint(selectedJoint.id, { solid2: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white"
                    >
                      {project.solids.map((s) => (
                        <option key={s.id} value={s.id}>{s.id}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(['x', 'y', 'z'] as const).map((coord) => (
                    <label key={coord} className="space-y-0.5">
                      <span className="font-mono text-[9px] uppercase text-slate-500">{coord} (mm)</span>
                      <input
                        type="number"
                        value={Math.round(selectedJoint.position[coord])}
                        onChange={(e) =>
                          handlePatchJoint(selectedJoint.id, {
                            position: { ...selectedJoint.position, [coord]: Number(e.target.value) || 0 },
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-white"
                      />
                    </label>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-[11px] text-amber-200">
                  <input
                    type="checkbox"
                    checked={project.kinematics.inputParam.drivenJointId === selectedJoint.id}
                    onChange={(e) => {
                      if (e.target.checked) {
                        onUpdateProject((p) => ({
                          ...p,
                          kinematics: {
                            ...p.kinematics,
                            inputParam: { ...p.kinematics.inputParam, drivenJointId: selectedJoint.id },
                          },
                        }));
                        onNotify(`${selectedJoint.id} définie comme liaison motrice !`);
                      }
                    }}
                    className="accent-amber-400"
                  />
                  Définir comme liaison motrice
                </label>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-500">
                Cliquez sur une liaison du schéma pour modifier son type ISO, son axe ou ses coordonnées.
              </div>
            )}

            {/* Quick list of existing joints */}
            <div className="space-y-1">
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                Liaisons du schéma ({project.joints.length})
              </div>
              {project.joints.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => onSelectJoint(j.id)}
                  className={`flex w-full items-center justify-between rounded-lg border px-2 py-1 text-left font-mono text-[10px] transition ${
                    selectedJointId === j.id
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800/80 bg-slate-950/60 text-slate-400 hover:text-white'
                  }`}
                >
                  <span>
                    {j.id} ({j.centerLabel}) · {j.solid1}/{j.solid2}
                  </span>
                  <span className="text-[9px] text-slate-500">{JOINT_CATALOG[j.type].label.slice(0, 9)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer status tip */}
      <div className="border-t border-slate-800 bg-slate-950/90 px-3 py-2 text-[10px] text-slate-400">
        {tool.mode === 'place_joint' ? (
          <span className="text-[#00F5D4]">
            ● Cliquez sur la grille pour poser : <strong>{JOINT_CATALOG[tool.jointType].label}</strong> ({solid1Obj?.id}—{solid2Obj?.id})
          </span>
        ) : (
          <span>Mode sélection · Glissez une liaison pour déplacer son centre</span>
        )}
      </div>
    </aside>
  );
};
