import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Download,
  GitBranch,
  Info,
  Layers,
  Move3d,
  Grid3X3,
} from 'lucide-react';
import type { MechaProject } from '../types/mecha';
import {
  ISO_3952_SPECS,
  analyzeMechanismTopology,
  buildDualTorsorsLatex,
  runFourBarKinematicSweep,
  transportTorsorToPoint,
} from './advancedJointEngine';
import { MechanismBenchmarksPanel } from './MechanismBenchmarksPanel';
import { MathFormula } from '../utils/mathLatex';

type PanelTab = 'topology' | 'torsors' | 'solver' | 'benchmarks';
type CurveMode = 'position' | 'velocity' | 'acceleration' | 'transmission';

interface AdvancedLiaisonsPanelProps {
  project: MechaProject;
  selectedJointId?: string | null;
  onSelectJoint?: (jointId: string) => void;
  onNotify?: (msg: string) => void;
}

/**
 * Panneau additif d'analyse avancée des liaisons ISO 3952 :
 *  1) Topologie & hyperstatisme (n, p, c, γ = p - n + c, cycles BFS, m, h, matrice 6-DDL)
 *  2) Torseurs cinématique {V} & statique {T} + transport de Babinet en un point P(x,y,z)
 *  3) Solveur cinématique numérique Newton-Raphson (position θ, vitesse ω, accélération α) + CSV
 */
