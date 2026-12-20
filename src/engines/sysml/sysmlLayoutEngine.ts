/**
 * ============================================================================
 * SI-STUDIO — SYSML v1.6 HIERARCHICAL AUTO-LAYOUT & SVG ENGINE
 * Développement de RYAD YAZIDI
 *
 * Fast (< 1 ms), deterministic, zero-overlap topological layouts for:
 *  - REQ : Top-down `<<deriveReqt>>` tree with centered parents
 *  - BDD : Top-down UML hierarchy with dynamic compartment heights
 *  - IBD : Left-to-right dual swimlane (Information top / Energy bottom)
 *  - Standalone vector SVG serializer for REQ / BDD / IBD
 * ========================================================================== */

import type {
  BddRelationType,
  ChainRole,
  FlowNature,
  MechaProject,
  SysMLBddBlock,
  SysMLBddRelation,
  SysMLIbdPart,
  SysMLRequirement,
} from '../../types/mecha';

export type CoreSysmlDiagramMode = 'req' | 'bdd' | 'ibd';

export interface NodePosition {
  x: number;
  y: number;
}

/* ── Shared Node Sizing Estimates (match React Flow card dimensions) ────── */

export const REQ_CARD_W = 260;
export const REQ_CARD_H = 136;

export const BDD_CARD_W = 236;
export function estimateBddCardHeight(b: SysMLBddBlock): number {
  const headerH = 54;
  const valH = b.values.length > 0 ? 18 + Math.min(b.values.length, 6) * 18 : 0;
  const opH = b.operations.length > 0 ? 18 + Math.min(b.operations.length, 5) * 18 : 0;
  const footH = b.solidIds.length > 0 ? 28 : 10;
  return Math.max(92, headerH + valH + opH + footH);
}

export const IBD_CARD_W = 208;
export const IBD_CARD_H = 104;

/* ── 1. REQ Top-Down Tree Auto-Layout ───────────────────────────────────── */

export function autoLayoutRequirements(
  requirements: SysMLRequirement[]
): SysMLRequirement[] {
  if (requirements.length === 0) return requirements;

  const byId = new Map(requirements.map((r) => [r.id, r]));
  const childrenMap = new Map<string, string[]>();
  const roots: string[] = [];

  for (const r of requirements) {
    if (r.parentId && r.parentId !== r.id && byId.has(r.parentId)) {
      const list = childrenMap.get(r.parentId) ?? [];
      list.push(r.id);
      childrenMap.set(r.parentId, list);
    } else {
      roots.push(r.id);
    }
  }

  // Handle pure cycles defensively
  if (roots.length === 0) roots.push(requirements[0].id);

  const levelMap = new Map<string, number>();
  const queue: Array<{ id: string; level: number }> = roots.map((id) => ({
    id,
    level: 0,
  }));
  const visited = new Set<string>();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    levelMap.set(cur.id, cur.level);
    for (const childId of childrenMap.get(cur.id) ?? []) {
      if (!visited.has(childId)) {
        queue.push({ id: childId, level: cur.level + 1 });
      }
    }
  }
  for (const r of requirements) {
    if (!levelMap.has(r.id)) levelMap.set(r.id, 0);
  }

  const gapX = 52;
  const gapY = 64;
  const rows = new Map<number, string[]>();
  for (const r of requirements) {
    const lvl = levelMap.get(r.id) ?? 0;
    const arr = rows.get(lvl) ?? [];
    arr.push(r.id);
    rows.set(lvl, arr);
  }

  // Barycenter sort children under their parent's order
  const maxLvl = Math.max(...Array.from(rows.keys()), 0);
  const posMap = new Map<string, NodePosition>();

  const maxRowCount = Math.max(
    ...Array.from(rows.values()).map((a) => a.length),
    1
  );
  const totalCanvasW = maxRowCount * (REQ_CARD_W + gapX) - gapX;

  for (let lvl = 0; lvl <= maxLvl; lvl += 1) {
    const row = rows.get(lvl) ?? [];
    if (lvl > 0) {
      row.sort((a, b) => {
        const pa = byId.get(a)?.parentId;
        const pb = byId.get(b)?.parentId;
        const xa = pa ? posMap.get(pa)?.x ?? 0 : 0;
        const xb = pb ? posMap.get(pb)?.x ?? 0 : 0;
        return xa - xb || a.localeCompare(b);
      });
    }
    const rowW = row.length * (REQ_CARD_W + gapX) - gapX;
    const startX = 48 + Math.max(0, (totalCanvasW - rowW) / 2);
    const y = 48 + lvl * (REQ_CARD_H + gapY);
    row.forEach((id, idx) => {
      posMap.set(id, {
        x: Math.round(startX + idx * (REQ_CARD_W + gapX)),
        y: Math.round(y),
      });
    });
  }

  return requirements.map((r) => ({
    ...r,
    pos: posMap.get(r.id) ?? r.pos ?? { x: 48, y: 48 },
  }));
}

