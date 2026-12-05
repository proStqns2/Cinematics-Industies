import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  RotateCcw,
  Layers,
  X,
} from 'lucide-react';

import type { SystemDesignBlueprint } from '../../types/systemDesign';

export type Sim3DId = 'sim_custom' | 'sim1' | 'sim2' | 'sim3' | 'sim4' | 'sim5';

export interface Sim3DCatalogItem {
  id: Sim3DId;
  badge: string;
  title: string;
  subtitle: string;
  source: string;
  accent: string;
  refImage?: string;
  linkedPresetId?: string;
}

export const SIM_3D_CATALOG: Sim3DCatalogItem[] = [
  {
    id: 'sim_custom',
    badge: 'LIVE ★',
    title: 'Mon Schéma 2D en 3D',
    subtitle: 'Projection Three.js en direct de l’architecture que VOUS avez créée',
    source: 'Votre Modèle',
    accent: 'text-[#00F5D4] border-[#00F5D4]/65 bg-[#00F5D4]/15',
  },
  {
    id: 'sim1',
    badge: 'Sim 1',
    title: 'Cache · Base · Index · File',
    subtitle: 'DDIA Fig. 1-1 — HIT/MISS, CDC & tâches async',
    source: 'Kleppmann',
    accent: 'text-cyan-300 border-cyan-400/50 bg-cyan-500/15',
  },
  {
    id: 'sim2',
    badge: 'Sim 2',
    title: 'OLTP → OLAP (ETL)',
    subtitle: 'DDIA Fig. 1-2 — Transactions vers analytique',
    source: 'Kleppmann',
    accent: 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15',
    linkedPresetId: 'sd-data-warehouse',
  },
  {
    id: 'sim3',
    badge: 'Sim 3',
    title: 'Instagram Complet',
    subtitle: 'API, Cache, Micro-services, S3 & CDN',
    source: 'DDIA / Scale',
    accent: 'text-rose-300 border-rose-400/50 bg-rose-500/15',
  },
  {
    id: 'sim4',
    badge: 'Sim 4 ★',
    title: 'Web Scalable (Ref. 1)',
    subtitle: 'Users → DNS → LB → Web/S3 → App → DB/Cache/MQ/Workers',
    source: 'What is System Design?',
    accent: 'text-violet-300 border-violet-400/50 bg-violet-500/15',
    refImage: '/sd-ref-web.png',
    linkedPresetId: 'sd-web-foundations',
  },
  {
    id: 'sim5',
    badge: 'Sim 5 ★',
    title: 'Data Warehouse (Ref. 2)',
    subtitle: 'Sources + External → 3 OLTP → ETL → DWH/Meta → Marts → BI',
    source: 'Operational Architecture',
    accent: 'text-amber-300 border-amber-400/50 bg-amber-500/15',
    refImage: '/sd-ref-dwh.png',
    linkedPresetId: 'sd-data-warehouse',
  },
];

interface SystemDesign3DStudioProps {
  activeSim: Sim3DId;
  blueprint?: SystemDesignBlueprint;
  onChangeSim: (sim: Sim3DId) => void;
  onBackTo2D: () => void;
  onOpenLinkedPreset?: (presetId: string) => void;
}

