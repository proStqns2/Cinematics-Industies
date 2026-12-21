import React, { useEffect, useState } from 'react';
import {
  Wand2,
  Boxes,
  GitCommitHorizontal,
  Ruler,
  SlidersHorizontal,
  Terminal,
  Plus,
  Trash2,
  Copy,
  Save,
  FolderOpen,
  Sparkles,
  Check,
  X,
} from 'lucide-react';
import type {
  AxisName,
  JointType,
  KinematicLinkSegment,
  MechaProject,
  SolidClass,
} from '../../types/mecha';
import {
  DEFAULT_WIZARD_PARAMS,
  ENGINEERING_MATERIALS,
  SOLID_PALETTE,
  autoGenerateSolidSegments,
  buildMechanismFromWizard,
  type MotionLawKind,
  type WizardArchetype,
  type WizardBuildParams,
} from '../../engine/customMechanismSolver';
import { JOINT_CATALOG, createJoint } from '../../utils/mechanicalCalc';
import { MECHANISM_LIBRARY } from '../../engine/mechanismLibrary';
import { mechanismToMechaProject } from '../../engine/mechanismToProject';
import { KinematicTerminal } from './KinematicTerminal';

const SAVED_LIBRARY_KEY = 'ci_user_custom_mechanisms_v1';

const ALL_JOINT_TYPES = Object.keys(JOINT_CATALOG) as JointType[];
const ALL_AXES: AxisName[] = ['z', 'x', 'y', '-z', '-x', '-y'];
const SEGMENT_KINDS: Array<{ id: NonNullable<KinematicLinkSegment['kind']>; label: string }> = [
  { id: 'bar', label: 'Barre rigide' },
  { id: 'ground', label: 'Bâti / Rail' },
  { id: 'piston', label: 'Piston / Chariot' },
  { id: 'wheel', label: 'Roue dentée (engrenage)' },
  { id: 'screw', label: 'Vis filetée' },
  { id: 'nut', label: 'Écrou' },
  { id: 'jaw', label: 'Mors / Pince' },
  { id: 'carrier', label: 'Porte-satellite' },
];

const ARCHETYPES: Array<{ id: WizardArchetype; label: string; desc: string }> = [
  { id: 'blank_empty', label: 'Canvas 100 % vierge', desc: 'Juste S0 (bâti) — liberté totale' },
  { id: 'ground_only', label: 'Bâti + rail de base', desc: 'Ligne de référence prête à équiper' },
  { id: 'arm_2r', label: 'Chaîne ouverte 2R', desc: '2 bras articulés (L₁, L₂ réglables)' },
  { id: 'arm_3r', label: 'Bras robotique 3R', desc: 'Épaule · Coude · Poignet (L₁, L₂, L₃)' },
  { id: 'motor_slider', label: 'Axe linéaire (glissière)', desc: 'Chariot motorisé course réglable' },
  { id: 'screw_nut', label: 'Actionneur Vis-Écrou', desc: 'Hélicoïdale pas p + anti-rotation' },
  { id: 'gear_pair', label: 'Train d’engrenage (2 roues)', desc: 'Rapport k = Z₁/Z₂ & dentures live' },
  { id: 'custom_4r', label: 'Quadrilatère 4R fermé', desc: 'Boucle fermée a, b, c, d paramétrique' },
];

interface SavedUserModel {
  id: string;
  name: string;
  savedAt: string;
  solidsCount: number;
  jointsCount: number;
  project: MechaProject;
}

interface ParametricModelerPanelProps {
  project: MechaProject;
  selectedSolidId: string | null;
  selectedJointId: string | null;
  snapGridMm: number;
  motionLaw: MotionLawKind;
  onChangeSnapGrid: (mm: number) => void;
  onChangeMotionLaw: (law: MotionLawKind) => void;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onLoadProject: (proj: MechaProject) => void;
  onSelectSolid: (id: string | null) => void;
  onSelectJoint: (id: string | null) => void;
  onClose?: () => void;
  onNotify: (msg: string) => void;
}

