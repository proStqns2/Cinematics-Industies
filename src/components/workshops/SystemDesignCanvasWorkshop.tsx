import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { Box, Download, Layers3, Plus, Save, Trash2 } from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type { SystemDesignBlueprint } from '../../types/systemDesign';
import { createEmptySystemDesignBlueprint, createStarterSystemDesignBlueprint, SystemDesignVisualStudio } from '../system-design/SystemDesignVisualStudio';
import { SystemDesignLive3D } from '../system-design/SystemDesignLive3D';

const STORAGE_KEY = 'mecha_core_sd_canvas_v2';

interface SystemDesignCanvasWorkshopProps {
  project?: MechaProject;
  geminiConfig?: GeminiConfig;
  onLog?: (category: string, level: string, message: string) => void;
  onToast?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  onOpenGeminiModal?: () => void;
}

function readWorkspace(): SystemDesignBlueprint {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const blueprint = JSON.parse(stored) as SystemDesignBlueprint;
      if (blueprint && typeof blueprint.name === 'string' && Array.isArray(blueprint.nodes) && Array.isArray(blueprint.edges)) {
        return blueprint;
      }
    }
  } catch {
    // A new empty canvas is safer than displaying a broken or example project.
  }
  // Premier chargement (aucun canvas sauvegardé) : exemple 5 blocs, pas un écran vide.
  return createStarterSystemDesignBlueprint();
}