/* ── 2. BDD Top-Down Hierarchy Auto-Layout (Dynamic Heights) ────────────── */

export function autoLayoutBddBlocks(
  blocks: SysMLBddBlock[],
  relations: SysMLBddRelation[]
): SysMLBddBlock[] {
  if (blocks.length === 0) return blocks;

  const byId = new Map(blocks.map((b) => [b.id, b]));
  const inDegree = new Map<string, number>();
  const childrenMap = new Map<string, string[]>();
  const parentMap = new Map<string, string[]>();

  for (const b of blocks) inDegree.set(b.id, 0);

  // Prefer structural hierarchy edges first
  const structural = relations.filter(
    (r) =>
      r.from !== r.to &&
      byId.has(r.from) &&
      byId.has(r.to) &&
      (r.type === 'composition' ||
        r.type === 'aggregation' ||
        r.type === 'generalization')
  );
  const edges = structural.length > 0 ? structural : relations.filter(
    (r) => r.from !== r.to && byId.has(r.from) && byId.has(r.to)
  );

  for (const rel of edges) {
    const ch = childrenMap.get(rel.from) ?? [];
    if (!ch.includes(rel.to)) {
      ch.push(rel.to);
      childrenMap.set(rel.from, ch);
      inDegree.set(rel.to, (inDegree.get(rel.to) ?? 0) + 1);
      const pr = parentMap.get(rel.to) ?? [];
      pr.push(rel.from);
      parentMap.set(rel.to, pr);
    }
  }

  // Roots: in-degree 0, prioritizing stereotype === 'system'
  const roots = blocks
    .filter((b) => (inDegree.get(b.id) ?? 0) === 0)
    .sort((a, b) => (a.stereotype === 'system' ? -1 : b.stereotype === 'system' ? 1 : 0))
    .map((b) => b.id);

  if (roots.length === 0) {
    const sys = blocks.find((b) => b.stereotype === 'system') ?? blocks[0];
    roots.push(sys.id);
  }

  const levelMap = new Map<string, number>();
  const queue: Array<{ id: string; lvl: number }> = roots.map((id) => ({
    id,
    lvl: 0,
  }));
  const visited = new Set<string>();

  while (queue.length > 0) {
    const { id, lvl } = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    levelMap.set(id, lvl);
    for (const c of childrenMap.get(id) ?? []) {
      if (!visited.has(c)) queue.push({ id: c, lvl: lvl + 1 });
    }
  }
  for (const b of blocks) {
    if (!levelMap.has(b.id)) levelMap.set(b.id, roots.length === blocks.length ? 0 : 1);
  }

  // If everything landed on row 0 and there are > 4 blocks, wrap cleanly into rows of 4
  const maxColsWhenFlat = 4;
  const rows = new Map<number, string[]>();
  const uniqueLevels = new Set(levelMap.values());
  if (uniqueLevels.size === 1 && blocks.length > maxColsWhenFlat) {
    blocks.forEach((b, idx) => {
      const r = Math.floor(idx / maxColsWhenFlat);
      const arr = rows.get(r) ?? [];
      arr.push(b.id);
      rows.set(r, arr);
    });
  } else {
    for (const b of blocks) {
      const lvl = levelMap.get(b.id) ?? 0;
      const arr = rows.get(lvl) ?? [];
      arr.push(b.id);
      rows.set(lvl, arr);
    }
  }

  const gapX = 44;
  const gapY = 68;
  const maxRowW = Math.max(
    ...Array.from(rows.values()).map((r) => r.length * (BDD_CARD_W + gapX) - gapX),
    BDD_CARD_W
  );

  const posMap = new Map<string, NodePosition>();
  let cursorY = 48;
  const sortedLevels = Array.from(rows.keys()).sort((a, b) => a - b);

  for (const lvl of sortedLevels) {
    const row = rows.get(lvl)!;
    if (lvl > 0) {
      row.sort((a, b) => {
        const avgX = (id: string) => {
          const ps = parentMap.get(id) ?? [];
          if (ps.length === 0) return 0;
          return ps.reduce((s, p) => s + (posMap.get(p)?.x ?? 0), 0) / ps.length;
        };
        return avgX(a) - avgX(b) || a.localeCompare(b);
      });
    }
    const rowW = row.length * (BDD_CARD_W + gapX) - gapX;
    const startX = 48 + Math.max(0, (maxRowW - rowW) / 2);
    let maxH = 110;
    row.forEach((id, idx) => {
      const blk = byId.get(id)!;
      maxH = Math.max(maxH, estimateBddCardHeight(blk));
      posMap.set(id, {
        x: Math.round(startX + idx * (BDD_CARD_W + gapX)),
        y: Math.round(cursorY),
      });
    });
    cursorY += maxH + gapY;
  }

  return blocks.map((b) => ({
    ...b,
    pos: posMap.get(b.id) ?? b.pos ?? { x: 48, y: 48 },
  }));
}

