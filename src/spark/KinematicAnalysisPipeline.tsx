import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  CheckCircle2,
  GitBranch,
  Layers,
  ListChecks,
  Pause,
  Play,
  Share2,
  Spline,
  Target,
  Workflow,
} from 'lucide-react';
import type { DofVector, JointType, KinematicJoint, MechanicalAnalysis, MechaProject, SolidClass } from '../types/mecha';

interface KinematicAnalysisPipelineProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  /** Bascule vers la Forge avec l'animation jouée (étape 7). */
  onAnimate: () => void;
  onNotify?: (message: string) => void;
}

/**
 * Analyse cinématique en 7 étapes (PROMPT_TOTAL · méthode ISO 3952) :
 *  1 Repère & rôle → 2 Classes d'équivalence → 3 Contacts & liaisons →
 *  4 Graphe des liaisons → 5 Simplification (schéma minimal) →
 *  6 Schéma cinématique (symboles normalisés) → 7 Vérification & simulation.
 * 100 % données réelles du projet généré + solveur de mobilité existant ;
 * l'option image appelle le endpoint serveur /api/v1/spark/vision-to-schema
 * (GEMINI_API_KEY serveur, repli heuristique honnête documenté).
 */

const STEPS = [
  { n: 1, title: 'Analyse du rôle & repère', desc: 'Rôle du système, mouvements attendus (rotations, translations), repère (O, x, y, z) et vue la plus explicite.' },
  { n: 2, title: 'Classes d’équivalence cinématique', desc: 'Pièces sans mouvement relatif groupées ; on part du bâti (S0) puis une couleur par groupe ; déformables écartés.' },
  { n: 3, title: 'Contacts & liaisons normalisées', desc: 'Surfaces de contact → degrés de liberté restants (Tx..Rz) → liaison ISO (pivot, glissière, rotule…).' },
  { n: 4, title: 'Graphe des liaisons', desc: 'Sommet = classe colorée ; arc = contact, avec nature de la liaison et axe/centre.' },
  { n: 5, title: 'Simplification (schéma minimal)', desc: 'Liaisons en série/parallèle entre mêmes classes → liaison équivalente unique.' },
  { n: 6, title: 'Schéma cinématique', desc: 'Symboles normalisés aux axes réels (décroché si alignés) ; traits fins reliant les symboles d’une même classe.' },
  { n: 7, title: 'Vérification & simulation', desc: 'Mobilité m, hyperstatisme h, boucles ; animation du mécanisme.' },
] as const;

const JOINT_LABEL: Record<string, string> = {
  encastrement: 'Encastrement',
  pivot: 'Pivot',
  glissiere: 'Glissière',
  helicoidale: 'Hélicoïdale',
  pivot_glissant: 'Pivot glissant',
  rotule: 'Rotule',
  rotule_doigt: 'Rotule à doigt',
  appui_plan: 'Appui plan',
  lineaire_annulaire: 'Linéaire annulaire',
  lineaire_rectiligne: 'Linéaire rectiligne',
  ponctuelle: 'Ponctuelle',
  engrenage: 'Engrenage',
  courroie_poulie: 'Courroie/poulie',
  chaine_pignon: 'Chaîne/pignon',
  came_galet: 'Came & galet',
  cremaillere: 'Crémaillère',
  cardan: 'Cardan',
  ressort: 'Ressort',
  amortisseur: 'Amortisseur',
  verin: 'Vérin',
};

function dofText(dof: DofVector, type: JointType): string {
  if (type === 'helicoidale') return 'Tz ⊕ Rz couplés (pas p)';
  const axes: string[] = [];
  if (dof.tx) axes.push('Tx');
  if (dof.ty) axes.push('Ty');
  if (dof.tz) axes.push('Tz');
  if (dof.rx) axes.push('Rx');
  if (dof.ry) axes.push('Ry');
  if (dof.rz) axes.push('Rz');
  return axes.length ? axes.join(' + ') : '0 (blocage total)';
}

type VisionState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; mode: string; summary: string; note?: string; model?: string }
  | { status: 'error'; message: string };