export const SystemDesignCanvasWorkshop: React.FC<SystemDesignCanvasWorkshopProps> = ({ onToast }) => {
  const [blueprint, setBlueprint] = useState<SystemDesignBlueprint>(readWorkspace);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [saveLabel, setSaveLabel] = useState('Enregistré sur cet appareil');
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    const onExternalBlueprint = (event: Event) => {
      const detail = (event as CustomEvent<{ blueprint?: SystemDesignBlueprint }>).detail;
      if (detail?.blueprint && Array.isArray(detail.blueprint.nodes) && Array.isArray(detail.blueprint.edges)) {
        setBlueprint(detail.blueprint);
        setView('2d');
        setSaveLabel('Architecture reçue');
      }
    };
    window.addEventListener('si:load-sd-blueprint', onExternalBlueprint);
    return () => window.removeEventListener('si:load-sd-blueprint', onExternalBlueprint);
  }, []);

  useEffect(() => {
    setSaveLabel('Enregistrement…');
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(blueprint));
        setSaveLabel('Enregistré sur cet appareil');
      } catch {
        setSaveLabel('Sauvegarde locale indisponible');
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [blueprint]);

  const createNew = () => {
    setBlueprint(createEmptySystemDesignBlueprint());
    setView('2d');
    setConfirmOpen(false);
    onToast?.('Canvas vierge créé.', 'success');
  };

  const exportBlueprint = () => {
    const content = JSON.stringify(blueprint, null, 2);
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${blueprint.name.trim().replace(/[^\p{L}\p{N}-]+/gu, '-').toLowerCase() || 'system-design'}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    onToast?.('Architecture exportée au format JSON.', 'success');
  };

  const hasContent = blueprint.nodes.length > 0 || blueprint.edges.length > 0;

  return (
    <main className="sd-simple-workspace flex min-h-full flex-col gap-3 text-white" aria-label="System Design workspace">
      <header className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/[.09] bg-[#15171b] px-4 py-3 shadow-lg sm:px-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-300/[.08] text-cyan-200">
          <Layers3 size={19} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <input
              aria-label="Nom de l’architecture"
              value={blueprint.name}
              onChange={(event) => setBlueprint((previous) => ({ ...previous, name: event.target.value }))}
              className="min-w-[170px] max-w-full bg-transparent text-base font-semibold text-white outline-none placeholder:text-white/35 sm:text-lg"
            />
            <span className="inline-flex items-center gap-1.5 text-[10px] text-white/40" aria-live="polite">
              <Save size={12} /> {saveLabel}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-white/45">{view === '2d' ? 'Ajoutez des composants, déplacez-les et reliez-les.' : 'Vue 3D générée à partir des blocs et connexions de votre canvas.'}</p>
          {blueprint.nodes.length === 0 && (
            <button
              type="button"
              onClick={() => setBlueprint(createStarterSystemDesignBlueprint())}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-3 py-1.5 text-xs font-medium text-cyan-100 transition hover:bg-cyan-400/20"
            >
              <Layers3 size={13} /> Charger l’exemple d’architecture (5 blocs)
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-white/10 bg-black/20 p-0.5" role="group" aria-label="Vue du système">
            <button type="button" onClick={() => setView('2d')} aria-pressed={view === '2d'} className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs transition ${view === '2d' ? 'bg-white text-[#191a1d]' : 'text-white/60 hover:text-white'}`}><Layers3 size={13} /> 2D</button>
            <button type="button" onClick={() => setView('3d')} aria-pressed={view === '3d'} disabled={blueprint.nodes.length === 0} title={blueprint.nodes.length === 0 ? 'Ajoutez un bloc pour générer sa vue 3D' : 'Afficher la projection 3D du système construit'} className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs transition ${view === '3d' ? 'bg-white text-[#191a1d]' : 'text-white/60 hover:text-white'} disabled:cursor-not-allowed disabled:opacity-35`}><Box size={13} /> 3D</button>
          </div>
          <Dialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
            <Dialog.Trigger asChild>
              <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[.04] px-3 py-2 text-xs font-medium text-white/75 transition hover:bg-white/[.09] hover:text-white">
                <Plus size={14} /> Nouveau
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-sticky bg-black/60 backdrop-blur-sm" />
              <Dialog.Content className="fixed left-1/2 top-1/2 z-modal w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-[#15171b] p-5 shadow-2xl">
                <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-white">
                  <Trash2 size={16} className="text-rose-300" /> Nouveau canvas ?
                </Dialog.Title>
                <Dialog.Description className="mt-2 text-sm text-white/55">
                  Le canvas actuel sera remplacé. Exportez-le avant si vous souhaitez le conserver.
                </Dialog.Description>
                <div className="mt-5 flex justify-end gap-2">
                  <Dialog.Close asChild>
                    <button type="button" className="rounded-lg border border-white/15 bg-white/[.04] px-3.5 py-2 text-xs font-medium text-white/75 transition hover:bg-white/[.09]">Annuler</button>
                  </Dialog.Close>
                  <button type="button" onClick={createNew} className="rounded-lg bg-rose-500/90 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-500">Remplacer</button>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <button type="button" onClick={exportBlueprint} disabled={blueprint.nodes.length === 0} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#17181b] transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-35">
            <Download size={14} /> Exporter
          </button>
        </div>
      </header>

      <PanelGroup direction="vertical" className="min-h-0 flex-1" autoSaveId="sd-canvas-split">
        <Panel defaultSize={78} minSize={40} className="min-h-0">
          <section className="h-full min-h-0" aria-label={view === '2d' ? 'Canvas d’architecture 2D' : 'Projection 3D de l’architecture'}>
            {view === '2d' ? (
              <SystemDesignVisualStudio blueprint={blueprint} minimal onChangeBlueprint={setBlueprint} onNotify={(message) => onToast?.(message, 'info')} />
            ) : (
              <SystemDesignLive3D blueprint={blueprint} theme="studio" heightClass="h-full min-h-[520px]" minimal />
            )}
          </section>
        </Panel>
        <PanelResizeHandle className="group relative my-1 h-2 cursor-row-resize">
          <div className="absolute left-1/2 top-1/2 h-0.5 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/15 transition group-hover:bg-cyan-300/60" />
        </PanelResizeHandle>
        <Panel defaultSize={22} minSize={10} collapsible className="min-h-0">
          <aside className="h-full overflow-y-auto rounded-xl border border-white/[.08] bg-[#15171b] p-3.5 font-mono text-[11px] text-white/70" aria-label="Inspecteur de l’architecture">
            <div className="mb-2 text-[10px] uppercase tracking-[0.18em] text-white/40">Inspecteur</div>
            <dl className="space-y-1.5">
              <div className="flex items-center justify-between"><dt className="text-white/45">Blocs</dt><dd className="text-cyan-200">{blueprint.nodes.length}</dd></div>
              <div className="flex items-center justify-between"><dt className="text-white/45">Connexions</dt><dd className="text-cyan-200">{blueprint.edges.length}</dd></div>
              <div className="flex items-center justify-between"><dt className="text-white/45">État</dt><dd className={hasContent ? 'text-emerald-300/80' : 'text-white/40'}>{hasContent ? 'Composé' : 'Vide'}</dd></div>
            </dl>
          </aside>
        </Panel>
      </PanelGroup>
    </main>
  );
};