/* ── 3. IBD Dual-Swimlane CPGE Auto-Layout (Info top / Energy bottom) ───── */

const INFO_ORDER: Record<ChainRole, number> = {
  acquerir: 0,
  traiter: 1,
  communiquer: 2,
  alimenter: 3,
  distribuer: 4,
  convertir: 5,
  transmettre: 6,
  agir: 7,
};

const ENERGY_ORDER: Record<ChainRole, number> = {
  alimenter: 0,
  distribuer: 1,
  convertir: 2,
  transmettre: 3,
  agir: 4,
  acquerir: 5,
  traiter: 6,
  communiquer: 7,
};

export function autoLayoutIbdParts(parts: SysMLIbdPart[]): SysMLIbdPart[] {
  if (parts.length === 0) return parts;

  const infoLane = parts
    .filter((p) => p.chain === 'information')
    .sort((a, b) => (INFO_ORDER[a.chainRole] ?? 9) - (INFO_ORDER[b.chainRole] ?? 9));
  const energyLane = parts
    .filter((p) => p.chain === 'energie')
    .sort((a, b) => (ENERGY_ORDER[a.chainRole] ?? 9) - (ENERGY_ORDER[b.chainRole] ?? 9));
  const extLane = parts.filter((p) => p.chain === 'externe');

  const gapX = 56;
  const maxCols = Math.max(infoLane.length, energyLane.length, extLane.length, 1);
  const spanW = maxCols * (IBD_CARD_W + gapX) - gapX;
  const posMap = new Map<string, NodePosition>();

  const placeRow = (list: SysMLIbdPart[], y: number) => {
    if (list.length === 0) return;
    const rowW = list.length * (IBD_CARD_W + gapX) - gapX;
    const startX = 64 + Math.max(0, (spanW - rowW) / 2);
    list.forEach((p, idx) => {
      posMap.set(p.id, {
        x: Math.round(startX + idx * (IBD_CARD_W + gapX)),
        y: Math.round(y),
      });
    });
  };

  let y = 70;
  if (infoLane.length > 0) {
    placeRow(infoLane, y);
    y += IBD_CARD_H + 108;
  }
  if (energyLane.length > 0) {
    placeRow(energyLane, y);
    y += IBD_CARD_H + 92;
  }
  if (extLane.length > 0) {
    placeRow(extLane, y);
  }

  return parts.map((p) => {
    const pos = posMap.get(p.id);
    return pos ? { ...p, x: pos.x, y: pos.y } : p;
  });
}