/** Détecte les simplifications réelles (séries/parallèles/alignements) du graphe. */
function computeSimplifications(joints: KinematicJoint[]): string[] {
  const findings: string[] = [];
  const byPair = new Map<string, KinematicJoint[]>();
  for (const j of joints) {
    const key = [j.solid1, j.solid2].sort().join(' ↔ ');
    const list = byPair.get(key) ?? [];
    list.push(j);
    byPair.set(key, list);
  }
  for (const [pair, list] of byPair) {
    if (list.length > 1) {
      const types = list.map((j) => JOINT_LABEL[j.type] ?? j.type).join(' + ');
      findings.push(`${list.length} liaisons entre ${pair} (${types}) → candidat parallèle : fusionner en une liaison équivalente.`);
    }
    const types = new Set(list.map((j) => j.type));
    if (types.has('rotule') && (types.has('lineaire_annulaire') || types.has('lineaire_rectiligne'))) {
      findings.push(`Rotule + linéaire sur ${pair}, mêmes axes → équivalent « pivot » en schéma minimal.`);
    }
  }
  // Alignement coaxial (décroché) : même axe, centres colinéaires sur cet axe.
  const byAxis = new Map<string, KinematicJoint[]>();
  for (const j of joints) {
    const list = byAxis.get(j.axis) ?? [];
    list.push(j);
    byAxis.set(j.axis, list);
  }
  for (const [axis, list] of byAxis) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i += 1) {
      for (let k = i + 1; k < list.length; k += 1) {
        const a = list[i].position;
        const b = list[k].position;
        const delta = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
        const perp =
          axis === 'x'
            ? Math.abs(delta.y) < 1e-6 && Math.abs(delta.z) < 1e-6
            : axis === 'y'
              ? Math.abs(delta.x) < 1e-6 && Math.abs(delta.z) < 1e-6
              : Math.abs(delta.x) < 1e-6 && Math.abs(delta.y) < 1e-6;
        const along = Math.abs(delta[axis === 'x' ? 'x' : axis === 'y' ? 'y' : 'z']) > 1e-6;
        if (perp && along) {
          findings.push(`Liaisons ${list[i].id} et ${list[k].id} coaxiales (axe ${axis}) → placer en décroché sur le schéma.`);
        }
      }
    }
  }
  return findings;
}

function screenPoint(j: KinematicJoint, scale = 1.55): [number, number] {
  return [360 + j.position.x * scale, 190 - j.position.y * scale];
}

function JointGlyph({ joint, x, y, color }: { joint: KinematicJoint; x: number; y: number; color: string }) {
  const label = JOINT_LABEL[joint.type] ?? joint.type;
  const common = { stroke: color, strokeWidth: 2, fill: 'rgba(3,10,8,0.85)' };
  let glyph: React.ReactNode;
  switch (joint.type) {
    case 'pivot':
      glyph = (
        <>
          <circle cx={x} cy={y} r={7} {...common} />
          <line x1={x - 11} y1={y + 10} x2={x + 11} y2={y + 10} stroke={color} strokeWidth={2.5} />
          <line x1={x} y1={y + 7} x2={x} y2={y + 10} stroke={color} strokeWidth={2} />
        </>
      );
      break;
    case 'glissiere':
      glyph = (
        <>
          <rect x={x - 8} y={y - 7} width={16} height={14} rx={2} {...common} />
          <line x1={x - 13} y1={y - 11} x2={x - 13} y2={y + 11} stroke={color} strokeWidth={2} strokeDasharray="3 2" />
          <line x1={x + 13} y1={y - 11} x2={x + 13} y2={y + 11} stroke={color} strokeWidth={2} strokeDasharray="3 2" />
        </>
      );
      break;
    case 'pivot_glissant':
      glyph = (
        <>
          <circle cx={x} cy={y - 2} r={6} {...common} />
          <rect x={x - 10} y={y + 4} width={20} height={9} rx={2} {...common} />
        </>
      );
      break;
    case 'rotule':
      glyph = (
        <>
          <circle cx={x} cy={y} r={7} {...common} />
          <path d={`M ${x - 10} ${y - 8} A 12 12 0 0 0 ${x - 10} ${y + 8}`} stroke={color} strokeWidth={2.5} fill="none" />
          <path d={`M ${x + 10} ${y - 8} A 12 12 0 0 1 ${x + 10} ${y + 8}`} stroke={color} strokeWidth={2.5} fill="none" />
        </>
      );
      break;
    case 'encastrement':
      glyph = (
        <>
          <rect x={x - 9} y={y - 8} width={18} height={16} {...common} />
          <line x1={x - 9} y1={y + 8} x2={x + 9} y2={y - 8} stroke={color} strokeWidth={1.4} />
          <line x1={x - 9} y1={y} x2={x} y2={y - 8} stroke={color} strokeWidth={1.4} />
        </>
      );
      break;
    default:
      glyph = (
        <>
          <path d={`M ${x} ${y - 9} L ${x + 9} ${y} L ${x} ${y + 9} L ${x - 9} ${y} Z`} {...common} />
          <text x={x} y={y + 3.5} textAnchor="middle" fontSize="7" fill={color} fontFamily="monospace">
            {label.slice(0, 3).toUpperCase()}
          </text>
        </>
      );
  }
  return (
    <g>
      {glyph}
      <text x={x} y={y - 14} textAnchor="middle" fontSize="9" fill="#cbd5e1" fontFamily="monospace">
        {joint.centerLabel} · {label}
      </text>
    </g>
  );
}

