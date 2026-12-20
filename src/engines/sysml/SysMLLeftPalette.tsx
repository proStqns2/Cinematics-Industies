/**
 * ============================================================================
 * SI-STUDIO V14 — LEFT CONTEXTUAL SYSML PALETTE (260px COCKPIT RAIL)
 * Automatically switches nodes, IBD border ports & typed connectors based on
 * the active diagram tab (`REQ`, `BDD`, `IBD`, `PAR`, `STM`, `SEQ`, `UC`, `ACT`).
 * Supports BOTH HTML5 Drag & Drop onto the canvas AND 1-click placement.
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import React, { useMemo, useState } from 'react';
import { GripVertical, PanelLeftClose, Plus, Search } from 'lucide-react';
import {
  IBD_PORT_TOOLS,
  PALETTE_EDGES,
  PALETTE_NODES,
  SYSML_DIAGRAM_META,
  SYSML_DRAG_MIME,
  type PaletteNodeTool,
  type PalettePortTool,
  type SysmlDiagramTab,
} from './sysmlPaletteCatalog';

interface SysMLLeftPaletteProps {
  diagram: SysmlDiagramTab;
  activeEdgeTool: string;
  onSelectEdgeTool: (edgeType: string) => void;
  onAddNode: (tool: PaletteNodeTool) => void;
  onAddIbdPort?: (portTool: PalettePortTool) => void;
  hasSelectedIbdPart?: boolean;
  lightMode?: boolean;
  onCollapse: () => void;
}

export const SysMLLeftPalette: React.FC<SysMLLeftPaletteProps> = ({
  diagram,
  activeEdgeTool,
  onSelectEdgeTool,
  onAddNode,
  onAddIbdPort,
  hasSelectedIbdPart = false,
  lightMode = false,
  onCollapse,
}) => {
  const [query, setQuery] = useState('');
  const meta = SYSML_DIAGRAM_META[diagram];

  const nodeTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = PALETTE_NODES[diagram] ?? [];
    if (!q) return all;
    return all.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        (t.stereotype ?? '').toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [diagram, query]);

  const edgeTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = PALETTE_EDGES[diagram] ?? [];
    if (!q) return all;
    return all.filter(
      (e) =>
        e.label.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
    );
  }, [diagram, query]);

  const groupedNodes = useMemo(() => {
    const map = new Map<string, PaletteNodeTool[]>();
    for (const tool of nodeTools) {
      const arr = map.get(tool.category) ?? [];
      arr.push(tool);
      map.set(tool.category, arr);
    }
    return Array.from(map.entries());
  }, [nodeTools]);

  const handleDragStart = (e: React.DragEvent, tool: PaletteNodeTool) => {
    e.dataTransfer.setData(SYSML_DRAG_MIME, JSON.stringify(tool));
    e.dataTransfer.setData('text/plain', tool.label);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside
      data-sysml-export-ignore="true"
      className={`z-20 flex w-[260px] shrink-0 flex-col border-r transition-colors ${
        lightMode
          ? 'border-slate-200 bg-white text-slate-900'
          : 'border-white/[0.08] bg-[#060b16]/96 text-slate-100'
      }`}
    >
      {/* Header */}
      <div
        className={`flex items-center justify-between border-b px-3 py-2.5 ${
          lightMode ? 'border-slate-200' : 'border-white/[0.07]'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: meta.accent }}
            />
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-85">
              Palette {meta.shortLabel}
            </span>
          </div>
          <div className="truncate text-[10.5px] opacity-60">{meta.titleFr}</div>
        </div>
        <button
          type="button"
          onClick={onCollapse}
          title="Réduire la palette gauche"
          className={`rounded-md p-1 transition cursor-pointer ${
            lightMode ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10 hover:text-white'
          }`}
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Search filter */}
      <div className="px-2.5 pt-2.5 pb-1.5">
        <div
          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] ${
            lightMode
              ? 'border-slate-200 bg-slate-50 focus-within:border-cyan-500'
              : 'border-white/10 bg-black/40 focus-within:border-cyan-400/55'
          }`}
        >
          <Search className="h-3.5 w-3.5 shrink-0 opacity-50" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filtrer outils ${meta.shortLabel}…`}
            className="w-full bg-transparent text-[11px] outline-none placeholder:opacity-50"
          />
        </div>
      </div>

      {/* Scrollable tool sections */}
      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-2.5 py-2">
        {/* 1. Node Tools (Drag & Drop OR 1-Click) */}
        {groupedNodes.map(([category, items]) => (
          <div key={category}>
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider opacity-55">
                {category}
              </span>
              <span className="font-mono text-[8px] opacity-40">glisser / clic</span>
            </div>
            <div className="space-y-1">
              {items.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  draggable
                  onDragStart={(e) => handleDragStart(e, tool)}
                  onClick={() => onAddNode(tool)}
                  title={`${tool.description} — Glisser sur le canvas ou cliquer pour ajouter.`}
                  className={`group flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition active:scale-[0.99] cursor-grab active:cursor-grabbing ${
                    lightMode
                      ? 'border-slate-200 bg-slate-50/70 hover:border-cyan-500 hover:bg-cyan-50/60'
                      : 'border-white/[0.07] bg-white/[0.025] hover:border-cyan-400/50 hover:bg-white/[0.06]'
                  }`}
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-sm font-bold leading-none"
                    style={{
                      color: tool.accent,
                      borderColor: `${tool.accent}44`,
                      backgroundColor: `${tool.accent}14`,
                    }}
                  >
                    {tool.glyph}
                  </span>
                  <div className="min-w-0 flex-1">
                    {tool.stereotype && (
                      <div
                        className="truncate font-mono text-[8.5px] leading-none"
                        style={{ color: tool.accent }}
                      >
                        {tool.stereotype}
                      </div>
                    )}
                    <div className="truncate text-[11px] font-semibold leading-tight mt-0.5">
                      {tool.label}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-45 group-hover:opacity-100">
                    <Plus className="h-3 w-3 text-cyan-300" />
                    <GripVertical className="h-3 w-3" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        ))}

        {/* 2. IBD Border Port Tools */}
        {diagram === 'ibd' && onAddIbdPort && (
          <div>
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider opacity-55">
                Ports de bordure
              </span>
              <span className="font-mono text-[8px] text-amber-300/80">
                {hasSelectedIbdPart ? 'bloc ciblé' : 'clic = 1er bloc'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {IBD_PORT_TOOLS.map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => onAddIbdPort(pt)}
                  title={pt.description}
                  className={`flex flex-col items-start rounded-lg border px-2 py-1.5 text-left transition cursor-pointer ${
                    lightMode
                      ? 'border-slate-200 bg-slate-50 hover:border-amber-500'
                      : 'border-white/[0.08] bg-white/[0.025] hover:border-amber-400/55 hover:bg-amber-500/10'
                  }`}
                >
                  <span className="font-mono text-[11px] font-bold" style={{ color: pt.accent }}>
                    {pt.glyph}
                  </span>
                  <span className="mt-0.5 line-clamp-1 text-[9.5px] font-semibold">{pt.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 3. Typed Connectors (Active wiring mode) */}
        {edgeTools.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider opacity-55">
                {diagram === 'seq' ? 'Messages (type actif)' : 'Connecteurs typés'}
              </span>
              <span className="font-mono text-[8px] opacity-40">actif</span>
            </div>
            <div className="space-y-1">
              {edgeTools.map((edge) => {
                const isActive = activeEdgeTool === edge.edgeType;
                return (
                  <button
                    key={edge.id}
                    type="button"
                    onClick={() => onSelectEdgeTool(edge.edgeType)}
                    title={edge.description}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer ${
                      isActive
                        ? 'ring-1 ring-inset'
                        : lightMode
                          ? 'border-slate-200 bg-white hover:bg-slate-50'
                          : 'border-white/[0.06] bg-transparent hover:bg-white/[0.04]'
                    }`}
                    style={
                      isActive
                        ? {
                            borderColor: edge.color,
                            backgroundColor: `${edge.color}1c`,
                          }
                        : undefined
                    }
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="w-7 shrink-0 text-center font-mono text-[11px] font-bold"
                        style={{ color: edge.color }}
                      >
                        {edge.markerHint}
                      </span>
                      <span className="truncate text-[10.5px] font-medium">{edge.label}</span>
                    </div>
                    {isActive && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: edge.color }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer shortcut reminder */}
      <div
        className={`border-t px-3 py-2 font-mono text-[8.5px] leading-relaxed opacity-60 ${
          lightMode ? 'border-slate-200 bg-slate-50' : 'border-white/[0.07] bg-black/30'
        }`}
      >
        <div>Double-clic : éditer · Shift+Glisser : multi</div>
        <div>Ctrl+Z/Y : annuler · Ctrl+C/V : copier · Suppr</div>
      </div>
    </aside>
  );
};
