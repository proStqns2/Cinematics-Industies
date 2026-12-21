import { memo } from 'react';
import { Activity, ArrowRight, Boxes, Box, GitFork, Network, Sparkles } from 'lucide-react';
import type { MechaProject, JointType, WorkshopId } from '../../types/mecha';
import type { SparkStudioMode } from '../../components/workshops/CinematicsSparkWorkshop';
import { HomeHero } from './HomeHero';
import { HomeQuickStart } from './HomeQuickStart';
import { useHomeRuntime } from './HomeRuntimeContext';
import { SectionHeader, SurfaceCard } from './primitives';

interface HomePageProps {
  onNavigate: (workshop: WorkshopId) => void;
  onOpenProject: (project: MechaProject, openBuilder?: boolean) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
  onOpenSparkMode: (mode: SparkStudioMode) => void;
  onOpenArduinoStudio: () => void;
}

const WORKSHOPS = [
  { id: 'iso', title: 'Cinématique ISO 3952', eyebrow: 'MÉCANIQUE · ISO', text: 'Traceur normalisé, 20 liaisons, torseurs et solveurs de mobilité m et hyperstaticité h.', proof: '20 liaisons · 6 topologies paramétriques', action: 'Ouvrir l’atelier ISO', Icon: GitFork, run: (props: HomePageProps) => props.onStartBlankBuilder() },
  { id: 'spark', title: 'SI-Spark Studio IA', eyebrow: 'SYNTHÈSE MULTIMODALE', text: 'Du texte et du croquis vers des schémas ISO 3952, des modèles SysML et des architectures système.', proof: 'Entrée texte ou croquis · mode Forge', action: 'Lancer SI-Spark', Icon: Sparkles, run: (props: HomePageProps) => props.onOpenSparkMode('forge') },
  { id: 'sysml', title: 'SysML Studio + Copilot', eyebrow: 'INGÉNIERIE SYSTÈME', text: 'Sept vues REQ, BDD, IBD, STM, SEQ, UC et ACT avec matrice de traçabilité.', proof: '7 vues · matrice de traçabilité', action: 'Ouvrir SysML', Icon: Boxes, run: (props: HomePageProps) => props.onNavigate('sysml-home') },
  { id: 'design', title: 'System Design 2D & 3D', eyebrow: 'ARCHITECTURE', text: 'Topologies distribuées sur canevas React Flow et inspection spatiale WebGL avec Three.js.', proof: 'Canevas 2D · inspection 3D', action: 'Concevoir', Icon: Network, run: (props: HomePageProps) => props.onNavigate('system-design') },
  { id: 'cad-arduino', title: 'Modélisation paramétrique 3D', eyebrow: 'ADVANCED MODELING · PRO', text: 'Conception de solides CSG, inspection spatiale Three.js et flux direct vers l’IDE Pro 3D.', proof: 'Solides CSG · aperçu 3D', action: 'Ouvrir SI-CAD', Icon: Box, run: (props: HomePageProps) => props.onNavigate('si-cad') },
] as const;

function HomePageView(props: HomePageProps) {
  const { onNavigate, onOpenProject, onStartBlankBuilder, onOpenSparkMode, onOpenArduinoStudio } = props;
  // Align the "Preuve produit" badge with the redesigned hero default.
  const homeHeroOverride =
    import.meta.env.DEV ? new URLSearchParams(window.location.search).get('homeHero') : null;
  const enhancedLanding =
    homeHeroOverride === 'legacy'
      ? false
      : homeHeroOverride === 'v2'
        ? true
        : import.meta.env.VITE_HOME_HERO_V2 !== 'false';
  return (
    <div className="min-h-full bg-[var(--bg-void)] text-slate-100">
      <HomeHero onNavigate={onNavigate} onStartBlankBuilder={onStartBlankBuilder} onOpenSparkMode={onOpenSparkMode} onOpenArduinoStudio={onOpenArduinoStudio} />

        <section id="home-workshops" tabIndex={-1} aria-labelledby="home-workshops-title" className="px-5 py-20 sm:px-8 sm:py-24 lg:px-10 focus:outline-none">
          <div className="mx-auto max-w-7xl">
            <SectionHeader headingId="home-workshops-title" eyebrow="LES ATELIERS DE CRÉATION" title="Un espace précis pour chaque discipline" description="Cinq ateliers spécialisés, connectés par le même environnement de travail." />
            <div className="grid grid-cols-1 gap-5 md:grid-cols-6 md:gap-6">
              {WORKSHOPS.map(({ id, title, eyebrow, text, proof, action, Icon, run }, index) => (
                <SurfaceCard key={id} className={`group flex min-h-64 flex-col justify-between motion-reduce:transition-none ${index < 2 ? 'md:col-span-3' : 'md:col-span-2'}`}>
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-200"><Icon size={20} aria-hidden="true" /></span>
                      <span className="font-mono text-[10px] tracking-[0.16em] text-slate-400">{eyebrow}</span>
                    </div>
                    <h3 className="mt-5 font-display text-xl font-semibold tracking-tight text-slate-50">{title}</h3>
                    <p className="mt-2 max-w-prose text-sm leading-relaxed text-slate-300">{text}</p>
                    {enhancedLanding && <p className="mt-4 inline-flex rounded-md border border-cyan-300/15 bg-cyan-300/[.05] px-2.5 py-1.5 text-xs font-medium text-cyan-100">Preuve produit · {proof}</p>}
                  </div>
                  <button type="button" onClick={() => run(props)} className="mt-6 inline-flex min-h-10 w-fit items-center gap-2 text-sm font-semibold text-cyan-200 transition-transform duration-200 hover:translate-x-1 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 motion-reduce:transform-none motion-reduce:transition-none">
                    {action} <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </SurfaceCard>
              ))}
            </div>
          </div>
        </section>

        <HomeQuickStart onNavigate={onNavigate} onOpenProject={onOpenProject} onStartBlankBuilder={onStartBlankBuilder} />

      <footer className="border-t border-white/10 bg-[var(--bg-void)] px-5 py-8 text-xs text-slate-400 sm:px-8 lg:px-10">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div><div className="font-display text-sm font-semibold tracking-wide text-white">SI-STUDIO</div><div className="mt-1">Développement de RYAD YAZIDI</div></div>
          <nav aria-label="Liens directs" className="flex flex-wrap gap-x-5 gap-y-2">
            <button className="home-text-link" onClick={() => onNavigate('kinematics')}>Cinématique</button>
            <button className="home-text-link" onClick={() => onNavigate('sysml-home')}>SysML</button>
            <button className="home-text-link" onClick={() => onNavigate('system-design')}>System Design</button>
            <button className="home-text-link" onClick={() => onNavigate('si-cad')}>SI-CAD 3D</button>
            <button className="home-text-link" onClick={() => onOpenSparkMode('forge')}>SI-Spark IA</button>
          </nav>
          <HomeFooterStatus />
        </div>
      </footer>
    </div>
  );
}

function HomeFooterStatus() {
  const { backendHealth } = useHomeRuntime();
  const label = backendHealth.status === 'online' ? `API ${backendHealth.latencyMs ?? 0} ms` : backendHealth.status === 'checking' ? 'API en vérification' : 'API indisponible';
  return <span className="inline-flex items-center gap-2 font-mono text-[10px] text-slate-500"><Activity size={12} aria-hidden="true" />{label}</span>;
}

export const HomePage = memo(HomePageView);