function StepCard({
  step,
  children,
  active,
}: {
  step: (typeof STEPS)[number];
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <li id={`ka-step-${step.n}`} className="relative pl-12">
      <span
        className={`absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[11px] font-bold ${
          active ? 'border-emerald-300 bg-emerald-400/20 text-emerald-200' : 'border-emerald-400/30 bg-[#04140e]/80 text-emerald-300/80'
        }`}
        aria-hidden="true"
      >
        {step.n}
      </span>
      {step.n < 7 && (
        <span className="absolute left-4 top-9 h-[calc(100%+8px)] w-px bg-gradient-to-b from-emerald-400/40 to-transparent" aria-hidden="true" />
      )}
      <div
        className={`rounded-2xl border p-4 backdrop-blur transition ${
          active
            ? 'border-emerald-400/55 bg-[#03120b]/90 shadow-[0_0_28px_-8px_rgba(52,211,153,0.55)]'
            : 'border-white/[0.07] bg-[#03120b]/55'
        }`}
      >
        <div className="flex items-center gap-2">
          {step.n === 1 && <Target className="h-3.5 w-3.5 text-cyan-300" />}
          {step.n === 2 && <Layers className="h-3.5 w-3.5 text-cyan-300" />}
          {step.n === 3 && <Spline className="h-3.5 w-3.5 text-cyan-300" />}
          {step.n === 4 && <GitBranch className="h-3.5 w-3.5 text-cyan-300" />}
          {step.n === 5 && <ListChecks className="h-3.5 w-3.5 text-cyan-300" />}
          {step.n === 6 && <Workflow className="h-3.5 w-3.5 text-cyan-300" />}
          {step.n === 7 && <Activity className="h-3.5 w-3.5 text-cyan-300" />}
          <h3 className="font-display text-sm font-bold tracking-tight text-white">
            Étape {step.n} — {step.title}
          </h3>
        </div>
        <p className="mt-1 text-[11px] leading-5 text-slate-400">{step.desc}</p>
        <div className="mt-3">{children}</div>
      </div>
    </li>
  );
}

