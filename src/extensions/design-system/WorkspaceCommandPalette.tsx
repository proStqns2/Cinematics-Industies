import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Command, Search } from 'lucide-react';
import type { WorkshopId } from '../../types/mecha';

type WorkspaceCommand = { id: WorkshopId; label: string; detail: string; group: string; keywords: string };
const COMMANDS: WorkspaceCommand[] = [
  { id: 'home', label: 'Platform overview', detail: 'Retour à l’accueil SI-Studio', group: 'PLATEFORME', keywords: 'home accueil overview' },
  { id: 'spark', label: 'SI Spark Forge', detail: 'Générer ou inspecter un système', group: 'CRÉATION', keywords: 'spark forge génération ai prompt' },
  { id: 'sysml-home', label: 'SysML Modeling Lab', detail: 'Ouvrir l’atelier de modélisation', group: 'MODÉLISATION', keywords: 'sysml model lab diagram' },
  { id: 'sysml-req', label: 'Requirements', detail: 'Exigences et traçabilité', group: 'MODÉLISATION', keywords: 'requirements req exigence trace' },
  { id: 'sysml-bdd', label: 'Block Definition Diagram', detail: 'Décomposition et relations de blocs', group: 'MODÉLISATION', keywords: 'bdd blocks structure' },
  { id: 'sysml-ibd', label: 'Internal Block Diagram', detail: 'Parts, ports et flux internes', group: 'MODÉLISATION', keywords: 'ibd interfaces ports flows' },
  { id: 'sysml-stm', label: 'State machine', detail: 'États, transitions et simulation', group: 'MODÉLISATION', keywords: 'stm state machine' },
  { id: 'system-design', label: 'Systems Design', detail: 'Architecture, dépendances et audit', group: 'ARCHITECTURE', keywords: 'system design architecture component' },
  { id: 'freecad-tech', label: 'FreeCAD Tech', detail: 'Primitives FreeCAD (src/Mod/Part) via moteur SI-CAD', group: 'ARCHITECTURE', keywords: 'freecad part primitive box cylinder cone torus prisme 3d' },
  { id: 'workspace', label: 'Cloud workspace', detail: 'Projets, workspaces et collaboration', group: 'PROJET', keywords: 'cloud project workspace' },
  { id: 'export', label: 'Dossier & exports', detail: 'Rapports, exports et livrables', group: 'PROJET', keywords: 'export report dossier' },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (id: WorkshopId) => void;
}

export const WorkspaceCommandPalette: React.FC<Props> = ({ open, onClose, onNavigate }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return COMMANDS.filter((item) => !q || `${item.label} ${item.detail} ${item.group} ${item.keywords}`.toLocaleLowerCase().includes(q));
  }, [query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => setActiveIndex(0), [query]);
  if (!open) return null;

  const choose = (item?: WorkspaceCommand) => {
    if (!item) return;
    onNavigate(item.id);
    onClose();
  };

  return (
    <div className="workspace-command-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="workspace-command-palette" role="dialog" aria-modal="true" aria-label="Palette de commandes">
        <div className="workspace-command-search">
          <Search aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { event.preventDefault(); onClose(); }
              else if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex((i) => Math.min(results.length - 1, i + 1)); }
              else if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex((i) => Math.max(0, i - 1)); }
              else if (event.key === 'Enter') { event.preventDefault(); choose(results[activeIndex]); }
            }}
            placeholder="Rechercher un espace, un diagramme ou une action…"
            aria-label="Rechercher une commande"
            aria-controls="workspace-command-results"
            aria-activedescendant={results[activeIndex] ? `workspace-command-${results[activeIndex].id}` : undefined}
          />
          <kbd>ESC</kbd>
        </div>
        <div id="workspace-command-results" className="workspace-command-results" role="listbox" aria-label="Commandes disponibles">
          {results.length ? results.map((item, index) => (
            <button
              id={`workspace-command-${item.id}`}
              key={item.id}
              type="button"
              role="option"
              aria-selected={activeIndex === index}
              className={activeIndex === index ? 'is-active' : ''}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(item)}
            >
              <span className="workspace-command-result-mark"><Command aria-hidden="true" /></span>
              <span className="workspace-command-result-copy"><small>{item.group}</small><strong>{item.label}</strong><span>{item.detail}</span></span>
              <ArrowRight aria-hidden="true" className="workspace-command-result-arrow" />
            </button>
          )) : <p className="workspace-command-empty">Aucune commande ne correspond à « {query} ».</p>}
        </div>
        <footer className="workspace-command-hint"><span><kbd>↑</kbd> <kbd>↓</kbd> parcourir</span><span><kbd>↵</kbd> ouvrir</span><span><kbd>⌘</kbd><kbd>K</kbd> commandes</span></footer>
      </section>
    </div>
  );
};
