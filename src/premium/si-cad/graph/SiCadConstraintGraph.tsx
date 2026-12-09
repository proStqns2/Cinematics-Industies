import React, { useEffect, useRef } from 'react';
import cytoscape from 'cytoscape';
import {
  CAD_MATE_META,
  type CadAssemblyMate,
  type CadFeaturePart,
} from '../model/siCadSchema';
import type { MechaProject } from '../../../types/mecha';

interface SiCadConstraintGraphProps {
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  selectedPartId: string | null;
  linkedProject?: MechaProject;
  onSelectPart: (id: string) => void;
}

/**
 * Interactive Cytoscape.js constraint & dependency graph bridging
 * SI-CAD parts/mates with ISO 3952 joints and active SysML REQ/BDD blocks.
 */
export const SiCadConstraintGraph: React.FC<SiCadConstraintGraphProps> = ({
  parts,
  mates,
  selectedPartId,
  linkedProject,
  onSelectPart,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const elements: cytoscape.ElementDefinition[] = [];

    for (const p of parts) {
      elements.push({
        data: {
          id: p.id,
          label: `${p.name}\n(${p.kind.replace('_', ' ')})`,
          kind: p.suppressed ? 'suppressed' : p.id === selectedPartId ? 'selected' : 'part',
        },
      });
    }

    for (const m of mates) {
      const hasA = parts.some((p) => p.id === m.partA);
      const hasB = parts.some((p) => p.id === m.partB);
      if (!hasA || !hasB) continue;
      const meta = CAD_MATE_META[m.type];
      elements.push({
        data: {
          id: m.id,
          source: m.partA,
          target: m.partB,
          label: `${meta.label} (${m.dof} DDL)`,
          color: meta.color,
        },
      });
    }

    // Optional SysML traceability nodes from active SI-STUDIO project
    if (linkedProject) {
      const reqs = linkedProject.requirements.slice(0, 3);
      for (const r of reqs) {
        elements.push({
          data: {
            id: `sysml-${r.id}`,
            label: `[REQ] ${r.title.slice(0, 22)}`,
            kind: 'sysml',
          },
        });
        if (parts[0]) {
          elements.push({
            data: {
              id: `trace-${r.id}`,
              source: `sysml-${r.id}`,
              target: parts[0].id,
              label: 'satisfy',
              color: '#F59E0B',
            },
          });
        }
      }
    }

    const cy = cytoscape({
      container: el,
      elements,
      layout: {
        name: elements.length <= 1 ? 'grid' : 'cose',
        animate: false,
        padding: 36,
        nodeRepulsion: () => 5200,
      },
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'text-wrap': 'wrap',
            'text-valign': 'center',
            'text-halign': 'center',
            'font-size': '10px',
            'font-family': 'JetBrains Mono, monospace',
            color: '#e2e8f0',
            width: '126px',
            height: '46px',
            shape: 'round-rectangle',
            'background-color': '#0b1e19',
            'border-width': 1.5,
            'border-color': '#20B879',
          },
        },
        {
          selector: 'node[kind = "selected"]',
          style: {
            'background-color': '#083a2d',
            'border-width': 2.5,
            'border-color': '#00F5D4',
            color: '#ffffff',
          },
        },
        {
          selector: 'node[kind = "suppressed"]',
          style: {
            'background-color': '#181c22',
            'border-style': 'dashed',
            'border-color': '#64748b',
            color: '#94a3b8',
          },
        },
        {
          selector: 'node[kind = "sysml"]',
          style: {
            shape: 'tag',
            'background-color': '#2a1f0b',
            'border-color': '#F59E0B',
            color: '#fde68a',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 2,
            'line-color': 'data(color)',
            'target-arrow-color': 'data(color)',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-size': '9px',
            'font-family': 'JetBrains Mono, monospace',
            color: '#cbd5e1',
            'text-background-color': '#050d0b',
            'text-background-opacity': 0.85,
            'text-background-padding': '3px',
          },
        },
      ],
    });

    cy.on('tap', 'node', (evt) => {
      const id = String(evt.target.id());
      if (!id.startsWith('sysml-')) onSelectPart(id);
    });

    return () => {
      cy.destroy();
    };
  }, [parts, mates, selectedPartId, linkedProject, onSelectPart]);

  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-2xl border border-emerald-400/25 bg-[#050d10] xl:h-[580px]">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute left-3 top-3 rounded-xl border border-white/12 bg-black/75 px-3 py-1.5 font-mono text-[10px] text-emerald-200 backdrop-blur-md">
        Cytoscape.js · Graphe de contraintes CAO ↔ ISO 3952 ↔ SysML ({parts.length} pièces, {mates.length} contraintes)
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-xl border border-white/10 bg-black/70 px-3 py-1.5 font-mono text-[9.5px] text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#20B879]" /> Pièce CAO
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#00F5D4]" /> Sélectionnée
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B]" /> Exigence SysML [REQ]
        </span>
      </div>
    </div>
  );
};
