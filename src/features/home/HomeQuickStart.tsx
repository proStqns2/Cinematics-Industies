import { memo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, GitFork, PenTool, Wrench } from 'lucide-react';
import type { JointType, MechaProject, WorkshopId } from '../../types/mecha';
import { DEFAULT_WIZARD_PARAMS, buildMechanismFromWizard, type WizardArchetype } from '../../engine/customMechanismSolver';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';
import { JOINT_CATALOG } from '../../utils/mechanicalCalc';
import { ActionButton, SectionHeader, SurfaceCard } from './primitives';

interface HomeQuickStartProps {
  onNavigate: (workshop: WorkshopId) => void;
  onOpenProject: (project: MechaProject, openBuilder?: boolean) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
}

const JOINTS: JointType[] = [
  'pivot', 'glissiere', 'helicoidale', 'pivot_glissant', 'rotule',
  'rotule_doigt', 'appui_plan', 'lineaire_annulaire', 'lineaire_rectiligne', 'ponctuelle',
  'engrenage', 'encastrement', 'courroie_poulie', 'chaine_pignon', 'came_galet',
  'cremaillere', 'cardan', 'ressort', 'amortisseur', 'verin',
];

const TOPOLOGIES: Array<{ id: WizardArchetype; label: string }> = [
  { id: 'arm_2r', label: 'Bras articulé 2R' },
  { id: 'arm_3r', label: 'Robot 3R' },
  { id: 'motor_slider', label: 'Moteur-Coulisseau' },
  { id: 'custom_4r', label: '4 Barres plan' },
  { id: 'screw_nut', label: 'Vérin Vis-Écrou' },
  { id: 'gear_pair', label: 'Train d’engrenages' },
];