export const ParametricModelerPanel: React.FC<ParametricModelerPanelProps> = ({
  project,
  selectedSolidId,
  selectedJointId,
  snapGridMm,
  motionLaw,
  onChangeSnapGrid,
  onChangeMotionLaw,
  onUpdateProject,
  onLoadProject,
  onSelectSolid,
  onSelectJoint,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'wizard' | 'solids' | 'joints' | 'links' | 'params' | 'library' | 'terminal'>('solids');
  const [wizard, setWizard] = useState<WizardBuildParams>(DEFAULT_WIZARD_PARAMS);
  const [newParamName, setNewParamName] = useState('');
  const [newParamVal, setNewParamVal] = useState(50);

  const [savedModels, setSavedModels] = useState<SavedUserModel[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(SAVED_LIBRARY_KEY);
        if (raw) return JSON.parse(raw) as SavedUserModel[];
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_LIBRARY_KEY, JSON.stringify(savedModels.slice(0, 24)));
    } catch {
      // ignore
    }
  }, [savedModels]);

  const ensureGeneric = (p: MechaProject): MechaProject =>
    p.kinematics.preset === 'generic'
      ? p
      : { ...p, kinematics: { ...p.kinematics, preset: 'generic' } };

  const addSolid = () => {
    let idx = project.solids.length;
    while (project.solids.some((s) => s.id === `S${idx}`)) idx++;
    const id = `S${idx}`;
    const next: SolidClass = {
      id,
      name: `Solide ${idx}`,
      shortName: `S${idx}`,
      color: SOLID_PALETTE[idx % SOLID_PALETTE.length],
      isGround: false,
      material: 'Aluminium 6061-T6',
      massKg: 0.75,
      parts: [`Pièce ${idx}`],
      role: 'Solide mobile',
      graphPos: { x: 200 + (idx % 4) * 160, y: 180 + Math.floor(idx / 4) * 130 },
    };
    onUpdateProject((p) => ({
      ...ensureGeneric(p),
      solids: [...p.solids, next],
      updatedAt: new Date().toISOString(),
    }));
    onSelectSolid(id);
    onNotify(`Solide ${id} ajouté.`);
  };

  const addJointQuick = () => {
    const s1 = project.solids[0]?.id ?? 'S0';
    const s2 = project.solids[project.solids.length - 1]?.id ?? s1;
    let n = project.joints.length + 1;
    while (project.joints.some((j) => j.id === `L${n}`)) n++;
    const id = `L${n}`;
    const label = String.fromCharCode(65 + ((project.joints.length) % 26));
    const j = createJoint({
      id,
      name: `Pivot ${label}`,
      type: 'pivot',
      solid1: s1,
      solid2: s2 === s1 && project.solids[1] ? project.solids[1].id : s2,
      centerLabel: label,
      position: { x: (project.joints.length % 5) * 40 - 40, y: 20, z: 0 },
      axis: 'z',
    });
    onUpdateProject((p) => ({
      ...ensureGeneric(p),
      joints: [...p.joints, j],
      updatedAt: new Date().toISOString(),
    }));
    onSelectJoint(id);
    onNotify(`Liaison ${id} (${label}) ajoutée.`);
  };

  const addSegmentQuick = () => {
    const targetSolid = selectedSolidId || project.solids[1]?.id || project.solids[0]?.id || 'S0';
    const j0 = project.joints[0]?.position ?? { x: 0, y: 0, z: 0 };
    const j1 = project.joints[1]?.position ?? { x: j0.x + 60, y: j0.y, z: 0 };
    const seg: KinematicLinkSegment = {
      solidId: targetSolid,
      from: { ...j0 },
      to: { ...j1 },
      kind: 'bar',
      label: `${targetSolid}`,
    };
    onUpdateProject((p) => ({
      ...ensureGeneric(p),
      kinematics: { ...p.kinematics, preset: 'generic', segments: [...p.kinematics.segments, seg] },
      updatedAt: new Date().toISOString(),
    }));
  };

  const saveToLibrary = () => {
    const entry: SavedUserModel = {
      id: `usr-${Date.now()}`,
      name: project.name,
      savedAt: new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      solidsCount: project.solids.length,
      jointsCount: project.joints.length,
      project: JSON.parse(JSON.stringify(project)) as MechaProject,
    };
    setSavedModels((prev) => [entry, ...prev.filter((m) => m.name !== project.name)]);
    onNotify(`Modèle « ${project.name} » sauvegardé dans Mes Créations.`);
  };

  const activeJoint = project.joints.find((j) => j.id === selectedJointId) ?? project.joints[0] ?? null;

  return (
    <div className="rounded-2xl border border-cyan-500/35 bg-[#070d1b]/95 p-3.5 shadow-[0_0_32px_-12px_rgba(0,245,212,0.4)]">
      {/* HEADER */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#00F5D4]/15 text-[#00F5D4]">
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="text-xs font-bold text-white">Modeleur Paramétrique &amp; CAO Libre</div>
            <div className="font-mono text-[9px] text-slate-400">
              {project.solids.length} solides · {project.joints.length} liaisons · {project.kinematics.segments.length} segments · Mode{' '}
              <span className="text-[#00F5D4]">{project.kinematics.preset === 'generic' ? 'Libre' : `Preset (${project.kinematics.preset})`}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <label className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-300 sm:inline-flex">
            <span>Grille:</span>
            <select
              value={snapGridMm}
              onChange={(e) => onChangeSnapGrid(Number(e.target.value))}
              className="bg-transparent text-[#00F5D4] focus:outline-none"
            >
              <option value={0}>Libre</option>
              <option value={5}>5 mm</option>
              <option value={10}>10 mm</option>
              <option value={20}>20 mm</option>
            </select>
          </label>
          <button
            type="button"
            onClick={saveToLibrary}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
            title="Enregistrer dans ma bibliothèque locale"
          >
            <Save className="h-3 w-3" /> Sauver
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-800 p-1 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* TABS */}
      <div className="mb-3 flex flex-wrap gap-1">
        {[
          { id: 'wizard' as const, label: 'Assistant Créer', Icon: Wand2 },
          { id: 'solids' as const, label: `Solides (${project.solids.length})`, Icon: Boxes },
          { id: 'joints' as const, label: `Liaisons (${project.joints.length})`, Icon: GitCommitHorizontal },
          { id: 'links' as const, label: `Barres / Formes (${project.kinematics.segments.length})`, Icon: Ruler },
          { id: 'params' as const, label: 'Moteur & Cotes', Icon: SlidersHorizontal },
          { id: 'library' as const, label: `Mes Modèles (${savedModels.length})`, Icon: FolderOpen },
          { id: 'terminal' as const, label: 'Terminal', Icon: Terminal },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
              tab === t.id
                ? 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/50'
                : 'bg-slate-900/70 text-slate-400 hover:text-white'
            }`}
          >
            <t.Icon className="h-3 w-3" />
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: GUIDED FROM-SCRATCH WIZARD */}
      {tab === 'wizard' && (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[10px] text-slate-400">Nom de votre mécanisme</span>
              <input
                type="text"
                value={wizard.name}
                onChange={(e) => setWizard({ ...wizard, name: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-slate-400">Matériau par défaut</span>
              <select
                value={wizard.material}
                onChange={(e) => setWizard({ ...wizard, material: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-cyan-200"
              >
                {ENGINEERING_MATERIALS.map((m) => (
                  <option key={m.id} value={m.label}>{m.label} ({m.densityKgM3} kg/m³)</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {ARCHETYPES.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setWizard({ ...wizard, archetype: a.id })}
                className={`rounded-xl border p-2 text-left transition ${
                  wizard.archetype === a.id
                    ? 'border-[#00F5D4] bg-[#00F5D4]/12 text-white'
                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="text-[11px] font-bold">{a.label}</div>
                <div className="mt-0.5 text-[9px] text-slate-400">{a.desc}</div>
              </button>
            ))}
          </div>

          {/* Exact parametric sliders based on chosen archetype */}
          {wizard.archetype !== 'blank_empty' && wizard.archetype !== 'ground_only' && (
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3 sm:grid-cols-4">
              {(wizard.archetype === 'custom_4r') && (
                <NumField label="Entraxe bâti L₀ (mm)" value={wizard.l0} min={60} max={260} onChange={(v) => setWizard({ ...wizard, l0: v })} />
              )}
              {(wizard.archetype === 'arm_2r' || wizard.archetype === 'arm_3r' || wizard.archetype === 'custom_4r' || wizard.archetype === 'gear_pair') && (
                <NumField label={wizard.archetype === 'gear_pair' ? 'Taille pignon (mm)' : 'Longueur L₁ (mm)'} value={wizard.l1} min={25} max={180} onChange={(v) => setWizard({ ...wizard, l1: v })} />
              )}
              {(wizard.archetype === 'arm_2r' || wizard.archetype === 'arm_3r' || wizard.archetype === 'custom_4r') && (
                <NumField label="Longueur L₂ (mm)" value={wizard.l2} min={30} max={220} onChange={(v) => setWizard({ ...wizard, l2: v })} />
              )}
              {(wizard.archetype === 'arm_3r' || wizard.archetype === 'custom_4r') && (
                <NumField label="Longueur L₃ (mm)" value={wizard.l3} min={30} max={200} onChange={(v) => setWizard({ ...wizard, l3: v })} />
              )}
              {wizard.archetype === 'motor_slider' && (
                <NumField label="Course ± (mm)" value={wizard.strokeMm} min={25} max={160} onChange={(v) => setWizard({ ...wizard, strokeMm: v })} />
              )}
              {wizard.archetype === 'screw_nut' && (
                <NumField label="Pas vis p (mm/tr)" value={wizard.pitchMm} min={1} max={20} step={0.5} onChange={(v) => setWizard({ ...wizard, pitchMm: v })} />
              )}
              {wizard.archetype === 'gear_pair' && (
                <NumField label="Rapport Z₁/Z₂" value={wizard.gearRatio} min={0.25} max={2.5} step={0.05} onChange={(v) => setWizard({ ...wizard, gearRatio: v })} />
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const created = buildMechanismFromWizard(wizard);
                onLoadProject(created);
                onNotify(`Mécanisme « ${created.name} » créé en mode édition libre !`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110"
            >
              <Sparkles className="h-3.5 w-3.5" /> Créer &amp; ouvrir sur le canvas
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: SOLIDS MANAGER */}
      {tab === 'solids' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              Nommez vos classes d’équivalence, assignez couleurs, matériaux &amp; masses (kg).
            </span>
            <button
              type="button"
              onClick={addSolid}
              className="inline-flex items-center gap-1 rounded-lg bg-[#00F5D4] px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" /> Nouveau solide
            </button>
          </div>
          <div className="grid max-h-[240px] grid-cols-1 gap-2 overflow-y-auto pr-0.5 md:grid-cols-2">
            {project.solids.map((s) => (
              <div
                key={s.id}
                onClick={() => onSelectSolid(s.id)}
                className={`space-y-2 rounded-xl border p-2.5 text-xs transition ${
                  selectedSolidId === s.id
                    ? 'border-[#00F5D4]/70 bg-cyan-950/20'
                    : 'border-slate-800 bg-slate-950/70'
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={s.color}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        solids: p.solids.map((x) => (x.id === s.id ? { ...x, color: e.target.value } : x)),
                      }))
                    }
                    className="h-6 w-6 cursor-pointer rounded border border-slate-700 bg-transparent"
                  />
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                    {s.id}
                  </span>
                  <input
                    type="text"
                    value={s.name}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        solids: p.solids.map((x) =>
                          x.id === s.id ? { ...x, name: e.target.value, shortName: e.target.value.slice(0, 12) } : x
                        ),
                      }))
                    }
                    className="min-w-0 flex-1 rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white"
                  />
                  {!s.isGround && project.solids.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          solids: p.solids.filter((x) => x.id !== s.id),
                          joints: p.joints.filter((j) => j.solid1 !== s.id && j.solid2 !== s.id),
                          kinematics: {
                            ...p.kinematics,
                            preset: 'generic',
                            segments: p.kinematics.segments.filter((seg) => seg.solidId !== s.id),
                          },
                        }));
                      }}
                      className="text-slate-500 hover:text-rose-400"
                      title="Supprimer solide"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <select
                    value={s.material || 'Acier S235'}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        solids: p.solids.map((x) => (x.id === s.id ? { ...x, material: e.target.value } : x)),
                      }))
                    }
                    className="col-span-2 rounded border border-slate-800 bg-slate-900 px-1.5 py-1 text-slate-200"
                  >
                    {ENGINEERING_MATERIALS.map((m) => (
                      <option key={m.id} value={m.label}>{m.label}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step={0.1}
                    min={0.01}
                    value={s.massKg ?? 0.5}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        solids: p.solids.map((x) => (x.id === s.id ? { ...x, massKg: Number(e.target.value) } : x)),
                      }))
                    }
                    className="rounded border border-slate-800 bg-slate-900 px-1.5 py-1 font-mono text-white"
                    title="Masse (kg)"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: JOINTS ISO 3952 FULL INSPECTOR */}
      {tab === 'joints' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="space-y-1.5 md:col-span-5">
            <button
              type="button"
              data-guide-id="guide-cinematique-add-link"
              onClick={addJointQuick}
              className="flex w-full items-center justify-center gap-1 rounded-xl bg-[#00F5D4] px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter une liaison ISO 3952
            </button>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2">
              <div className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                <Boxes className="h-3 w-3" /> Bibliothèque (déterministe, sans clé API)
              </div>
              <div className="grid grid-cols-1 gap-1">
                {Object.entries(MECHANISM_LIBRARY).map(([key, make]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onUpdateProject(() => mechanismToMechaProject(make()));
                      onNotify(`Mécanisme « ${make().name} » chargé depuis la bibliothèque.`);
                    }}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-left text-[11px] text-slate-200 hover:border-[#00F5D4]"
                  >
                    <span className="font-mono font-bold text-[#00F5D4]">{make().name}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[200px] space-y-1 overflow-y-auto pr-0.5">
              {project.joints.map((j) => {
                const isDriven = project.kinematics.inputParam.drivenJointId === j.id;
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => onSelectJoint(j.id)}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] ${
                      activeJoint?.id === j.id
                        ? 'border-[#00F5D4] bg-cyan-950/30 text-white'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300'
                    }`}
                  >
                    <span className="truncate font-mono">
                      <strong>{j.id}</strong> ({j.centerLabel}) · {j.solid1}↔{j.solid2} · {j.type}
                    </span>
                    {isDriven && (
                      <span className="rounded bg-amber-400/20 px-1 font-mono text-[8px] font-bold text-amber-300">
                        MOTEUR
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs md:col-span-7">
            {!activeJoint ? (
              <div className="py-6 text-center text-slate-500">Aucune liaison — cliquez « Ajouter » ou posez-en une sur le canvas.</div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#00F5D4]">
                    {activeJoint.id} — {activeJoint.name}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          kinematics: {
                            ...p.kinematics,
                            preset: 'generic',
                            inputParam: { ...p.kinematics.inputParam, drivenJointId: activeJoint.id },
                          },
                        }))
                      }
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                        project.kinematics.inputParam.drivenJointId === activeJoint.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'border border-amber-400/40 text-amber-200 hover:bg-amber-400/15'
                      }`}
                    >
                      <Check className="h-3 w-3" /> Moteur
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.filter((x) => x.id !== activeJoint.id),
                        }))
                      }
                      className="rounded-lg border border-rose-500/40 px-2 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/20"
                    >
                      Suppr.
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <label className="text-[10px] text-slate-400">
                    Type ISO 3952
                    <select
                      value={activeJoint.type}
                      onChange={(e) => {
                        const nt = e.target.value as JointType;
                        const entry = JOINT_CATALOG[nt];
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.map((x) =>
                            x.id === activeJoint.id
                              ? { ...x, type: nt, ddl: entry.ddl, dof: entry.getDof(x.axis, x.secondaryAxis) }
                              : x
                          ),
                        }));
                      }}
                      className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-white"
                    >
                      {ALL_JOINT_TYPES.map((jt) => (
                        <option key={jt} value={jt}>{JOINT_CATALOG[jt].label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="text-[10px] text-slate-400">
                    Centre
                    <input
                      type="text"
                      value={activeJoint.centerLabel}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          joints: p.joints.map((x) => (x.id === activeJoint.id ? { ...x, centerLabel: e.target.value } : x)),
                        }))
                      }
                      className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </label>

                  <label className="text-[10px] text-slate-400">
                    Axe principal
                    <select
                      value={activeJoint.axis}
                      onChange={(e) => {
                        const ax = e.target.value as AxisName;
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.map((x) =>
                            x.id === activeJoint.id
                              ? { ...x, axis: ax, dof: JOINT_CATALOG[x.type].getDof(ax, x.secondaryAxis) }
                              : x
                          ),
                        }));
                      }}
                      className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-cyan-300"
                    >
                      {ALL_AXES.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </label>

                  <label className="text-[10px] text-slate-400">
                    Solide 1
                    <select
                      value={activeJoint.solid1}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.map((x) => (x.id === activeJoint.id ? { ...x, solid1: e.target.value } : x)),
                        }))
                      }
                      className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-white"
                    >
                      {project.solids.map((s) => (
                        <option key={s.id} value={s.id}>{s.id} ({s.shortName})</option>
                      ))}
                    </select>
                  </label>

                  <label className="text-[10px] text-slate-400">
                    Solide 2
                    <select
                      value={activeJoint.solid2}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.map((x) => (x.id === activeJoint.id ? { ...x, solid2: e.target.value } : x)),
                        }))
                      }
                      className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-white"
                    >
                      {project.solids.map((s) => (
                        <option key={s.id} value={s.id}>{s.id} ({s.shortName})</option>
                      ))}
                    </select>
                  </label>

                  {activeJoint.type === 'helicoidale' && (
                    <NumField
                      label="Pas p (mm/tr)"
                      value={activeJoint.pitchMm ?? 5}
                      min={0.5}
                      max={30}
                      step={0.5}
                      onChange={(v) =>
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.map((x) => (x.id === activeJoint.id ? { ...x, pitchMm: v } : x)),
                        }))
                      }
                    />
                  )}
                  {activeJoint.type === 'engrenage' && (
                    <NumField
                      label="Rapport k"
                      value={activeJoint.gearRatio ?? 0.5}
                      min={0.1}
                      max={5}
                      step={0.05}
                      onChange={(v) =>
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.map((x) => (x.id === activeJoint.id ? { ...x, gearRatio: v } : x)),
                        }))
                      }
                    />
                  )}
                </div>

                {/* Exact X / Y / Z coordinates */}
                <div className="grid grid-cols-3 gap-2">
                  {(['x', 'y', 'z'] as const).map((coord) => (
                    <NumField
                      key={coord}
                      label={`${coord.toUpperCase()} (mm)`}
                      value={Number(activeJoint.position[coord].toFixed(1))}
                      min={-400}
                      max={400}
                      step={snapGridMm || 1}
                      onChange={(v) =>
                        onUpdateProject((p) => ({
                          ...ensureGeneric(p),
                          joints: p.joints.map((x) =>
                            x.id === activeJoint.id ? { ...x, position: { ...x.position, [coord]: v } } : x
                          ),
                        }))
                      }
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: RIGID-BODY SEGMENTS / WHEELS / SCREWS / PISTONS */}
      {tab === 'links' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              Modelez la géométrie schématique : barres, roues dentées, vis, pistons, bâtis.
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const auto = autoGenerateSolidSegments(project);
                  onUpdateProject((p) => ({
                    ...ensureGeneric(p),
                    kinematics: { ...p.kinematics, preset: 'generic', segments: auto },
                  }));
                  onNotify(`${auto.length} barre(s) reliée(s) automatiquement entre vos liaisons.`);
                }}
                className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
              >
                Auto-relier liaisons
              </button>
              <button
                type="button"
                onClick={addSegmentQuick}
                className="inline-flex items-center gap-1 rounded-lg bg-[#00F5D4] px-2.5 py-1 text-[10px] font-bold text-slate-950"
              >
                <Plus className="h-3 w-3" /> Segment / Roue
              </button>
            </div>
          </div>

          <div className="max-h-[210px] space-y-1.5 overflow-y-auto pr-0.5 font-mono text-[10px]">
            {project.kinematics.segments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-slate-500">
                Aucun segment explicite (le solveur relie automatiquement les liaisons d’un même solide).
              </div>
            ) : (
              project.kinematics.segments.map((seg, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-1.5">
                  <select
                    value={seg.solidId}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...ensureGeneric(p),
                        kinematics: {
                          ...p.kinematics,
                          preset: 'generic',
                          segments: p.kinematics.segments.map((x, i) => (i === idx ? { ...x, solidId: e.target.value } : x)),
                        },
                      }))
                    }
                    className="col-span-2 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-cyan-300"
                  >
                    {project.solids.map((s) => (
                      <option key={s.id} value={s.id}>{s.id}</option>
                    ))}
                  </select>
                  <select
                    value={seg.kind || 'bar'}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...ensureGeneric(p),
                        kinematics: {
                          ...p.kinematics,
                          preset: 'generic',
                          segments: p.kinematics.segments.map((x, i) =>
                            i === idx ? { ...x, kind: e.target.value as KinematicLinkSegment['kind'] } : x
                          ),
                        },
                      }))
                    }
                    className="col-span-3 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-white"
                  >
                    {SEGMENT_KINDS.map((k) => (
                      <option key={k.id} value={k.id}>{k.label}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={Math.round(seg.from.x)}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...ensureGeneric(p),
                        kinematics: {
                          ...p.kinematics,
                          preset: 'generic',
                          segments: p.kinematics.segments.map((x, i) =>
                            i === idx ? { ...x, from: { ...x.from, x: Number(e.target.value) } } : x
                          ),
                        },
                      }))
                    }
                    className="col-span-1 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-white"
                    title="X1"
                  />
                  <input
                    type="number"
                    value={Math.round(seg.from.y)}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...ensureGeneric(p),
                        kinematics: {
                          ...p.kinematics,
                          preset: 'generic',
                          segments: p.kinematics.segments.map((x, i) =>
                            i === idx ? { ...x, from: { ...x.from, y: Number(e.target.value) } } : x
                          ),
                        },
                      }))
                    }
                    className="col-span-1 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-white"
                    title="Y1"
                  />
                  <input
                    type="number"
                    value={Math.round(seg.to.x)}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...ensureGeneric(p),
                        kinematics: {
                          ...p.kinematics,
                          preset: 'generic',
                          segments: p.kinematics.segments.map((x, i) =>
                            i === idx ? { ...x, to: { ...x.to, x: Number(e.target.value) } } : x
                          ),
                        },
                      }))
                    }
                    className="col-span-1 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-white"
                    title="X2"
                  />
                  <input
                    type="number"
                    value={Math.round(seg.to.y)}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...ensureGeneric(p),
                        kinematics: {
                          ...p.kinematics,
                          preset: 'generic',
                          segments: p.kinematics.segments.map((x, i) =>
                            i === idx ? { ...x, to: { ...x.to, y: Number(e.target.value) } } : x
                          ),
                        },
                      }))
                    }
                    className="col-span-1 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-white"
                    title="Y2"
                  />
                  <input
                    type="text"
                    value={seg.label ?? ''}
                    placeholder="label"
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        kinematics: {
                          ...p.kinematics,
                          segments: p.kinematics.segments.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                        },
                      }))
                    }
                    className="col-span-2 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-emerald-200"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject((p) => ({
                        ...ensureGeneric(p),
                        kinematics: {
                          ...p.kinematics,
                          preset: 'generic',
                          segments: p.kinematics.segments.filter((_, i) => i !== idx),
                        },
                      }))
                    }
                    className="col-span-1 flex justify-center text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ACTUATOR LAW & PARAMETRIC DIMENSIONS */}
      {tab === 'params' && (
        <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
              Loi de commande moteur
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'linear', label: 'Vitesse constante' },
                  { id: 'sinusoidal', label: 'Sinusoïdale douce' },
                  { id: 'trapezoidal', label: 'Trapèze vitesse' },
                  { id: 'poly345', label: 'Polynôme 3-4-5' },
                ] as const
              ).map((law) => (
                <button
                  key={law.id}
                  type="button"
                  onClick={() => onChangeMotionLaw(law.id)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                    motionLaw === law.id
                      ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  {law.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <NumField
                label="Min"
                value={project.kinematics.inputParam.min}
                min={-1440}
                max={1440}
                onChange={(v) =>
                  onUpdateProject((p) => ({
                    ...p,
                    kinematics: { ...p.kinematics, inputParam: { ...p.kinematics.inputParam, min: v } },
                  }))
                }
              />
              <NumField
                label="Max"
                value={project.kinematics.inputParam.max}
                min={-1440}
                max={1440}
                onChange={(v) =>
                  onUpdateProject((p) => ({
                    ...p,
                    kinematics: { ...p.kinematics, inputParam: { ...p.kinematics.inputParam, max: v } },
                  }))
                }
              />
              <label className="text-[10px] text-slate-400">
                Unité
                <input
                  type="text"
                  value={project.kinematics.inputParam.unit}
                  onChange={(e) =>
                    onUpdateProject((p) => ({
                      ...p,
                      kinematics: { ...p.kinematics, inputParam: { ...p.kinematics.inputParam, unit: e.target.value } },
                    }))
                  }
                  className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="font-mono text-[10px] font-bold uppercase text-cyan-300">
              Variables &amp; Cotes paramétriques
            </div>
            <div className="max-h-[120px] space-y-1.5 overflow-y-auto pr-1">
              {Object.entries(project.kinematics.dimensions).map(([k, val]) => (
                <div key={k} className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="w-20 truncate text-cyan-200">{k}</span>
                  <input
                    type="range"
                    min={Math.min(1, val * 0.25)}
                    max={Math.max(200, val * 2)}
                    step={val < 10 ? 0.5 : 1}
                    value={val}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        kinematics: {
                          ...p.kinematics,
                          dimensions: { ...p.kinematics.dimensions, [k]: Number(e.target.value) },
                        },
                      }))
                    }
                    className="flex-1 accent-[#00F5D4]"
                  />
                  <span className="w-14 text-right text-white">{val}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5 pt-1">
              <input
                type="text"
                placeholder="ex: L_bras"
                value={newParamName}
                onChange={(e) => setNewParamName(e.target.value)}
                className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-white"
              />
              <input
                type="number"
                value={newParamVal}
                onChange={(e) => setNewParamVal(Number(e.target.value))}
                className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-white"
              />
              <button
                type="button"
                onClick={() => {
                  const key = newParamName.trim();
                  if (!key) return;
                  onUpdateProject((p) => ({
                    ...p,
                    kinematics: {
                      ...p.kinematics,
                      dimensions: { ...p.kinematics.dimensions, [key]: newParamVal },
                    },
                  }));
                  setNewParamName('');
                }}
                className="rounded bg-cyan-400 px-2 py-1 text-[10px] font-bold text-slate-950"
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: USER SAVED CREATIONS LIBRARY */}
      {tab === 'library' && (
        <div className="space-y-2">
          {savedModels.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
              Aucun modèle sauvegardé. Cliquez sur « Sauver » en haut à droite pour archiver vos propres schémas ici (ou utilisez Multi-Work Cloud Supabase).
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {savedModels.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{m.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {m.solidsCount}S · {m.jointsCount}L · {m.savedAt}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadProject(JSON.parse(JSON.stringify(m.project)) as MechaProject);
                        onNotify(`Modèle « ${m.name} » chargé.`);
                      }}
                      className="rounded-lg bg-cyan-400/20 px-2 py-1 text-[10px] font-bold text-[#00F5D4] hover:bg-cyan-400/30"
                      title="Ouvrir"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSavedModels((prev) => prev.filter((x) => x.id !== m.id))}
                      className="rounded-lg p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: KINEMATIC TERMINAL BRIDGE (§3.3 UI) */}
      {tab === 'terminal' && (
        <KinematicTerminal onLoadModel={(p) => onUpdateProject(() => p)} />
      )}

    </div>
  );
};

const NumField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step = 1, onChange }) => (
  <label className="block text-[10px] text-slate-400">
    {label}
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
      className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white focus:border-cyan-400 focus:outline-none"
    />
  </label>
);
