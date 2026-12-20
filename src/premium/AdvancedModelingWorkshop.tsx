import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { pageBackground } from '../shared/pageBackground';
import {
  ArrowLeft,
  Box,
  Code2,
  Cpu,
  Grid,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import { LatticeLoader } from '../components/ui/LatticeLoader';
import { ProWorkstationShell } from '../shared/ui/ProWorkstationShell';
import './advanced-modeling-dock.css';
import { idePartsToNativeCadScene } from '../core/simlab/ideCadExport';
import type { CadFeaturePart } from './si-cad/siCadSchema';

const SiSystemsStudio = lazy(() =>
  import('./si-systems/SiSystemsStudio').then((m) => ({ default: m.SiSystemsStudio }))
);
const SiCadStudio = lazy(() =>
  import('./si-cad/SiCadStudio').then((m) => ({ default: m.SiCadStudio }))
);
const IdePro3DStudio = lazy(() =>
  import('./ide-pro-3d/IdePro3DStudio').then((m) => ({ default: m.IdePro3DStudio }))
);
const GodotWebLauncher = lazy(() =>
  import('./godot/GodotWebLauncher').then((m) => ({ default: m.GodotWebLauncher }))
);
export type AdvancedModelingTab = 'sicad' | 'simlab' | 'ide3d' | 'arduino';

interface AdvancedModelingWorkshopProps {
  activeProject: MechaProject;
  geminiConfig: GeminiConfig;
  requestedTab?: AdvancedModelingTab;
  requestedTabToken?: number;
  onSyncToStudioProject: (project: MechaProject, target: 'kinematics' | 'sysml-bdd') => void;
  onOpenSpark: () => void;
  onGoHome: () => void;
  onOpenKinematics?: () => void;
  onNotify: (msg: string) => void;
}

interface PremiumStatusSnap {
  service?: string;
  dotnetRunnerConfigured?: boolean;
  rustCadConfigured?: boolean;
  phoenixWsConfigured?: boolean;
  configuredProviders?: number;
  totalProviders?: number;
}

/**
 * Dedicated top-level PRO Workspace: ADVANCED MODELING
 * Completely separated from SI-Spark — linear/bricelab.dev obsidian architectural framing
 * housing SI-CAD (Parametric 3D + 2D Sketcher + BVH-CSG + ISO Hole Wizard)
 * and IDE Pro 3D (C# AST + BVH-CSG + Three.js + GLSL).
 */
export const AdvancedModelingWorkshop: React.FC<AdvancedModelingWorkshopProps> = ({
  activeProject,
  geminiConfig,
  requestedTab = 'sicad',
  requestedTabToken = 0,
  onSyncToStudioProject,
  onOpenSpark,
  onGoHome,
  onOpenKinematics,
  onNotify,
}) => {
  const [tab, setTab] = useState<AdvancedModelingTab>(requestedTab);
  const [wireframeGrid, setWireframeGrid] = useState(true);
  const [status, setStatus] = useState<PremiumStatusSnap | null>(null);

  useEffect(() => {
    setTab(requestedTab);
  }, [requestedTab, requestedTabToken]);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/premium/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setStatus(data as PremiumStatusSnap);
      })
      .catch(() => {
        // Offline local analytical mode remains active
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSendFromIdeToCad = useCallback(
    (parts: CadFeaturePart[], label: string) => {
      let nativeScene;
      try { nativeScene = idePartsToNativeCadScene(parts, label); }
      catch (error) { onNotify(`Export SI-CAD refusé : ${error instanceof Error ? error.message : 'scène native invalide.'}`); return; }
      const blob = new Blob([JSON.stringify(nativeScene, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `${label.replace(/[^\p{L}\p{N}._-]/gu, '-')}-si-cad.sicad.json`; anchor.click(); URL.revokeObjectURL(url);
      onNotify(`Scène .sicad.json native validée, avec ${nativeScene.objects.length} mesh(es). Ouvrez SI-CAD géométrique et importez ce fichier.`);
    },
    [onNotify]
  );

  if (tab === 'arduino') {
    return (
      <main aria-label="Arduino Studio" className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05080c] px-6 text-center text-white">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_48%,rgba(16,185,129,.09),transparent_52%)]" />
        <div className="relative z-10">
          <h1 className="font-display text-4xl font-semibold tracking-wide text-emerald-50 drop-shadow-[0_0_22px_rgba(16,185,129,.22)] sm:text-5xl">قيد الصيانة</h1>
          <p className="mt-3 font-mono text-xs text-emerald-200/70">Arduino Studio · en maintenance</p>
        </div>
      </main>
    );
  }

  return (
    <ProWorkstationShell workstation="cad">
      <div className="am-shell relative min-h-full w-full overflow-x-hidden text-slate-100" data-active-engine={tab} style={pageBackground('/backgrounds/bg-advanced-modeling.png')}>
      {/* Subtle architectural deep-tech radial halo */}
      <div aria-hidden="true" className="am-atmosphere" />

      {/* Toggleable bricelab.dev wireframe drafting grid */}
      {wireframeGrid && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      )}

      <div className="am-frame">
        {/* Product identity, active document, and engine navigation */}
        <header className="am-command-bar am-topbar rounded-2xl border border-white/[0.08] bg-[#060912]/88 px-4 py-3 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)] backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Brand & Breadcrumb */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.03] text-slate-300 transition hover:border-[#00F0FF]/45 hover:text-white cursor-pointer"
                title="Retour à l'accueil SI-STUDIO"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#00F0FF]/35 bg-gradient-to-br from-[#00F0FF]/18 via-[#0A1128] to-[#7000FF]/25 text-[#00F0FF] shadow-[0_0_24px_-8px_rgba(0,240,255,0.65)]">
                  <Layers className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                      <span className="bg-gradient-to-r from-[#00F0FF] to-[#a78bfa] bg-clip-text text-transparent">{tab === 'simlab' ? 'SI-Systems' : 'Advanced Modeling'}</span>
                    </h1>
                    <span className="rounded-md border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-1.5 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-[0.18em] text-[#00F0FF]">
                      PRO SUITE
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-slate-400">
                    SI-CAD · SI-Systems · IDE Pro 3D · calcul local
                  </p>
                </div>
              </div>
            </div>

            {/* Clean Dual Workspace Switcher */}
            <nav className="am-engine-tabs flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-black/55 p-1 font-mono text-[11px]" aria-label="Moteurs Advanced Modeling">
              <button
                type="button"
                aria-pressed={tab === 'sicad'}
                onClick={() => setTab('sicad')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold transition cursor-pointer ${
                  tab === 'sicad'
                    ? 'bg-gradient-to-r from-[#00F0FF]/22 to-[#00b4d8]/15 text-white ring-1 ring-[#00F0FF]/55 shadow-[0_0_20px_-8px_rgba(0,240,255,0.75)]'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Box className={`h-3.5 w-3.5 ${tab === 'sicad' ? 'text-[#00F0FF]' : ''}`} />
                <span>01 · SI-CAD</span>
              </button>
              <button
                type="button"
                aria-pressed={tab === 'simlab'}
                onClick={() => setTab('simlab')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold transition cursor-pointer ${
                  tab === 'simlab'
                    ? 'bg-gradient-to-r from-[#00F0FF]/22 to-[#00b4d8]/15 text-white ring-1 ring-[#00F0FF]/55 shadow-[0_0_20px_-8px_rgba(0,240,255,0.75)]'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Box className={`h-3.5 w-3.5 ${tab === 'simlab' ? 'text-[#00F0FF]' : ''}`} />
                <span>02 · SI-Systems</span>
              </button>
              <button
                type="button"
                aria-pressed={tab === 'ide3d'}
                onClick={() => setTab('ide3d')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold transition cursor-pointer ${
                  tab === 'ide3d'
                    ? 'bg-gradient-to-r from-[#7000FF]/30 to-[#00F0FF]/15 text-white ring-1 ring-violet-400/55 shadow-[0_0_20px_-8px_rgba(112,0,255,0.75)]'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Code2 className={`h-3.5 w-3.5 ${tab === 'ide3d' ? 'text-violet-300' : ''}`} />
                <span>03 · IDE Pro 3D</span>
              </button>
            </nav>

            {/* Right Telemetry & Controls */}
            <div className="am-telemetry-controls flex flex-wrap items-center gap-2 font-mono text-[9.5px]">
              {tab === 'simlab' && <Suspense fallback={<span className="text-[8px] text-slate-500">Godot…</span>}><GodotWebLauncher /></Suspense>}
              <span className="hidden items-center gap-1.5 rounded-lg border border-white/[0.08] bg-black/45 px-2.5 py-1.5 text-slate-300 xl:inline-flex">
                <Cpu className="h-3 w-3 text-[#00F0FF]" />
                <span>BVH-CSG</span>
                <span className="text-slate-600">·</span>
                <span className={status ? 'text-emerald-300' : 'text-amber-300'}>
                  {status ? 'API v1 OK' : 'Local'}
                </span>
                {status?.dotnetRunnerConfigured && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-violet-300">.NET ON</span>
                  </>
                )}
              </span>

              <button
                type="button"
                onClick={() => setWireframeGrid((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 transition cursor-pointer ${
                  wireframeGrid
                    ? 'border-[#00F0FF]/35 bg-[#00F0FF]/10 text-[#00F0FF]'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-white'
                }`}
                title="Basculer la grille architecturale (Obsidian / Wireframe)"
              >
                <Grid className="h-3 w-3" />
                <span className="hidden sm:inline">{wireframeGrid ? 'GRILLE' : 'SOLIDE'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenSpark}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 font-semibold text-emerald-200 transition hover:bg-emerald-500/20 cursor-pointer"
                title="Ouvrir la Forge IA SI-Spark (espace séparé)"
              >
                <Sparkles className="h-3 w-3" />
                <span>SI-Spark</span>
              </button>
            </div>
          </div>

          {/* Discrete capability micro-bar */}
          <div className="am-microbar mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2 font-mono text-[9.5px] text-slate-500">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 text-slate-300">
                <ShieldCheck className="h-3 w-3 text-[#00F0FF]" />
                {tab === 'simlab'
                  ? 'SI-SYSTEMS · IDE 3D · C# AST local restreint · GLSL compilé WebGL · runtimes externes non activés'
                  : tab === 'sicad'
                    ? 'SI-CAD · Assemblages multi-pièces · géométrie paramétrique · contraintes à vérifier'
                    : 'Mode IDE Procédural 3D — Éditeur natif 0ms + Monaco, AST C# zéro-eval, Booléens CSG en code, Validation GLSL WebGL, GLB/STL/OBJ, export natif .sicad.json → SI-CAD principal'}
              </span>
            </div>
            <span className="hidden text-slate-500 md:inline">
              SI-STUDIO · Développement de RYAD YAZIDI
            </span>
          </div>
        </header>

        {/* ═══ ACTIVE ENGINE CANVAS ═══ */}
        <main className="am-canvas-stage am-stage" aria-label={tab === 'simlab' ? 'Atelier SI-Systems' : tab === 'sicad' ? 'Atelier SI-CAD' : tab === 'ide3d' ? 'Atelier IDE Pro 3D' : 'Atelier Arduino Studio'}>
          <div className="am-stage-frame">
            <span className="am-hud am-hud-tl" aria-hidden="true" />
            <span className="am-hud am-hud-tr" aria-hidden="true" />
            <span className="am-hud am-hud-bl" aria-hidden="true" />
            <span className="am-hud am-hud-br" aria-hidden="true" />
          <Suspense
            fallback={
              <div className="flex min-h-[540px] flex-col items-center justify-center gap-3 rounded-2xl border border-white/[0.08] bg-[#050811]/90 p-10 text-[#00F0FF]">
                <LatticeLoader
                  label={tab === 'simlab' ? 'Initialisation SI-Systems · IDE de programmation 3D' : tab === 'sicad' ? 'Initialisation SI-CAD · assemblage paramétrique' : 'Initialisation IDE Pro 3D & shaders GLSL'}
                  pattern={tab === 'simlab' || tab === 'sicad' ? 'sweep' : 'orbit'}
                  grid={4}
                  cellSize={6}
                  gap={3}
                  fontSize={14}
                  color="#00F0FF"
                  glow
                />
              </div>
            }
          >
            {tab === 'simlab' ? (
              <SiSystemsStudio activeProject={activeProject} onNotify={onNotify} onOpenCad={() => setTab('sicad')} onOpenKinematics={onOpenKinematics} />
            ) : tab === 'sicad' ? (
              <SiCadStudio
                activeProject={activeProject}
                geminiConfig={geminiConfig}
                incomingHandoff={null}
                onSyncToStudioProject={onSyncToStudioProject}
                onNotify={onNotify}
              />
            ) : (
              <IdePro3DStudio
                geminiConfig={geminiConfig}
                onSendToSiCad={handleSendFromIdeToCad}
                onNotify={onNotify}
              />
            )}
          </Suspense>
          </div>
          <footer className="am-statusbar">
            <span className="am-status-group">
              <span className="am-status-dot" aria-hidden="true" />
              <span>
                {tab === 'simlab'
                  ? 'SI-SYSTEMS'
                  : tab === 'sicad'
                    ? 'SI-CAD'
                    : tab === 'ide3d'
                      ? 'IDE PRO 3D'
                      : 'ARDUINO'}
              </span>
              <span className="text-slate-600">·</span>
              <span>{status ? 'API v1 OK' : 'Local'}</span>
            </span>
            <span className="am-status-group">
              <span className="text-slate-500">SI-STUDIO · Développement de RYAD YAZIDI</span>
            </span>
          </footer>
        </main>
      </div>
      </div>
    </ProWorkstationShell>
  );
};

export default AdvancedModelingWorkshop;
