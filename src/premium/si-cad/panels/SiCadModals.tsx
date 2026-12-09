/**
 * SI-CAD V15 — dialogs: new mate, keyboard map, .blend probe report.
 */

import React from 'react';
import { Keyboard, Package, X } from 'lucide-react';
import { CAD_MATE_META, type CadMateType } from '../model/siCadSchema';
import type { BlendFileProbe } from '../blender/blenderBridge';

const Backdrop: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({
  onClose,
  children,
}) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    role="dialog"
    aria-modal="true"
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    {children}
  </div>
);

const Shell: React.FC<{
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  width?: string;
}> = ({ title, icon, onClose, children, width = 'max-w-md' }) => (
  <div
    className={`w-full ${width} space-y-3 rounded-2xl border border-emerald-400/30 bg-[#06120f] p-5 shadow-2xl`}
  >
    <div className="flex items-center justify-between">
      <h3 className="inline-flex items-center gap-2 font-display text-sm font-bold text-white">
        {icon}
        {title}
      </h3>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer"
        className="text-slate-400 transition hover:text-white cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
    {children}
  </div>
);

export const MateDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  parts: Array<{ id: string; name: string }>;
  type: CadMateType;
  partA: string;
  partB: string;
  onTypeChange: (t: CadMateType) => void;
  onPartAChange: (id: string) => void;
  onPartBChange: (id: string) => void;
  onSubmit: () => void;
}> = ({ open, onClose, parts, type, partA, partB, onTypeChange, onPartAChange, onPartBChange, onSubmit }) => {
  if (!open) return null;
  const meta = CAD_MATE_META[type];
  return (
    <Backdrop onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="w-full max-w-md space-y-4 rounded-2xl border border-emerald-400/35 bg-[#06120f] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-white">Nouvelle contrainte d’assemblage</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="block font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
          Type · liaison ISO 3952
          <select
            value={type}
            onChange={(e) => onTypeChange(e.target.value as CadMateType)}
            className="mt-1 w-full rounded-xl border border-white/12 bg-black/60 px-3 py-2 font-mono text-[11px] text-white outline-none cursor-pointer"
          >
            {Object.entries(CAD_MATE_META).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label} ({value.dof} DDL)
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
            Pièce A
            <select
              value={partA}
              onChange={(e) => onPartAChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/12 bg-black/60 px-2.5 py-2 font-mono text-[11px] text-white outline-none cursor-pointer"
            >
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
            Pièce B
            <select
              value={partB}
              onChange={(e) => onPartBChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/12 bg-black/60 px-2.5 py-2 font-mono text-[11px] text-white outline-none cursor-pointer"
            >
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="rounded-lg border border-white/[0.06] bg-black/30 p-2 font-mono text-[9px] leading-relaxed text-slate-500">
          {meta.label} · {meta.dof} degré(s) de liberté. La pièce B sera réalignée
          géométriquement sur A (solveur d’accostage paramétrique).
        </p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/12 px-4 py-2 font-mono text-[10px] text-slate-300 cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="submit"
            className="rounded-xl bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-4 py-2 font-mono text-[10px] font-bold text-white cursor-pointer"
          >
            Créer la contrainte
          </button>
        </div>
      </form>
    </Backdrop>
  );
};

export const ShortcutsDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  if (!open) return null;
  const rows: Array<[string, string]> = [
    ['Ctrl / ⌘ + Z', 'Annuler la dernière fonction'],
    ['Ctrl / ⌘ + Y', 'Rétablir'],
    ['Ctrl / ⌘ + S', 'Exporter le projet .sicad.json'],
    ['W / E (viewport)', 'Gizmo déplacer / pivoter'],
    ['Clic 3D', 'Sélectionner une pièce'],
    ['Molette + glisser', 'Orbiter autour de l’assemblage'],
  ];
  return (
    <Backdrop onClose={onClose}>
      <Shell title="Raccourcis SI-CAD" icon={<Keyboard className="h-4 w-4 text-[#00F0FF]" />} onClose={onClose}>
        <ul className="space-y-1.5">
          {rows.map(([keys, label]) => (
            <li key={keys} className="flex items-center justify-between gap-3 font-mono text-[10px]">
              <kbd className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-slate-200">
                {keys}
              </kbd>
              <span className="text-slate-400">{label}</span>
            </li>
          ))}
        </ul>
      </Shell>
    </Backdrop>
  );
};

export const BlendProbeDialog: React.FC<{
  open: boolean;
  probe: BlendFileProbe | null;
  onClose: () => void;
}> = ({ open, probe, onClose }) => {
  if (!open) return null;
  return (
    <Backdrop onClose={onClose}>
      <Shell
        title="Rapport fichier .blend"
        icon={<Package className="h-4 w-4 text-orange-300" />}
        onClose={onClose}
        width="max-w-lg"
      >
        {!probe ? (
          <p className="font-mono text-[10px] text-slate-400">Analyse en cours…</p>
        ) : (
          <div className="space-y-2 font-mono text-[10px]">
            <div
              className={`rounded-lg border p-2 ${
                probe.ok
                  ? 'border-emerald-400/35 bg-emerald-950/25 text-emerald-200'
                  : 'border-rose-400/35 bg-rose-950/25 text-rose-200'
              }`}
            >
              {probe.ok
                ? `Signature valide · version ${probe.version} · pointeurs ${probe.pointerSize}-bit ${probe.endianness}`
                : probe.error}
            </div>
            {probe.ok && (
              <div className="grid grid-cols-2 gap-2">
                <Info label="Blocs lus" value={String(probe.totalBlocks ?? 0)} />
                <Info label="Objets (OB)" value={String(probe.recognizedObjects ?? 0)} />
              </div>
            )}
            {probe.ok && (probe.topBlocks?.length ?? 0) > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-white/[0.07] bg-black/40 p-2">
                <table className="w-full text-left text-[9px]">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="pr-2">Bloc</th>
                      <th className="pr-2">Taille</th>
                      <th>Count</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {probe.topBlocks?.map((b, i) => (
                      <tr key={`${b.code}-${i}`}>
                        <td className="pr-2 text-[#00F0FF]">{b.code}</td>
                        <td className="pr-2">{(b.sizeBytes / 1024).toFixed(1)} Ko</td>
                        <td>{b.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="rounded-lg border border-white/[0.06] bg-black/30 p-2 text-[9px] leading-relaxed text-slate-400">
              {probe.guidance}
            </p>
          </div>
        )}
      </Shell>
    </Backdrop>
  );
};

const Info: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-lg border border-white/[0.07] bg-black/40 px-2 py-1.5">
    <div className="text-[8px] uppercase tracking-wider text-slate-500">{label}</div>
    <div className="text-[11px] font-bold text-white">{value}</div>
  </div>
);
