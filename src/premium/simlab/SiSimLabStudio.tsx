import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pageBackground } from '../../shared/pageBackground';
import { addEdge, Background, Controls, ReactFlow, useEdgesState, type Connection, type Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Activity, Boxes, Check, ChevronDown, CircleDot, Download, FlaskConical, Play, RotateCcw, Sigma, Terminal } from 'lucide-react';
import { SIMLAB_MODELS } from '../../core/simlab/SimLabModels';
import type { SimLabBlock, SimLabModelId, SimLabRunResult, SimLabScriptResult } from '../../core/simlab/simLabSchema';
import { disposeSimLabWorker, initSimLabWorker, runSimLabWorkerBlocks, runSimLabWorkerModel, runSimLabWorkerScript, stopSimLabWorkerRun, subscribeSimLabWorker, type SimLabWorkerStatus } from '../../services/simLabWorkerClient';

type BlockRun = Awaited<ReturnType<typeof runSimLabWorkerBlocks>>;
type Result = SimLabRunResult | SimLabScriptResult | BlockRun;
type Series = { label: string; values: Float64Array; unit?: string };
const shell = 'rounded-xl border border-cyan-300/15 bg-[#07101c]/90';
const initialBlocks: SimLabBlock[] = [
  { id: 'step', type: 'step', label: 'Step · 1', value: 1, lower: -1, upper: 1, numerator: [1], denominator: [1, 1] },
  { id: 'gain', type: 'gain', label: 'Gain · 2', value: 2, lower: -1, upper: 1, numerator: [1], denominator: [1, 1] },
  { id: 'integrator', type: 'integrator', label: 'Integrator · 1/s', value: 1, lower: -1, upper: 1, numerator: [1], denominator: [1, 1] },
];
const colors = ['#22d3ee', '#a78bfa', '#fb923c', '#4ade80', '#f472b6'];
const initialEdges: Edge[] = [
  { id: 'wire-step-gain', source: 'step', target: 'gain', animated: true },
  { id: 'wire-gain-integrator', source: 'gain', target: 'integrator', animated: true },
];

