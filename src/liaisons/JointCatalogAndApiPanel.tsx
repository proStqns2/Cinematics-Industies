import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Compass,
  Loader2,
  Plus,
  Server,
  Sparkles,
} from 'lucide-react';
import type { AxisName, JointType, MechanicalAnalysis, MechaProject } from '../types/mecha';
import {
  buildJointWithType,
  JOINT_CATALOG,
  JOINT_TYPE_LIST,
} from '../utils/mechanicalCalc';
import { IsoSymbolBadge } from '../engine/iso3952Symbols';

interface JointCatalogAndApiPanelProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onSelectJoint: (jid: string) => void;
  onNotify: (msg: string) => void;
}

type CatalogFilter = 'all' | 'base' | 'transmission' | 'actuator';

const TRANSMISSION_TYPES = new Set<JointType>([
  'engrenage',
  'courroie_poulie',
  'chaine_pignon',
  'came_galet',
  'cremaillere',
  'cardan',
]);

const ACTUATOR_TYPES = new Set<JointType>(['ressort', 'amortisseur', 'verin']);

function cross(
  a: [number, number, number],
  b: [number, number, number]
): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export const JointCatalogAndApiPanel: React.FC<JointCatalogAndApiPanelProps> = ({
  project,
  analysis,
  onUpdateProject,
  onSelectJoint,
  onNotify,
}) => {
  const [filter, setFilter] = useState<CatalogFilter>('all');
  const [solid1, setSolid1] = useState<string>(project.solids[0]?.id ?? 'S0');
  const [solid2, setSolid2] = useState<string>(
    project.solids[Math.min(1, project.solids.length - 1)]?.id ?? 'S0'
  );
  const [axis, setAxis] = useState<AxisName>('z');

  // Varignon torsor transport inputs (A -> P in mm, converted to m)
  const [ax, setAx] = useState(0);
  const [ay, setAy] = useState(0);
  const [az, setAz] = useState(0);
  const [px, setPx] = useState(120);
  const [py, setPy] = useState(40);
  const [pz, setPz] = useState(0);
  const [rx, setRx] = useState(0);
  const [ry, setRy] = useState(-250);
  const [rz, setRz] = useState(0);
  const [mx, setMx] = useState(0);
  const [my, setMy] = useState(0);
  const [mz, setMz] = useState(12);
  const [torsorMode, setTorsorMode] = useState<'static' | 'kinematic'>('static');

  // Backend API hyperstatism audit state
  const [apiBusy, setApiBusy] = useState(false);
  const [apiResult, setApiResult] = useState<{
    source: 'backend-api' | 'local-engine';
    status: string;
    gamma: number;
    ic: number;
    h: number;
    latencyMs: number;
    note: string;
  } | null>(null);

  const filteredJoints = useMemo(() => {
    return JOINT_TYPE_LIST.filter((entry) => {
      const jt = entry.type;
      if (filter === 'transmission') return TRANSMISSION_TYPES.has(jt);
      if (filter === 'actuator') return ACTUATOR_TYPES.has(jt);
      if (filter === 'base') return !TRANSMISSION_TYPES.has(jt) && !ACTUATOR_TYPES.has(jt);
      return true;
    });
  }, [filter]);

  const varignon = useMemo(() => {
    // PA = A - P in meters (Babinet/Varignon: M_P = M_A + PA ^ R)
    const pa: [number, number, number] = [(ax - px) / 1000, (ay - py) / 1000, (az - pz) / 1000];
    const R: [number, number, number] = [rx, ry, rz];
    const Ma: [number, number, number] = [mx, my, mz];
    const c = cross(pa, R);
    const Mp: [number, number, number] = [Ma[0] + c[0], Ma[1] + c[1], Ma[2] + c[2]];
    const inv = dot(R, Ma);
    const normR2 = dot(R, R);
    const pitch = normR2 > 1e-9 ? inv / normR2 : 0;
    return { pa, Mp, inv, pitch, normMp: Math.hypot(...Mp), normR: Math.sqrt(normR2) };
  }, [ax, ay, az, px, py, pz, rx, ry, rz, mx, my, mz]);

  const handleAddJointFromCatalog = (jt: JointType) => {
    const meta = JOINT_CATALOG[jt];
    const nextIdx = project.joints.length + 1;
    const id = `L${String(nextIdx).padStart(2, '0')}`;
    const s1 = project.solids.some((s) => s.id === solid1) ? solid1 : project.solids[0]?.id ?? 'S0';
    let s2 = project.solids.some((s) => s.id === solid2)
      ? solid2
      : project.solids[Math.min(1, project.solids.length - 1)]?.id ?? 'S0';
    let createdSolidId: string | null = null;

    if (s1 === s2) {
      createdSolidId = `S${project.solids.length}`;
      s2 = createdSolidId;
    }

    const base = buildJointWithType(
      {
        id,
        name: `${meta.label} ${s1}/${s2}`,
        type: jt,
        solid1: s1,
        solid2: s2,
        centerLabel: String.fromCharCode(65 + ((nextIdx - 1) % 26)),
        position: {
          x: Math.round(-40 + ((nextIdx * 42) % 220)),
          y: Math.round(-20 + Math.floor(nextIdx / 4) * 38),
          z: 0,
        },
        axis,
        dof: meta.getDof(axis),
        ddl: meta.ddl,
        confidence: 100,
        geometricCondition: `${meta.label} d'axe ${axis.toUpperCase()}`,
      },
      jt,
      axis
    );

    onUpdateProject((prev) => ({
      ...prev,
      solids: createdSolidId
        ? [
            ...prev.solids,
            {
              id: createdSolidId,
              name: `Solide ${createdSolidId}`,
              shortName: createdSolidId,
              color: ['#38BDF8', '#F59E0B', '#A78BFA', '#34D399', '#FB7185'][
                prev.solids.length % 5
              ],
              isGround: false,
              parts: [`Pièce ${createdSolidId}`],
              role: 'Ajouté depuis le catalogue 20 liaisons ISO 3952',
            },
          ]
        : prev.solids,
      joints: [...prev.joints, base],
    }));
    onSelectJoint(id);
    onNotify(
      `Liaison ${id} (${meta.label}) ajoutée entre ${s1} et ${s2}${createdSolidId ? ` (solide ${createdSolidId} créé)` : ''}.`
    );
  };

  const handleRunBackendAudit = async () => {
    setApiBusy(true);
    const t0 = performance.now();
    try {
      const resp = await fetch('/api/v1/solve/hyperstatism', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          N: project.solids.length,
          L: project.joints.length,
          mu: project.mu,
          mi: project.mi,
          joints: project.joints.map((j) => ({ id: j.id, type: j.type, ddl: j.ddl, axis: j.axis })),
        }),
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      if (resp.ok) {
        const data = (await resp.json()) as {
          gamma?: number;
          Ic?: number;
          ic?: number;
          h?: number;
          status?: string;
        };
        setApiResult({
          source: 'backend-api',
          status: data.status ?? analysis.status,
          gamma: data.gamma ?? analysis.gamma,
          ic: data.Ic ?? data.ic ?? analysis.Ic,
          h: data.h ?? analysis.h,
          latencyMs,
          note: 'Vérifié par serveur REST Express /api/v1/solve/hyperstatism',
        });
        onNotify(`Audit backend API terminé en ${latencyMs} ms (h = ${data.h ?? analysis.h}).`);
        return;
      }
      throw new Error(`HTTP ${resp.status}`);
    } catch {
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      setApiResult({
        source: 'local-engine',
        status: analysis.status,
        gamma: analysis.gamma,
        ic: analysis.Ic,
        h: analysis.h,
        latencyMs,
        note: 'API backend hors ligne → calcul exact local TypeScript (h = m − Ic + 6γ)',
      });
      onNotify(`Solveur local exécuté (h = ${analysis.h}) — démarrez npm run api:express pour le mode serveur.`);
    } finally {
      setApiBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-5">
      {/* Top 20 ISO Catalog Card */}
      <div className="rounded-2xl border border-slate-800 bg-[#080f1d] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F5D4]">
              <Sparkles className="h-3.5 w-3.5" />
              Catalogue complet · {JOINT_TYPE_LIST.length} liaisons ISO 3952 &amp; transmissions
            </div>
            <h2 className="mt-0.5 text-base font-bold text-white">
              Insérer directement une liaison dans « {project.name} »
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `Toutes (${JOINT_TYPE_LIST.length})`],
                ['base', 'Élémentaires (11)'],
                ['transmission', 'Transmissions (6)'],
                ['actuator', 'Élast. & Vérins (3)'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-semibold transition cursor-pointer ${
                  filter === k
                    ? 'border-[#00F5D4]/60 bg-[#00F5D4]/15 text-[#00F5D4]'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Target Solids + Axis selectors */}
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
          <span className="font-mono text-[10px] uppercase text-slate-400">Relier :</span>
          <select
            value={solid1}
            onChange={(e) => setSolid1(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white"
          >
            {project.solids.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {s.shortName}
              </option>
            ))}
          </select>
          <span className="text-slate-500">↔</span>
          <select
            value={solid2}
            onChange={(e) => setSolid2(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white"
          >
            {project.solids.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {s.shortName}
              </option>
            ))}
          </select>
          <span className="font-mono text-[10px] uppercase text-slate-400 ml-2">Axe :</span>
          <select
            value={axis}
            onChange={(e) => setAxis(e.target.value as AxisName)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-[#00F5D4]"
          >
            {(['x', 'y', 'z', '-x', '-y', '-z'] as AxisName[]).map((a) => (
              <option key={a} value={a}>
                {a.toUpperCase()}
              </option>
            ))}
          </select>
          <span className="ml-auto text-[10px] text-slate-400">
            (Si S₁ = S₂, un nouveau solide Sₙ est créé automatiquement)
          </span>
        </div>

        {/* 20 ISO Grid */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {filteredJoints.map((meta) => {
            const jt = meta.type;
            return (
              <motion.div
                key={jt}
                whileHover={{ y: -2 }}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/75 p-3 transition hover:border-[#00F5D4]/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <IsoSymbolBadge type={jt} size={42} />
                  <div className="text-right font-mono text-[10px]">
                    <div className="rounded bg-[#00F5D4]/15 px-1.5 py-0.5 font-bold text-[#00F5D4]">
                      {meta.ddl} DDL
                    </div>
                    <div className="mt-0.5 text-slate-400">{meta.inconnuesStatiques} inc. stat.</div>
                  </div>
                </div>
                <div className="mt-2">
                  <div className="text-xs font-bold text-white">{meta.label}</div>
                  <div className="font-mono text-[9.5px] text-slate-400">
                    Code ISO : {jt}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddJointFromCatalog(jt)}
                  className="mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[#00F5D4]/35 bg-[#00F5D4]/10 py-1.5 text-[10.5px] font-bold text-[#00F5D4] transition hover:bg-[#00F5D4] hover:text-slate-950 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  Ajouter au schéma
                </button>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Bottom 2-column row: Varignon Calculator + Backend REST Bridge */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Varignon / Babinet Torsor Transport */}
        <div className="rounded-2xl border border-amber-400/30 bg-[#090e1c] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <Compass className="h-4 w-4 text-amber-300" />
              Calculateur exact de transport de torseur (Relation de Varignon)
            </div>
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 font-mono text-[10px]">
              <button
                type="button"
                onClick={() => setTorsorMode('static')}
                className={`rounded px-2 py-0.5 cursor-pointer ${
                  torsorMode === 'static' ? 'bg-amber-400/20 text-amber-200' : 'text-slate-400'
                }`}
              >
                Statique (N, N·m)
              </button>
              <button
                type="button"
                onClick={() => setTorsorMode('kinematic')}
                className={`rounded px-2 py-0.5 cursor-pointer ${
                  torsorMode === 'kinematic' ? 'bg-sky-400/20 text-sky-200' : 'text-slate-400'
                }`}
              >
                Cinématique (rad/s, m/s)
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-[10.5px]">
            <div className="space-y-1">
              <div className="text-slate-400">Point A (mm)</div>
              <input type="number" value={ax} onChange={(e) => setAx(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Ax" />
              <input type="number" value={ay} onChange={(e) => setAy(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Ay" />
              <input type="number" value={az} onChange={(e) => setAz(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Az" />
            </div>
            <div className="space-y-1">
              <div className="text-amber-300">Cible P (mm)</div>
              <input type="number" value={px} onChange={(e) => setPx(Number(e.target.value))} className="w-full rounded border border-amber-500/40 bg-slate-950 px-2 py-1 text-white" aria-label="Px" />
              <input type="number" value={py} onChange={(e) => setPy(Number(e.target.value))} className="w-full rounded border border-amber-500/40 bg-slate-950 px-2 py-1 text-white" aria-label="Py" />
              <input type="number" value={pz} onChange={(e) => setPz(Number(e.target.value))} className="w-full rounded border border-amber-500/40 bg-slate-950 px-2 py-1 text-white" aria-label="Pz" />
            </div>
            <div className="space-y-1">
              <div className="text-slate-400">{torsorMode === 'static' ? 'Résultante F (N)' : 'Rotation Ω (rad/s)'}</div>
              <input type="number" value={rx} onChange={(e) => setRx(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Rx" />
              <input type="number" value={ry} onChange={(e) => setRy(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Ry" />
              <input type="number" value={rz} onChange={(e) => setRz(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Rz" />
            </div>
            <div className="space-y-1">
              <div className="text-slate-400">{torsorMode === 'static' ? 'Moment M_A (N·m)' : 'Vitesse V_A (m/s)'}</div>
              <input type="number" value={mx} onChange={(e) => setMx(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Mx" />
              <input type="number" value={my} onChange={(e) => setMy(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="My" />
              <input type="number" value={mz} onChange={(e) => setMz(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white" aria-label="Mz" />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] sm:grid-cols-3">
            <div>
              <div className="text-[9.5px] text-slate-400">
                {torsorMode === 'static' ? 'M_P = M_A + PA ∧ F' : 'V_P = V_A + PA ∧ Ω'}
              </div>
              <div className="mt-0.5 font-bold text-[#00F5D4]">
                ({varignon.Mp[0].toFixed(2)}, {varignon.Mp[1].toFixed(2)}, {varignon.Mp[2].toFixed(2)})
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-slate-400">Norme ‖{torsorMode === 'static' ? 'M_P' : 'V_P'}‖</div>
              <div className="mt-0.5 font-bold text-amber-200">
                {varignon.normMp.toFixed(3)} {torsorMode === 'static' ? 'N·m' : 'm/s'}
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-slate-400">Automoment R·M / Pas</div>
              <div className="mt-0.5 font-bold text-emerald-300">
                {varignon.inv.toFixed(2)} ({varignon.pitch.toFixed(3)} m)
              </div>
            </div>
          </div>
        </div>

        {/* Express/Node Backend Solver Bridge */}
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-400/30 bg-[#07111a] p-4 lg:col-span-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <Server className="h-4 w-4 text-emerald-300" />
              Validation Serveur REST Express
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              Vérifiez les invariants topologiques <code className="text-emerald-300">γ = L − N + 1</code>,{' '}
              <code className="text-emerald-300">Ic = Σ ddl</code> et{' '}
              <code className="text-emerald-300">h = m − Ic + 6γ</code> via l&apos;endpoint backend{' '}
              <code className="text-[#00F5D4]">POST /api/v1/solve/hyperstatism</code>.
            </p>
            {apiResult && (
              <div className="mt-3 rounded-xl border border-emerald-400/30 bg-slate-950/90 p-3 font-mono text-[10.5px]">
                <div className="flex items-center justify-between text-emerald-300">
                  <span className="inline-flex items-center gap-1 font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {apiResult.source === 'backend-api' ? 'SERVEUR API OK' : 'FALLBACK LOCAL EXACT'}
                  </span>
                  <span>{apiResult.latencyMs} ms</span>
                </div>
                <div className="mt-1.5 text-white">
                  γ = {apiResult.gamma} · Ic = {apiResult.ic} · h = {apiResult.h} ({apiResult.status})
                </div>
                <div className="mt-1 text-[9.5px] text-slate-400">{apiResult.note}</div>
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={apiBusy}
            onClick={() => void handleRunBackendAudit()}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-[#00F5D4] px-4 py-2.5 text-xs font-black text-slate-950 transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {apiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Server className="h-3.5 w-3.5" />}
            Auditer via API /api/v1/solve/hyperstatism
          </button>
        </div>
      </div>
    </div>
  );
};