export const SystemDesign3DStudio: React.FC<SystemDesign3DStudioProps> = ({
  activeSim,
  blueprint,
  onChangeSim,
  onBackTo2D,
  onOpenLinkedPreset,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const initialSimRef = useRef<Sim3DId>(activeSim === 'sim_custom' ? 'sim1' : activeSim);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showRefDrawer, setShowRefDrawer] = useState(false);

  const visibleCatalog = blueprint && blueprint.nodes.length > 0
    ? SIM_3D_CATALOG
    : SIM_3D_CATALOG.filter((s) => s.id !== 'sim_custom');

  const meta = visibleCatalog.find((s) => s.id === activeSim) ?? visibleCatalog[0];

  // Stream user's live 2D blueprint into Three.js WebGL scene as sim_custom
  useEffect(() => {
    if (!loaded || !blueprint || blueprint.nodes.length === 0) return;
    try {
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: 'ci-sd3d-custom-blueprint',
          blueprint: {
            title: blueprint.name,
            nodes: blueprint.nodes.map((n) => ({
              id: n.id,
              label: n.label,
              kind: n.kind,
              tech: n.tech,
              x: n.x,
              y: n.y,
              replicas: n.replicas,
              notes: n.notes,
            })),
            edges: blueprint.edges.map((e) => ({
              id: e.id,
              from: e.from,
              to: e.to,
              protocol: e.protocol,
              label: e.label,
            })),
          },
          activate: activeSim === 'sim_custom',
        },
        '*'
      );
    } catch {
      // ignore
    }
  }, [blueprint, loaded, activeSim]);

  // Switch scene inside Three.js iframe via postMessage (keeps WebGL context hot!)
  useEffect(() => {
    if (!loaded || activeSim === 'sim_custom') return;
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'ci-sd3d-switch', sim: activeSim },
        '*'
      );
    } catch {
      // ignore cross-origin guard if any
    }
  }, [activeSim, loaded]);

  // Listen when the user clicks tabs directly inside the 3D WebGL scene
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.data && ev.data.type === 'ci-sd3d-changed') {
        const s = ev.data.sim as Sim3DId;
        if (SIM_3D_CATALOG.some((item) => item.id === s) && s !== activeSim) {
          onChangeSim(s);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeSim, onChangeSim]);

  // ESC closes expanded fullscreen mode
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const handleResetCamera = () => {
    try {
      iframeRef.current?.contentWindow?.postMessage({ type: 'ci-sd3d-reset' }, '*');
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={
        expanded
          ? 'fixed inset-0 z-50 flex flex-col bg-[#050812]'
          : 'flex flex-col overflow-hidden rounded-2xl border border-cyan-500/35 bg-[#060a14] shadow-[0_20px_60px_-20px_rgba(0,245,212,0.22)]'
      }
    >
      {/* Top 3D Control & Scene Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#080e1d]/95 px-3 py-2.5 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#00F5D4]/45 bg-[#00F5D4]/12 px-2.5 py-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#00F5D4]">
            <Box className="h-3.5 w-3.5" />
            WebGL 3D · Three.js
          </div>

          <div className="no-scrollbar flex flex-wrap items-center gap-1 overflow-x-auto">
            {visibleCatalog.map((item) => {
              const sel = item.id === activeSim;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeSim(item.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    sel
                      ? item.accent + ' shadow-sm'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-600 hover:text-white'
                  }`}
                  title={item.subtitle}
                >
                  <span className="font-mono text-[10px] opacity-80">{item.badge}</span> · {item.title}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {meta.linkedPresetId && onOpenLinkedPreset && (
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onOpenLinkedPreset(meta.linkedPresetId!);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20"
              title="Charger le blueprint 2D correspondant"
            >
              <Layers className="h-3.5 w-3.5" />
              Voir en 2D HLD
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowRefDrawer((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              showRefDrawer
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/50 hover:text-white'
            }`}
            title="Afficher les 2 schémas de référence (Web Scalable & Data Warehouse)"
          >
            <ImageIcon className="h-3.5 w-3.5 text-amber-300" />
            Schémas réf.
          </button>

          <button
            type="button"
            onClick={handleResetCamera}
            className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-cyan-400/50 hover:text-[#00F5D4]"
            title="Recentrer la caméra 3D"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <a
            href={`/simulation-3d-system-design.html?sim=${activeSim}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
            title="Ouvrir la simulation 3D dans un nouvel onglet"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <a
            href="/simulation-3d-system-design.html"
            download="cinematics-system-design-3d.html"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-200 hover:border-emerald-400/50 hover:text-emerald-300"
            title="Télécharger la simulation 3D HTML autonome (Three.js inclus)"
          >
            <Download className="h-3 w-3" />
            HTML 3D
          </a>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-400/60 hover:text-white"
            title={expanded ? 'Quitter le plein écran (Échap)' : 'Agrandir en plein écran'}
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{expanded ? 'Réduire' : 'Plein écran'}</span>
          </button>

          {!expanded && (
            <button
              type="button"
              onClick={onBackTo2D}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
            >
              Retour 2D
            </button>
          )}
        </div>
      </div>

      {/* Optional Reference Diagrams Comparison Strip (image-3 & image-4 attached by user) */}
      {showRefDrawer && (
        <div className="border-b border-slate-800 bg-[#070c18] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Diagrammes de référence intégrés (cliquer pour basculer la scène 3D)
            </span>
            <button
              type="button"
              onClick={() => setShowRefDrawer(false)}
              className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <button
              type="button"
              onClick={() => onChangeSim('sim4')}
              className={`group overflow-hidden rounded-xl border bg-white text-left transition ${
                activeSim === 'sim4'
                  ? 'border-violet-400 ring-2 ring-violet-400/50'
                  : 'border-slate-700 opacity-90 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between bg-slate-950 px-3 py-1.5 text-[11px] text-white">
                <span className="font-semibold">Sim 4 · What is System Design? (Web Scalable)</span>
                <span className="font-mono text-[9px] text-violet-300">12 nœuds 3D</span>
              </div>
              <img
                src="/sd-ref-web.png"
                alt="What is System Design diagram"
                className="h-44 w-full object-contain bg-white p-1"
              />
            </button>
            <button
              type="button"
              onClick={() => onChangeSim('sim5')}
              className={`group overflow-hidden rounded-xl border bg-white text-left transition ${
                activeSim === 'sim5'
                  ? 'border-amber-400 ring-2 ring-amber-400/50'
                  : 'border-slate-700 opacity-90 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between bg-slate-950 px-3 py-1.5 text-[11px] text-white">
                <span className="font-semibold">Sim 5 · Data Warehouse Operational Architecture</span>
                <span className="font-mono text-[9px] text-amber-300">15 nœuds 3D</span>
              </div>
              <img
                src="/sd-ref-dwh.png"
                alt="Data Warehouse Operational System Architecture diagram"
                className="h-44 w-full object-contain bg-white p-1"
              />
            </button>
          </div>
        </div>
      )}

      {/* Embedded Standalone Three.js WebGL 3D Canvas */}
      <div className={`relative w-full bg-[#070b16] ${expanded ? 'flex-1 min-h-0' : 'h-[72vh] min-h-[540px]'}`}>
        {!loaded && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#070b16]">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#00F5D4] border-t-transparent" />
            <span className="font-mono text-xs text-cyan-200">
              Initialisation du moteur WebGL 3D (Three.js)…
            </span>
          </div>
        )}
        <iframe
          ref={iframeRef}
          src={`/simulation-3d-system-design.html?sim=${initialSimRef.current}`}
          title="Simulation 3D System Design"
          onLoad={() => setLoaded(true)}
          allowFullScreen
          className="h-full w-full border-0"
        />
      </div>

      {/* Slim interactive hint footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/90 px-3.5 py-2 text-[11px] text-slate-400">
        <span>
          <strong className="text-white">{meta.title}</strong> — {meta.subtitle}
        </span>
        <span className="font-mono text-[10px] text-slate-500">
          Glisser = orbite 3D · Molette = zoom · Touches 1–5 = scénarios · Clic composant = rôle
        </span>
      </div>
    </div>
  );
};
