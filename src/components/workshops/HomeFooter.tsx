import React from 'react';
import type { WorkshopId } from '../../types/mecha';
import type { BackendHealthSnapshot } from '../TopNavHeader';
import type { SparkStudioMode } from './CinematicsSparkWorkshop';

interface HomeFooterProps {
  backendHealth?: BackendHealthSnapshot;
  onNavigate: (workshop: WorkshopId) => void;
  onOpenSparkMode?: (mode: SparkStudioMode) => void;
  onOpenArduinoStudio?: () => void;
}

export const HomeFooter: React.FC<HomeFooterProps> = ({
  backendHealth,
  onNavigate,
  onOpenSparkMode,
  onOpenArduinoStudio,
}) => {
  const apiOnline = backendHealth?.status === 'online';
  const totalProviders = backendHealth?.totalProviders ?? 14;
  const configuredProviders = backendHealth?.configuredProviders ?? 0;

  return (
      <footer className="border-t border-white/[0.08] bg-[#030508] py-12 text-xs text-slate-400">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/brand-logo-gold.png"
                  alt="SI-STUDIO"
                  className="h-8 w-8 rounded-xl border border-white/12 bg-[#060912] p-1 object-contain"
                />
                <div>
                  <div className="font-display text-sm font-bold tracking-wider text-white">
                    SI-<span className="text-[#00F0FF]">STUDIO</span>
                  </div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-slate-500">
                    RYAD YAZIDI
                  </div>
                </div>
              </div>
              <p className="text-[11.5px] leading-relaxed text-slate-500">
                Suite d’ingénierie unifiée : Cinématique ISO 3952, MBSE SysML, System Design 2D/3D, Advanced Modeling (SI-CAD, IDE Pro 3D &amp; Arduino Studio) et SI-Spark IA.
              </p>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.2em] text-slate-300">
                Advanced Modeling
              </div>
              <button type="button" onClick={() => onOpenSparkMode ? onOpenSparkMode('sicad') : onNavigate('modeling')} className="block hover:text-[#00F0FF] cursor-pointer">
                SI-CAD 3D (Esquisse &amp; BVH-CSG)
              </button>
              <button type="button" onClick={() => onOpenSparkMode ? onOpenSparkMode('ide3d') : onNavigate('modeling')} className="block hover:text-violet-300 cursor-pointer">
                IDE Pro 3D (C# / GLSL / Three.js)
              </button>
              <button type="button" onClick={() => (onOpenArduinoStudio ? onOpenArduinoStudio() : onNavigate('modeling'))} className="block hover:text-emerald-300 cursor-pointer">
                Arduino Studio · Arduino Spark
              </button>
              <button type="button" onClick={() => onNavigate('export')} className="block hover:text-white cursor-pointer">
                Export STEP, GLB, STL, OBJ, BOM
              </button>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.2em] text-slate-300">
                Ingénierie &amp; Forge IA
              </div>
              <button type="button" onClick={() => onNavigate('kinematics')} className="block hover:text-white cursor-pointer">
                Schéma Cinématique ISO 3952
              </button>
              <button type="button" onClick={() => onNavigate('sysml-home')} className="block hover:text-white cursor-pointer">
                Suite SysML (7 diagrammes)
              </button>
              <button type="button" onClick={() => onNavigate('system-design')} className="block hover:text-white cursor-pointer">
                System Design 2D &amp; 3D WebGL
              </button>
              <button type="button" onClick={() => (onOpenSparkMode ? onOpenSparkMode('forge') : onNavigate('spark'))} className="block hover:text-emerald-300 cursor-pointer">
                SI-Spark · Doom Sanctum IA
              </button>
            </div>

            <div className="space-y-2 font-mono text-[10.5px]">
              <div className="text-[9.5px] font-bold uppercase tracking-[0.2em] text-slate-300">
                Télémétrie Noyau
              </div>
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${apiOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span className={apiOnline ? 'text-emerald-300' : 'text-amber-300'}>
                  {apiOnline ? `Express 5 · ${backendHealth?.latencyMs ?? 0} ms` : 'Moteur local actif'}
                </span>
              </div>
              <div className="text-slate-500">React 19 · Vite 6 · Three.js 0.187</div>
              <div className="text-slate-500">three-bvh-csg · Zod 4 · Effect 4</div>
              <div className="text-slate-500">Providers LLM : {configuredProviders}/{totalProviders}</div>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-5 font-mono text-[10px] text-slate-500">
            <span>© {new Date().getFullYear()} SI-STUDIO · Développement de RYAD YAZIDI</span>
            <span>Création directe · Zéro démo imposée · 60 FPS</span>
          </div>
        </div>
      </footer>
  );
};