export function KinematicAnalysisPipeline({ project, analysis, onAnimate, onNotify }: KinematicAnalysisPipelineProps) {
  const [vision, setVision] = useState<VisionState>({ status: 'idle' });
  const fileRef = useRef<HTMLInputElement>(null);
  // ── Lecture animée des 7 étapes (ISO 3952) ──
  const [activeStep, setActiveStep] = useState(1);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return undefined;
    if (activeStep >= 7) {
      setPlaying(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setActiveStep((s) => Math.min(7, s + 1)), 1600);
    return () => window.clearTimeout(timer);
  }, [playing, activeStep]);
  useEffect(() => {
    if (!playing) return;
    document
      .getElementById(`ka-step-${activeStep}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeStep, playing]);
  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (activeStep >= 7) setActiveStep(1);
    setPlaying(true);
  };

  const simplifications = useMemo(() => computeSimplifications(project.joints), [project.joints]);
  const axesUsed = useMemo(() => Array.from(new Set(project.joints.map((j) => j.axis))).join(', ') || '—', [project.joints]);
  const ground = project.solids.find((s) => s.isGround) ?? project.solids[0];

  const handleImage = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setVision({ status: 'error', message: 'Format non supporté — PNG, JPEG ou WebP attendu.' });
      return;
    }
    setVision({ status: 'loading' });
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
        reader.readAsDataURL(file);
      });
      const comma = dataUrl.indexOf(',');
      const mimeType = dataUrl.slice(5, comma);
      const imageBase64 = dataUrl.slice(comma + 1);
      const res = await fetch('/api/v1/spark/vision-to-schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Analyse 7 étapes ISO 3952 — ${project.name}`,
          imageName: file.name,
          mimeType,
          imageBase64,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: string;
        summary?: string;
        hintPrompt?: string;
        note?: string;
        modelUsed?: string;
        error?: string;
      };
      if (!res.ok || data.ok === false) throw new Error(data.error ?? `HTTP ${res.status}`);
      setVision({
        status: 'ok',
        mode: data.mode ?? 'unknown',
        summary: data.summary ?? data.hintPrompt ?? '',
        note: data.note,
        model: data.modelUsed,
      });
      onNotify?.(`Vision : analyse image reçue (${data.mode ?? 'ok'}).`);
    } catch (err) {
      setVision({ status: 'error', message: err instanceof Error ? err.message : 'Échec de l’analyse image.' });
    }
  };

  return (
    <section aria-label="Analyse cinématique en 7 étapes" className="space-y-4">
      {/* En-tête + upload image (analyse d'image → vision serveur) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/20 bg-[#03120b]/60 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Workflow className="h-5 w-5 text-[#2ee59d]" />
          <div>
            <h2 className="font-display text-base font-bold text-white">Analyse cinématique · 7 étapes</h2>
            <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[#D4AF37]">
              {project.name} · ISO 3952 · données réelles du projet
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleImage(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={vision.status === 'loading'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-400/10 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-cyan-100 transition hover:bg-cyan-400/20 disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" />
            {vision.status === 'loading' ? 'Analyse…' : 'Analyser une image'}
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-pressed={playing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-emerald-100 transition hover:bg-emerald-400/20"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Pause' : activeStep >= 7 ? 'Rejouer' : 'Parcourir les 7 étapes'}
          </button>
          <span
            aria-live="polite"
            className="min-w-[34px] rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-center font-mono text-[10px] font-bold text-emerald-300"
          >
            {activeStep}/7
          </span>
        </div>
      </div>

      {vision.status === 'ok' && (
        <div className="rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] p-3 text-[11px] leading-5 text-cyan-50/85">
          <span className="font-mono text-[9.5px] uppercase tracking-wider text-cyan-300">
            Vision · {vision.mode}
            {vision.model ? ` · ${vision.model}` : ''}
          </span>
          <p className="mt-1 whitespace-pre-line">{vision.summary}</p>
          {vision.note && <p className="mt-1 text-amber-200/80">{vision.note}</p>}
        </div>
      )}
      {vision.status === 'error' && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-[11px] text-rose-100">{vision.message}</div>
      )}

      <ol className="space-y-3">
        {/* Étape 1 — repère & rôle */}
        <StepCard step={STEPS[0]} active={activeStep === 1}>
          <div className="grid gap-2 text-[11px] sm:grid-cols-3">
            <div className="rounded-lg bg-black/25 p-2">
              <span className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Rôle</span>
              <p className="mt-0.5 text-slate-200">{project.domain}</p>
            </div>
            <div className="rounded-lg bg-black/25 p-2">
              <span className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Entrée animée</span>
              <p className="mt-0.5 text-slate-200">
                {project.kinematics.inputParam.label} ({project.kinematics.inputParam.symbol} :{' '}
                {project.kinematics.inputParam.min}→{project.kinematics.inputParam.max} {project.kinematics.inputParam.unit})
              </p>
            </div>
            <div className="rounded-lg bg-black/25 p-2">
              <span className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Repère · axes de liaison</span>
              <p className="mt-0.5 text-slate-200">(O, x, y, z) — axes : {axesUsed}</p>
            </div>
          </div>
        </StepCard>

        {/* Étape 2 — classes d'équivalence */}
        <StepCard step={STEPS[1]} active={activeStep === 2}>
          <ul className="flex flex-wrap gap-2">
            {project.solids.map((s: SolidClass) => (
              <li
                key={s.id}
                className="inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]"
                style={{ borderColor: `${s.color}66`, background: `${s.color}14` }}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} aria-hidden="true" />
                <span className="font-mono font-bold text-white">{s.id}</span>
                <span className="text-slate-300">{s.name}</span>
                {s.isGround && <span className="rounded bg-amber-400/20 px-1 font-mono text-[8.5px] uppercase text-amber-200">bâti</span>}
                <span className="text-slate-500">{s.role}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10.5px] text-slate-500">
            {project.solids.length} classes sans mouvement relatif · éléments déformables (ressorts) isolés comme liaisons dédiées.
          </p>
        </StepCard>

        {/* Étape 3 — contacts & liaisons */}
        <StepCard step={STEPS[2]} active={activeStep === 3}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10.5px]">
              <thead>
                <tr className="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                  <th className="py-1 pr-3">Liaison</th>
                  <th className="py-1 pr-3">Classes</th>
                  <th className="py-1 pr-3">Type ISO</th>
                  <th className="py-1 pr-3">DOF restants</th>
                  <th className="py-1 pr-3">Centre · axe</th>
                  <th className="py-1">Condition</th>
                </tr>
              </thead>
              <tbody>
                {project.joints.map((j) => (
                  <tr key={j.id} className="border-t border-white/[0.05] text-slate-300">
                    <td className="py-1.5 pr-3 font-mono font-bold text-white">{j.id}</td>
                    <td className="py-1.5 pr-3 font-mono">
                      {j.solid1} → {j.solid2}
                    </td>
                    <td className="py-1.5 pr-3">{JOINT_LABEL[j.type] ?? j.type}</td>
                    <td className="py-1.5 pr-3 font-mono text-emerald-300">
                      {dofText(j.dof, j.type)} <span className="text-slate-500">({j.ddl} ddl)</span>
                    </td>
                    <td className="py-1.5 pr-3 font-mono">
                      {j.centerLabel} · {j.axis}
                      {j.isAssumed && <span className="ml-1 text-amber-300">※</span>}
                    </td>
                    <td className="py-1.5 text-slate-400">{j.geometricCondition}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </StepCard>

        {/* Étape 4 — graphe des liaisons */}
        <StepCard step={STEPS[3]} active={activeStep === 4}>
          <svg viewBox="0 0 720 340" className="w-full rounded-xl border border-white/[0.06] bg-black/30" role="img" aria-label="Graphe des liaisons">
            {project.joints.map((j) => {
              const a = project.solids.find((s) => s.id === j.solid1);
              const b = project.solids.find((s) => s.id === j.solid2);
              if (!a || !b) return null;
              const pa = graphNodePos(a, project.solids);
              const pb = graphNodePos(b, project.solids);
              const mx = (pa[0] + pb[0]) / 2;
              const my = (pa[1] + pb[1]) / 2;
              return (
                <g key={`e-${j.id}`}>
                  <line x1={pa[0]} y1={pa[1]} x2={pb[0]} y2={pb[1]} stroke="#334155" strokeWidth={2} />
                  <rect x={mx - 44} y={my - 9} width={88} height={17} rx={4} fill="#0b1a14" stroke="#1f3b31" />
                  <text x={mx} y={my + 3.5} textAnchor="middle" fontSize="9.5" fill="#5eead4" fontFamily="monospace">
                    {j.id} {JOINT_LABEL[j.type] ?? j.type}
                  </text>
                </g>
              );
            })}
            {project.solids.map((s) => {
              const [x, y] = graphNodePos(s, project.solids);
              return (
                <g key={s.id}>
                  <circle cx={x} cy={y} r={26} fill={`${s.color}22`} stroke={s.color} strokeWidth={2.5} />
                  <text x={x} y={y + 4} textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily="monospace">
                    {s.id}
                  </text>
                  <text x={x} y={y + 42} textAnchor="middle" fontSize="10" fill="#94a3b8">
                    {s.shortName || s.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </StepCard>

        {/* Étape 5 — simplification */}
        <StepCard step={STEPS[4]} active={activeStep === 5}>
          <ul className="space-y-1.5">
            {simplifications.map((f, i) => (
              <li key={i} className="flex items-start gap-2 text-[11px] leading-5 text-slate-300">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                {f}
              </li>
            ))}
          </ul>
        </StepCard>

        {/* Étape 6 — schéma cinématique */}
        <StepCard step={STEPS[5]} active={activeStep === 6}>
          <svg viewBox="0 0 720 380" className="w-full rounded-xl border border-white/[0.06] bg-black/30" role="img" aria-label="Schéma cinématique normalisé">
            {/* grille de repère */}
            <defs>
              <pattern id="ka-grid" width="30" height="30" patternUnits="userSpaceOnUse">
                <path d="M30 0 L0 0 0 30" fill="none" stroke="#12261f" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="720" height="380" fill="url(#ka-grid)" />
            <line x1={360} y1={10} x2={360} y2={370} stroke="#1e3a32" strokeWidth="1" strokeDasharray="6 4" />
            <line x1={10} y1={190} x2={710} y2={190} stroke="#1e3a32" strokeWidth="1" strokeDasharray="6 4" />
            {/* traits fins par classe (mêmes liaisons → même classe) */}
            {project.solids.map((s) => {
              const touching = project.joints.filter((j) => j.solid1 === s.id || j.solid2 === s.id);
              if (touching.length < 2) return null;
              const pts = touching.map((j) => screenPoint(j).join(',')).join(' ');
              return (
                <polyline
                  key={`link-${s.id}`}
                  points={pts}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={1.2}
                  strokeOpacity={0.65}
                  strokeDasharray="5 4"
                />
              );
            })}
            {project.joints.map((j) => {
              const [x, y] = screenPoint(j);
              const cls = project.solids.find((s) => s.id === j.solid1);
              return <JointGlyph key={j.id} joint={j} x={x} y={y} color={cls?.color ?? '#5eead4'} />;
            })}
            <text x={14} y={22} fontSize="9.5" fill="#64748b" fontFamily="monospace">
              vue (x, y) · échelle 1,55 px/unité · symboles ISO 3952 aux axes réels
            </text>
          </svg>
        </StepCard>

        {/* Étape 7 — vérification & simulation */}
        <StepCard step={STEPS[6]} active={activeStep === 7}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { k: 'm (mobilité)', v: String(analysis.m) },
              { k: 'μ utile / μi', v: `${analysis.mu} / ${analysis.mi}` },
              { k: 'Ic (Σ ddl)', v: String(analysis.Ic) },
              { k: 'γ (boucles)', v: String(analysis.gamma) },
              { k: 'h spatial', v: String(analysis.h) },
              { k: 'h plan', v: String(analysis.hPlanar) },
              { k: 'Chaîne', v: analysis.chainType.replace(/_/g, ' ') },
              { k: 'Statut', v: analysis.status.replace(/_/g, ' ') },
            ].map((m) => (
              <div key={m.k} className="rounded-lg bg-black/25 px-2.5 py-2">
                <span className="font-mono text-[8.5px] uppercase tracking-wider text-slate-500">{m.k}</span>
                <p className="font-mono text-sm font-bold text-emerald-300">{m.v}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-5 text-slate-400">{analysis.pedagogicalSummary}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onAnimate}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-300 px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_24px_-6px_rgba(52,211,153,0.6)] transition hover:brightness-110"
            >
              <Play className="h-3.5 w-3.5" /> Lancer la simulation
            </button>
            <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              <Share2 className="h-3 w-3" /> Résolu par le moteur local (Grübler/Kutzbach 3D + plan)
            </span>
          </div>
        </StepCard>
      </ol>
    </section>
  );
}

/** Position de nœud du graphe : graphPos du projet, sinon cercle régulier. */
function graphNodePos(s: SolidClass, all: SolidClass[]): [number, number] {
  if (s.graphPos) {
    return [40 + (s.graphPos.x / 900) * 640, 30 + (s.graphPos.y / 540) * 280];
  }
  const idx = all.findIndex((x) => x.id === s.id);
  const n = Math.max(1, all.length);
  const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
  return [360 + Math.cos(angle) * 130, 170 + Math.sin(angle) * 110];
}

export default KinematicAnalysisPipeline;
