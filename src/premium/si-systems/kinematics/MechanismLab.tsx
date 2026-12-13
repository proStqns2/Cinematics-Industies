import React, { useMemo, useRef, useState } from 'react';
import { Activity, Download, Link2, Play, Plus, Trash2 } from 'lucide-react';
import type { SceneDocument } from '../model/SceneSchema.ts';
import { JOINT_DOF, JOINT_LABELS, NORMALIZED_JOINTS, analyzeMechanism, type KinematicJoint, type Mechanism, type NormalizedJointType } from './MechanismSchema.ts';
import { fourBarCsv, type FourBarGeometry, type FourBarSample } from './PlanarSolver.ts';

interface TraceTarget { id: string; label: string; kind: 'requirement' | 'block' }
interface MechanismLabProps {
  scene: SceneDocument;
  onChange: (mechanism: Mechanism) => void;
  traceTargets: TraceTarget[];
  onOpenCad?: () => void;
  onOpenKinematics?: () => void;
}
const COLORS = ['#22d3ee', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#60a5fa'];
const DEFAULT_GEOMETRY: FourBarGeometry = { groundMm: 120, crankMm: 25, couplerMm: 100, rockerMm: 90 };

export const MechanismLab: React.FC<MechanismLabProps> = ({ scene, onChange, traceTargets, onOpenCad, onOpenKinematics }) => {
  const [bodyA, setBodyA] = useState('');
  const [bodyB, setBodyB] = useState('');
  const [jointType, setJointType] = useState<NormalizedJointType>('pivot');
  const [ground, setGround] = useState('');
  const [traceSource, setTraceSource] = useState('');
  const [traceTarget, setTraceTarget] = useState('');
  const [geometry, setGeometry] = useState(DEFAULT_GEOMETRY);
  const [duration, setDuration] = useState(6.28);
  const [speed, setSpeed] = useState(1);
  const [samples, setSamples] = useState<FourBarSample[]>([]);
  const [busy, setBusy] = useState(false);
  const [solverError, setSolverError] = useState('');
  const [notice, setNotice] = useState('');
  const objects = scene.objects;
  const bodies = useMemo(() => objects.filter((object) => object.parentId === null && (object.type === 'group' || !objects.some((child) => child.parentId === object.id))).map((object) => ({ id: object.id, name: object.name })), [objects]);
  const mechanism = scene.mechanism;
  const analysis = useMemo(() => analyzeMechanism(bodies.map((body) => body.id), mechanism), [bodies, mechanism]);
  const names = useMemo(() => new Map(objects.map((object) => [object.id, object.name])), [objects]);

  const addJoint = () => {
    if (!bodyA || !bodyB || bodyA === bodyB) { setNotice('Choisissez deux classes d’équivalence différentes.'); return; }
    const joint: KinematicJoint = {
      id: crypto.randomUUID(), name: `${JOINT_LABELS[jointType]} ${mechanism.joints.length + 1}`, type: jointType,
      bodyA, bodyB, anchorA: [0, 0, 0], anchorB: [0, 0, 0], axis: [0, 0, 1],
      pitchMmPerTurn: jointType === 'helicoidale' ? 10 : 0, color: COLORS[mechanism.joints.length % COLORS.length], notes: '',
    };
    onChange({ ...mechanism, joints: [...mechanism.joints, joint] });
    setNotice(`${JOINT_LABELS[jointType]} ajoutée au modèle de liaison.`);
  };

  const updateJoint = (id: string, patch: Partial<KinematicJoint>) => {
    const joints = mechanism.joints.map((joint) => joint.id === id ? { ...joint, ...patch } : joint);
    try { onChange({ ...mechanism, joints }); setNotice(''); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Liaison invalide.'); }
  };

  const runSimulation = () => {
    setBusy(true); setSolverError(''); setSamples([]);
    const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module', name: 'si-planar-kinematics' });
    const requestId = crypto.randomUUID();
    worker.onmessage = (event: MessageEvent<{ requestId: string; ok: boolean; result?: FourBarSample[]; error?: string }>) => {
      if (event.data.requestId !== requestId) return;
      worker.terminate(); setBusy(false);
      if (event.data.ok && event.data.result) setSamples(event.data.result);
      else setSolverError(event.data.error ?? 'Le solveur n’a pas convergé.');
    };
    worker.onerror = (event) => { worker.terminate(); setBusy(false); setSolverError(event.message || 'Worker solveur indisponible.'); };
    worker.postMessage({ requestId, geometry, durationSec: duration, angularSpeedRadSec: speed, samples: 181 });
  };

  const addTrace = () => {
    if (!traceSource || !traceTarget) return;
    const source = traceTargets.find((target) => target.id === traceSource);
    if (!source) return;
    onChange({ ...mechanism, traceability: [...mechanism.traceability, { id: crypto.randomUUID(), sourceId: traceSource, targetId: traceTarget, relation: source.kind === 'requirement' ? 'satisfies' : 'allocated-to' }] });
  };
  const exportDiagram = () => {
    const svg = buildMechanismSvg(objects.map((object) => ({ id: object.id, name: object.name })), mechanism);
    download(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug(scene.name)}-schema-mecanisme.svg`);
  };
  const exportCsv = () => download(new Blob([fourBarCsv(samples)], { type: 'text/csv;charset=utf-8' }), 'four-bar-simulation.csv');

  return (
    <section className="h-full min-h-[340px] overflow-auto bg-[#05080e] p-3 text-slate-100" aria-label="Laboratoire de mécanismes et ISO 3952">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div><h3 className="text-sm font-semibold text-white">Mechanism lab <span className="ml-1 font-mono text-[9px] text-cyan-200">MODEL V2</span></h3><p className="mt-0.5 text-[9px] text-slate-500">Liaisons enregistrées dans le même projet scène · résultats structurels explicitement estimatifs</p></div>
        <div className="flex flex-wrap gap-1.5">
          {onOpenCad && <button type="button" onClick={onOpenCad} className="rounded border border-white/10 px-2 py-1.5 font-mono text-[9px] text-slate-300 hover:border-cyan-300/40">Ouvrir SI-CAD</button>}
          {onOpenKinematics && <button type="button" onClick={onOpenKinematics} className="rounded border border-white/10 px-2 py-1.5 font-mono text-[9px] text-slate-300 hover:border-cyan-300/40">Bibliothèque ISO 3952</button>}
          <button type="button" onClick={exportDiagram} className="inline-flex items-center gap-1 rounded border border-cyan-300/20 px-2 py-1.5 font-mono text-[9px] text-cyan-100"><Download className="h-3 w-3" /> SVG</button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(290px,.8fr)]">
        <div className="space-y-3">
          <section className="rounded-xl border border-white/[.08] bg-white/[.02] p-3">
            <div className="mb-2 flex items-center justify-between"><h4 className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">Graphe de structure / schéma de principe</h4><span className="text-[8px] text-slate-600">Export SVG · pas une certification normative</span></div>
            <MechanismGraph bodies={bodies} mechanism={mechanism} />
          </section>
          <section className="rounded-xl border border-white/[.08] bg-white/[.02] p-3">
            <div className="mb-2 flex items-center justify-between"><h4 className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">Analyse structurelle — comptage spatial</h4><Activity className="h-3.5 w-3.5 text-cyan-200" /></div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <Metric label="Corps N" value={analysis.bodyCount} /><Metric label="Liaisons L" value={analysis.jointCount} /><Metric label="Cyclomatique γ" value={analysis.gamma} /><Metric label="Ns = Σ(6−ddl)" value={analysis.constraintUnknowns} />
              <Metric label="Es = 6(N−c)" value={analysis.equationsEs} /><Metric label="m estimée" value={analysis.usefulMobilityEstimate} /><Metric label="h estimé" value={analysis.hyperstaticDegreeEstimate} /><Metric label="Composantes" value={analysis.components} />
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[8px] leading-relaxed text-amber-100/70">{analysis.assumptions.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
          <section className="rounded-xl border border-white/[.08] bg-white/[.02] p-3">
            <h4 className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">Trace SysML explicite</h4>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <label className="text-[8px] text-slate-500">Élément SysML<select value={traceSource} onChange={(event) => setTraceSource(event.target.value)} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-2 py-1.5 text-[9px] text-slate-200"><option value="">Choisir…</option>{traceTargets.map((target) => <option key={target.id} value={target.id}>{target.kind === 'requirement' ? 'REQ' : 'BDD'} · {target.label}</option>)}</select></label>
              <label className="text-[8px] text-slate-500">Pièce / liaison<select value={traceTarget} onChange={(event) => setTraceTarget(event.target.value)} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-2 py-1.5 text-[9px] text-slate-200"><option value="">Choisir…</option>{objects.map((object) => <option key={object.id} value={object.id}>Pièce · {object.name}</option>)}{mechanism.joints.map((joint) => <option key={joint.id} value={joint.id}>Liaison · {joint.name}</option>)}</select></label>
              <button type="button" onClick={addTrace} disabled={!traceSource || !traceTarget} className="self-end rounded border border-amber-300/20 px-2 py-1.5 text-amber-100 disabled:opacity-40"><Link2 className="h-3.5 w-3.5" /></button>
            </div>
            {!traceTargets.length && <p className="mt-2 text-[8px] text-slate-600">Aucun REQ/BDD fourni par le projet actif. Ouvrez ou créez un projet SysML puis revenez ici.</p>}
            <div className="mt-2 space-y-1">{mechanism.traceability.map((trace) => <div key={trace.id} className="flex items-center gap-2 rounded border border-white/[.06] px-2 py-1 text-[8px] text-slate-400"><span className="text-amber-200">{trace.relation}</span><span className="truncate">{traceTargets.find((target) => target.id === trace.sourceId)?.label ?? trace.sourceId} → {names.get(trace.targetId) ?? mechanism.joints.find((joint) => joint.id === trace.targetId)?.name ?? trace.targetId}</span><button type="button" onClick={() => onChange({ ...mechanism, traceability: mechanism.traceability.filter((item) => item.id !== trace.id) })} aria-label="Supprimer le lien SysML" className="ml-auto text-slate-600 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button></div>)}</div>
          </section>
        </div>

        <div className="space-y-3">
          <section className="rounded-xl border border-white/[.08] bg-white/[.02] p-3">
            <div className="flex items-center justify-between"><h4 className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">Classes & liaisons normalisées</h4><span className="font-mono text-[8px] text-slate-600">{bodies.length} classes · {objects.length} pièces</span></div>
            <label className="mt-2 block text-[8px] text-slate-500">Bâti / corps fixe<select value={ground || mechanism.groundBodyId || ''} onChange={(event) => { const next = event.target.value || null; setGround(next ?? ''); onChange({ ...mechanism, groundBodyId: next }); }} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-2 py-1.5 text-[9px] text-slate-200"><option value="">Non défini</option>{bodies.map((body) => <option key={body.id} value={body.id}>{body.name}</option>)}</select></label>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-[1fr_1fr]">
              <label className="text-[8px] text-slate-500">Classe A<select value={bodyA} onChange={(event) => setBodyA(event.target.value)} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-2 py-1.5 text-[9px] text-slate-200"><option value="">Sélectionner…</option>{bodies.map((body) => <option key={body.id} value={body.id}>{body.name}</option>)}</select></label>
              <label className="text-[8px] text-slate-500">Classe B<select value={bodyB} onChange={(event) => setBodyB(event.target.value)} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-2 py-1.5 text-[9px] text-slate-200"><option value="">Sélectionner…</option>{bodies.map((body) => <option key={body.id} value={body.id}>{body.name}</option>)}</select></label>
              <label className="text-[8px] text-slate-500 sm:col-span-2">Liaison normalisée<select value={jointType} onChange={(event) => setJointType(event.target.value as NormalizedJointType)} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-2 py-1.5 text-[9px] text-slate-200">{NORMALIZED_JOINTS.map((type) => <option key={type} value={type}>{JOINT_LABELS[type]} · {JOINT_DOF[type]} ddl</option>)}</select></label>
              <button type="button" onClick={addJoint} className="inline-flex items-center justify-center gap-1 rounded border border-cyan-300/25 bg-cyan-300/[.08] px-2 py-1.5 font-mono text-[9px] text-cyan-100 sm:col-span-2"><Plus className="h-3 w-3" /> Ajouter la liaison</button>
            </div>
            <div className="mt-3 max-h-56 space-y-2 overflow-auto">{mechanism.joints.map((joint) => <JointEditor key={joint.id} joint={joint} names={names} onChange={(patch) => updateJoint(joint.id, patch)} onDelete={() => onChange({ ...mechanism, joints: mechanism.joints.filter((item) => item.id !== joint.id), traceability: mechanism.traceability.filter((item) => item.targetId !== joint.id) })} />)}{mechanism.joints.length === 0 && <p className="rounded border border-dashed border-white/10 p-3 text-center text-[9px] text-slate-600">Ajoutez des pièces dans l’arbre, puis reliez deux classes d’équivalence.</p>}</div>
            {notice && <p className="mt-2 text-[8px] text-amber-200" role="status">{notice}</p>}
          </section>
          <section className="rounded-xl border border-violet-300/15 bg-violet-300/[.025] p-3">
            <div className="flex items-center justify-between"><h4 className="font-mono text-[9px] font-bold uppercase tracking-widest text-violet-100">Newton–Raphson · quadrilatère plan</h4><span className="text-[8px] text-slate-600">Worker</span></div>
            <p className="mt-1 text-[8px] leading-relaxed text-slate-500">Exemple paramétrique indépendant du maillage courant : fermeture vectorielle d’un quadrilatère articulé, angles d’entrée en rotation uniforme.</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">{(['groundMm', 'crankMm', 'couplerMm', 'rockerMm'] as const).map((key) => <label key={key} className="text-[8px] text-slate-500">{({ groundMm: 'Bâti (mm)', crankMm: 'Manivelle (mm)', couplerMm: 'Bielle (mm)', rockerMm: 'Culasse (mm)' })[key]}<input type="number" min="1" value={geometry[key]} onChange={(event) => setGeometry((old) => ({ ...old, [key]: Math.max(1, Number(event.target.value)) }))} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1 font-mono text-[9px] text-slate-200" /></label>)}</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5"><label className="text-[8px] text-slate-500">Durée (s)<input type="number" min="0.01" step="0.1" value={duration} onChange={(event) => setDuration(Math.max(.01, Number(event.target.value)))} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1 font-mono text-[9px] text-slate-200" /></label><label className="text-[8px] text-slate-500">Vitesse entrée (rad/s)<input type="number" step="0.1" value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1 font-mono text-[9px] text-slate-200" /></label></div>
            <div className="mt-2 flex gap-2"><button type="button" onClick={runSimulation} disabled={busy} className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-violet-300/25 bg-violet-300/10 px-2 py-1.5 font-mono text-[9px] text-violet-100 disabled:opacity-50"><Play className="h-3 w-3" />{busy ? 'Calcul…' : 'Simuler 181 pas'}</button>{samples.length > 0 && <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 rounded border border-white/10 px-2 text-[8px] text-slate-300"><Download className="h-3 w-3" /> CSV</button>}</div>
            {solverError && <p role="alert" className="mt-2 text-[8px] text-rose-300">{solverError}</p>}
            {samples.length > 0 && <FourBarPlot samples={samples} />}
          </section>
        </div>
      </div>
    </section>
  );
};

const JointEditor: React.FC<{ joint: KinematicJoint; names: Map<string, string>; onChange: (patch: Partial<KinematicJoint>) => void; onDelete: () => void }> = ({ joint, names, onChange, onDelete }) => (
  <article className="rounded-lg border border-white/[.08] bg-black/20 p-2">
    <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: joint.color }} /><input aria-label="Nom de liaison" value={joint.name} onChange={(event) => onChange({ name: event.target.value })} className="min-w-0 flex-1 bg-transparent font-mono text-[9px] text-white outline-none" /><span className="text-[8px] text-slate-500">{names.get(joint.bodyA)} ↔ {names.get(joint.bodyB)}</span><button type="button" onClick={onDelete} aria-label={`Supprimer ${joint.name}`} className="text-slate-600 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button></div>
    <div className="mt-2 grid grid-cols-2 gap-1.5"><label className="text-[7px] text-slate-600">Type<select value={joint.type} onChange={(event) => onChange({ type: event.target.value as NormalizedJointType, pitchMmPerTurn: event.target.value === 'helicoidale' ? Math.max(1, joint.pitchMmPerTurn) : 0 })} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-1.5 py-1 text-[8px] text-slate-300">{NORMALIZED_JOINTS.map((type) => <option key={type} value={type}>{JOINT_LABELS[type]}</option>)}</select></label>{joint.type === 'helicoidale' && <label className="text-[7px] text-slate-600">Pas (mm/tr)<input type="number" min=".01" value={joint.pitchMmPerTurn} onChange={(event) => onChange({ pitchMmPerTurn: Math.max(.01, Number(event.target.value)) })} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-1.5 py-1 text-[8px] text-slate-300" /></label>}</div>
    <div className="mt-2 grid grid-cols-6 gap-1">{joint.axis.map((value, index) => <label key={`a${index}`} className="text-center text-[7px] text-slate-600">{'XYZ'[index]}<input aria-label={`Axe ${'XYZ'[index]}`} type="number" step="0.1" value={value} onChange={(event) => { const axis: [number, number, number] = [...joint.axis]; axis[index] = Number(event.target.value); if (Math.hypot(...axis) > 1e-8) onChange({ axis }); }} className="mt-1 w-full rounded border border-white/10 bg-[#080d15] px-1 py-1 text-center text-[8px] text-slate-300" /></label>)}<span className="col-span-3 self-end text-[7px] text-slate-600">centre A (m)</span></div>
      <div className="mt-2 grid grid-cols-2 gap-2"><AnchorEditor label="Centre A local · m" value={joint.anchorA} onChange={(anchorA) => onChange({ anchorA })} /><AnchorEditor label="Centre B local · m" value={joint.anchorB} onChange={(anchorB) => onChange({ anchorB })} /></div>
  </article>
);

const AnchorEditor: React.FC<{ label: string; value: [number, number, number]; onChange: (value: [number, number, number]) => void }> = ({ label, value, onChange }) => <fieldset><legend className="text-[7px] text-slate-600">{label}</legend><div className="mt-1 grid grid-cols-3 gap-1">{value.map((coordinate, index) => <label key={index} className="font-mono text-[7px] text-slate-600">{'XYZ'[index]}<input type="number" step=".01" value={coordinate} onChange={(event) => { const next: [number, number, number] = [...value]; next[index] = Number(event.target.value); onChange(next); }} className="mt-0.5 w-full rounded border border-white/10 bg-[#080d15] px-1 py-1 text-[8px] text-slate-300" /></label>)}</div></fieldset>;

function MechanismGraph({ bodies, mechanism }: { bodies: Array<{ id: string; name: string }>; mechanism: Mechanism }) {
  const nodes = graphPositions(bodies);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return <svg viewBox="0 0 640 250" role="img" aria-label="Graphe cinématique des classes d’équivalence et liaisons" className="h-auto max-h-[230px] w-full rounded-lg bg-[#04080d]">
    <defs><pattern id="ground-hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="6" stroke="#94a3b8" strokeWidth="2" /></pattern></defs>
    {mechanism.joints.map((joint) => { const a = byId.get(joint.bodyA); const b = byId.get(joint.bodyB); if (!a || !b) return null; return <g key={joint.id}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={joint.color} strokeWidth="2" /><JointGlyph x={(a.x + b.x) / 2} y={(a.y + b.y) / 2} type={joint.type} color={joint.color} /><text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 12} fill="#cbd5e1" fontSize="8" textAnchor="middle">{JOINT_LABELS[joint.type]}</text></g>; })}
    {nodes.map((node, index) => <g key={node.id}><circle cx={node.x} cy={node.y} r="17" fill={node.id === mechanism.groundBodyId ? 'url(#ground-hatch)' : COLORS[index % COLORS.length]} stroke={node.id === mechanism.groundBodyId ? '#e2e8f0' : '#061018'} strokeWidth="2" /><text x={node.x} y={node.y + 3} fill="#061018" fontSize="9" fontWeight="700" textAnchor="middle">{index + 1}</text><text x={node.x} y={node.y + 31} fill="#cbd5e1" fontSize="8" textAnchor="middle">{node.name.slice(0, 18)}</text></g>)}
    {!bodies.length && <text x="320" y="130" fill="#64748b" fontSize="11" textAnchor="middle">Ajoutez des classes d’équivalence dans la scène pour construire le graphe.</text>}
  </svg>;
}
function JointGlyph({ x, y, type, color }: { x: number; y: number; type: NormalizedJointType; color: string }) {
  if (type === 'pivot' || type === 'rotule') return <g><circle cx={x} cy={y} r="6" fill="#071019" stroke={color} strokeWidth="2" /><circle cx={x} cy={y} r="2" fill={color} /></g>;
  if (type === 'glissiere' || type === 'lineaire_rectiligne') return <g><path d={`M${x - 6} ${y - 6}v12m12-12v12M${x - 6} ${y}h12`} stroke={color} strokeWidth="2" fill="none" /></g>;
  if (type === 'encastrement') return <path d={`M${x - 5} ${y - 6}v12m3-12v12m3-12v12m3-12v12`} stroke={color} strokeWidth="1.5" />;
  return <g><circle cx={x} cy={y} r="5" fill="#071019" stroke={color} strokeWidth="1.5" /><path d={`M${x - 7} ${y + 7}h14`} stroke={color} strokeWidth="1.5" /></g>;
}
function graphPositions(bodies: Array<{ id: string; name: string }>) {
  return bodies.map((body, index) => { const angle = -Math.PI / 2 + 2 * Math.PI * index / Math.max(1, bodies.length); return { ...body, x: 320 + 210 * Math.cos(angle), y: 118 + 78 * Math.sin(angle) }; });
}
function buildMechanismSvg(bodies: Array<{ id: string; name: string }>, mechanism: Mechanism): string {
  const nodes = graphPositions(bodies); const byId = new Map(nodes.map((node) => [node.id, node]));
  const links = mechanism.joints.map((joint) => { const a = byId.get(joint.bodyA); const b = byId.get(joint.bodyB); if (!a || !b) return ''; const x = (a.x + b.x) / 2; const y = (a.y + b.y) / 2; return `<g><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${joint.color}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="8" fill="#071019" stroke="${joint.color}" stroke-width="3"/><text x="${x}" y="${y - 12}" fill="#111827" font-size="9" text-anchor="middle">${escapeXml(JOINT_LABELS[joint.type])}</text></g>`; }).join('');
  const vertices = nodes.map((node, index) => `<g><circle cx="${node.x}" cy="${node.y}" r="17" fill="${node.id === mechanism.groundBodyId ? '#64748b' : COLORS[index % COLORS.length]}"/><text x="${node.x}" y="${node.y + 4}" fill="#071019" font-size="10" font-weight="700" text-anchor="middle">${index + 1}</text><text x="${node.x}" y="${node.y + 32}" fill="#111827" font-size="9" text-anchor="middle">${escapeXml(node.name)}</text></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 250"><rect width="640" height="250" fill="white"/>${links}${vertices}</svg>`;
}
function escapeXml(value: string) { return value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]!); }
function download(blob: Blob, filename: string) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url); }
function slug(value: string) { return value.normalize('NFKD').replace(/[^\w.-]+/g, '-').toLowerCase(); }
const Metric = ({ label, value }: { label: string; value: number }) => <div className="rounded border border-white/[.06] bg-black/20 px-2 py-1.5"><div className="font-mono text-[7px] text-slate-600">{label}</div><div className="mt-0.5 font-mono text-xs text-white">{value}</div></div>;

function FourBarPlot({ samples }: { samples: FourBarSample[] }) {
  const width = 560; const height = 145; const pad = 22;
  const min = Math.min(...samples.map((sample) => sample.outputDeg)); const max = Math.max(...samples.map((sample) => sample.outputDeg)); const span = Math.max(1, max - min);
  const path = samples.map((sample, index) => `${index ? 'L' : 'M'}${pad + index / (samples.length - 1) * (width - 2 * pad)},${height - pad - (sample.outputDeg - min) / span * (height - 2 * pad)}`).join(' ');
  return <div className="mt-2 rounded border border-white/[.06] bg-black/20 p-2"><div className="mb-1 flex justify-between text-[7px] text-slate-500"><span>Angle sortie · min {min.toFixed(1)}° / max {max.toFixed(1)}°</span><span>{samples.length} points</span></div><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Courbe de l’angle de sortie du quadrilatère articulé" className="w-full"><path d={`M${pad} ${pad}V${height - pad}H${width - pad}`} stroke="#334155" fill="none"/><path d={path} stroke="#a78bfa" strokeWidth="2" fill="none" /></svg></div>;
}
