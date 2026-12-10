import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cog,
  Copy,
  Download,
  Gauge,
  Grid3X3,
  Lock,
  Sigma,
  Unlock,
  AlertTriangle,
} from 'lucide-react';
import type { MechaProject } from '../types/mecha';
import {
  buildAndAnalyzeKinematicMatrix,
  solvePlanetaryWillis,
  solveScrewNutMechanism,
  solveSliderCrankSweep,
} from './multiChainSolver';

type BenchmarkSubTab = 'rank' | 'slider-crank' | 'screw-nut' | 'willis';

interface MechanismBenchmarksPanelProps {
  project: MechaProject;
  onNotify?: (msg: string) => void;
}

/**
 * Banc de calcul analytique & numérique multi-chaînes (Passe 4) :
 *  1) Matrice cinématique globale (6γ × Ic) & rang exact de Gauss-Jordan du projet actif
 *  2) Loi E/S Bielle-Manivelle déportée (R-R-R-P, Newton-Raphson + SVG + CSV)
 *  3) Vis-Écrou / Hélicoïdal (rendements η_d / η_i, condition d'irréversibilité)
 *  4) Train Épicycloïdal (Formule de Willis sur 6 configurations + conditions de montage)
 */
export const MechanismBenchmarksPanel: React.FC<MechanismBenchmarksPanelProps> = ({
  project,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<BenchmarkSubTab>('rank');

  // Paramètres Bielle-Manivelle
  const [crankR, setCrankR] = useState(40);
  const [rodL, setRodL] = useState(140);
  const [offsetE, setOffsetE] = useState(0);
  const [crankOmega, setCrankOmega] = useState(157.08); // 1500 tr/min

  // Paramètres Vis-Écrou
  const [pitch, setPitch] = useState(2);
  const [dm, setDm] = useState(10);
  const [friction, setFriction] = useState(0.14);
  const [halfAngle, setHalfAngle] = useState(15);
  const [axialForce, setAxialForce] = useState(1200);
  const [screwRpm, setScrewRpm] = useState(300);

  // Paramètres Train Épicycloïdal (Willis)
  const [zSun, setZSun] = useState(20);
  const [zPlanet, setZPlanet] = useState(20);
  const [zRing, setZRing] = useState(60);
  const [nPlanets, setNPlanets] = useState(3);

  const rankReport = useMemo(() => buildAndAnalyzeKinematicMatrix(project), [project]);
  const sliderReport = useMemo(
    () =>
      solveSliderCrankSweep({
        radiusRMm: crankR,
        rodLengthLMm: rodL,
        offsetEMm: offsetE,
        omegaRadS: crankOmega,
        steps: 72,
      }),
    [crankR, rodL, offsetE, crankOmega]
  );
  const screwReport = useMemo(
    () =>
      solveScrewNutMechanism({
        pitchMm: pitch,
        meanDiameterMm: dm,
        frictionCoeff: friction,
        threadHalfAngleDeg: halfAngle,
        axialForceN: axialForce,
        omegaRpm: screwRpm,
      }),
    [pitch, dm, friction, halfAngle, axialForce, screwRpm]
  );
  const willisReport = useMemo(
    () => solvePlanetaryWillis({ zSun, zPlanet, zRing, nPlanets }),
    [zSun, zPlanet, zRing, nPlanets]
  );

  const copyLatex = (tex: string, label: string) => {
    void navigator.clipboard?.writeText(tex);
    onNotify?.(`Formule LaTeX (${label}) copiée.`);
  };

  const downloadCsv = (csv: string, name: string) => {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`Export ${name} téléchargé.`);
  };

  return (
    <div className="space-y-4">
      {/* Barre de sous-onglets */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 p-1.5 font-mono text-[11px]">
        {(
          [
            { id: 'rank', label: 'Matrice & Rang Gauss-Jordan', Icon: Grid3X3 },
            { id: 'slider-crank', label: 'Bielle-Manivelle (R-R-R-P)', Icon: Gauge },
            { id: 'screw-nut', label: 'Vis-Écrou & Irréversibilité', Icon: Lock },
            { id: 'willis', label: 'Train Épicycloïdal (Willis)', Icon: Cog },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition cursor-pointer ${
              subTab === id
                ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                : 'text-slate-400 hover:bg-slate-900 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* 1. MATRICE CINÉMATIQUE & RANG EXACT DE GAUSS-JORDAN */}
      {subTab === 'rank' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-white">
                Élimination de Gauss-Jordan à pivot partiel — {project.name}
              </h4>
              <p className="text-xs text-slate-400">
                Rang exact des équations de fermeture cinématique (torseurs unitaires transportés en O).
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyLatex(rankReport.latexRank, 'Rang cinématique')}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1 font-mono text-[10px] text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
            >
              <Copy className="h-3 w-3" />
              Copier LaTeX
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <KpiCard label="γ = p − n + c" value={`${rankReport.gamma}`} sub={`connexe: ${rankReport.gammaConnected}`} tone="cyan" />
            <KpiCard label="Taille M (3D)" value={`${rankReport.rows}×${rankReport.cols}`} sub="6γ × Ic" tone="slate" />
            <KpiCard label="Rang 3D r_c" value={`${rankReport.rankSpatial}`} sub={`pivots: ${rankReport.pivotColumns.length}`} tone="emerald" />
            <KpiCard label="Mobilité 3D m" value={`${rankReport.mobilityFromRank}`} sub="Ic − r_c" tone="amber" />
            <KpiCard label="Hyperstat. 3D h" value={`${rankReport.hyperstatismFromRank}`} sub="6γ − r_c" tone={rankReport.hyperstatismFromRank === 0 ? 'emerald' : 'rose'} />
            <KpiCard label="Plan (m_p / h_p)" value={`${rankReport.mobilityPlanarFromRank} / ${rankReport.hyperstatismPlanarFromRank}`} sub={`rg=${rankReport.rankPlanar}`} tone="violet" />
          </div>

          <div className="rounded-xl border border-slate-800 bg-black/40 p-3 font-mono text-[11px] text-cyan-200 overflow-x-auto">
            <Sigma className="mr-1.5 inline h-3.5 w-3.5 text-emerald-400" />
            {rankReport.latexRank}
          </div>

          {rankReport.rows === 0 ? (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-xs text-emerald-100">
              Chaîne cinématique ouverte (<strong>γ = 0</strong>) : aucune équation de fermeture de boucle. Le mécanisme est intrinsèquement isostatique (<strong>h = 0</strong>, <strong>m = I_c = {rankReport.cols}</strong>).
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="mb-2 font-mono text-[10px] text-slate-400">
                Aperçu de la matrice spatiale M (max 12×12 · colonnes pivot surlignées en émeraude) :
              </div>
              <table className="border-collapse font-mono text-[10px]">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="px-2 py-1 text-left">Éq.</th>
                    {rankReport.columnLabels.slice(0, 12).map((lbl, ci) => (
                      <th
                        key={lbl}
                        className={`px-2 py-1 text-right ${
                          rankReport.pivotColumns.includes(ci) ? 'text-emerald-300 font-bold' : ''
                        }`}
                      >
                        {lbl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rankReport.previewMatrix.map((row, ri) => {
                    const compNames = ['ωx', 'ωy', 'ωz', 'vx', 'vy', 'vz'];
                    const eqLabel = `B${Math.floor(ri / 6) + 1}.${compNames[ri % 6]}`;
                    return (
                      <tr key={ri} className="border-b border-slate-900">
                        <td className="px-2 py-1 text-slate-400">{eqLabel}</td>
                        {row.map((val, ci) => (
                          <td
                            key={ci}
                            className={`px-2 py-1 text-right ${
                              Math.abs(val) > 1e-6
                                ? 'text-white font-semibold'
                                : 'text-slate-600'
                            }`}
                          >
                            {Math.abs(val) < 1e-6 ? '0' : val.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. BIELLE-MANIVELLE (R-R-R-P) */}
      {subTab === 'slider-crank' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-white">
                Solveur Bielle-Manivelle déportée (R-R-R-P) — Newton-Raphson
              </h4>
              <p className="font-mono text-[10.5px] text-slate-400">
                Fermeture vectorielle exacte : x(θ), v(θ), a(θ), obliquité β(θ) et retour rapide.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyLatex(sliderReport.latexLaw, 'Bielle-Manivelle')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-200 cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                LaTeX
              </button>
              <button
                type="button"
                disabled={!sliderReport.validGeometry}
                onClick={() => downloadCsv(sliderReport.csvText, 'bielle-manivelle-sweep.csv')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 font-mono text-[10px] text-emerald-200 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3 w-3" />
                CSV
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SliderField label="Rayon manivelle R" unit="mm" value={crankR} min={10} max={120} step={1} onChange={setCrankR} />
            <SliderField label="Longueur bielle L" unit="mm" value={rodL} min={40} max={320} step={2} onChange={setRodL} />
            <SliderField label="Déport piston e" unit="mm" value={offsetE} min={-40} max={40} step={1} onChange={setOffsetE} />
            <SliderField label="Vitesse ω" unit="rad/s" value={Math.round(crankOmega)} min={1} max={400} step={1} onChange={setCrankOmega} />
          </div>

          {!sliderReport.validGeometry ? (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Géométrie impossible : augmentez L pour respecter L &gt; R + |e| ({crankR + Math.abs(offsetE)} mm).
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <KpiCard label="Course utile" value={`${sliderReport.strokeMm.toFixed(1)} mm`} sub={`λ = ${sliderReport.lambdaRatio}`} tone="cyan" />
                <KpiCard label="Obliquité max β" value={`${sliderReport.maxBetaDeg}°`} sub={sliderReport.maxBetaDeg > 20 ? 'effort latéral élevé' : 'optimal ≤ 20°'} tone={sliderReport.maxBetaDeg > 20 ? 'amber' : 'emerald'} />
                <KpiCard label="Vitesse max" value={`${sliderReport.peakVelocityMS.toFixed(2)} m/s`} sub="piston" tone="amber" />
                <KpiCard label="Accélération max" value={`${sliderReport.peakAccelMS2.toFixed(0)} m/s²`} sub={`${(sliderReport.peakAccelMS2 / 9.81).toFixed(1)} g`} tone="rose" />
                <KpiCard label="Retour rapide" value={`${sliderReport.quickReturnRatio}`} sub={offsetE === 0 ? 'symétrique' : 'asymétrique'} tone="violet" />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[10px]">
                  <span className="text-slate-400">Courbes normalisées sur θ ∈ [0°, 360°]</span>
                  <div className="flex items-center gap-3">
                    <span className="text-cyan-300">— Position x(θ)</span>
                    <span className="text-amber-300">— Vitesse v(θ)</span>
                    <span className="text-rose-300">— Accél. a(θ)</span>
                  </div>
                </div>
                <svg viewBox="0 0 640 175" className="h-[175px] w-full">
                  <line x1="20" y1="88" x2="620" y2="88" stroke="#1e293b" strokeDasharray="4 4" />
                  {[
                    {
                      color: '#00F5D4',
                      pts: sliderReport.samples
                        .map((s) => {
                          const px = 20 + (s.thetaDeg / 360) * 600;
                          const norm =
                            sliderReport.strokeMm > 0
                              ? (s.xMm - sliderReport.xMinMm) / sliderReport.strokeMm
                              : 0.5;
                          const py = 155 - norm * 135;
                          return `${px.toFixed(1)},${py.toFixed(1)}`;
                        })
                        .join(' '),
                    },
                    {
                      color: '#fbbf24',
                      pts: sliderReport.samples
                        .map((s) => {
                          const px = 20 + (s.thetaDeg / 360) * 600;
                          const norm =
                            sliderReport.peakVelocityMS > 0
                              ? s.vMS / sliderReport.peakVelocityMS
                              : 0;
                          const py = 88 - norm * 65;
                          return `${px.toFixed(1)},${py.toFixed(1)}`;
                        })
                        .join(' '),
                    },
                    {
                      color: '#fb7185',
                      pts: sliderReport.samples
                        .map((s) => {
                          const px = 20 + (s.thetaDeg / 360) * 600;
                          const norm =
                            sliderReport.peakAccelMS2 > 0
                              ? s.aMS2 / sliderReport.peakAccelMS2
                              : 0;
                          const py = 88 - norm * 62;
                          return `${px.toFixed(1)},${py.toFixed(1)}`;
                        })
                        .join(' '),
                    },
                  ].map((curve, idx) => (
                    <polyline
                      key={idx}
                      fill="none"
                      stroke={curve.color}
                      strokeWidth={2}
                      points={curve.pts}
                    />
                  ))}
                </svg>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. VIS-ÉCROU / HÉLICOÏDAL */}
      {subTab === 'screw-nut' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-white">
                Liaison Hélicoïdale (Vis-Écrou) — Rendement &amp; Irréversibilité
              </h4>
              <p className="text-xs text-slate-400">
                Condition d’auto-blocage : α ≤ φ′ (tan φ′ = f / cos(β/2)).
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10.5px] font-bold ${
                screwReport.isIrreversible
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                  : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
              }`}
            >
              {screwReport.isIrreversible ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              {screwReport.isIrreversible ? 'IRRÉVERSIBLE (auto-bloquant)' : 'RÉVERSIBLE'}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SliderField label="Pas de vis p" unit="mm" value={pitch} min={0.5} max={20} step={0.5} onChange={setPitch} />
            <SliderField label="Diamètre moyen d_m" unit="mm" value={dm} min={4} max={50} step={1} onChange={setDm} />
            <SliderField label="Frottement f" unit="" value={friction} min={0.01} max={0.35} step={0.01} onChange={setFriction} />
            <SliderField label="Demi-angle filet" unit="°" value={halfAngle} min={0} max={30} step={5} onChange={setHalfAngle} />
            <SliderField label="Effort axial F" unit="N" value={axialForce} min={50} max={10000} step={50} onChange={setAxialForce} />
            <SliderField label="Régime vis" unit="tr/min" value={screwRpm} min={10} max={3000} step={10} onChange={setScrewRpm} />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <KpiCard label="Angle hélice α" value={`${screwReport.helixAngleDeg}°`} sub="atan(p/πd)" tone="cyan" />
            <KpiCard label="Cône frottement φ′" value={`${screwReport.frictionAngleDeg}°`} sub={`f′=${screwReport.effectiveFriction}`} tone="amber" />
            <KpiCard label="Rendement direct η_d" value={`${(screwReport.directEfficiency * 100).toFixed(1)} %`} sub="montée" tone="emerald" />
            <KpiCard label="Rendement inverse η_i" value={`${(screwReport.inverseEfficiency * 100).toFixed(1)} %`} sub="descente" tone="violet" />
            <KpiCard label="Couple montée C_m" value={`${screwReport.raisingTorqueNm.toFixed(2)} N·m`} sub={`v=${screwReport.linearSpeedMmS.toFixed(1)} mm/s`} tone="rose" />
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
              <span className="text-slate-400">Rendement η(α) pour α ∈ [1°, 60°]</span>
              <div className="flex gap-3">
                <span className="text-emerald-300">— η direct</span>
                <span className="text-violet-300">— η inverse</span>
              </div>
            </div>
            <svg viewBox="0 0 600 140" className="h-[140px] w-full">
              <line x1="20" y1="125" x2="580" y2="125" stroke="#1e293b" />
              {/* Ligne verticale angle actuel */}
              <line
                x1={20 + (Math.min(60, screwReport.helixAngleDeg) / 60) * 560}
                y1="10"
                x2={20 + (Math.min(60, screwReport.helixAngleDeg) / 60) * 560}
                y2="125"
                stroke="#fbbf24"
                strokeDasharray="3 3"
              />
              <polyline
                fill="none"
                stroke="#34d399"
                strokeWidth={2}
                points={screwReport.curve
                  .map((c) => `${(20 + (c.alphaDeg / 60) * 560).toFixed(1)},${(125 - c.etaDirect * 110).toFixed(1)}`)
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#a78bfa"
                strokeWidth={2}
                points={screwReport.curve
                  .map((c) => `${(20 + (c.alphaDeg / 60) * 560).toFixed(1)},${(125 - c.etaInverse * 110).toFixed(1)}`)
                  .join(' ')}
              />
            </svg>
          </div>
        </div>
      )}

      {/* 4. TRAIN ÉPICYCLOÏDAL (WILLIS) */}
      {subTab === 'willis' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-white">
                Train Épicycloïdal — Formule de Willis (6 configurations)
              </h4>
              <p className="font-mono text-[10.5px] text-slate-400">
                Raison de base λ = −Z₁ / Z₄ = {willisReport.baseReasonLambda}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 ${
                  willisReport.mountingConditionOk
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                }`}
              >
                {willisReport.mountingConditionOk ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                Coaxialité Z₄ = Z₁ + 2Z₂ ({zSun + 2 * zPlanet})
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 ${
                  willisReport.assemblyConditionOk
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                Montage ({zSun + zRing}) % {nPlanets} = {(zSun + zRing) % nPlanets}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SliderField label="Planétaire Z₁" unit="dents" value={zSun} min={12} max={60} step={1} onChange={(v) => { setZSun(v); setZRing(v + 2 * zPlanet); }} />
            <SliderField label="Satellite Z₂" unit="dents" value={zPlanet} min={10} max={50} step={1} onChange={(v) => { setZPlanet(v); setZRing(zSun + 2 * v); }} />
            <SliderField label="Couronne Z₄" unit="dents" value={zRing} min={32} max={160} step={1} onChange={setZRing} />
            <SliderField label="Nb satellites k" unit="" value={nPlanets} min={2} max={6} step={1} onChange={setNPlanets} />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                  <th className="px-3 py-2">Élément bloqué</th>
                  <th className="px-3 py-2">Entrée</th>
                  <th className="px-3 py-2">Sortie</th>
                  <th className="px-3 py-2">Expression</th>
                  <th className="px-3 py-2 text-right">r = ω_s / ω_e</th>
                  <th className="px-3 py-2 text-right">Gain couple</th>
                  <th className="px-3 py-2">Régime</th>
                </tr>
              </thead>
              <tbody>
                {willisReport.configs.map((row) => (
                  <tr key={row.id} className="border-b border-slate-800/60 hover:bg-slate-900/40">
                    <td className="px-3 py-2 text-white font-semibold">{row.fixedElement}</td>
                    <td className="px-3 py-2 text-slate-300">{row.inputElement}</td>
                    <td className="px-3 py-2 text-cyan-200">{row.outputElement}</td>
                    <td className="px-3 py-2 text-slate-400">{row.formula}</td>
                    <td className="px-3 py-2 text-right font-bold text-amber-300">{row.ratioOutOverIn}</td>
                    <td className="px-3 py-2 text-right text-emerald-300">×{row.torqueGainIdeal}</td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] text-slate-200">
                        {row.mode}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const KpiCard: React.FC<{
  label: string;
  value: string;
  sub: string;
  tone: 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet' | 'slate';
}> = ({ label, value, sub, tone }) => {
  const cls: Record<typeof tone, string> = {
    cyan: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200',
    emerald: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200',
    amber: 'border-amber-400/30 bg-amber-500/10 text-amber-200',
    rose: 'border-rose-400/30 bg-rose-500/10 text-rose-200',
    violet: 'border-violet-400/30 bg-violet-500/10 text-violet-200',
    slate: 'border-slate-700 bg-slate-900/70 text-slate-200',
  };
  return (
    <div className={`rounded-xl border px-3 py-2 ${cls[tone]}`}>
      <div className="font-mono text-[9.5px] uppercase opacity-80">{label}</div>
      <div className="mt-0.5 font-display text-base font-bold text-white">{value}</div>
      <div className="font-mono text-[9.5px] opacity-75">{sub}</div>
    </div>
  );
};

const SliderField: React.FC<{
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}> = ({ label, unit, value, min, max, step, onChange }) => (
  <label className="block rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 font-mono text-[10.5px]">
    <div className="flex items-center justify-between text-slate-300">
      <span>{label}</span>
      <strong className="text-white">
        {value} {unit}
      </strong>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="mt-1.5 h-1.5 w-full accent-emerald-400 cursor-pointer"
    />
  </label>
);
