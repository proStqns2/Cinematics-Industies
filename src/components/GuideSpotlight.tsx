/**
 * SI-STUDIO — SPOTLIGHT COPILOT GUIDÉ (PROMPT TOTAL · §3.2)
 *
 * Composant RÉEL (sans simulation) : pour chaque ancre `data-guide-id` câblée
 * (registre src/engine/guideAnchors.ts, prouvé par tests), un bouton fait
 * défiler l'élément réel jusqu'à lui et le fait pulser (halo non bloquant +
 * infobulle). Aucune ancre fictive : on n'agit QUE sur un élément réellement
 * présent dans le DOM ([data-guide-id]).
 */
import React, { useState } from 'react';
import { Crosshair, X } from 'lucide-react';
import { GUIDE_ANCHORS, getWiredAnchors } from '../engine/guideAnchors';

const SPOTLIGHT_STYLE_ID = 'guide-spotlight-keyframes';

function ensureKeyframes() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(SPOTLIGHT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SPOTLIGHT_STYLE_ID;
  style.textContent = `
@keyframes guideSpotlightPulse {
  0% { box-shadow: 0 0 0 0 rgba(0,245,212,0.0), 0 0 0 0 rgba(0,245,212,0.55); }
  30% { box-shadow: 0 0 0 6px rgba(0,245,212,0.0), 0 0 0 10px rgba(0,245,212,0.55); }
  100% { box-shadow: 0 0 0 0 rgba(0,245,212,0.0), 0 0 0 0 rgba(0,245,212,0.0); }
}
.guide-spotlight-active {
  position: relative;
  outline: 2px solid #00F5D4 !important;
  border-radius: 8px;
  animation: guideSpotlightPulse 1.1s ease-out 3;
  z-index: 60;
}`;
  document.head.appendChild(style);
}

function focusGuide(id: string) {
  if (typeof document === 'undefined') return;
  ensureKeyframes();
  const el = document.querySelector<HTMLElement>(`[data-guide-id="${id}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('guide-spotlight-active');
  // force reflow so the animation restarts even on repeated clicks
  void el.offsetWidth;
  el.classList.add('guide-spotlight-active');
  window.setTimeout(() => el.classList.remove('guide-spotlight-active'), 3600);
}

export function GuideSpotlightButton() {
  const [open, setOpen] = useState(false);
  const anchors = getWiredAnchors();

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Repères guidés du Copilot"
        title="Repères guidés (Copilot lié aux ancres data-guide-id)"
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-cyan-200/80 transition hover:bg-cyan-300/10 hover:text-cyan-100 focus:outline-none focus:ring-1 focus:ring-cyan-300/70"
      >
        <Crosshair className="h-3.5 w-3.5" strokeWidth={1.35} />
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-overlay w-72 rounded-2xl border border-slate-800 bg-slate-950/95 p-3 shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-cyan-300">
              Repères guidés · {anchors.length}/{GUIDE_ANCHORS.length} câblés
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:text-white"
              aria-label="Fermer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="space-y-1">
            {GUIDE_ANCHORS.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  disabled={a.status !== 'câblé'}
                  onClick={() => {
                    focusGuide(a.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] ${
                    a.status === 'câblé'
                      ? 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-cyan-400'
                      : 'cursor-not-allowed border-slate-900 bg-slate-900/30 text-slate-500'
                  }`}
                >
                  <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${a.status === 'câblé' ? 'bg-cyan-400' : 'bg-slate-600'}`} />
                  <span>
                    <span className="block font-mono font-bold">{a.id}</span>
                    <span className="block text-slate-400">{a.label}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
