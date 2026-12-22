import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X, CornerDownLeft, Keyboard } from 'lucide-react';
import type { JointType } from '../../types/mecha';
import { JOINT_TYPE_LIST, type JointCatalogEntry } from '../../utils/mechanicalCalc';
import { EXTENDED_36_SCHEMA_ELEMENTS } from '../../resources/kinematics-library';

/** Keyboard shortcut hints directly inspired by schema-cinematique.com */
export const JOINT_SHORTCUT_MAP: Partial<Record<JointType, string>> = {
  pivot: '1',
  glissiere: '2',
  pivot_glissant: '3',
  rotule: '4',
  helicoidale: '5',
  appui_plan: '6',
  lineaire_annulaire: '7',
  lineaire_rectiligne: '8',
  ponctuelle: '9',
  rotule_doigt: '0',
  encastrement: 'E',
  engrenage: 'G',
  ressort: 'K',
  amortisseur: 'A',
};

export const SHORTCUT_KEY_TO_JOINT: Record<string, JointType> = {
  '1': 'pivot',
  '2': 'glissiere',
  '3': 'pivot_glissant',
  '4': 'rotule',
  '5': 'helicoidale',
  '6': 'appui_plan',
  '7': 'lineaire_annulaire',
  '8': 'lineaire_rectiligne',
  '9': 'ponctuelle',
  '0': 'rotule_doigt',
  e: 'encastrement',
  g: 'engrenage',
  k: 'ressort',
  a: 'amortisseur',
};

interface KinematicQuickPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onSelectJoint: (type: JointType) => void;
}

/**
 * Palette d'insertion rapide (`Ctrl+K` / `Cmd+K`) inspirée de schema-cinematique.com :
 * recherche floue sur les 20 liaisons NF EN ISO 3952, navigation clavier `↑/↓` + `Entrée`.
 */
export const KinematicQuickPaletteModal: React.FC<KinematicQuickPaletteModalProps> = ({
  open,
  onClose,
  onSelectJoint,
}) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo<JointCatalogEntry[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return JOINT_TYPE_LIST;
    // Also match aliases from the 36 schema-cinematique.com elements (redex, cardan, frein, came, rochet, vis sans fin...)
    const matchedTypesFrom36 = new Set<JointType>();
    for (const el of EXTENDED_36_SCHEMA_ELEMENTS) {
      if (
        el.label.toLowerCase().includes(q) ||
        el.group.toLowerCase().includes(q) ||
        (el.shortcut && el.shortcut.toLowerCase() === q)
      ) {
        matchedTypesFrom36.add(el.mappedJointType);
      }
    }
    return JOINT_TYPE_LIST.filter(
      (j) =>
        matchedTypesFrom36.has(j.type) ||
        j.label.toLowerCase().includes(q) ||
        j.shortLabel.toLowerCase().includes(q) ||
        j.type.toLowerCase().includes(q) ||
        j.isoCode.toLowerCase().includes(q) ||
        j.geometryDesc.toLowerCase().includes(q) ||
        (j.category ?? '').toLowerCase().includes(q)
    );
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    if (cursor >= filtered.length) setCursor(0);
  }, [filtered.length, cursor]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (filtered.length > 0 ? (c + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (filtered.length > 0 ? (c - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[cursor]) {
      e.preventDefault();
      onSelectJoint(filtered[cursor].type);
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-modal flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-xl overflow-hidden rounded-xl border border-cyan-400/40 bg-[#080d18]/98 shadow-[0_28px_80px_-16px_rgba(0,0,0,0.95)]"
          >
            {/* Search bar */}
            <div className="flex items-center gap-2.5 border-b border-slate-800 px-3.5 py-3">
              <Search className="h-4 w-4 shrink-0 text-[#00F5D4]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Insérer une liaison ISO 3952 (pivot, glissière, engrenage, vérin, ressort...)"
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                ESC
              </kbd>
              <button
                type="button"
                onClick={onClose}
                className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Fermer la palette rapide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Results */}
            <div className="max-h-80 overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <div className="py-8 text-center font-mono text-xs text-slate-500">
                  Aucune liaison ne correspond à « {query} ».
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const active = idx === cursor;
                  const hotkey = JOINT_SHORTCUT_MAP[item.type];
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onMouseEnter={() => setCursor(idx)}
                      onClick={() => {
                        onSelectJoint(item.type);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition cursor-pointer ${
                        active
                          ? 'bg-[#00F5D4]/15 text-white ring-1 ring-[#00F5D4]/45'
                          : 'text-slate-300 hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <span>{item.label}</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">
                            {item.isoCode}
                          </span>
                          <span className="font-mono text-[9px] text-slate-400">
                            DDL {item.ddl} · Ns {item.inconnuesStatiques}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px] text-slate-400">
                          {item.geometryDesc}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {hotkey && (
                          <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            {hotkey}
                          </kbd>
                        )}
                        {active && <CornerDownLeft className="h-3.5 w-3.5 text-[#00F5D4]" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer hints */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#050811] px-3.5 py-2 font-mono text-[9.5px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Keyboard className="h-3 w-3 text-[#00F5D4]" />
                ↑/↓ naviguer · ↵ insérer la liaison · 20 liaisons NF EN ISO 3952
              </span>
              <span className="text-slate-500">Touches directes : 1–9, 0, E, G, K, A</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface ShortcutsCheatSheetProps {
  open: boolean;
  onClose: () => void;
}

export const KinematicShortcutsModal: React.FC<ShortcutsCheatSheetProps> = ({ open, onClose }) => (
  <AnimatePresence>
    {open && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-modal flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
      >
        <motion.div
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg rounded-xl border border-slate-700 bg-[#080d18] p-5 text-xs text-slate-200 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2 font-display text-sm font-bold text-white">
              <Keyboard className="h-4 w-4 text-[#00F5D4]" />
              Raccourcis clavier — Mode Libre ISO 3952
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 font-mono text-[10.5px]">
            {[
              ['Ctrl+K', 'Palette rapide (20 liaisons)'],
              ['1 – 9, 0', 'Liaisons Pivot → Rotule doigt'],
              ['E', 'Encastrement'],
              ['G', 'Engrenage'],
              ['K / A', 'Ressort / Amortisseur'],
              ['M / Espace', 'Démarrer / Pause moteur'],
              ['V', 'Basculer vue 2D XY / 3D ISO'],
              ['B', 'Ouvrir / Fermer le Builder'],
              ['P', 'Feuille Papier / Blueprint'],
              ['Ctrl+Z / Y', 'Annuler / Rétablir'],
              ['?', 'Afficher cette aide'],
            ].map(([k, desc]) => (
              <div key={k} className="flex items-center justify-between gap-2 border-b border-slate-800/60 py-1">
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-[#00F5D4]">
                  {k}
                </kbd>
                <span className="truncate text-right text-slate-300">{desc}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);
