import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  GitBranch,
  Info,
  OctagonAlert,
  Sigma,
} from 'lucide-react';
import type {
  ComputationalMechanicsReport,
  MechanicalAnalysis,
} from '../../types/mecha';
import { axisToUnicode } from '../../utils/mechanicalCalc';
import { MathFormula } from '../../utils/mathLatex';

interface TopologyLabPanelProps {
  report: ComputationalMechanicsReport;
  analysis: MechanicalAnalysis;
  selectedJointId: string | null;
  onSelectJoint: (id: string) => void;
}

export const TopologyLabPanel: React.FC<TopologyLabPanelProps> = ({
  report,
  analysis,
  selectedJointId,
  onSelectJoint,
}) => {
  const { jacobian, dofMatrix, closedLoops, openChains, subsystems, redundantJoints, closure, assumptions } =
    report;

  const rankMatch = jacobian.computedHSpatial === analysis.h;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto hud-canvas-grid p-4 space-y-4">
      {/* Row 1: Plücker Screw Jacobian Rank & Spatial vs Planar Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 p-3.5 rounded-xl bg-[#070B14]/92 border border-[#00F5D4]/30 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#00F5D4]" />
              <span className="text-xs font-display font-bold text-white uppercase tracking-wide">
                Rang Numérique du Système Cinématique (Visseurs de Plücker)
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                jacobian.isSingular
                  ? 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
                  : rankMatch
                  ? 'verify-pill-sync'
                  : 'verify-pill-drift'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              {jacobian.isSingular
                ? 'SINGULARITÉ / RANG RÉDUIT'
                : rankMatch
                ? 'FORMULE ↔ JACOBIEN EN SYNC'
                : `ÉCART m_num=${jacobian.nullitySpatial} vs m=${analysis.m}`}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[9.5px] text-slate-400">Matrice J (3D)</div>
              <div className="text-sm font-bold text-white">
                {jacobian.equationsSpatial} × {jacobian.unknownsSpatial}
              </div>
              <div className="text-[9px] text-slate-500">6γ éq. / Ic_b inc.</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[9.5px] text-slate-400">Rang r_c (3D)</div>
              <div className="text-sm font-bold text-[#00F5D4]">
                {jacobian.rankSpatial} / {jacobian.equationsSpatial}
              </div>
              <div className="text-[9px] text-slate-500">
                Plan : {jacobian.rankPlanar}/{jacobian.equationsPlanar}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[9.5px] text-slate-400">h_num (6γ − r_c)</div>
              <div className="text-sm font-bold text-emerald-300">
                {jacobian.computedHSpatial}
              </div>
              <div className="text-[9px] text-slate-500">
                Plan : {jacobian.computedHPlanar}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[9.5px] text-slate-400">Noyau m_num</div>
              <div className="text-sm font-bold text-violet-300">
                {jacobian.nullitySpatial}
              </div>
              <div className="text-[9px] text-slate-500">Déclaré : {analysis.m}</div>
            </div>
          </div>

          <p className="text-[11px] text-slate-300 leading-relaxed">{jacobian.note}</p>
        </div>

        {/* Detected Planar Closure Equations */}
        <div className="p-3.5 rounded-xl bg-[#070B14]/92 border border-slate-800 space-y-2">
          <div className="flex items-center gap-1.5 text-amber-300 font-mono text-[10px] font-bold uppercase tracking-wider">
            <Sigma className="w-3.5 h-3.5" />
            Fermeture Géométrique
          </div>
          <div className="text-xs font-semibold text-white">{closure.label}</div>
          {closure.grashofClass && (
            <div className="text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded px-2 py-1">
              {closure.grashofClass}
            </div>
          )}
          <div className="space-y-1.5 overflow-x-auto bg-slate-950 border border-slate-800/80 rounded-lg p-2 text-[11px]">
            {closure.equationsLatex.map((eq, i) => (
              <div key={i}>
                <MathFormula latex={eq} />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>
              Résidu :{' '}
              <strong className="text-[#00F5D4]">
                {closure.residualMm < 1e-6 ? '0.00' : closure.residualMm} mm
              </strong>
            </span>
            {closure.transmissionAngleDeg !== undefined && (
              <span>
                μ(θ₀) : <strong className="text-emerald-300">{closure.transmissionAngleDeg}°</strong>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Explicit 6-DOF Mobility Matrix */}
      <div className="rounded-xl bg-[#070B14]/92 border border-slate-800 overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#00F5D4] font-bold">
            Matrice des Mobilités & Degrés de Liberté (Tₓ, Tᵧ, T_z, Rₓ, Rᵧ, R_z ∈ {'{0,1}'})
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            Σ DDL = {analysis.Ic} · Σ Inc. Stat. = {dofMatrix.reduce((s, r) => s + r.staticUnknowns, 0)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-[11px]">
            <thead>
              <tr className="bg-slate-950 text-slate-400 text-[10px] border-b border-slate-800">
                <th className="px-2.5 py-2">ID</th>
                <th className="px-2 py-2">Liaison</th>
                <th className="px-2 py-2">Solides</th>
                <th className="px-2 py-2">Point P(x,y,z)</th>
                <th className="px-2 py-2 text-center">Axe u⃗</th>
                <th className="px-1.5 py-2 text-center">Tₓ</th>
                <th className="px-1.5 py-2 text-center">Tᵧ</th>
                <th className="px-1.5 py-2 text-center">T_z</th>
                <th className="px-1.5 py-2 text-center">Rₓ</th>
                <th className="px-1.5 py-2 text-center">Rᵧ</th>
                <th className="px-1.5 py-2 text-center">R_z</th>
                <th className="px-2 py-2 text-center text-[#00F5D4]">DDL</th>
                <th className="px-2 py-2 text-center text-rose-300">Ns</th>
              </tr>
            </thead>
            <tbody>
              {dofMatrix.map((row) => {
                const isSel = selectedJointId === row.jointId;
                const cells = [
                  row.dof.tx,
                  row.dof.ty,
                  row.dof.tz,
                  row.dof.rx,
                  row.dof.ry,
                  row.dof.rz,
                ];
                return (
                  <tr
                    key={row.jointId}
                    onClick={() => onSelectJoint(row.jointId)}
                    className={`border-b border-slate-800/60 cursor-pointer transition-colors ${
                      isSel ? 'bg-[#00F5D4]/12' : 'hover:bg-slate-900/70'
                    }`}
                  >
                    <td className="px-2.5 py-1.5 font-bold text-[#00F5D4]">{row.jointId}</td>
                    <td className="px-2 py-1.5 text-slate-200 font-sans">
                      {row.jointLabel}
                      {row.coupled && (
                        <span className="ml-1 text-[9px] font-mono px-1 rounded bg-amber-500/15 text-amber-300">
                          couplée
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-slate-300">
                      {row.solid1}/{row.solid2}
                    </td>
                    <td className="px-2 py-1.5 text-slate-400 text-[10px]">
                      {row.centerLabel}({row.point.x},{row.point.y},{row.point.z})
                    </td>
                    <td className="px-2 py-1.5 text-center text-sky-300">
                      {axisToUnicode(row.axis)}
                    </td>
                    {cells.map((v, i) => (
                      <td key={i} className="px-1.5 py-1.5 text-center">
                        <span
                          className={`inline-block w-5 py-0.5 rounded text-[10px] font-bold ${
                            v === 1
                              ? 'bg-[#00F5D4]/18 text-[#00F5D4] border border-[#00F5D4]/40'
                              : 'bg-slate-900/60 text-slate-600'
                          }`}
                        >
                          {v}
                        </span>
                      </td>
                    ))}
                    <td className="px-2 py-1.5 text-center font-bold text-emerald-300">
                      {row.ddl}
                    </td>
                    <td className="px-2 py-1.5 text-center text-rose-300">
                      {row.staticUnknowns}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 3: Fundamental Closed Loops, Open Chains & Redundant Joints */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Loops & Open Chains */}
        <div className="p-3.5 rounded-xl bg-[#070B14]/92 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-white font-bold flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-[#00F5D4]" />
              Boucles Indépendantes (γ={closedLoops.length}) & Chaînes ({openChains.length})
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              {subsystems.length} sous-ens. Tarjan
            </span>
          </div>

          {closedLoops.length === 0 ? (
            <div className="p-2.5 rounded-lg bg-emerald-500/8 border border-emerald-500/25 text-xs text-emerald-200">
              Aucune boucle fermée — chaîne cinématique ouverte isostatique.
            </div>
          ) : (
            <div className="space-y-2">
              {closedLoops.map((loop) => {
                const badgeCls =
                  loop.status === 'isostatique'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : loop.status === 'hyperstatique'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'bg-sky-500/15 text-sky-300 border-sky-500/35';
                return (
                  <div
                    key={loop.id}
                    className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#00F5D4]">
                        {loop.id} · {loop.solidIds.join(' → ')} → {loop.solidIds[0]}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold ${badgeCls}`}>
                        h_loc={loop.hLoopSpatial} (plan {loop.hLoopPlanar})
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">{loop.summary}</p>
                    <div className="flex flex-wrap gap-1">
                      {loop.jointIds.map((jid) => (
                        <button
                          key={jid}
                          onClick={() => onSelectJoint(jid)}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono border cursor-pointer ${
                            selectedJointId === jid
                              ? 'bg-[#00F5D4] text-[#070B14] border-[#00F5D4] font-bold'
                              : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-[#00F5D4]'
                          }`}
                        >
                          {jid}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {openChains.length > 0 && (
            <div className="pt-1 space-y-1">
              {openChains.map((oc) => (
                <div
                  key={oc.id}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500/8 border border-sky-500/25 text-[11px] font-mono text-sky-200 flex items-center justify-between"
                >
                  <span>
                    {oc.id} · {oc.label}
                  </span>
                  <span className="text-[9.5px] text-sky-400">h=0</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Redundant Joints & Modeling Assumptions */}
        <div className="p-3.5 rounded-xl bg-[#070B14]/92 border border-slate-800 space-y-2.5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-white font-bold">
            Diagnostic Redondances & Hypothèses
          </div>

          {redundantJoints.length === 0 ? (
            <div className="p-2.5 rounded-lg bg-emerald-500/8 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Aucune liaison redondante ou incompatible détectée dans la topologie actuelle.
            </div>
          ) : (
            <div className="space-y-2">
              {redundantJoints.map((rf) => {
                const isCrit = rf.severity === 'critical';
                const isWarn = rf.severity === 'warning';
                return (
                  <div
                    key={rf.jointId}
                    onClick={() => onSelectJoint(rf.jointId)}
                    className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      isCrit
                        ? 'bg-rose-500/10 border-rose-500/40'
                        : isWarn
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : 'bg-sky-500/8 border-sky-500/30'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {isCrit ? (
                        <OctagonAlert className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      ) : isWarn ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                      )}
                      <div className="text-[11px] leading-snug">
                        <div className="font-semibold text-white">
                          <span className="font-mono text-[#00F5D4] mr-1">{rf.jointId}</span>
                          {rf.reason}
                        </div>
                        <div className="text-[10px] font-mono text-emerald-300 mt-1">
                          → {rf.suggestion}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800/80">
            <div className="text-[9.5px] font-mono uppercase text-slate-400 mb-1">
              Hypothèses du calcul déterministe
            </div>
            <ul className="space-y-1 text-[10.5px] text-slate-400 leading-relaxed">
              {assumptions.map((a, i) => (
                <li key={i}>• {a}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
