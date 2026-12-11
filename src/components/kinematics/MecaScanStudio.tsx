import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileImage, ImagePlus, Search, ShieldAlert, X } from 'lucide-react';
import { MecaScanResultSchema, scanMecaDescription, type MecaScanResult } from '../../core/kinematics/MecaScanEngine';

interface MecaScanStudioProps {
  open: boolean;
  onClose: () => void;
  onNotify: (message: string) => void;
}

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const JOINT_COLORS: Record<string, string> = {
  pivot: '#38bdf8',
  glissiere: '#34d399',
  helicoidale: '#a78bfa',
  appui_plan: '#fbbf24',
  rotule: '#fb7185',
  engrenage: '#f59e0b',
  came: '#f472b6',
};

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MecaScanStudio: React.FC<MecaScanStudioProps> = ({ open, onClose, onNotify }) => {
  const [description, setDescription] = useState('Système bielle-manivelle avec piston guidé en translation par rapport au bâti');
  const [result, setResult] = useState<MecaScanResult | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const graphRef = useRef<SVGSVGElement>(null);

  const acceptImage = useCallback((file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('Format refusé. Choisissez une image PNG, JPEG ou WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onNotify('Image trop volumineuse : la limite locale est de 15 Mo.');
      return;
    }
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    onNotify('Image chargée pour référence. Elle est prévisualisée, mais pas analysée par le scanner.');
  }, [onNotify]);

  useEffect(() => () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  useEffect(() => {
    if (!open) return;
    const onPaste = (event: ClipboardEvent) => {
      const image = Array.from(event.clipboardData?.items ?? [])
        .find((item) => item.type.startsWith('image/'))?.getAsFile();
      if (image) {
        event.preventDefault();
        acceptImage(image);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onEscape);
    };
  }, [acceptImage, onClose, open]);

  const solidById = useMemo(() => new Map((result?.solids ?? []).map((solid) => [solid.id, solid])), [result]);

  if (!open) return null;

  const runScan = () => {
    const scanned = MecaScanResultSchema.parse(scanMecaDescription(description));
    setResult(scanned);
    onNotify(scanned.mechanism === 'unresolved'
      ? 'Aucun gabarit reconnu : aucune topologie n’a été générée.'
      : `Gabarit ${scanned.title} proposé : ${scanned.solids.length} solides, ${scanned.joints.length} liaisons. À valider.`);
  };

  const exportJson = () => {
    if (!result) return;
    saveBlob(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json;charset=utf-8' }), 'mecascan-iso3952.json');
    onNotify('Analyse JSON exportée.');
  };

  const exportSvg = () => {
    if (!graphRef.current || !result || result.mechanism === 'unresolved') return;
    const svg = graphRef.current.cloneNode(true) as SVGSVGElement;
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const source = new XMLSerializer().serializeToString(svg);
    saveBlob(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${source}`], { type: 'image/svg+xml;charset=utf-8' }), 'mecascan-graphe-iso3952.svg');
    onNotify('Graphe vectoriel SVG exporté.');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="mecascan-title" className="grid max-h-[94vh] w-full max-w-[1500px] grid-cols-1 overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#07100f] shadow-[0_28px_120px_-28px_rgba(0,0,0,.95)] lg:grid-cols-[310px_minmax(360px,1fr)_330px]">
        <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto border-b border-white/10 p-4 lg:border-b-0 lg:border-r">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-mono text-[9px] uppercase tracking-[.2em] text-cyan-300">MECASCAN · ISO 3952</div>
              <h2 id="mecascan-title" className="mt-1 text-base font-bold text-white">Analyse de mécanisme</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Fermer le scanner" className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
          </div>

          <div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { acceptImage(event.target.files?.[0]); event.currentTarget.value = ''; }} />
            <button type="button" onClick={() => fileRef.current?.click()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-cyan-300/30 bg-cyan-300/[.04] px-3 py-2 text-left text-xs text-cyan-100 transition hover:border-cyan-200/60 hover:bg-cyan-300/[.08]">
              {imageFile ? <FileImage className="h-4 w-4 shrink-0" /> : <ImagePlus className="h-4 w-4 shrink-0" />}
              <span className="truncate">{imageFile?.name ?? 'Ajouter un plan ou croquis'}</span>
            </button>
            <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">PNG, JPEG ou WebP · 15 Mo max · collage Ctrl+V accepté</p>
          </div>

          <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400" htmlFor="mecascan-description">Description du système
            <textarea id="mecascan-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={5} maxLength={1200} placeholder="Ex. mécanisme bielle-manivelle avec piston..." className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-black/30 p-3 text-xs normal-case leading-relaxed text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-300/50 focus:ring-2 focus:ring-cyan-300/10" />
          </label>
          <button type="button" onClick={runScan} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-300/30 bg-emerald-500/10 px-3 py-2.5 text-xs font-bold text-emerald-100 transition hover:border-emerald-200/60 hover:bg-emerald-500/20"><Search className="h-4 w-4" />Analyser la description</button>

          <div className="mt-auto rounded-xl border border-amber-300/20 bg-amber-400/[.045] p-3 text-[10px] leading-relaxed text-amber-100/80">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-200"><ShieldAlert className="h-3.5 w-3.5" />Périmètre honnête</div>
            Analyse locale par règles et gabarits. L’image sert uniquement de référence visuelle; elle n’est pas interprétée. Les résultats doivent être validés par l’ingénieur.
          </div>
        </aside>

        <main className="flex min-h-[380px] min-w-0 flex-col border-b border-white/10 p-3 lg:border-b-0 lg:border-r">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div><div className="font-mono text-[9px] uppercase tracking-[.18em] text-slate-500">Vue source</div><h3 className="mt-0.5 text-xs font-semibold text-slate-200">Plan de référence</h3></div>
            {imageFile && <span className="max-w-[55%] truncate rounded-full border border-white/10 px-2 py-1 font-mono text-[9px] text-slate-400">{(imageFile.size / (1024 * 1024)).toFixed(1)} Mo</span>}
          </div>
          <div className="relative flex min-h-[300px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-white/[.08] bg-[#050914]">
            {imagePreviewUrl ? <img src={imagePreviewUrl} alt={`Plan de référence : ${imageFile?.name ?? 'image importée'}`} className="max-h-full max-w-full object-contain" /> : <div className="max-w-[260px] px-6 text-center"><ImagePlus className="mx-auto h-8 w-8 text-slate-700" /><p className="mt-3 text-xs font-medium text-slate-400">Ajoutez un croquis ou une photo</p><p className="mt-1 text-[10px] leading-relaxed text-slate-600">L’image sera affichée ici uniquement. L’analyse actuelle porte sur la description textuelle.</p></div>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[9px] text-slate-500"><span className="rounded border border-white/10 px-2 py-1">SOURCE · {imageFile ? 'CHARGÉE' : 'NON FOURNIE'}</span><span className="rounded border border-white/10 px-2 py-1">TRAITEMENT IMAGE · NON DISPONIBLE</span></div>
        </main>

        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[.18em] text-slate-500">Topologie proposée</div>
            <h3 className="mt-1 text-sm font-bold text-white">{result?.title ?? 'En attente de description'}</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{result?.summary ?? 'Lancez une analyse pour afficher un graphe topologique indicatif.'}</p>
          </div>

          {result && result.mechanism !== 'unresolved' ? <>
            <div className="grid grid-cols-3 gap-1.5">
              <Metric label="Solides" value={result.solids.length} />
              <Metric label="Liaisons" value={result.joints.length} />
              <Metric label="γ graphe" value={result.cyclomaticNumber} />
            </div>
            <div className="rounded-xl border border-white/[.08] bg-black/20 p-2">
              <div className="mb-1 flex items-center justify-between px-1"><span className="font-mono text-[9px] text-slate-500">GRAPHE DES LIAISONS</span><span className="font-mono text-[9px] text-slate-600">γ = L − N + C</span></div>
              <svg ref={graphRef} viewBox="0 0 760 390" role="img" aria-label={`Graphe proposé : ${result.solids.length} solides et ${result.joints.length} liaisons`} className="h-auto max-h-[300px] w-full">
                <rect x="0" y="0" width="760" height="390" rx="12" fill="#070d18" />
                <defs><pattern id="mecascan-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#172033" strokeWidth=".65" /></pattern></defs>
                <rect x="0" y="0" width="760" height="390" rx="12" fill="url(#mecascan-grid)" />
                {result.joints.map((joint) => {
                  const from = solidById.get(joint.solid1);
                  const to = solidById.get(joint.solid2);
                  if (!from || !to) return null;
                  const color = JOINT_COLORS[joint.type] ?? '#67e8f9';
                  const midpoint = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
                  return <g key={joint.id}>
                    <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={color} strokeWidth="2" strokeOpacity=".72" />
                    <circle cx={midpoint.x} cy={midpoint.y} r="5" fill="#07100f" stroke={color} strokeWidth="2" />
                    <text x={midpoint.x} y={midpoint.y - 11} textAnchor="middle" fill={color} fontSize="11" fontFamily="ui-monospace, monospace">{joint.label}</text>
                  </g>;
                })}
                {result.solids.map((solid) => <g key={solid.id}>
                  <circle cx={solid.x} cy={solid.y} r="29" fill={solid.color} fillOpacity=".12" stroke={solid.color} strokeWidth="2" />
                  <text x={solid.x} y={solid.y + 4} textAnchor="middle" fill={solid.color} fontSize="13" fontWeight="700" fontFamily="ui-monospace, monospace">{solid.id}</text>
                  <text x={solid.x} y={solid.y + 47} textAnchor="middle" fill="#cbd5e1" fontSize="11" fontFamily="ui-sans-serif, system-ui">{solid.label}</text>
                  {solid.role === 'ground' && <text x={solid.x} y={solid.y - 38} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="ui-monospace, monospace">BÂTI FIXE</text>}
                </g>)}
              </svg>
            </div>
            <div className="space-y-1.5">
              <div className="font-mono text-[9px] text-slate-500">LIAISONS · DDL INDICATIFS</div>
              {result.joints.map((joint) => <div key={joint.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/[.07] bg-white/[.02] px-2.5 py-2">
                <span className="flex min-w-0 items-center gap-2 text-[10px] text-slate-200"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: JOINT_COLORS[joint.type] }} /><span className="truncate">{joint.label}</span><span className="font-mono text-slate-500">{joint.solid1}–{joint.solid2}</span></span>
                <span className="shrink-0 font-mono text-[9px] text-slate-400">{joint.dof} ddl</span>
              </div>)}
            </div>
          </> : result && <div className="rounded-xl border border-slate-700/70 bg-black/20 p-4 text-xs leading-relaxed text-slate-400">Pas de graphe à afficher. Essayez par exemple « bielle-manivelle avec piston », « quadrilatère articulé à quatre barres », « came-poussoir » ou « paire d’engrenages ».</div>}

          {result && <div className="rounded-xl border border-amber-300/15 bg-amber-400/[.035] p-3">
            <div className="mb-1 font-mono text-[9px] uppercase tracking-wider text-amber-200/80">À garder en tête</div>
            {result.limitations.map((limitation) => <p key={limitation} className="mt-1 text-[9px] leading-relaxed text-slate-400">• {limitation}</p>)}
          </div>}

          <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={exportJson} disabled={!result} className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-2 text-[10px] font-semibold text-slate-200 transition hover:bg-white/[.06] disabled:cursor-not-allowed disabled:opacity-40"><Download className="h-3.5 w-3.5" />JSON</button>
            <button type="button" onClick={exportSvg} disabled={!result || result.mechanism === 'unresolved'} className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-cyan-300/20 px-2 text-[10px] font-semibold text-cyan-100 transition hover:bg-cyan-300/[.06] disabled:cursor-not-allowed disabled:opacity-40"><FileImage className="h-3.5 w-3.5" />SVG graphe</button>
          </div>
        </aside>
      </section>
    </div>
  );
};

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg border border-white/[.07] bg-white/[.025] px-2 py-2 text-center"><div className="font-mono text-[8px] uppercase tracking-wider text-slate-500">{label}</div><div className="mt-0.5 text-sm font-semibold tabular-nums text-white">{value}</div></div>;
}
