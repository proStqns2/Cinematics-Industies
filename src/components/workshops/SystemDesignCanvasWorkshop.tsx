import React, { useEffect, useState } from 'react';
import { Box, Download, Layers3, Plus, Save } from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type { SystemDesignBlueprint } from '../../types/systemDesign';
import { createEmptySystemDesignBlueprint, SystemDesignVisualStudio } from '../system-design/SystemDesignVisualStudio';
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
  return createEmptySystemDesignBlueprint();
}

export const SystemDesignCanvasWorkshop: React.FC<SystemDesignCanvasWorkshopProps> = ({ onToast }) => {
  const [blueprint, setBlueprint] = useState<SystemDesignBlueprint>(readWorkspace);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [saveLabel, setSaveLabel] = useState('Enregistré sur cet appareil');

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
    if ((blueprint.nodes.length > 0 || blueprint.edges.length > 0) && !window.confirm('Créer un nouveau canvas ? Le canvas actuel sera remplacé. Exportez-le avant si vous souhaitez le garder.')) return;
    const next = createEmptySystemDesignBlueprint();
    setBlueprint(next);
    setView('2d');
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
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-white/10 bg-black/20 p-0.5" role="group" aria-label="Vue du système">
            <button type="button" onClick={() => setView('2d')} aria-pressed={view === '2d'} className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs transition ${view === '2d' ? 'bg-white text-[#191a1d]' : 'text-white/60 hover:text-white'}`}><Layers3 size={13} /> 2D</button>
            <button type="button" onClick={() => setView('3d')} aria-pressed={view === '3d'} disabled={blueprint.nodes.length === 0} title={blueprint.nodes.length === 0 ? 'Ajoutez un bloc pour générer sa vue 3D' : 'Afficher la projection 3D du système construit'} className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs transition ${view === '3d' ? 'bg-white text-[#191a1d]' : 'text-white/60 hover:text-white'} disabled:cursor-not-allowed disabled:opacity-35`}><Box size={13} /> 3D</button>
          </div>
          <button type="button" onClick={createNew} className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[.04] px-3 py-2 text-xs font-medium text-white/75 transition hover:bg-white/[.09] hover:text-white">
            <Plus size={14} /> Nouveau
          </button>
          <button type="button" onClick={exportBlueprint} disabled={blueprint.nodes.length === 0} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#17181b] transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-35">
            <Download size={14} /> Exporter
          </button>
        </div>
      </header>

      <section className="min-h-0 flex-1" aria-label={view === '2d' ? 'Canvas d’architecture 2D' : 'Projection 3D de l’architecture'}>
        {view === '2d' ? (
          <SystemDesignVisualStudio blueprint={blueprint} minimal onChangeBlueprint={setBlueprint} onNotify={(message) => onToast?.(message, 'info')} />
        ) : (
          <SystemDesignLive3D blueprint={blueprint} theme="studio" heightClass="h-[calc(100vh-142px)] min-h-[520px]" minimal />
        )}
      </section>
    </main>
  );
};
