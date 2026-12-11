import React, { useMemo, useState } from 'react';
import { Bot, Download, ExternalLink, Gauge, Play, RotateCcw, Router } from 'lucide-react';
import type { GeminiConfig } from '../../types/mecha';

interface WorldDiTRoboticsStudioProps {
  geminiConfig: GeminiConfig;
  onNotify: (message: string) => void;
}

const SCENARIOS = [
  'Saisir et assembler l’engrenage sur l’arbre',
  'Insérer la broche dans le bâti',
  'Inspecter la platine SI-CAD',
];

export const WorldDiTRoboticsStudio: React.FC<WorldDiTRoboticsStudioProps> = ({ onNotify }) => {
  const [instruction, setInstruction] = useState(SCENARIOS[0]);
  const [jointState, setJointState] = useState([18, -32, 24, -8, 40, 12, -16]);
  const [displayedSteps, setDisplayedSteps] = useState(3);
  const actionChunk = useMemo(
    () => jointState.map((value, index) => value + Math.sin(index * 0.9) * 7 + (index % 2 ? 4 : -3)),
    [jointState],
  );

  const updateJoint = (index: number, value: number) =>
    setJointState((current) => current.map((item, position) => (position === index ? value : item)));

  const exportTrajectory = (format: 'json' | 'csv') => {
    const payload = format === 'json'
      ? JSON.stringify({ mode: 'local-deterministic-preview', worldditInference: false, robotConnected: false, instruction, displayedSteps, previewValues: actionChunk, jointState }, null, 2)
      : '# mode=local-deterministic-preview,worldditInference=false,robotConnected=false\nstep,q1,q2,q3,q4,q5,q6,q7\n' + actionChunk.map((value, index) =>
        `${index + 1},${jointState.map((q) => (q + value * (index + 1) / 7).toFixed(3)).join(',')}`,
      ).join('\n');
    const blob = new Blob([payload], { type: format === 'json' ? 'application/json' : 'text/csv' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `local-trajectory-preview.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid min-h-[560px] grid-cols-1 gap-3 xl:grid-cols-[240px_minmax(0,1fr)_280px]">
      <aside className="rounded-2xl border border-white/[0.08] bg-[#07100f]/90 p-3">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold text-white"><Bot className="h-4 w-4 text-emerald-300" />Aperçu local · WorldDiT non connecté</div>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
          <video src="/assets/worlddit-libero-front.mp4" autoPlay muted loop playsInline className="aspect-video w-full rounded-xl border border-white/10 object-cover" />
          <video src="/assets/worlddit-libero-side.mp4" autoPlay muted loop playsInline className="aspect-video w-full rounded-xl border border-white/10 object-cover" />
        </div>
        <label className="mt-3 block text-[10px] font-mono text-slate-400">SCÉNARIO LIBERO
          <select value={instruction} onChange={(event) => setInstruction(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-xs text-white">
            {SCENARIOS.map((scenario) => <option key={scenario}>{scenario}</option>)}
          </select>
        </label>
        <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-2 text-[10px] leading-relaxed text-amber-100/80">Démonstration visuelle uniquement : aucune inférence WorldDiT, connexion robot ou exécution réelle. Le worker n’a pas d’adaptateur WorldDiT actif.</p>
        <a href="https://huggingface.co/bageldotcom/worlddit" target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1 text-[10px] text-amber-300">
          <ExternalLink className="h-3 w-3" /> bageldotcom/worlddit
        </a>
      </aside>
      <main className="relative overflow-hidden rounded-2xl border border-cyan-400/20 bg-[#050914]">
        <div className="absolute left-3 top-3 z-10 rounded-lg border border-cyan-300/20 bg-black/55 px-2 py-1 font-mono text-[9px] text-cyan-200">
          APERÇU SYNTHÉTIQUE · NON PILOTANT
        </div>
        <svg viewBox="0 0 800 520" className="h-full min-h-[520px] w-full">
          <defs>
            <linearGradient id="worlddit-line" x1="0" x2="1"><stop stopColor="#22d3ee" /><stop offset=".55" stopColor="#10b981" /><stop offset="1" stopColor="#f59e0b" /></linearGradient>
          </defs>
          <g transform="translate(400 470)">
            <line x1="-330" y1="0" x2="330" y2="0" stroke="#334155" strokeWidth="2" />
            {jointState.map((angle, index) => {
              const x = -180 + index * 58;
              const y = -100 - Math.abs(angle) * 1.25;
              return <g key={index} transform={`translate(${x} ${y})`}><circle r="15" fill="#06141d" stroke={index < displayedSteps ? '#10b981' : '#38bdf8'} strokeWidth="3" /><line x1="-30" y1="20" x2="30" y2="-20" stroke="#94a3b8" strokeWidth="7" /></g>;
            })}
          </g>
          <path d="M220 370 C280 260 360 330 430 220 S620 180 660 120" fill="none" stroke="url(#worlddit-line)" strokeWidth="5" strokeDasharray="10 7" />
          {actionChunk.map((value, index) => (
            <circle key={index} cx={220 + index * 63} cy={360 - Math.abs(value) * 2.2} r={index < displayedSteps ? 9 : 5} fill={index < displayedSteps ? '#10b981' : '#38bdf8'} />
          ))}
        </svg>
      </main>
      <aside className="rounded-2xl border border-white/[0.08] bg-[#07100f]/90 p-3">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold text-white"><Gauge className="h-4 w-4 text-cyan-300" />Paramètres du rendu local</div>
        {jointState.map((value, index) => (
          <label key={index} className="mb-2 block font-mono text-[9px] text-slate-400">
            q{index + 1}{index === 6 ? ' · pince' : ''}
            <input type="range" min="-180" max="180" value={value} onChange={(event) => updateJoint(index, Number(event.target.value))} className="block w-full accent-cyan-400" />
          </label>
        ))}
        <label className="mt-3 block font-mono text-[9px] text-slate-400">Points affichés dans l’aperçu local
          <input type="range" min="1" max="7" value={displayedSteps} onChange={(event) => setDisplayedSteps(Number(event.target.value))} className="block w-full accent-emerald-400" />
        </label>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => onNotify('Aperçu local recalculé. Aucune inférence WorldDiT ni commande robot exécutée.')} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2 py-2 text-xs text-emerald-100"><Play className="h-3 w-3" />Recalculer aperçu</button>
          <button type="button" onClick={() => setJointState([18, -32, 24, -8, 40, 12, -16])} className="rounded-lg border border-white/10 p-2 text-slate-300"><RotateCcw className="h-3.5 w-3.5" /></button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => exportTrajectory('json')} className="rounded-lg border border-white/10 px-2 py-2 text-[10px] text-slate-200"><Download className="mr-1 inline h-3 w-3" />JSON aperçu</button>
          <button type="button" onClick={() => exportTrajectory('csv')} className="rounded-lg border border-white/10 px-2 py-2 text-[10px] text-slate-200"><Router className="mr-1 inline h-3 w-3" />CSV aperçu</button>
        </div>
      </aside>
    </div>
  );
};
