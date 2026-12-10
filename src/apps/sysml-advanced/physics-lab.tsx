import React, { useMemo, useState } from 'react';
import { Activity, Play, Waypoints } from 'lucide-react';
import { analyzeExternalFlow, calculateAxialStress, estimateSpatialMobility, solveLumpedAdiabatic } from './calculations';
import { evaluateSafeExpression, type SaAnalysisDefinition, type SaElement, type SaExecutionJob } from './model';

type InputMap = Record<string, number>;
type InputDescriptor = { key: string; label: string; unit: string; min?: number };
type LabMode = SaAnalysisDefinition['kind'];
const LABS: Array<{ id: LabMode; label: string; code: string; description: string; inputs: InputDescriptor[] }> = [
  { id: 'parametric', label: 'Parametric', code: 'PAR', description: 'Restricted arithmetic expression parser; no eval or exec. Inputs are explicitly supplied here and recorded with the run.', inputs: [
    { key: 'P1', label: 'P1', unit: 'W' }, { key: 'P2', label: 'P2', unit: 'W' }, { key: 'P3', label: 'P3', unit: 'W' }, { key: 'Pmax', label: 'Pmax threshold', unit: 'W' },
  ] },
  { id: 'thermal-analytic', label: 'Thermal', code: 'TH', description: 'Single lumped node, adiabatic energy balance only: no conduction network, convection, radiation, or CFD.', inputs: [
    { key: 'massKg', label: 'Mass', unit: 'kg', min: 0 }, { key: 'cp', label: 'Specific heat', unit: 'J/(kg·K)', min: 0 }, { key: 'heatW', label: 'Applied heat rate', unit: 'W' }, { key: 'durationS', label: 'Duration', unit: 's', min: 0 }, { key: 'initialK', label: 'Initial temperature', unit: 'K', min: 0 },
  ] },
  { id: 'aero-analytic', label: 'Aerodynamics', code: 'AERO', description: 'Analytical external-flow relations: Reynolds number, dynamic pressure, lift coefficient, and parabolic drag polar. Not a CFD solver.', inputs: [
    { key: 'rho', label: 'Density', unit: 'kg/m³', min: 0 }, { key: 'mu', label: 'Dynamic viscosity', unit: 'Pa·s', min: 0 }, { key: 'velocity', label: 'Free-stream speed', unit: 'm/s', min: 0 }, { key: 'length', label: 'Characteristic length', unit: 'm', min: 0 }, { key: 'soundSpeed', label: 'Speed of sound', unit: 'm/s', min: 0 }, { key: 'area', label: 'Reference area', unit: 'm²', min: 0 }, { key: 'liftCoeff', label: 'Lift coefficient', unit: '1' }, { key: 'cd0', label: 'Zero-lift drag coefficient', unit: '1', min: 0 }, { key: 'inducedK', label: 'Induced-drag factor k', unit: '1', min: 0 },
  ] },
  { id: 'structural-analytic', label: 'Structural', code: 'STR', description: 'Axial, uniform cross-section stress only: sigma = F/A. Does not replace FEA or yield/material qualification.', inputs: [
    { key: 'forceN', label: 'Axial force magnitude', unit: 'N', min: 0 }, { key: 'areaMm2', label: 'Area', unit: 'mm²', min: 0 }, { key: 'yieldMpa', label: 'Yield strength', unit: 'MPa', min: 0 }, { key: 'minimumFoS', label: 'Required safety factor', unit: '1', min: 0 },
  ] },
  { id: 'kinematics-analytic', label: 'Kinematics', code: 'DOF', description: 'Spatial Grübler–Kutzbach mobility estimate. Special geometry, redundant constraints, and singularities require separate analysis.', inputs: [
    { key: 'bodies', label: 'Rigid bodies incl. ground', unit: 'count', min: 1 }, { key: 'revolute', label: 'Revolute joints', unit: 'count', min: 0 }, { key: 'prismatic', label: 'Prismatic joints', unit: 'count', min: 0 }, { key: 'fixed', label: 'Fixed joints', unit: 'count', min: 0 },
  ] },
];
const defaults: InputMap = {
  P1: 10, P2: 12, P3: 8, Pmax: 35,
  massKg: 2, cp: 900, heatW: 50, durationS: 300, initialK: 295,
  rho: 1.225, mu: 0.0000181, velocity: 40, length: 0.5, soundSpeed: 343, area: 1.4, liftCoeff: 0.8, cd0: 0.03, inducedK: 0.05,
  forceN: 5000, areaMm2: 250, yieldMpa: 250, minimumFoS: 1.5,
  bodies: 4, revolute: 3, prismatic: 0, fixed: 0,
};