function HomeQuickStartView({ onNavigate, onOpenProject, onStartBlankBuilder }: HomeQuickStartProps) {
  const enhancedLanding = import.meta.env.VITE_HOME_HERO_V2 === 'true'
    || (import.meta.env.DEV && new URLSearchParams(window.location.search).get('homeHero') === 'v2');
  const [topology, setTopology] = useState<WizardArchetype>('arm_2r');
  const [systemName, setSystemName] = useState('Mon mécanisme');
  const [lengths, setLengths] = useState([65, 95, 85]);
  const [hoveredJoint, setHoveredJoint] = useState<JointType>('pivot');

  const createParametricSystem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const model = buildMechanismFromWizard({
      ...DEFAULT_WIZARD_PARAMS,
      name: systemName.trim() || 'Mon mécanisme',
      archetype: topology,
      l1: lengths[0],
      l2: lengths[1],
      l3: lengths[2],
    });
    onOpenProject(model, true);
  };

  return (
    <section aria-labelledby="home-start-title" className="border-y border-white/5 bg-slate-950/30 px-5 py-20 sm:px-8 sm:py-24 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <SectionHeader headingId="home-start-title" eyebrow="DÉMARRAGE INSTANTANÉ" title="Du premier paramètre au schéma ISO" description="Composez un mécanisme paramétrique ou commencez avec une liaison normalisée." />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <SurfaceCard className="lg:col-span-5">
            <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-200"><Wrench size={14} aria-hidden="true" /> Générateur paramétrique</div>
            <h3 className="mt-3 font-display text-xl font-semibold text-white">Configurez un système</h3>
            <form className="mt-5 space-y-5" onSubmit={createParametricSystem}>
              <label className="block text-sm font-medium text-slate-200">Nom du système
                <input value={systemName} onChange={(event) => setSystemName(event.target.value)} maxLength={80} className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-slate-950 px-3 text-sm text-white outline-none focus:border-cyan-300" />
              </label>
              <label className="block text-sm font-medium text-slate-200">Topologie
                <select value={topology} onChange={(event) => setTopology(event.target.value as WizardArchetype)} className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-slate-950 px-3 text-sm text-white outline-none focus:border-cyan-300">
                  {TOPOLOGIES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-3 gap-3">
                {lengths.map((length, index) => <label key={index} className="rounded-lg border border-white/10 bg-slate-950/70 p-3 font-mono text-xs text-slate-300">L<sub>{index + 1}</sub> <span className="float-right text-white tabular-nums">{length} mm</span>
                  <input aria-label={`Longueur L${index + 1}`} type="range" min="25" max={index === 1 ? 220 : 180} value={length} onChange={(event) => setLengths((current) => current.map((item, itemIndex) => itemIndex === index ? Number(event.target.value) : item))} className="mt-3 block w-full accent-cyan-300" />
                </label>)}
              </div>
              <ActionButton type="submit" variant="primary" className="w-full" icon={<PenTool size={15} aria-hidden="true" />} trailing={<ArrowRight size={15} aria-hidden="true" />}>Générer le schéma</ActionButton>
            </form>
          </SurfaceCard>

          <SurfaceCard className="lg:col-span-7">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-amber-300">NORME NF EN ISO 3952</div><h3 className="mt-2 font-display text-xl font-semibold text-white">20 liaisons normalisées</h3></div>
              <ActionButton variant="quiet" className="min-h-9 px-2 text-xs" onClick={() => onNavigate('joints')} trailing={<ArrowRight size={13} aria-hidden="true" />}>Voir le catalogue</ActionButton>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">{enhancedLanding ? 'Chaque tuile affiche le nom complet et le degré de liberté. Touchez ou activez au clavier une liaison pour créer un mécanisme préconfiguré.' : 'Survolez une liaison pour consulter son degré de liberté; sélectionnez-la pour démarrer une feuille avec l’outil choisi.'}</p>
            <div className={`mt-5 grid gap-2 ${enhancedLanding ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5' : 'grid-cols-4 sm:grid-cols-5 sm:gap-3'}`}>
              {JOINTS.map((joint) => {
                const meta = JOINT_CATALOG[joint];
                const active = hoveredJoint === joint;
                return <button key={joint} type="button" onMouseEnter={() => setHoveredJoint(joint)} onFocus={() => setHoveredJoint(joint)} onClick={() => onStartBlankBuilder(joint)} title={`${meta.label} · ${meta.ddl} DDL`} className={`group flex border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 motion-reduce:transform-none motion-reduce:transition-none ${enhancedLanding ? 'min-h-[82px] min-w-0 flex-col items-start justify-between gap-1.5 rounded-xl px-3 py-2.5 text-left' : 'min-h-20 flex-col items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-center transition-transform duration-200 hover:-translate-y-0.5'} ${active ? 'border-cyan-300/60 bg-cyan-300/10' : 'border-white/10 bg-slate-950/70 hover:border-cyan-300/35'}`}>
                  {enhancedLanding ? <span className="flex w-full items-center justify-between gap-2"><svg viewBox="-26 -26 52 52" className="h-7 w-7 shrink-0" aria-hidden="true"><Iso3952Symbol type={joint} scale={0.72} color1={active ? '#38BDF8' : '#94A3B8'} color2={active ? '#F59E0B' : '#CBD5E1'} highlighted={active} /></svg><span className="shrink-0 rounded bg-white/[.06] px-1.5 py-1 font-mono text-[9px] text-cyan-100">{meta.ddl} ddl</span></span> : <svg viewBox="-26 -26 52 52" className="h-8 w-8 shrink-0" aria-hidden="true"><Iso3952Symbol type={joint} scale={0.72} color1={active ? '#38BDF8' : '#94A3B8'} color2={active ? '#F59E0B' : '#CBD5E1'} highlighted={active} /></svg>}
                  <span className={`${enhancedLanding ? 'w-full text-left text-[11px] leading-snug hyphens-auto' : 'w-full truncate text-[10px]'} text-slate-300`}>{meta.label}</span>
                </button>;
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-sm">
              <div><span className="text-slate-400">Sélection</span><span className="ml-2 font-semibold text-white">{JOINT_CATALOG[hoveredJoint].label}</span><span className="ml-2 font-mono text-xs text-cyan-200">{JOINT_CATALOG[hoveredJoint].ddl} DDL</span></div>
              <ActionButton variant="secondary" className="min-h-9 px-3 text-xs" onClick={() => onStartBlankBuilder(hoveredJoint)} trailing={<ArrowRight size={13} aria-hidden="true" />}>Créer avec cette liaison</ActionButton>
            </div>
          </SurfaceCard>
        </div>
      </div>
    </section>
  );
}

export const HomeQuickStart = memo(HomeQuickStartView);