export const AdvancedLiaisonsPanel: React.FC<AdvancedLiaisonsPanelProps> = ({
  project,
  selectedJointId,
  onSelectJoint,
  onNotify,
}) => {
  const [tab, setTab] = useState<PanelTab>('topology');
  const topology = useMemo(() => analyzeMechanismTopology(project), [project]);

  // --- Torseur transport state ---
  const [activeJointId, setActiveJointId] = useState<string>(
    selectedJointId || project.joints[0]?.id || ''
  );
  const currentJoint =
    project.joints.find((j) => j.id === (selectedJointId || activeJointId)) ??
    project.joints[0] ??
    null;

  const [torsorSymbol, setTorsorSymbol] = useState<'V' | 'T'>('T');
  const [px, setPx] = useState(0.08);
  const [py, setPy] = useState(0.04);
  const [pz, setPz] = useState(0);
  const [rx, setRx] = useState(120);
  const [ry, setRy] = useState(-45);
  const [rz, setRz] = useState(0);
  const [mox, setMox] = useState(0);
  const [moy, setMoy] = useState(0);
  const [moz, setMoz] = useState(12);

  const dualLatex = useMemo(() => {
    if (!currentJoint) return null;
    const ax: 'x' | 'y' | 'z' =
      currentJoint.axis === 'x' || currentJoint.axis === 'y' ? currentJoint.axis : 'z';
    return buildDualTorsorsLatex(
      currentJoint.type,
      currentJoint.solid1,
      currentJoint.solid2,
      currentJoint.centerLabel || currentJoint.id,
      ax
    );
  }, [currentJoint]);

  const transported = useMemo(() => {
    const ox = currentJoint ? Number((currentJoint.position.x / 1000).toFixed(3)) : 0;
    const oy = currentJoint ? Number((currentJoint.position.y / 1000).toFixed(3)) : 0;
    const oz = currentJoint ? Number((currentJoint.position.z / 1000).toFixed(3)) : 0;
    return transportTorsorToPoint({
      label: currentJoint ? `${currentJoint.id}` : 'L',
      symbol: torsorSymbol,
      originO: { x: ox, y: oy, z: oz },
      targetP: { x: px, y: py, z: pz },
      resultant: { x: rx, y: ry, z: rz },
      momentAtO: { x: mox, y: moy, z: moz },
      unitR: torsorSymbol === 'T' ? 'N' : 'rad/s',
      unitM: torsorSymbol === 'T' ? 'N·m' : 'm/s',
    });
  }, [currentJoint, torsorSymbol, px, py, pz, rx, ry, rz, mox, moy, moz]);

  // --- Newton-Raphson 4R full sweep state ---
  const [l0, setL0] = useState(140);
  const [l1, setL1] = useState(45);
  const [l2, setL2] = useState(125);
  const [l3, setL3] = useState(95);
  const [omega2, setOmega2] = useState(10);
  const [alpha2, setAlpha2] = useState(0);
  const [curveMode, setCurveMode] = useState<CurveMode>('velocity');

  const sweep = useMemo(
    () =>
      runFourBarKinematicSweep({
        l0,
        l1,
        l2,
        l3,
        omega2RadS: omega2,
        alpha2RadS2: alpha2,
        steps: 72,
      }),
    [l0, l1, l2, l3, omega2, alpha2]
  );

  const exportCsv = () => {
    const blob = new Blob([sweep.csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id}-cinematique-4R-newton.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`Courbes (θ, ω, α, μ) exportées en CSV (${sweep.samples.length} points).`);
  };

  return (
    <section className="rounded-3xl border border-cyan-500/30 bg-[#060e1c]/92 p-4 sm:p-5 shadow-[0_0_40px_-18px_rgba(0,245,212,0.35)]">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-[#00F5D4]">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-white sm:text-base">
                Moteur Avancé ISO 3952 · Torseurs, Hyperstatisme &amp; Newton-Raphson
              </h3>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
                SI-Studio Engine
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Synchronisé avec « {project.name} » — {topology.n} solides, {topology.p} liaisons, γ = {topology.gamma}, h = {topology.hSpatial} (3D) / {topology.hPlanar} (plan).
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-slate-800 bg-slate-950/90 p-1 text-xs">
          {[
            { id: 'topology' as const, label: 'Topologie & 6-DDL', Icon: GitBranch },
            { id: 'torsors' as const, label: 'Torseurs & Transport P', Icon: Move3d },
            { id: 'solver' as const, label: 'Solveur 4R (θ, ω, α)', Icon: Activity },
            { id: 'benchmarks' as const, label: 'Lois E/S & Rang Gauss', Icon: Grid3X3 },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                tab === id
                  ? 'bg-gradient-to-r from-[#00F5D4] to-sky-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ====================================================================
       * TAB 1 : TOPOLOGIE, CYCLES BFS, HYPERSTATISME & MATRICE 6-DDL
       * ================================================================== */}
      {tab === 'topology' && (
        <div className="mt-4 space-y-4">
          {/* KPI grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8 font-mono">
            {[
              ['Solides n', String(topology.n), 'text-white'],
              ['Liaisons p', String(topology.p), 'text-cyan-300'],
              ['Comp. c', String(topology.c), 'text-slate-200'],
              ['Cycles γ', String(topology.gamma), 'text-[#00F5D4]'],
              ['Σ DDL (Iᶜ)', String(topology.IcSpatial), 'text-emerald-300'],
              ['Inconnues Nˢ', String(topology.NsStatic), 'text-amber-300'],
              ['Mobilité m', `${topology.m} (${topology.mu}u+${topology.mi}i)`, 'text-sky-300'],
              [
                'Hyperstat. h',
                `${topology.hSpatial} / ${topology.hPlanar}p`,
                topology.hSpatial === 0
                  ? 'text-emerald-300'
                  : topology.hSpatial > 3
                    ? 'text-rose-300'
                    : 'text-amber-300',
              ],
            ].map(([lbl, val, tone]) => (
              <div
                key={lbl}
                className="rounded-2xl border border-slate-800 bg-slate-950/80 p-2.5 text-center"
              >
                <div className="text-[9px] uppercase tracking-wider text-slate-400">{lbl}</div>
                <div className={`mt-0.5 text-sm font-extrabold ${tone}`}>{val}</div>
              </div>
            ))}
          </div>

          {/* Exact KaTeX analytical equations */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
            {[
              ['Nombre cyclomatique', topology.formulasLatex.cyclomatic],
              ['Formule cinématique 3D', topology.formulasLatex.hyperstatismSpatial],
              ['Formule plane (Grübler)', topology.formulasLatex.hyperstatismPlanar],
              ['Vérification statique (PFS)', topology.formulasLatex.staticCheck],
            ].map(([title, latex]) => (
              <div
                key={title}
                className="overflow-x-auto rounded-2xl border border-slate-800/90 bg-[#040a14] p-3"
              >
                <div className="mb-1.5 font-mono text-[9px] uppercase tracking-wider text-cyan-300/90">
                  {title}
                </div>
                <MathFormula latex={latex} />
              </div>
            ))}
          </div>

          {/* Alerts + Fundamental Loops */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-7">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Alertes d’hyperstatisme &amp; sur-contraintes ({topology.alerts.length})
              </div>
              {topology.alerts.map((al) => (
                <div
                  key={al.code}
                  className={`flex items-start gap-2.5 rounded-2xl border p-3 text-xs ${
                    al.severity === 'critical'
                      ? 'border-rose-500/45 bg-rose-950/25 text-rose-100'
                      : al.severity === 'warning'
                        ? 'border-amber-400/45 bg-amber-950/25 text-amber-100'
                        : 'border-emerald-400/35 bg-emerald-950/20 text-emerald-100'
                  }`}
                >
                  {al.severity === 'critical' || al.severity === 'warning' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  )}
                  <div>
                    <div className="font-bold">{al.title}</div>
                    <p className="mt-0.5 text-[11px] opacity-90">{al.message}</p>
                    <p className="mt-1 font-mono text-[10px] opacity-80">→ {al.recommendation}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-3.5 lg:col-span-5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <span>Chaînes &amp; Boucles BFS</span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[#00F5D4]">
                  {topology.chainCategory.replace('_', ' ')}
                </span>
              </div>
              {topology.cycles.length === 0 ? (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-slate-700 p-3 text-[11px] text-slate-400">
                  <Info className="h-4 w-4 text-sky-300" />
                  Chaîne ouverte pure (γ = 0) : aucune boucle fermée détectée.
                </div>
              ) : (
                <div className="mt-2.5 space-y-1.5">
                  {topology.cycles.map((cyc, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-cyan-500/25 bg-[#040c18] px-3 py-2 font-mono text-[11px] text-cyan-200"
                    >
                      <span className="mr-2 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold text-[#00F5D4]">
                        B{idx + 1}
                      </span>
                      {cyc.join(' → ')}
                    </div>
                  ))}
                </div>
              )}
              {topology.openBranchSolids.length > 0 && (
                <div className="mt-2.5 font-mono text-[10px] text-slate-400">
                  Extrémités ouvertes :{' '}
                  <span className="text-amber-300">{topology.openBranchSolids.join(', ')}</span>
                </div>
              )}
            </div>
          </div>

          {/* 6-DDL Matrix table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#040a14]">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-slate-800 bg-slate-950/85 text-[9.5px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">Liaison</th>
                  <th className="px-3 py-2">Type ISO 3952</th>
                  <th className="px-3 py-2">Solides</th>
                  <th className="px-2 py-2 text-center">Axe</th>
                  <th className="px-2 py-2 text-center">Tx</th>
                  <th className="px-2 py-2 text-center">Ty</th>
                  <th className="px-2 py-2 text-center">Tz</th>
                  <th className="px-2 py-2 text-center">Rx</th>
                  <th className="px-2 py-2 text-center">Ry</th>
                  <th className="px-2 py-2 text-center">Rz</th>
                  <th className="px-2 py-2 text-center">DDL</th>
                  <th className="px-2 py-2 text-center">Nˢ</th>
                  <th className="px-2 py-2 text-center">Boucle</th>
                </tr>
              </thead>
              <tbody>
                {topology.jointRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => {
                      setActiveJointId(row.id);
                      onSelectJoint?.(row.id);
                    }}
                    className={`cursor-pointer border-b border-slate-900 transition hover:bg-cyan-500/10 ${
                      currentJoint?.id === row.id ? 'bg-cyan-500/15' : ''
                    }`}
                  >
                    <td className="px-3 py-2 font-bold text-[#00F5D4]">
                      {row.id} ({row.pointLabel})
                    </td>
                    <td className="px-3 py-2 text-slate-200">
                      {row.type}{' '}
                      <span className="text-[9px] text-slate-500">[{row.isoCode}]</span>
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {row.solid1} ↔ {row.solid2}
                    </td>
                    <td className="px-2 py-2 text-center uppercase text-amber-300">{row.axis}</td>
                    {(['Tx', 'Ty', 'Tz', 'Rx', 'Ry', 'Rz'] as const).map((k) => (
                      <td key={k} className="px-2 py-2 text-center">
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${
                            row.mask[k] === 1
                              ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50'
                              : 'bg-slate-900 text-slate-600'
                          }`}
                        >
                          {row.mask[k]}
                        </span>
                      </td>
                    ))}
                    <td className="px-2 py-2 text-center font-bold text-emerald-300">{row.dof}</td>
                    <td className="px-2 py-2 text-center font-bold text-amber-300">
                      {row.staticUnknowns}
                    </td>
                    <td className="px-2 py-2 text-center">
                      {row.inCycle ? (
                        <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] text-[#00F5D4]">
                          Fermée
                        </span>
                      ) : (
                        <span className="text-[9px] text-slate-500">Ouverte</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 2 : TORSEURS CINÉMATIQUE & STATIQUE + TRANSPORT BABINET EN P
       * ================================================================== */}
      {tab === 'torsors' && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#040a14] p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Layers className="h-4 w-4 text-[#00F5D4]" />
                Dualité Cinématique / Statique (Liaison parfaite)
              </div>
              <select
                value={currentJoint?.id ?? ''}
                onChange={(e) => {
                  setActiveJointId(e.target.value);
                  onSelectJoint?.(e.target.value);
                }}
                className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-[11px] text-cyan-200"
              >
                {project.joints.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.id} · {j.type} ({j.solid1}/{j.solid2})
                  </option>
                ))}
              </select>
            </div>

            {currentJoint && dualLatex ? (
              <>
                <div className="overflow-x-auto rounded-xl border border-cyan-500/25 bg-slate-950/90 p-3">
                  <div className="mb-1 font-mono text-[9px] uppercase text-cyan-300">
                    Torseur cinématique (DDL = {currentJoint.ddl})
                  </div>
                  <MathFormula latex={dualLatex.kinematicLatex} displayMode />
                </div>
                <div className="overflow-x-auto rounded-xl border border-amber-400/25 bg-slate-950/90 p-3">
                  <div className="mb-1 font-mono text-[9px] uppercase text-amber-300">
                    Torseur statique transmissible (Inconnues = {6 - currentJoint.ddl})
                  </div>
                  <MathFormula latex={dualLatex.staticLatex} displayMode />
                </div>
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 font-mono text-[10px] text-emerald-200">
                  {dualLatex.comomentNote}
                </div>
                <div className="text-[11px] text-slate-400">
                  <strong className="text-slate-200">Invariant géométrique :</strong>{' '}
                  {ISO_3952_SPECS[currentJoint.type]?.geometricInvariant} ·{' '}
                  <strong className="text-slate-200">Ex. industriel :</strong>{' '}
                  {ISO_3952_SPECS[currentJoint.type]?.industrialExample}
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
                Aucune liaison dans le projet actif.
              </div>
            )}
          </div>

          {/* Interactive 3D Transport Calculator (Babinet / Varignon) */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#040a14] p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-white">
                Transport de Torseur (Relation de Varignon / Babinet)
              </div>
              <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-0.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setTorsorSymbol('T')}
                  className={`rounded-lg px-2 py-0.5 font-bold ${
                    torsorSymbol === 'T' ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  Statique {'{T}'}
                </button>
                <button
                  type="button"
                  onClick={() => setTorsorSymbol('V')}
                  className={`rounded-lg px-2 py-0.5 font-bold ${
                    torsorSymbol === 'V' ? 'bg-[#00F5D4] text-slate-950' : 'text-slate-400'
                  }`}
                >
                  Cinématique {'{V}'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-center">
              <MathFormula
                latex={
                  torsorSymbol === 'T'
                    ? '\\vec{M}_P = \\vec{M}_O + \\overrightarrow{PO} \\wedge \\vec{R}'
                    : '\\vec{V}_P = \\vec{V}_O + \\overrightarrow{PO} \\wedge \\vec{\\Omega}'
                }
              />
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
              {[
                ['Px (m)', px, setPx],
                ['Py (m)', py, setPy],
                ['Pz (m)', pz, setPz],
                [torsorSymbol === 'T' ? 'Rx (N)' : 'ωx (rad/s)', rx, setRx],
                [torsorSymbol === 'T' ? 'Ry (N)' : 'ωy (rad/s)', ry, setRy],
                [torsorSymbol === 'T' ? 'Rz (N)' : 'ωz (rad/s)', rz, setRz],
                [torsorSymbol === 'T' ? 'MOx (N·m)' : 'VOx (m/s)', mox, setMox],
                [torsorSymbol === 'T' ? 'MOy (N·m)' : 'VOy (m/s)', moy, setMoy],
                [torsorSymbol === 'T' ? 'MOz (N·m)' : 'VOz (m/s)', moz, setMoz],
              ].map(([lbl, val, setter]) => (
                <label
                  key={lbl as string}
                  className="rounded-xl border border-slate-800 bg-slate-950/90 px-2 py-1.5 text-slate-400"
                >
                  <div>{lbl as string}</div>
                  <input
                    type="number"
                    step="any"
                    value={val as number}
                    onChange={(e) => (setter as (n: number) => void)(Number(e.target.value) || 0)}
                    className="mt-0.5 w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="overflow-x-auto rounded-xl border border-emerald-400/35 bg-emerald-950/20 p-3 text-center">
              <MathFormula latex={transported.latex} displayMode />
            </div>

            <div className="flex flex-wrap justify-between gap-2 font-mono text-[10px] text-slate-300">
              <span>
                PO = ({transported.vectorPO.x.toFixed(3)}, {transported.vectorPO.y.toFixed(3)},{' '}
                {transported.vectorPO.z.toFixed(3)}) m
              </span>
              <span>
                Automoment I = <strong className="text-[#00F5D4]">{transported.comomentScalar}</strong>
                {transported.pitchScalar !== null && (
                  <>
                    {' '}
                    · Pas p = <strong className="text-amber-300">{transported.pitchScalar}</strong>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 3 : SOLVEUR NEWTON-RAPHSON COMPLET (POSITION, VITESSE, ACCÉL.)
       * ================================================================== */}
      {tab === 'solver' && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 font-mono text-[10px]">
            {[
              ['L₀ bâti (mm)', l0, 60, 240, setL0],
              ['L₁ maniv. (mm)', l1, 15, 110, setL1],
              ['L₂ bielle (mm)', l2, 40, 220, setL2],
              ['L₃ balanc. (mm)', l3, 40, 200, setL3],
              ['ω₂ (rad/s)', omega2, 1, 50, setOmega2],
              ['α₂ (rad/s²)', alpha2, -40, 40, setAlpha2],
            ].map(([lbl, val, min, max, setter]) => (
              <label
                key={lbl as string}
                className="rounded-xl border border-slate-800 bg-slate-950/85 p-2 text-slate-300"
              >
                <div className="flex justify-between">
                  <span>{lbl as string}</span>
                  <strong className="text-[#00F5D4]">{val as number}</strong>
                </div>
                <input
                  type="range"
                  min={min as number}
                  max={max as number}
                  value={val as number}
                  onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[#00F5D4]"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <span
                className={`rounded-lg border px-2 py-1 font-bold ${
                  sweep.isGrashof
                    ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                    : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                }`}
              >
                {sweep.grashofClass}
              </span>
              <span className="rounded-lg bg-slate-950 px-2 py-1 text-slate-300">
                μ ∈ [{sweep.minTransmissionDeg}°, {sweep.maxTransmissionDeg}°]
              </span>
              <span className="rounded-lg bg-slate-950 px-2 py-1 text-sky-300">
                |ω₄|max = {sweep.maxOmega4RadS} rad/s
              </span>
              <span className="rounded-lg bg-slate-950 px-2 py-1 text-fuchsia-300">
                |α₄|max = {sweep.maxAlpha4RadS2} rad/s²
              </span>
              {sweep.singularityAnglesDeg.length > 0 && (
                <span className="rounded-lg border border-rose-500/45 bg-rose-500/15 px-2 py-1 text-rose-200">
                  ⚠ {sweep.singularityAnglesDeg.length} zone(s) singulière(s)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['position', 'Position θ'],
                  ['velocity', 'Vitesse ω'],
                  ['acceleration', 'Accél. α'],
                  ['transmission', 'Angle μ'],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCurveMode(m)}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold ${
                    curveMode === m
                      ? 'bg-[#00F5D4] text-slate-950'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                <Download className="h-3 w-3" /> CSV
              </button>
            </div>
          </div>

          <SweepSvgChart samples={sweep.samples} mode={curveMode} />
        </div>
      )}

      {tab === 'benchmarks' && (
        <div className="mt-4">
          <MechanismBenchmarksPanel project={project} onNotify={onNotify} />
        </div>
      )}
    </section>
  );
};

const SweepSvgChart: React.FC<{
  samples: ReturnType<typeof runFourBarKinematicSweep>['samples'];
  mode: CurveMode;
}> = ({ samples, mode }) => {
  const seriesA = samples.map((s) =>
    mode === 'position'
      ? s.theta3Deg
      : mode === 'velocity'
        ? s.omega3RadS
        : mode === 'acceleration'
          ? s.alpha3RadS2
          : s.transmissionAngleDeg
  );
  const seriesB =
    mode === 'transmission'
      ? null
      : samples.map((s) =>
          mode === 'position'
            ? s.theta4Deg
            : mode === 'velocity'
              ? s.omega4RadS
              : s.alpha4RadS2
        );

  const allVals = [...seriesA, ...(seriesB ?? [])].filter(Number.isFinite);
  const minV = Math.min(...allVals, 0);
  const maxV = Math.max(...allVals, 1);
  const span = maxV - minV || 1;

  const W = 760;
  const H = 190;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const xOf = (i: number) => padL + (i / Math.max(1, samples.length - 1)) * (W - padL - padR);
  const yOf = (v: number) => padT + (1 - (v - minV) / span) * (H - padT - padB);

  const ptsA = seriesA.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
  const ptsB = seriesB
    ? seriesB.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')
    : null;

  const labelA =
    mode === 'position'
      ? 'θ₃ bielle (°)'
      : mode === 'velocity'
        ? 'ω₃ (rad/s)'
        : mode === 'acceleration'
          ? 'α₃ (rad/s²)'
          : 'Angle de transmission μ (°)';
  const labelB =
    mode === 'position'
      ? 'θ₄ balancier (°)'
      : mode === 'velocity'
        ? 'ω₄ (rad/s)'
        : 'α₄ (rad/s²)';

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#030812] p-3">
      <div className="mb-1.5 flex flex-wrap items-center justify-between font-mono text-[10px]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#00F5D4]">
            <span className="h-2 w-4 rounded bg-[#00F5D4]" /> {labelA}
          </span>
          {ptsB && (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <span className="h-2 w-4 rounded bg-amber-300" /> {labelB}
            </span>
          )}
        </div>
        <span className="text-slate-500">Balayage θ₂ : 0° → 360° ({samples.length} pts Newton-Raphson)</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full">
        {/* Horizontal axis zero */}
        <line
          x1={padL}
          y1={yOf(0)}
          x2={W - padR}
          y2={yOf(0)}
          stroke="rgba(148,163,184,0.28)"
          strokeDasharray="4 4"
        />
        {/* Vertical degree ticks */}
        {[0, 90, 180, 270, 360].map((deg) => {
          const x = padL + (deg / 360) * (W - padL - padR);
          return (
            <g key={deg}>
              <line x1={x} y1={padT} x2={x} y2={H - padB} stroke="rgba(51,65,85,0.45)" />
              <text
                x={x}
                y={H - 8}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={10}
                fontFamily="monospace"
              >
                {deg}°
              </text>
            </g>
          );
        })}
        {/* Min/Max labels */}
        <text x={padL - 6} y={padT + 8} textAnchor="end" fill="#94a3b8" fontSize={9.5} fontFamily="monospace">
          {maxV.toFixed(1)}
        </text>
        <text x={padL - 6} y={H - padB} textAnchor="end" fill="#94a3b8" fontSize={9.5} fontFamily="monospace">
          {minV.toFixed(1)}
        </text>
        {/* Singularity vertical highlights */}
        {samples.map((s, i) =>
          s.nearSingularity ? (
            <rect
              key={i}
              x={xOf(i) - 2}
              y={padT}
              width={4}
              height={H - padT - padB}
              fill="rgba(244,63,94,0.22)"
            />
          ) : null
        )}
        <polyline fill="none" stroke="#00F5D4" strokeWidth={2.2} points={ptsA} />
        {ptsB && <polyline fill="none" stroke="#fbbf24" strokeWidth={2.2} points={ptsB} />}
      </svg>
    </div>
  );
};