export function PhysicsLab({
  recentJobs,
  requirements,
  onRun,
  onOpenPar,
}: {
  recentJobs: SaExecutionJob[];
  requirements: SaElement[];
  onRun: (kind: LabMode, name: string, inputs: Record<string, unknown>, outputs: Record<string, unknown>, formula: string, logs: string[]) => void;
  onOpenPar: () => void;
}) {
  const [mode, setMode] = useState<LabMode>('parametric');
  const [values, setValues] = useState<InputMap>(defaults);
  const [expression, setExpression] = useState('P1 + P2 + P3');
  const [linkedRequirement, setLinkedRequirement] = useState('');
  const [result, setResult] = useState<{ summary: string; outputs: Record<string, number | string>; passed?: boolean } | null>(null);
  const [error, setError] = useState('');
  const selected = LABS.find((lab) => lab.id === mode)!;
  const recent = useMemo(() => recentJobs.slice(-5).reverse(), [recentJobs]);

  const run = () => {
    try {
      const valuesForRun = Object.fromEntries(selected.inputs.map(({ key }) => [key, values[key]]));
      for (const field of selected.inputs) {
        const value = values[field.key];
        const positiveKeys = new Set(['massKg', 'cp', 'initialK', 'rho', 'mu', 'length', 'soundSpeed', 'area', 'areaMm2', 'yieldMpa', 'minimumFoS']);
        if (!Number.isFinite(value) || (field.min !== undefined && value < field.min) || (positiveKeys.has(field.key) && value <= 0)) {
          throw new Error(`${field.label}: valeur numérique invalide${positiveKeys.has(field.key) ? ' (doit être strictement positive)' : field.min !== undefined ? ` (minimum ${field.min})` : ''}.`);
        }
        if (['bodies', 'revolute', 'prismatic', 'fixed'].includes(field.key) && !Number.isInteger(value)) throw new Error(`${field.label}: un compte de corps ou de liaisons doit être entier.`);
      }
      let outputs: Record<string, number | string>;
      let formula: string;
      let summary: string;
      let passed: boolean | undefined;
      if (mode === 'parametric') {
        const value = evaluateSafeExpression(expression, values);
        passed = value <= values.Pmax;
        outputs = { expression, result: value, comparator: '<=', threshold: values.Pmax, verdict: passed ? 'Satisfied' : 'Not satisfied' };
        formula = `${expression}; check result <= Pmax`;
        summary = `${expression} = ${value} W · ${passed ? 'Satisfied' : 'Not satisfied'} vs ${values.Pmax} W`;
      } else if (mode === 'thermal-analytic') {
        outputs = solveLumpedAdiabatic({ massKg: values.massKg, specificHeatJPerKgK: values.cp, heatRateW: values.heatW, durationS: values.durationS, initialTemperatureK: values.initialK });
        formula = 'E = Qdot * t; deltaT = E / (m * cp); Tfinal = Tinitial + deltaT (adiabatic, lumped node)';
        summary = `Tfinal = ${Number(outputs.finalTemperatureK).toFixed(2)} K · ΔT = ${Number(outputs.temperatureRiseK).toFixed(2)} K · E = ${Number(outputs.energyJ).toFixed(1)} J`;
      } else if (mode === 'aero-analytic') {
        outputs = analyzeExternalFlow({ densityKgM3: values.rho, viscosityPaS: values.mu, velocityMS: values.velocity, lengthM: values.length, soundSpeedMS: values.soundSpeed, areaM2: values.area, liftCoefficient: values.liftCoeff, zeroLiftDragCoefficient: values.cd0, inducedDragFactor: values.inducedK });
        formula = 'Re = rho*V*L/mu; M = V/a; q = 0.5*rho*V^2; L=q*S*CL; CD=CD0+k*CL^2; D=q*S*CD';
        summary = `Re = ${Number(outputs.reynoldsNumber).toPrecision(5)} · M = ${Number(outputs.machNumber).toFixed(3)} · q = ${Number(outputs.dynamicPressurePa).toFixed(2)} Pa · L = ${Number(outputs.liftN).toFixed(2)} N · D = ${Number(outputs.dragN).toFixed(2)} N`;
      } else if (mode === 'structural-analytic') {
        outputs = calculateAxialStress({ forceN: values.forceN, areaMm2: values.areaMm2, yieldStrengthMpa: values.yieldMpa, requiredFactorOfSafety: values.minimumFoS });
        passed = outputs.verdict === 'Satisfied' ? true : outputs.verdict === 'Not satisfied' ? false : undefined;
        formula = 'sigma = |F| / A; FoS = sigma_y / sigma; compare FoS >= FoS_required';
        summary = outputs.verdict === 'Inconclusive' ? `sigma = ${Number(outputs.axialStressMpa).toFixed(3)} MPa · FoS not applicable at zero stress` : `sigma = ${Number(outputs.axialStressMpa).toFixed(3)} MPa · FoS = ${Number(outputs.factorOfSafety).toFixed(3)} · ${outputs.verdict}`;
      } else {
        outputs = estimateSpatialMobility({ bodiesIncludingGround: values.bodies, revoluteJoints: values.revolute, prismaticJoints: values.prismatic, fixedJoints: values.fixed });
        formula = 'M = 6*(N-1-J) + 1*R + 1*P + 0*F (spatial Grübler–Kutzbach estimate)';
        summary = `M = ${outputs.mobilityDof} DOF · ${outputs.interpretation}; special constraints not resolved`;
      }
      if (Object.values(outputs).some((value) => typeof value === 'number' && !Number.isFinite(value))) throw new Error('Calcul non fini : vérifiez les entrées et les unités.');
      const logLine = `${selected.code} analytic execution: ${formula}; outputs=${JSON.stringify(outputs)}`;
      setResult({ summary, outputs, passed }); setError('');
      onRun(mode, `${selected.label} calculation`, { ...valuesForRun, ...(mode === 'parametric' ? { expression } : {}), linkedRequirementId: linkedRequirement || null }, outputs, formula, [logLine]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Calculation rejected.';
      setError(message); setResult(null);
    }
  };

  return <div className="h-full overflow-auto p-4 lg:p-6">
    <div className="font-mono text-[9px] tracking-[.16em] text-violet-300">ANALYTICAL ENGINEERING LAB</div>
    <h2 className="mt-1 text-sm font-semibold">Solver adapters · explicit analytical engines</h2>
    <p className="mt-2 max-w-4xl text-[10px] leading-5 text-slate-500">These calculations are deterministic analytical estimates with stated assumptions; they are not CFD, FEA, fUML, or a thermal network simulation. Each completed run stores inputs, equations, outputs, and a log in this project’s analysis repository.</p>
    <div className="mt-4 flex flex-wrap border-b border-[#26303b]">{LABS.map((lab) => <button key={lab.id} onClick={() => { setMode(lab.id); setResult(null); setError(''); }} className={`border-b px-3 py-2 font-mono text-[9px] ${mode === lab.id ? 'border-violet-300 text-violet-200' : 'border-transparent text-slate-500 hover:text-slate-200'}`}>{lab.code} · {lab.label}</button>)}</div>
    <div className="mt-3 max-w-5xl border border-[#26303b] bg-[#10161e] p-3"><p className="text-[10px] leading-5 text-slate-500">{selected.description}</p>
      {mode === 'parametric' && <label className="mt-3 block font-mono text-[9px] uppercase tracking-wider text-slate-500">Safe expression<input value={expression} onChange={(event) => setExpression(event.target.value)} className="mt-1 w-full border border-[#293441] bg-[#0b0e14] p-2 font-mono text-xs normal-case text-violet-100 outline-none focus:border-violet-300/50" /></label>}
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{selected.inputs.map((field) => <label key={field.key} className="border border-[#26303b] bg-[#0b0e14] p-2"><span className="block font-mono text-[9px] text-slate-500">{field.label} <span className="text-slate-700">· {field.unit}</span></span><input type="number" step="any" value={values[field.key]} onChange={(event) => setValues((previous) => ({ ...previous, [field.key]: Number(event.target.value) }))} className="mt-1 w-full bg-transparent font-mono text-sm text-slate-100 outline-none" /></label>)}</div>
      <div className="mt-3 flex flex-wrap items-end gap-2"><label className="font-mono text-[9px] text-slate-500">Trace result to requirement<select value={linkedRequirement} onChange={(event) => setLinkedRequirement(event.target.value)} className="mt-1 block min-w-48 border border-[#293441] bg-[#0b0e14] p-2 text-[10px] text-slate-300"><option value="">No requirement link</option>{requirements.map((requirement) => <option key={requirement.id} value={requirement.id}>{String(requirement.properties.code ?? requirement.name)} · {requirement.name}</option>)}</select></label><button onClick={run} className="sa-tool-button"><Play size={12} /> Run analytic calculation</button>{mode === 'parametric' && <button className="sa-tool-button" onClick={onOpenPar}><Waypoints size={12} /> Open PAR diagram</button>}</div>
      {error && <div role="alert" className="mt-3 border border-rose-500/40 bg-rose-500/[.04] p-2 font-mono text-[10px] text-rose-200">Rejected: {error}</div>}
      {result && <div className={`mt-3 border p-3 ${result.passed === undefined ? 'border-[#35414f]' : result.passed ? 'border-emerald-400/40' : 'border-rose-400/40'}`}><div className="font-mono text-xs text-slate-100">{result.summary}</div><div className="mt-2 grid gap-2 sm:grid-cols-3">{Object.entries(result.outputs).filter(([, value]) => typeof value === 'number').map(([key, value]) => <div key={key} className="bg-[#0b0e14] px-2 py-1.5"><div className="font-mono text-[8px] uppercase text-slate-600">{key}</div><div className="font-mono text-[10px] text-slate-300">{typeof value === 'number' ? value.toPrecision(7) : value}</div></div>)}</div><div className="mt-2 font-mono text-[8px] text-slate-600">Stored as an analytic execution record; validate assumptions and units before design decisions.</div></div>}
    </div>
    <div className="mt-4 border border-[#26303b] bg-[#10161e] p-3"><div className="mb-2 flex items-center gap-2 font-mono text-[9px] uppercase tracking-wider text-slate-500"><Activity size={12} className="text-violet-300" />Persisted analysis runs</div>{recent.length ? recent.map((job) => <div key={job.id} className="grid grid-cols-[100px_1fr_100px] gap-2 border-t border-[#222c36] py-2 font-mono text-[9px]"><span className="text-slate-600">{new Date(job.completedAt).toLocaleTimeString()}</span><span className="truncate text-slate-300">{job.engine} · {job.logs[0]}</span><span className="text-emerald-300">{job.status}</span></div>) : <div className="text-[9px] text-slate-600">No solver execution records yet.</div>}</div>
  </div>;
}
