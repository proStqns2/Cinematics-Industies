import React, { useRef, useState } from 'react';
import { ImagePlus, Search, X } from 'lucide-react';
import { MecaScanResultSchema, scanMecaDescription, type MecaScanResult } from '../../core/kinematics/MecaScanEngine';

interface MecaScanStudioProps {
  open: boolean;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export const MecaScanStudio: React.FC<MecaScanStudioProps> = ({ open, onClose, onNotify }) => {
  const [description, setDescription] = useState('Système bielle-manivelle avec piston guidé en translation par rapport au bâti');
  const [result, setResult] = useState<MecaScanResult | null>(null);
  const [imageName, setImageName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;
  const runScan = () => {
    const scanned = MecaScanResultSchema.parse(scanMecaDescription(description));
    setResult(scanned);
    onNotify(`Aperçu local : ${scanned.joints.length} propositions de liaison; à vérifier dans l’atelier.`);
  };
  const exportJson = () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'mecacan-iso3952.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <section className="grid max-h-[86vh] w-full max-w-6xl grid-cols-1 overflow-hidden rounded-3xl border border-cyan-400/25 bg-[#07100f] shadow-2xl xl:grid-cols-[320px_1fr_360px]">
        <aside className="border-b border-white/10 p-4 xl:border-b-0 xl:border-r">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-bold text-white">Propositions cinématiques · ISO 3952</h2><button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button></div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => setImageName(event.target.files?.[0]?.name ?? '')} />
          <button type="button" onClick={() => fileRef.current?.click()} className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-cyan-400/35 bg-cyan-400/[0.04] px-3 py-5 text-xs text-cyan-100">
            <ImagePlus className="h-4 w-4" />{imageName || 'Image de référence (non analysée)' }
          </button>
          <p className="mb-2 text-[10px] leading-relaxed text-amber-100/75">Traitement local par mots-clés seulement. L’image n’est pas analysée, aucune IA n’est appelée; les propositions doivent être vérifiées avant usage.</p>
          <label className="text-[10px] font-mono text-slate-400">DESCRIPTION STRUCTURÉE
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={5} className="mt-1 w-full resize-y rounded-xl border border-white/10 bg-black/30 p-3 text-xs text-white outline-none" />
          </label>
          <button type="button" onClick={runScan} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-bold text-emerald-100"><Search className="h-4 w-4" />Générer des propositions locales</button>
        </aside>
        <main className="min-h-[420px] border-b border-white/10 p-3 xl:border-b-0 xl:border-r">
          <div className="mb-2 text-[10px] font-mono text-slate-400">SCHÉMA INDICATIF · À VALIDER</div>
          <svg viewBox="0 0 700 420" className="h-[420px] w-full rounded-xl border border-white/[0.08] bg-[#050914]">
            <defs><pattern id="scan-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#1e293b" strokeWidth=".5" /></pattern></defs>
            <rect width="700" height="420" fill="url(#scan-grid)" />
            {result?.solids.map((solid, index) => <g key={solid.id}><circle cx={170 + index * 130} cy={210} r="34" fill={solid.color} fillOpacity=".16" stroke={solid.color} strokeWidth="3" /><text x={170 + index * 130} y={265} textAnchor="middle" fill="#e2e8f0" fontSize="12">{solid.label}</text></g>)}
            {result?.joints.map((joint, index) => <g key={joint.id}><line x1={170 + index * 130} y1="210" x2={300 + index * 130} y2="210" stroke="#22d3ee" strokeWidth="2" /><circle cx={joint.x * .7} cy={joint.y * .8} r="8" fill="#10b981" /><text x={joint.x * .7} y={(joint.y * .8) - 12} fill="#a7f3d0" fontSize="10">{joint.type}</text></g>)}
          </svg>
        </main>
        <aside className="overflow-y-auto p-4">
          <div className="mb-3 text-[10px] font-mono text-slate-400">PROPOSITIONS · NON VALIDÉES</div>
          {result ? (
            <div className="space-y-3">
              {result.joints.map((joint) => <div key={joint.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><div className="text-xs font-bold text-cyan-100">{joint.type.toUpperCase()}</div><div className="mt-1 font-mono text-[9px] text-slate-400">{joint.solid1} ↔ {joint.solid2} · proposition par mots-clés</div></div>)}
              <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.05] p-3 text-[10px] leading-relaxed text-amber-100">La mobilité et l’hyperstatisme ne sont pas calculés par cet aperçu. Vérifiez les solides et les liaisons dans l’atelier cinématique avant toute conclusion mécanique.</div>
              <button type="button" onClick={exportJson} className="w-full rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-200">Exporter JSON</button>
            </div>
          ) : <p className="text-xs leading-5 text-slate-500">Saisissez une description; l’aperçu local utilise quelques mots-clés et n’interprète pas l’image.</p>}
        </aside>
      </section>
    </div>
  );
};