/* ── 4. Standalone Crisp Vector SVG Exporter (REQ / BDD / IBD) ──────────── */

function escXml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const FLOW_HEX: Record<FlowNature, string> = {
  energy: '#f59e0b',
  matter: '#38bdf8',
  information: '#10b981',
};

const REL_SYMBOL: Record<BddRelationType, string> = {
  composition: '◆',
  aggregation: '◇',
  generalization: '▷',
  association: '→',
};

export function exportSysmlDiagramSvg(
  mode: CoreSysmlDiagramMode,
  project: MechaProject
): string {
  const parts: string[] = [];
  let maxX = 960;
  let maxY = 540;

  if (mode === 'req') {
    const reqs = project.requirements.map((r, i) => ({
      ...r,
      pos: r.pos ?? { x: 48 + (i % 3) * 312, y: 60 + Math.floor(i / 3) * 196 },
    }));
    const byId = new Map(reqs.map((r) => [r.id, r]));
    for (const r of reqs) {
      maxX = Math.max(maxX, r.pos.x + REQ_CARD_W + 64);
      maxY = Math.max(maxY, r.pos.y + REQ_CARD_H + 64);
    }
    for (const r of reqs) {
      if (!r.parentId) continue;
      const p = byId.get(r.parentId);
      if (!p) continue;
      const x1 = p.pos.x + REQ_CARD_W / 2;
      const y1 = p.pos.y + REQ_CARD_H;
      const x2 = r.pos.x + REQ_CARD_W / 2;
      const y2 = r.pos.y;
      parts.push(
        `<path d="M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-dasharray="5 3"/>`,
        `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 4}" fill="#7dd3fc" font-size="9" font-family="monospace" text-anchor="middle">«deriveReqt»</text>`
      );
    }
    for (const r of reqs) {
      const { x, y } = r.pos;
      const color =
        r.status === 'Vérifié'
          ? '#10b981'
          : r.status === 'Non conforme'
            ? '#f43f5e'
            : '#38bdf8';
      parts.push(
        `<rect x="${x}" y="${y}" width="${REQ_CARD_W}" height="${REQ_CARD_H}" rx="10" fill="#0b111d" stroke="${color}" stroke-width="1.5"/>`,
        `<text x="${x + 12}" y="${y + 20}" fill="#94a3b8" font-size="9" font-family="monospace">«requirement» ${escXml(r.id)}</text>`,
        `<text x="${x + 12}" y="${y + 42}" fill="#f8fafc" font-size="12" font-weight="700" font-family="sans-serif">${escXml(r.title.slice(0, 32))}</text>`,
        `<text x="${x + 12}" y="${y + 66}" fill="#cbd5e1" font-size="10" font-family="sans-serif">${escXml(r.text.slice(0, 42))}</text>`,
        `<text x="${x + 12}" y="${y + 114}" fill="${color}" font-size="9.5" font-family="monospace">${escXml(r.status)} · ${r.satisfiedBy.length} «satisfy»</text>`
      );
    }
  } else if (mode === 'bdd') {
    const blocks = project.bddBlocks.map((b, i) => ({
      ...b,
      pos: b.pos ?? { x: 48 + (i % 4) * 280, y: 64 + Math.floor(i / 4) * 200 },
    }));
    const byId = new Map(blocks.map((b) => [b.id, b]));
    for (const b of blocks) {
      maxX = Math.max(maxX, b.pos.x + BDD_CARD_W + 64);
      maxY = Math.max(maxY, b.pos.y + estimateBddCardHeight(b) + 64);
    }
    for (const rel of project.bddRelations) {
      const a = byId.get(rel.from);
      const b = byId.get(rel.to);
      if (!a || !b) continue;
      const x1 = a.pos.x + BDD_CARD_W / 2;
      const y1 = a.pos.y + estimateBddCardHeight(a);
      const x2 = b.pos.x + BDD_CARD_W / 2;
      const y2 = b.pos.y;
      parts.push(
        `<path d="M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}" fill="none" stroke="#00f5d4" stroke-width="1.6"/>`,
        `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 4}" fill="#99f6e4" font-size="9.5" font-family="monospace" text-anchor="middle">${REL_SYMBOL[rel.type]} ${escXml(rel.label || rel.type)}</text>`
      );
    }
    for (const b of blocks) {
      const { x, y } = b.pos;
      const h = estimateBddCardHeight(b);
      parts.push(
        `<rect x="${x}" y="${y}" width="${BDD_CARD_W}" height="${h}" rx="8" fill="#0b111d" stroke="#1e293b" stroke-width="1.5"/>`,
        `<text x="${x + BDD_CARD_W / 2}" y="${y + 18}" fill="#00f5d4" font-size="9" font-family="monospace" text-anchor="middle">«${escXml(b.stereotype)}»</text>`,
        `<text x="${x + BDD_CARD_W / 2}" y="${y + 38}" fill="#f8fafc" font-size="12" font-weight="700" font-family="sans-serif" text-anchor="middle">${escXml(b.name.slice(0, 26))}</text>`,
        `<line x1="${x}" y1="${y + 48}" x2="${x + BDD_CARD_W}" y2="${y + 48}" stroke="#1e293b"/>`
      );
      b.values.slice(0, 5).forEach((v, idx) => {
        parts.push(
          `<text x="${x + 12}" y="${y + 66 + idx * 16}" fill="#cbd5e1" font-size="9.5" font-family="monospace">${escXml(`${v.name} = ${v.value} ${v.unit}`.trim())}</text>`
        );
      });
    }
  } else {
    const ibdParts = project.ibd.parts;
    const byId = new Map(ibdParts.map((p) => [p.id, p]));
    for (const p of ibdParts) {
      maxX = Math.max(maxX, p.x + IBD_CARD_W + 72);
      maxY = Math.max(maxY, p.y + IBD_CARD_H + 72);
    }
    for (const c of project.ibd.connectors) {
      const a = byId.get(c.fromPartId);
      const b = byId.get(c.toPartId);
      if (!a || !b) continue;
      const x1 = a.x + IBD_CARD_W;
      const y1 = a.y + IBD_CARD_H / 2;
      const x2 = b.x;
      const y2 = b.y + IBD_CARD_H / 2;
      const col = FLOW_HEX[c.nature] ?? '#38bdf8';
      parts.push(
        `<path d="M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}" fill="none" stroke="${col}" stroke-width="2"/>`,
        `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" fill="${col}" font-size="9" font-family="monospace" text-anchor="middle">${escXml(c.label.slice(0, 24))}</text>`
      );
    }
    for (const p of ibdParts) {
      const stroke =
        p.chain === 'energie' ? '#f59e0b' : p.chain === 'information' ? '#10b981' : '#64748b';
      parts.push(
        `<rect x="${p.x}" y="${p.y}" width="${IBD_CARD_W}" height="${IBD_CARD_H}" rx="8" fill="#0b111d" stroke="${stroke}" stroke-width="1.6"/>`,
        `<text x="${p.x + 12}" y="${p.y + 20}" fill="${stroke}" font-size="8.5" font-family="monospace">${escXml(p.chainRole.toUpperCase())}</text>`,
        `<text x="${p.x + 12}" y="${p.y + 44}" fill="#f8fafc" font-size="11.5" font-weight="700" font-family="sans-serif">${escXml(p.name.slice(0, 24))}</text>`,
        `<text x="${p.x + 12}" y="${p.y + 64}" fill="#94a3b8" font-size="9.5" font-family="monospace">: ${escXml(p.typeName.slice(0, 22))}</text>`
      );
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${maxX} ${maxY}" width="${maxX}" height="${maxY}">`,
    `  <rect width="${maxX}" height="${maxY}" fill="#030508"/>`,
    `  <text x="20" y="26" fill="#e2e8f0" font-size="11" font-family="monospace">${mode.toUpperCase()} [${escXml(project.name)}] · SI-STUDIO</text>`,
    ...parts.map((l) => `  ${l}`),
    '</svg>',
  ].join('\n');
}

/* ============================================================================
 * 5. REAL KIELER ELK.JS ORTHOGONAL / LAYERED LAYOUT (LAZY-LOADED CHUNK)
 * ========================================================================== */

export interface ElkLayoutInputNode {
  id: string;
  width: number;
  height: number;
}

export interface ElkLayoutInputEdge {
  id: string;
  source: string;
  target: string;
}

export interface ElkLayoutResult {
  positions: Record<string, { x: number; y: number }>;
  engine: 'elkjs-layered-orthogonal' | 'deterministic-fallback';
  durationMs: number;
}

/**
 * Exécute un routage hiérarchique orthogonal via `elkjs` chargé dynamiquement
 * (évite d'alourdir le bundle initial `index.html`).
 */
export async function autoLayoutWithElk(
  nodes: ElkLayoutInputNode[],
  edges: ElkLayoutInputEdge[],
  direction: 'DOWN' | 'RIGHT' = 'DOWN'
): Promise<ElkLayoutResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (nodes.length === 0) {
    return { positions: {}, engine: 'elkjs-layered-orthogonal', durationMs: 0 };
  }
  const nodeIds = new Set(nodes.map((n) => n.id));
  const validEdges = edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target);

  try {
    const elkMod = await import('elkjs/lib/elk.bundled.js');
    const ELKCtor = (elkMod.default ?? elkMod) as unknown as new () => {
      layout: (graph: Record<string, unknown>) => Promise<{
        children?: Array<{ id: string; x?: number; y?: number }>;
      }>;
    };
    const elk = new ELKCtor();
    const res = await elk.layout({
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': direction,
        'elk.edgeRouting': 'ORTHOGONAL',
        'elk.spacing.nodeNode': '48',
        'elk.layered.spacing.nodeNodeBetweenLayers': '74',
        'elk.padding': '[top=40,left=40,bottom=40,right=40]',
      },
      children: nodes.map((n) => ({ id: n.id, width: Math.max(120, n.width), height: Math.max(64, n.height) })),
      edges: validEdges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
    });
    const positions: Record<string, { x: number; y: number }> = {};
    for (const ch of res.children ?? []) {
      positions[ch.id] = {
        x: Math.round((ch.x ?? 40) / 16) * 16,
        y: Math.round((ch.y ?? 40) / 16) * 16,
      };
    }
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      positions,
      engine: 'elkjs-layered-orthogonal',
      durationMs: Math.max(0.1, Number((t1 - t0).toFixed(1))),
    };
  } catch {
    // Graceful grid fallback
    const positions: Record<string, { x: number; y: number }> = {};
    const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
    nodes.forEach((n, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      positions[n.id] = { x: 48 + col * (n.width + 64), y: 48 + row * (n.height + 64) };
    });
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      positions,
      engine: 'deterministic-fallback',
      durationMs: Math.max(0.1, Number((t1 - t0).toFixed(1))),
    };
  }
}

