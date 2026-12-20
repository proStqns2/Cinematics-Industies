import React from 'react';
import { AlertTriangle, Code2, Layers3, ShieldCheck } from 'lucide-react';
import { SiSystemsWorkbench } from './SiSystemsWorkbench';
import type { MechaProject } from '../../types/mecha';

interface SiSystemsStudioProps {
  onNotify: (message: string) => void;
  activeProject: MechaProject;
  onOpenCad?: () => void;
  onOpenKinematics?: () => void;
}

/** SI-Systems in-app shell; this route owns its scene model and execution gateway. */
export const SiSystemsStudio: React.FC<SiSystemsStudioProps> = ({ onNotify, activeProject, onOpenCad, onOpenKinematics }) => (
  <section className="space-y-3 text-slate-100" aria-label="SI-Systems IDE 3D et simulation">
    <header className="rounded-2xl border border-cyan-300/20 bg-[#050a12]/90 px-4 py-3 shadow-[0_18px_48px_-24px_rgba(0,240,255,0.35)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-300/30 bg-cyan-300/10 text-cyan-200"><Layers3 className="h-5 w-5" /></span>
          <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold tracking-tight text-white">SI-Systems</h2><span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-cyan-100">3D Engineering IDE · phase 2</span></div><p className="mt-0.5 text-xs text-slate-400">IDE TypeScript/JavaScript, scène canonique, inspection, viewport Three.js et dynamique rigide Rapier</p></div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-300/[0.07] px-2.5 py-1 font-mono text-[10px] text-emerald-200"><ShieldCheck className="h-3.5 w-3.5" /> JS / TS browser adapters</span>
      </div>
      <div className="mt-3 grid gap-2 border-t border-white/[0.07] pt-3 sm:grid-cols-2 lg:grid-cols-5">
        <Capability name="JavaScript" status="Worker + iframe opaque + CSP · scène" />
        <Capability name="TypeScript" status="Transpilation worker + exécution isolée · mono-fichier" />
        <Capability name="GLSL" status="Compilation WebGL dans IDE Pro 3D, pas encore reliée à cette scène" muted />
        <Capability name="Rapier 3D" status="WASM lazy · Worker · pas fixe 1/60 s" />
        <Capability name="C# · Python · GDScript · WGSL" status="Éditeur/catalogue seulement · runtimes non configurés" muted />
      </div>
      <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-300/80" /><span>La transpilation TypeScript valide la syntaxe, pas l’ensemble des types d’un projet. La physique rigid-body est réelle via Rapier mais utilise des colliders primitifs approximatifs; joints, analyse scientifique, FEA et exactitude ingénierie ne sont pas implémentés. Aucune compatibilité Unity/Godot n’est annoncée.</span></p>
    </header>
    <SiSystemsWorkbench onNotify={onNotify} activeProject={activeProject} onOpenCad={onOpenCad} onOpenKinematics={onOpenKinematics} />
  </section>
);

const Capability: React.FC<{ name: string; status: string; muted?: boolean }> = ({ name, status, muted = false }) => (
  <div className={`flex min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 ${muted ? 'border-amber-300/15 bg-amber-300/[0.035]' : 'border-white/[0.07] bg-white/[0.025]'}`}>
    <span className={muted ? 'mt-0.5 text-amber-200/70' : 'mt-0.5 text-cyan-200'}>{muted ? <AlertTriangle className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}</span>
    <span className="min-w-0"><span className="block font-mono text-[10px] font-semibold text-slate-200">{name}</span><span className="block text-[9px] leading-relaxed text-slate-400">{status}</span></span>
  </div>
);
