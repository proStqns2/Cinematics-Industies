import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Compass, PenTool, Sliders, Wand2 } from 'lucide-react';
import type { JointType, MechaProject, WorkshopId } from '../../types/mecha';
import { JOINT_CATALOG } from '../../utils/mechanicalCalc';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';
import {
  DEFAULT_WIZARD_PARAMS,
  buildMechanismFromWizard,
  type WizardArchetype,
} from '../../engine/customMechanismSolver';

const FEATURED_JOINTS: JointType[] = [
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

const ARCHETYPE_OPTIONS: Array<{
  id: WizardArchetype;
  label: string;
  desc: string;
  formula: string;
}> = [
  { id: 'arm_2r', label: 'Bras articulé 2R', desc: '2 pivots planaires en série', formula: 'm = 2' },
  { id: 'arm_3r', label: 'Bras robot 3R', desc: '3 pivots + effecteur', formula: 'm = 3' },
  { id: 'motor_slider', label: 'Moteur-Coulisseau', desc: 'Rotation → Translation', formula: 'L₁ / L₂' },
  { id: 'custom_4r', label: '4 Barres plan', desc: 'Quadri-articulé fermé', formula: 'Grashof' },
  { id: 'screw_nut', label: 'Vérin Vis-Écrou', desc: 'Liaison hélicoïdale', formula: 'x = p·θ/2π' },
  { id: 'gear_pair', label: 'Train d’engrenages', desc: 'Réducteur 2 axes', formula: 'r = -Z₁/Z₂' },
];

interface HomeKinematicsToolsProps {
  onNavigate: (workshop: WorkshopId) => void;
  onOpenProject: (project: MechaProject, openBuilder?: boolean) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
}

export const HomeKinematicsTools: React.FC<HomeKinematicsToolsProps> = ({
  onNavigate,
  onOpenProject,
  onStartBlankBuilder,
}) => {
  const [hoveredJoint, setHoveredJoint] = useState<JointType>('pivot');
  const [quickArchetype, setQuickArchetype] = useState<WizardArchetype>('arm_2r');
  const [quickName, setQuickName] = useState('Mon Mécanisme');
  const [quickL1, setQuickL1] = useState(65);
  const [quickL2, setQuickL2] = useState(95);
  const [quickL3, setQuickL3] = useState(85);

  const activeJointMeta = JOINT_CATALOG[hoveredJoint];
  const handleCreateCustomParametric = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = quickName.trim() || 'Mon Mécanisme';
    const created = buildMechanismFromWizard({
      ...DEFAULT_WIZARD_PARAMS,
      name: safeName,
      archetype: quickArchetype,
      l1: quickL1,
      l2: quickL2,
      l3: quickL3,
    });
    onOpenProject(created, true);
  };

  return (
      <section className="relative border-b border-slate-800/80 bg-gradient-to-b from-[#060b16] to-[#040811] py-16">
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-8 px-5 sm:px-8 lg:grid-cols-12 lg:px-12">
          {/* Left: Quick Custom Parametric Mechanism Creator */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45 }}
            className="flex flex-col justify-between rounded-3xl border border-cyan-400/25 bg-[#081020]/95 p-6 shadow-[0_18px_50px_-24px_rgba(0,245,212,0.28)] lg:col-span-5 sm:p-7"
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200">
                <Sliders className="h-3 w-3" />
                GÉNÉRATEUR PARAMÉTRIQUE RAPIDE
              </div>
              <h3 className="mt-3 font-display text-2xl font-bold text-white">
                Configurez vos propres cotes
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">
                Saisissez le nom, le type de chaîne et les longueurs L₁, L₂, L₃ — SI-STUDIO construit votre schéma éditable instantanément.
              </p>

              <form onSubmit={handleCreateCustomParametric} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Nom de votre système
                  </label>
                  <input
                    type="text"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    placeholder="Ex : Actionneur portail, Presse verticale…"
                    className="h-10 w-full rounded-xl border border-slate-700 bg-[#050a14] px-3.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-[#00F5D4]"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Topologie de départ
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {ARCHETYPE_OPTIONS.map((opt) => {
                      const active = quickArchetype === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQuickArchetype(opt.id)}
                          className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                            active
                              ? 'border-[#00F5D4]/75 bg-[#00F5D4]/12 text-white'
                              : 'border-slate-800 bg-[#050a14]/80 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-bold">{opt.label}</span>
                            <span className="font-mono text-[9px] text-cyan-300">{opt.formula}</span>
                          </div>
                          <div className="mt-0.5 truncate text-[10.5px] text-slate-400">
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <label className="block rounded-xl border border-slate-800 bg-[#050a14]/80 p-2.5">
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>L₁</span>
                      <span className="font-bold text-white">{quickL1} mm</span>
                    </div>
                    <input
                      type="range"
                      min={25}
                      max={180}
                      value={quickL1}
                      onChange={(e) => setQuickL1(Number(e.target.value))}
                      className="mt-2 h-1.5 w-full accent-[#00F5D4] cursor-pointer"
                    />
                  </label>
                  <label className="block rounded-xl border border-slate-800 bg-[#050a14]/80 p-2.5">
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>L₂</span>
                      <span className="font-bold text-white">{quickL2} mm</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={220}
                      value={quickL2}
                      onChange={(e) => setQuickL2(Number(e.target.value))}
                      className="mt-2 h-1.5 w-full accent-sky-400 cursor-pointer"
                    />
                  </label>
                  <label className="block rounded-xl border border-slate-800 bg-[#050a14]/80 p-2.5">
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>L₃</span>
                      <span className="font-bold text-white">{quickL3} mm</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={200}
                      value={quickL3}
                      onChange={(e) => setQuickL3(Number(e.target.value))}
                      className="mt-2 h-1.5 w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="submit"
                    className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-4 text-xs font-bold text-slate-950 shadow-lg transition hover:brightness-105 cursor-pointer"
                  >
                    <Wand2 className="h-4 w-4" />
                    <span>Construire &amp; Éditer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartBlankBuilder()}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-white cursor-pointer"
                  >
                    <Compass className="h-4 w-4 text-[#00F5D4]" />
                    <span>Feuille vide</span>
                  </button>
                </div>
              </form>
            </div>
          </motion.div>

          {/* Right: Interactive 20 ISO 3952 Joint Picker (click any symbol to draw with it!) */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="flex flex-col justify-between rounded-3xl border border-slate-800/95 bg-[#080f1d]/95 p-6 lg:col-span-7 sm:p-7"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                    NORME NF EN ISO 3952 · PALETTE COMPLÈTE
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-bold text-white">
                    20 Liaisons normalisées prêtes à poser
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('joints')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-1.5 font-mono text-[10.5px] font-semibold text-slate-200 transition hover:border-amber-300/60 hover:text-white cursor-pointer"
                >
                  <span>Ouvrir les torseurs</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <p className="mt-1.5 text-sm text-slate-400">
                Survolez une liaison pour voir sa mobilité, ou cliquez dessus pour démarrer directement une feuille ISO vierge avec cet outil.
              </p>

              <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-5">
                {FEATURED_JOINTS.map((jt) => {
                  const meta = JOINT_CATALOG[jt];
                  const isActive = hoveredJoint === jt;
                  return (
                    <button
                      key={jt}
                      type="button"
                      onMouseEnter={() => setHoveredJoint(jt)}
                      onFocus={() => setHoveredJoint(jt)}
                      onClick={() => onStartBlankBuilder(jt)}
                      title={`Créer un schéma avec ${meta.label} (${meta.ddl} DDL)`}
                      className={`group flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 transition cursor-pointer ${
                        isActive
                          ? 'border-[#00F5D4]/75 bg-[#00F5D4]/10 shadow-[0_0_20px_-8px_rgba(0,245,212,0.5)]'
                          : 'border-slate-800/90 bg-[#050a14]/85 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex h-10 w-10 items-center justify-center">
                        <svg
                          viewBox="-26 -26 52 52"
                          className="h-9 w-9 overflow-visible"
                          aria-hidden="true"
                        >
                          <Iso3952Symbol
                            type={jt}
                            scale={0.78}
                            color1={isActive ? '#00F5D4' : '#38BDF8'}
                            color2={isActive ? '#FCD34D' : '#CBD5E1'}
                            highlighted={isActive}
                          />
                        </svg>
                      </div>
                      <span className="w-full truncate text-center font-mono text-[9.5px] font-medium text-slate-300 group-hover:text-white">
                        {meta.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Joint Spec Bar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#050a14] px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/10">
                  <svg viewBox="-26 -26 52 52" className="h-9 w-9" aria-hidden="true">
                    <Iso3952Symbol type={hoveredJoint} scale={0.82} color1="#00F5D4" color2="#FCD34D" highlighted />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold text-white">
                      {activeJointMeta.label}
                    </span>
                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                      {activeJointMeta.ddl} DDL · {activeJointMeta.inconnuesStatiques} incon. statiques
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {activeJointMeta.geometryDesc}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onStartBlankBuilder(hoveredJoint)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#00F5D4]/55 bg-[#00F5D4]/15 px-3.5 py-2 text-xs font-bold text-[#00F5D4] transition hover:bg-[#00F5D4]/25 cursor-pointer"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>Poser sur feuille vierge</span>
              </button>
            </div>
          </motion.div>
        </div>
      </section>


  );
};
