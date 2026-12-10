import type { Edge, Node } from '@xyflow/react';
import type { MechaProject } from '../../types/mecha';
import { exportUnifiedSysml } from '../../sysml/sysmlModelAdapter';

/* ============================================================================
 * SI-STUDIO CORE — DIAGRAM MANAGER (`React Flow · Mermaid · Cytoscape · D3`)
 * Développement de RYAD YAZIDI
 *
 * Transforme sans duplication un `MechaProject` en graphes `@xyflow/react`
 * (nœuds + arêtes stylisés V5) et génère / rend des diagrammes Mermaid SVG.
 * ========================================================================== */

export type ReactFlowGraphMode = 'iso-joints' | 'sysml-bdd' | 'sysml-req';

export interface ReactFlowGraphPayload {
  mode: ReactFlowGraphMode;
  nodes: Node[];
  edges: Edge[];
  stats: { nodeCount: number; edgeCount: number };
}

let mermaidInitialized = false;

export class SiDiagramManager {
  readonly id = 'diagram-manager';
  readonly label = 'Diagram Manager';
  readonly technologies = ['React Flow', 'Mermaid', 'Cytoscape', 'D3', 'PlantUML'];

  /**
   * Construit un graphe typé `@xyflow/react` directement depuis le projet actif.
   */
  toReactFlowGraph(project: MechaProject, mode: ReactFlowGraphMode): ReactFlowGraphPayload {
    const nodes: Node[] = [];
    const edges: Edge[] = [];

    if (mode === 'iso-joints') {
      const count = Math.max(1, project.solids.length);
      const radius = Math.max(150, count * 34);
      project.solids.forEach((s, i) => {
        const angle = (2 * Math.PI * i) / count - Math.PI / 2;
        nodes.push({
          id: s.id,
          type: 'default',
          position: {
            x: Math.round(280 + radius * Math.cos(angle)),
            y: Math.round(190 + radius * Math.sin(angle) * 0.72),
          },
          data: {
            label: `${s.id} · ${s.name}${s.isGround ? ' [BÂTI]' : ''}`,
          },
          style: {
            background: s.isGround ? '#1b2638' : '#202733',
            color: '#F0F3F7',
            border: `1.5px solid ${s.isGround ? '#F08A32' : s.color || '#36C5DF'}`,
            borderRadius: 12,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            padding: '8px 12px',
            minWidth: 138,
            boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
          },
        });
      });

      project.joints.forEach((j, idx) => {
        edges.push({
          id: `${j.id}-${idx}`,
          source: j.solid1,
          target: j.solid2,
          label: `${j.id}: ${j.type} (${j.axis ?? 'z'})`,
          animated: j.type === 'pivot' || j.type === 'glissiere' || j.type === 'engrenage',
          style: { stroke: '#36C5DF', strokeWidth: 2 },
          labelStyle: { fill: '#F0F3F7', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
          labelBgStyle: { fill: '#101318', fillOpacity: 0.92 },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 6,
        });
      });
    } else if (mode === 'sysml-bdd') {
      const cols = Math.max(2, Math.ceil(Math.sqrt(Math.max(1, project.bddBlocks.length))));
      project.bddBlocks.forEach((b, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        nodes.push({
          id: b.id,
          position: { x: 40 + col * 225, y: 30 + row * 125 },
          data: {
            label: `«${b.stereotype || 'block'}»\n${b.name}`,
          },
          style: {
            background: '#181D25',
            color: '#F0F3F7',
            border: '1.5px solid #36C5DF',
            borderRadius: 10,
            fontSize: 11,
            whiteSpace: 'pre-line',
            padding: '8px 12px',
            minWidth: 165,
          },
        });
      });
      project.bddRelations.forEach((rel, i) => {
        edges.push({
          id: rel.id || `bdd-e-${i}`,
          source: rel.from,
          target: rel.to,
          label: rel.type,
          style: { stroke: '#F08A32', strokeWidth: 1.75 },
          labelStyle: { fill: '#f8c18b', fontSize: 9.5, fontFamily: 'JetBrains Mono, monospace' },
          labelBgStyle: { fill: '#101318', fillOpacity: 0.9 },
        });
      });
    } else {
      // sysml-req
      const cols = Math.max(2, Math.ceil(Math.sqrt(Math.max(1, project.requirements.length))));
      project.requirements.forEach((r, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const statusColor =
          r.status === 'Vérifié'
            ? '#42C98B'
            : r.status === 'Non conforme'
              ? '#EF6464'
              : '#F2C15C';
        nodes.push({
          id: r.id,
          position: { x: 30 + col * 240, y: 30 + row * 120 },
          data: { label: `${r.id} · ${r.title}\n[${r.status}]` },
          style: {
            background: '#181D25',
            color: '#F0F3F7',
            border: `1.5px solid ${statusColor}`,
            borderRadius: 10,
            fontSize: 10.5,
            whiteSpace: 'pre-line',
            padding: '8px 10px',
            minWidth: 185,
          },
        });
        if (r.parentId) {
          edges.push({
            id: `req-${r.parentId}-${r.id}`,
            source: r.parentId,
            target: r.id,
            label: '«deriveReqt»',
            style: { stroke: '#A3AFBF', strokeDasharray: '4 3' },
            labelStyle: { fill: '#A3AFBF', fontSize: 9 },
            labelBgStyle: { fill: '#101318', fillOpacity: 0.9 },
          });
        }
      });
    }

    return {
      mode,
      nodes,
      edges,
      stats: { nodeCount: nodes.length, edgeCount: edges.length },
    };
  }

  /**
   * Génère le code Mermaid d'architecture ISO 3952 ou SysML (réutilise `sysmlModelAdapter.ts`).
   */
  generateMermaidSource(
    project: MechaProject,
    kind: 'iso-flowchart' | 'sysml-full' = 'iso-flowchart'
  ): string {
    if (kind === 'sysml-full') {
      return exportUnifiedSysml(project, 'mermaid');
    }
    const clean = (s: string) => s.replace(/["[\](){}]/g, '').trim();
    const lines = ['flowchart LR'];
    for (const s of project.solids) {
      const label = `${s.id}: ${clean(s.name)}${s.isGround ? ' (Bati)' : ''}`;
      lines.push(s.isGround ? `  ${s.id}[["${label}"]]` : `  ${s.id}("${label}")`);
    }
    for (const j of project.joints) {
      lines.push(`  ${j.solid1} <-->|"${j.id} · ${clean(j.type)} (${j.axis ?? 'z'})"| ${j.solid2}`);
    }
    return lines.join('\n');
  }

  generatePlantUmlSource(project: MechaProject): string {
    return exportUnifiedSysml(project, 'plantuml');
  }

  /**
   * Rend une source Mermaid en SVG via `mermaid` importé paresseusement (navigateur uniquement).
   */
  async renderMermaidSvg(
    source: string,
    idPrefix = 'si_mmd'
  ): Promise<{ ok: true; svg: string } | { ok: false; error: string }> {
    if (typeof document === 'undefined') {
      return { ok: false, error: 'Rendu SVG Mermaid indisponible hors DOM navigateur.' };
    }
    try {
      const mod = await import('mermaid');
      const mermaid = mod.default ?? mod;
      if (!mermaidInitialized) {
        mermaid.initialize({
          startOnLoad: false,
          theme: 'dark',
          securityLevel: 'strict',
          themeVariables: {
            primaryColor: '#202733',
            primaryTextColor: '#F0F3F7',
            primaryBorderColor: '#36C5DF',
            lineColor: '#F08A32',
            secondaryColor: '#181D25',
            tertiaryColor: '#101318',
          },
        });
        mermaidInitialized = true;
      }
      const uniqueId = `${idPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const { svg } = await mermaid.render(uniqueId, source);
      return { ok: true, svg };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