function getSeries(result: Result): Series[] {
  if ('series' in result && result.series.length) return result.series;
  const values = 'blockValues' in result ? result.blockValues : result.states ?? [];
  const labels = 'labels' in result ? result.labels : result.stateNames ?? [];
  return values.map((item, index) => ({ label: labels[index] ?? `y${index + 1}`, values: item }));
}
function LinePlot({ series, label }: { series: Series[]; label: string }) {
  const width = 760, height = 260, pad = 34;
  const numbers = series.flatMap(({ values }) => Array.from(values).filter(Number.isFinite));
  if (!numbers.length) return <p className="p-8 text-center font-mono text-xs text-slate-500">Aucune série numérique produite.</p>;
  const low = Math.min(...numbers), high = Math.max(...numbers), range = Math.max(high - low, 1e-12);
  return <div className="overflow-x-auto"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="min-w-[520px] w-full"><path d={`M${pad} ${pad}V${height - pad}H${width - pad}`} stroke="#475569" fill="none" />{series.map((item, k) => <polyline key={item.label} fill="none" stroke={colors[k % colors.length]} strokeWidth="2" vectorEffect="non-scaling-stroke" points={Array.from(item.values, (value, i) => `${pad + i / Math.max(1, item.values.length - 1) * (width - 2 * pad)},${height - pad - (value - low) / range * (height - 2 * pad)}`).join(' ')} />)}<text x={pad} y="18" fill="#94a3b8" fontSize="11">{high.toPrecision(4)}</text><text x={pad} y={height - 5} fill="#94a3b8" fontSize="11">{low.toPrecision(4)}</text></svg><div className="flex flex-wrap gap-4 px-2">{series.map((item, k) => <span key={item.label} className="font-mono text-[10px] text-slate-400"><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: colors[k % colors.length] }} />{item.label}{item.unit ? ` (${item.unit})` : ''}</span>)}</div></div>;
}
function HeatMap({ result }: { result: SimLabRunResult }) {
  if (!result.field || !result.fieldWidth || !result.fieldHeight) return null;
  const min = Math.min(...result.field), max = Math.max(...result.field), range = Math.max(max - min, 1e-9);
  return <div className="grid overflow-hidden rounded-lg border border-white/10" style={{ gridTemplateColumns: `repeat(${result.fieldWidth}, minmax(0,1fr))` }}>{Array.from(result.field, (v, i) => <span key={i} className="aspect-square" title={`${v.toFixed(2)} K`} style={{ backgroundColor: `hsl(${220 - 220 * (v - min) / range} 85% 40%)` }} />)}</div>;
}
function downloadCsv(result: Result) {
  const time = result.time ?? new Float64Array(); const series = getSeries(result);
  const csv = ['time_s,' + series.map((s) => `"${s.label.replaceAll('"', '""')}"`).join(','), ...Array.from(time, (t, i) => [t, ...series.map((s) => s.values[i])].join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `si-simlab-${result.runId}.csv`; anchor.click(); URL.revokeObjectURL(url);
}

export function SiSimLabStudio({ onNotify }: { onNotify?: (message: string) => void }) {
  const [modelId, setModelId] = useState<SimLabModelId>('dc-motor-pid');
  const model = useMemo(() => SIMLAB_MODELS.find((entry) => entry.id === modelId)!, [modelId]);
  const [params, setParams] = useState<Record<string, number>>({});
  const [solver, setSolver] = useState<'rk45' | 'bdf2' | 'crank-nicolson'>('rk45');
  const [mode, setMode] = useState<'model' | 'script' | 'blocks'>('model');
  const [language, setLanguage] = useState<'matlab' | 'python'>('matlab');
  const [source, setSource] = useState(model.sourceMatlab);
  const [blocks, setBlocks] = useState<SimLabBlock[]>(initialBlocks);
  const [blockEdges, setBlockEdges, onBlockEdgesChange] = useEdgesState(initialEdges);
  const graphNodes = useMemo(() => blocks.map((block, index) => ({ id: block.id, type: 'default', position: { x: (index % 4) * 190, y: Math.floor(index / 4) * 130 }, data: { label: `${block.type} · ${block.label}` } })), [blocks]);
  const onGraphConnect = useCallback((connection: Connection) => setBlockEdges((edges) => addEdge({ ...connection, animated: true }, edges)), [setBlockEdges]);
  const addGraphBlock = useCallback((type: SimLabBlock['type']) => {
    const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const block: SimLabBlock = { id, type, label: `${type} · 1`, value: 1, lower: -1, upper: 1, numerator: [1], denominator: [1, 1] };
    const last = blocks.at(-1);
    setBlocks((items) => [...items, block]);
    if (last && !['step', 'ramp', 'sine'].includes(type)) setBlockEdges((edges) => addEdge({ id: `wire-${last.id}-${id}`, source: last.id, target: id, animated: true }, edges));
  }, [blocks, setBlockEdges]);
  const [duration, setDuration] = useState(2), [sampleStep, setSampleStep] = useState(.01);
  const [result, setResult] = useState<Result | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [worker, setWorker] = useState<SimLabWorkerStatus>({ state: 'idle', message: 'Initialisation du calcul isolé…' });
  const runId = useRef('');
  useEffect(() => { const unsubscribe = subscribeSimLabWorker(setWorker); initSimLabWorker().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))); return () => { unsubscribe(); disposeSimLabWorker(); }; }, []);
  useEffect(() => { setParams(Object.fromEntries(model.parameters.map((p) => [p.key, p.value]))); setSource(language === 'matlab' ? model.sourceMatlab : model.sourcePython); setResult(null); setError(''); if (model.field) { setSolver('crank-nicolson'); setMode('model'); } else if (solver === 'crank-nicolson') setSolver('rk45'); }, [model, language]);

  const execute = useCallback(async () => {
    if (worker.state !== 'ready') { setError(worker.message || 'Worker indisponible : aucun repli main thread.'); return; }
    const id = `simlab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; runId.current = id; setBusy(true); setError('');
    try {
      const out: Result = mode === 'model'
        ? await runSimLabWorkerModel({ runId: id, modelId, solver: model.field ? 'crank-nicolson' : solver as 'rk45' | 'bdf2', parameters: params, duration, sampleStep })
        : mode === 'script'
          ? await runSimLabWorkerScript({ runId: id, language, solver: solver === 'bdf2' ? 'bdf2' : 'rk45', parameters: params, sampleStep, source })
          : await runSimLabWorkerBlocks({ runId: id, blocks, wires: blockEdges.map(({ id: wireId, source, target }) => ({ id: wireId, source: source ?? '', target: target ?? '' })), duration, sampleStep });
      setResult(out); onNotify?.('Calcul SI-SimLab terminé dans le Web Worker.');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }, [worker, mode, modelId, model.field, solver, params, duration, sampleStep, language, source, blocks, onNotify]);
  const cancel = () => runId.current && stopSimLabWorkerRun(runId.current);
  const resultSeries = result ? getSeries(result) : [];

  return <section className="relative min-h-[650px] overflow-hidden rounded-2xl border border-cyan-300/15 bg-[#030812] text-slate-100 shadow-[0_20px_90px_-35px_rgba(0,200,255,.2)]" style={pageBackground('/backgrounds/bg-simlab.png')}>
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-gradient-to-r from-[#0b1724] to-[#101020] px-5 py-4">
      <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-300/20 bg-cyan-300/10 text-cyan-200"><Sigma /></span><div><div className="font-mono text-[10px] font-bold tracking-[.22em] text-cyan-300">PREMIUM · SCIENTIFIC COMPUTING</div><h1 className="text-xl font-bold">SI-SimLab <span className="text-sm font-medium text-slate-500">/ Numerical Studio</span></h1></div></div>
      <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-2 font-mono text-[10px]"><span className={`h-2 w-2 rounded-full ${worker.state === 'ready' ? 'bg-emerald-400' : worker.state === 'error' ? 'bg-rose-400' : 'animate-pulse bg-amber-300'}`} />{worker.state === 'ready' ? 'COMLINK WORKER READY' : worker.state === 'error' ? 'WORKER ERROR' : 'WORKER STARTING'}</div>
    </header>
    <div className="grid gap-4 p-4 xl:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <section className={`${shell} p-4`}><div className="mb-3 flex items-center gap-2 font-mono text-[10px] font-bold tracking-widest text-slate-400"><FlaskConical className="h-4 w-4 text-cyan-300" /> MODEL CATALOG · 10</div><div className="relative"><select aria-label="Modèle SI-SimLab" value={modelId} onChange={(e) => setModelId(e.target.value as SimLabModelId)} className="w-full appearance-none rounded-lg border border-white/10 bg-[#050b13] px-3 py-2.5 pr-8 text-sm">{SIMLAB_MODELS.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-500" /></div><p className="mt-3 text-xs leading-relaxed text-slate-400">{model.summary}</p><p className="mt-2 font-mono text-[9px] text-violet-200">{model.domain}</p></section>
        <section className={`${shell} p-4`}><div className="mb-3 flex items-center justify-between font-mono text-[10px] font-bold tracking-widest text-slate-400">PARAMETERS &amp; WORKSPACE<button type="button" aria-label="Réinitialiser les paramètres" onClick={() => setParams(Object.fromEntries(model.parameters.map((p) => [p.key, p.value])))} className="text-slate-500 hover:text-cyan-200"><RotateCcw className="h-3.5 w-3.5" /></button></div><div className="max-h-[350px] space-y-3 overflow-y-auto pr-1">{model.parameters.map((p) => <label key={p.key} className="block"><span className="mb-1 flex justify-between gap-2 text-[11px] text-slate-300">{p.label} <b className="font-mono font-normal text-cyan-200">{params[p.key] ?? p.value} <small className="text-slate-500">{p.unit}</small></b></span><input aria-label={p.label} type="range" min={p.min} max={p.max} step={p.step} value={params[p.key] ?? p.value} onChange={(e) => setParams((current) => ({ ...current, [p.key]: Number(e.target.value) }))} className="w-full accent-cyan-300" /></label>)}</div></section>
        <section className={`${shell} p-4`}><h2 className="mb-3 font-mono text-[10px] font-bold tracking-widest text-slate-400">SOLVER CONFIGURATION</h2><label className="block text-[10px] text-slate-500">Solver<select aria-label="Solveur" disabled={model.field} value={model.field ? 'crank-nicolson' : solver} onChange={(e) => setSolver(e.target.value as 'rk45' | 'bdf2')} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050b13] px-3 py-2 text-xs text-slate-200"><option value="rk45">RK45 · Dormand–Prince</option><option value="bdf2">BDF2 · Newton implicite</option></select></label><div className="mt-3 grid grid-cols-2 gap-2">{[['Durée (s)', duration, setDuration], ['Pas sortie (s)', sampleStep, setSampleStep]].map(([label, value, setter]) => <label key={String(label)} className="text-[10px] text-slate-500">{String(label)}<input type="number" min=".0001" step=".01" value={Number(value)} onChange={(e) => (setter as (v: number) => void)(Math.max(.0001, Number(e.target.value)))} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050b13] px-2 py-2 font-mono text-xs text-slate-200" /></label>)}</div><div className="mt-4 flex gap-2"><button type="button" disabled={busy || worker.state !== 'ready'} onClick={execute} className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 font-mono text-[11px] font-bold text-cyan-100 disabled:opacity-40"><Play className="h-3.5 w-3.5 fill-current" />{busy ? 'CALCUL…' : 'EXÉCUTER'}</button>{busy && <button type="button" aria-label="Arrêter le calcul" onClick={cancel} className="rounded-lg border border-rose-300/30 px-3 text-rose-200"><CircleDot className="h-4 w-4" /></button>}</div></section>
      </aside>
      <main className="min-w-0 space-y-4">
        <section className={shell}><nav className="flex flex-wrap gap-1 border-b border-white/10 p-2" aria-label="Workspace SI-SimLab">{([{ id: 'model', title: 'Model Lab', Icon: Activity }, { id: 'script', title: 'Live Script', Icon: Terminal }, { id: 'blocks', title: 'Block Studio', Icon: Boxes }] as const).map(({ id, title, Icon }) => <button key={id} type="button" disabled={model.field && id === 'script'} aria-pressed={mode === id} title={model.field && id === 'script' ? 'Le solveur EDP de la plaque est disponible dans Model Lab.' : undefined} onClick={() => setMode(id)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 font-mono text-[10px] font-bold disabled:opacity-30 ${mode === id ? 'bg-cyan-300/10 text-cyan-200' : 'text-slate-500 hover:text-slate-200'}`}><Icon className="h-3.5 w-3.5" />{title}</button>)}</nav>
          {mode === 'script' ? <div className="p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-400">Sous-ensemble numérique sûr exécuté dans le Worker; sans eval ni accès au DOM.</p><div className="flex gap-1 rounded border border-white/10 p-1">{(['matlab', 'python'] as const).map((lang) => <button key={lang} type="button" onClick={() => setLanguage(lang)} className={`rounded px-3 py-1 font-mono text-[10px] uppercase ${language === lang ? 'bg-violet-300/15 text-violet-200' : 'text-slate-500'}`}>{lang}</button>)}</div></div><textarea aria-label={`${language} Live Script`} spellCheck={false} value={source} onChange={(e) => setSource(e.target.value)} className="h-[300px] w-full resize-y rounded-lg border border-white/10 bg-[#03070d] p-4 font-mono text-xs leading-6 text-emerald-200 outline-none focus:border-cyan-300/35" /><p className="mt-2 font-mono text-[9px] text-slate-600">Les fonctions et symboles non autorisés sont refusés par l’interpréteur.</p></div> : mode === 'blocks' ? <div className="p-4">
            <p className="mb-3 text-xs text-slate-400">Diagramme de blocs à ports et fils explicites. Reliez les sorties aux entrées; les boucles sont détectées et refusées par le solveur MVP.</p>
            <div role="region" className="h-[330px] overflow-hidden rounded-xl border border-white/10 bg-[#050b13]" aria-label="Éditeur du diagramme de blocs SI-SimLab">
              <ReactFlow nodes={graphNodes} edges={blockEdges} onEdgesChange={onBlockEdgesChange} onConnect={onGraphConnect} nodesDraggable={false} fitView fitViewOptions={{ padding: 0.2 }}>
                <Background color="#263746" gap={22} />
                <Controls />
              </ReactFlow>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{blocks.map((block) => <div key={block.id} className="rounded-lg border border-cyan-300/15 bg-[#050b13] p-2"><div className="flex items-center justify-between gap-2"><span className="font-mono text-[9px] uppercase text-cyan-200">{block.type} · {block.id}</span><button type="button" aria-label={`Retirer le bloc ${block.id}`} disabled={blocks.length <= 1} onClick={() => { setBlocks((items) => items.filter((entry) => entry.id !== block.id)); setBlockEdges((edges) => edges.filter((edge) => edge.source !== block.id && edge.target !== block.id)); }} className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-slate-400 disabled:opacity-30">Retirer</button></div><input aria-label={`Nom du bloc ${block.id}`} value={block.label} onChange={(e) => setBlocks((items) => items.map((entry) => entry.id === block.id ? { ...entry, label: e.target.value } : entry))} className="mb-1 mt-1 w-full bg-transparent font-mono text-xs outline-none" /><input aria-label={`Valeur ${block.type}`} type="number" step=".1" value={block.value} onChange={(e) => setBlocks((items) => items.map((entry) => entry.id === block.id ? { ...entry, value: Number(e.target.value) } : entry))} className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-xs" /></div>)}</div>
            <div className="mt-3 flex flex-wrap gap-2">{(['step', 'sine', 'gain', 'sum', 'product', 'integrator', 'derivative', 'saturation', 'scope'] as const).map((type) => <button key={type} type="button" onClick={() => addGraphBlock(type)} className="rounded border border-white/10 px-2 py-1.5 font-mono text-[9px] text-slate-400 hover:text-cyan-200">+ {type}</button>)}</div>
          </div> : <div className="p-4"><div className="mb-3 flex items-start gap-3"><Activity className="h-4 w-4 text-violet-300" /><div><h2 className="text-sm font-semibold">{model.title}</h2><p className="mt-1 font-mono text-[10px] text-slate-500">{model.equations.join(' · ')}</p></div></div><div className="flex flex-wrap gap-2">{model.stateNames.map((name) => <span key={name} className="rounded border border-white/10 px-2 py-1 font-mono text-[9px] text-slate-400">{name}</span>)}</div></div>}
        </section>
        {error && <div role="alert" className="rounded-lg border border-rose-300/25 bg-rose-300/5 px-4 py-3 font-mono text-xs text-rose-200">{error}</div>}
        {result ? <>
          <section className={`${shell} p-4`}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-300" /><h2 className="font-mono text-xs font-bold tracking-wider">LIVE RESULTS · WORKER</h2></div><button type="button" onClick={() => downloadCsv(result)} className="inline-flex items-center gap-2 rounded-lg border border-cyan-300/25 px-3 py-2 font-mono text-[10px] text-cyan-100"><Download className="h-3.5 w-3.5" />EXPORT CSV</button></div><LinePlot series={resultSeries} label="Résultats calculés du SI-SimLab" /><p className="mt-3 font-mono text-[9px] text-slate-500">{'durationMs' in result ? `${result.durationMs.toFixed(1)} ms` : 'Simulation blocs'} · {result.time?.length ?? 0} échantillons · Dedicated Worker</p></section>
          {'bode' in result && result.bode && <section className={`${shell} p-4`}><h2 className="mb-3 font-mono text-xs font-bold tracking-wider text-slate-300">BODE · fréquence</h2><LinePlot label="Gain Bode en décibels" series={[{ label: 'Gain (dB)', values: result.bode.gainDb }]} /><LinePlot label="Phase Bode en degrés" series={[{ label: 'Phase (°)', values: result.bode.phaseDeg }]} /></section>}
          {'field' in result && result.field && <section className={`${shell} p-4`}><h2 className="mb-3 flex items-center gap-2 font-mono text-xs font-bold"><Sigma className="h-4 w-4 text-orange-300" />MULTIPHYSICS FIELD · {result.fieldWidth} × {result.fieldHeight}</h2><HeatMap result={result} /></section>}
          {'metrics' in result && result.metrics.length > 0 && <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{result.metrics.map((item) => <div key={item.label} className={`${shell} p-3`}><div className="font-mono text-[9px] uppercase text-slate-500">{item.label}</div><div className="mt-1 font-mono text-lg text-cyan-200">{Number.isFinite(item.value) ? item.value.toPrecision(4) : '—'} <small className="text-[9px] text-slate-500">{item.unit}</small></div></div>)}</section>}
          {'variables' in result && <section className={`${shell} p-4`}><h2 className="mb-3 flex items-center gap-2 font-mono text-xs font-bold"><Terminal className="h-4 w-4 text-emerald-300" />WORKSPACE VARIABLES</h2><div className="overflow-x-auto"><table className="w-full text-left font-mono text-[10px]"><thead className="text-slate-500"><tr>{['Name', 'Shape', 'Min', 'Max', 'RMS'].map((x) => <th key={x} className="px-2 py-2">{x}</th>)}</tr></thead><tbody>{result.variables.map((v) => <tr key={v.name} className="border-t border-white/5 text-slate-300"><td className="px-2 py-2 text-emerald-200">{v.name}</td><td className="px-2 py-2">{v.rows}×{v.columns}</td><td className="px-2 py-2">{v.min.toPrecision(4)}</td><td className="px-2 py-2">{v.max.toPrecision(4)}</td><td className="px-2 py-2">{v.rms.toPrecision(4)}</td></tr>)}</tbody></table></div>{result.warnings.map((w) => <p key={w} className="mt-2 text-[10px] text-amber-200">{w}</p>)}</section>}
        </> : <section className={`${shell} flex min-h-64 flex-col items-center justify-center px-8 text-center`}><div className="mb-3 grid h-12 w-12 place-items-center rounded-full border border-cyan-300/15 bg-cyan-300/5 text-cyan-200"><Activity /></div><div className="font-mono text-xs font-bold tracking-widest text-slate-300">READY FOR NUMERICAL RUN</div><p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">Configurez les paramètres puis lancez le solveur. Les tracés proviennent des tableaux calculés dans le Web Worker.</p></section>}
      </main>
    </div>
  </section>;
}
