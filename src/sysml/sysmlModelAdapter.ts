import type {
  BddRelationType,
  FlowNature,
  MechaProject,
  SysMLBddBlock,
  SysMLIbdConnector,
  SysMLIbdPart,
  SysMLRequirement,
} from '../types/mecha';
import {
  UnifiedSysmlPackageSchema,
  validateWithSchema,
  type UnifiedSysmlPackage,
} from '../extensions/schemas/siStudioSchemas';
import {
  generateMermaidBdd,
  generateMermaidIbd,
  generateMermaidReq,
  generatePlantUmlBdd,
  generatePlantUmlIbd,
  generatePlantUmlReq,
} from '../engine/diagramTextExport';

/* ============================================================================
 * SI-STUDIO — ADAPTATEUR SYSML UNIFIÉ (`REQ` / `BDD` / `IBD`)
 * - Pont bidirectionnel avec `MechaProject` (solides & liaisons ISO 3952)
 * - Validation stricte Zod (`UnifiedSysmlPackageSchema`)
 * - Métriques de couverture, traçabilité et orphelins
 * - Exports structurés : JSON validé, Markdown technique, Mermaid, PlantUML
 * ========================================================================== */

export type SysmlRelationKind = 'deriveReqt' | 'refine' | 'satisfy' | 'verify';

function mapFlowNatureFr(n: FlowNature): 'energie' | 'matiere' | 'information' {
  if (n === 'energy') return 'energie';
  if (n === 'matter') return 'matiere';
  return 'information';
}

function mapStereotype(
  st: SysMLBddBlock['stereotype']
): 'system' | 'subsystem' | 'block' | 'actor' | 'constraintBlock' | 'external' {
  if (st === 'system' || st === 'subsystem') return st;
  return 'block';
}

export interface SysmlDashboardMetrics {
  reqCount: number;
  blockCount: number;
  blockRelationCount: number;
  partCount: number;
  connectorCount: number;
  energyFlowCount: number;
  matterFlowCount: number;
  infoFlowCount: number;
  coveredReqCount: number;
  verifiedReqCount: number;
  coveragePct: number;
  verifiedPct: number;
  solidLinkPct: number;
  orphanBlockIds: string[];
  uncoveredReqIds: string[];
  unlinkedSolidIds: string[];
  coherenceScore: number;
  alerts: Array<{ severity: 'ok' | 'warning' | 'error'; domain: 'REQ' | 'BDD' | 'IBD' | 'ISO'; message: string }>;
}

export function computeSysmlDashboardMetrics(project: MechaProject): SysmlDashboardMetrics {
  const reqCount = project.requirements.length;
  const blockCount = project.bddBlocks.length;
  const blockRelationCount = project.bddRelations.length;
  const partCount = project.ibd.parts.length;
  const connectorCount = project.ibd.connectors.length;

  const blockIds = new Set(project.bddBlocks.map((b) => b.id));
  const uncoveredReqIds: string[] = [];
  let verifiedReqCount = 0;

  for (const r of project.requirements) {
    const validSat = r.satisfiedBy.filter((id) => blockIds.has(id) || id.trim().length > 0);
    if (validSat.length === 0) uncoveredReqIds.push(r.id);
    if (r.status === 'Vérifié') verifiedReqCount++;
  }
  const coveredReqCount = reqCount - uncoveredReqIds.length;

  // Blocs orphelins (aucune relation BDD et aucun satisfy)
  const usedInRel = new Set<string>();
  for (const rel of project.bddRelations) {
    usedInRel.add(rel.from);
    usedInRel.add(rel.to);
  }
  for (const r of project.requirements) {
    for (const s of r.satisfiedBy) usedInRel.add(s);
  }
  const orphanBlockIds = project.bddBlocks
    .filter((b) => blockCount > 1 && !usedInRel.has(b.id) && b.stereotype !== 'system')
    .map((b) => b.id);

  // Solides ISO 3952 reliés à au moins un bloc BDD
  const linkedSolids = new Set<string>();
  for (const b of project.bddBlocks) {
    for (const sid of b.solidIds) linkedSolids.add(sid);
  }
  const unlinkedSolidIds = project.solids
    .filter((s) => !linkedSolids.has(s.id))
    .map((s) => s.id);

  const energyFlowCount = project.ibd.connectors.filter((c) => c.nature === 'energy').length;
  const matterFlowCount = project.ibd.connectors.filter((c) => c.nature === 'matter').length;
  const infoFlowCount = project.ibd.connectors.filter((c) => c.nature === 'information').length;

  const coveragePct = reqCount > 0 ? Math.round((coveredReqCount / reqCount) * 100) : 100;
  const verifiedPct = reqCount > 0 ? Math.round((verifiedReqCount / reqCount) * 100) : 100;
  const solidLinkPct =
    project.solids.length > 0
      ? Math.round(((project.solids.length - unlinkedSolidIds.length) / project.solids.length) * 100)
      : 100;

  const alerts: SysmlDashboardMetrics['alerts'] = [];
  if (uncoveredReqIds.length > 0) {
    alerts.push({
      severity: 'error',
      domain: 'REQ',
      message: `${uncoveredReqIds.length} exigence(s) sans bloc <<satisfy>> : ${uncoveredReqIds.join(', ')}.`,
    });
  }
  if (orphanBlockIds.length > 0) {
    alerts.push({
      severity: 'warning',
      domain: 'BDD',
      message: `${orphanBlockIds.length} bloc(s) BDD isolé(s) : ${orphanBlockIds.join(', ')}.`,
    });
  }
  if (unlinkedSolidIds.length > 0) {
    alerts.push({
      severity: 'warning',
      domain: 'ISO',
      message: `${unlinkedSolidIds.length} solide(s) ISO 3952 non mappé(s) vers un bloc BDD : ${unlinkedSolidIds.join(', ')}.`,
    });
  }
  if (connectorCount === 0 && partCount > 1) {
    alerts.push({
      severity: 'warning',
      domain: 'IBD',
      message: 'Aucun connecteur interne MEI déclaré entre les sous-blocs IBD.',
    });
  }
  if (alerts.length === 0) {
    alerts.push({
      severity: 'ok',
      domain: 'REQ',
      message: 'Traçabilité SysML complète : toutes les exigences, blocs et solides sont alignés.',
    });
  }

  let score = 100;
  score -= uncoveredReqIds.length * 10;
  score -= orphanBlockIds.length * 6;
  score -= unlinkedSolidIds.length * 4;
  if (reqCount === 0) score -= 20;
  if (blockCount === 0) score -= 20;
  if (connectorCount === 0) score -= 12;
  const coherenceScore = Math.max(0, Math.min(100, score));

  return {
    reqCount,
    blockCount,
    blockRelationCount,
    partCount,
    connectorCount,
    energyFlowCount,
    matterFlowCount,
    infoFlowCount,
    coveredReqCount,
    verifiedReqCount,
    coveragePct,
    verifiedPct,
    solidLinkPct,
    orphanBlockIds,
    uncoveredReqIds,
    unlinkedSolidIds,
    coherenceScore,
    alerts,
  };
}

/**
 * Construit et valide par Zod un package SysML v1.6 complet à partir d'un `MechaProject`.
 */
export function buildUnifiedSysmlPackage(project: MechaProject): {
  pkg: UnifiedSysmlPackage;
  zodOk: boolean;
  issues: Array<{ path: string; message: string; code: string }>;
} {
  const m = computeSysmlDashboardMetrics(project);

  const reqLinks: UnifiedSysmlPackage['reqLinks'] = [];
  for (const r of project.requirements) {
    if (r.parentId) {
      reqLinks.push({
        id: `RL-DER-${r.parentId}-${r.id}`,
        kind: 'deriveReqt',
        sourceId: r.id,
        targetId: r.parentId,
      });
    }
    for (const blkId of r.satisfiedBy) {
      reqLinks.push({
        id: `RL-SAT-${blkId}-${r.id}`,
        kind: 'satisfy',
        sourceId: blkId,
        targetId: r.id,
      });
    }
    if (r.verifiedBy.trim()) {
      reqLinks.push({
        id: `RL-VER-${r.id}`,
        kind: 'verify',
        sourceId: r.verifiedBy.trim(),
        targetId: r.id,
      });
    }
  }

  const candidate: UnifiedSysmlPackage = {
    schemaVersion: 'si-studio-sysml-1.6',
    projectId: project.id,
    projectName: project.name,
    exportedAt: new Date().toISOString(),
    author: 'Développement de RYAD YAZIDI',
    requirements: project.requirements.map((r) => ({
      id: r.id,
      title: r.title,
      text: r.text || r.title,
      type: r.type,
      priority:
        r.type === 'Sécurité'
          ? 'critique'
          : r.status === 'Non conforme'
            ? 'haute'
            : 'moyenne',
      criterion: r.criterion || 'Conforme au cahier des charges',
      comparator:
        r.comparator === '<=' || r.comparator === '>=' || r.comparator === '=='
          ? r.comparator
          : undefined,
      targetValue: r.targetValue,
      unit: r.unit,
      status: r.status,
      verificationMethod: 'Simulation',
      parentId: r.parentId ?? null,
      satisfiedBy: [...r.satisfiedBy],
      verifiedBy: r.verifiedBy ? [r.verifiedBy] : [],
    })),
    reqLinks,
    blocks: project.bddBlocks.map((b) => ({
      id: b.id,
      name: b.name,
      stereotype: mapStereotype(b.stereotype),
      description: b.description,
      values: b.values.map((v) => ({ name: v.name, value: v.value, unit: v.unit || '' })),
      constraints: [],
      operations: [...b.operations],
      solidIds: [...b.solidIds],
    })),
    blockRelations: project.bddRelations.map((rel) => ({
      id: rel.id,
      type: rel.type,
      from: rel.from,
      to: rel.to,
      multiplicity: rel.multiplicity,
      label: rel.label,
    })),
    parts: project.ibd.parts.map((pt) => ({
      id: pt.id,
      name: pt.name,
      typeName: pt.typeName,
      chain: pt.chain,
      chainRole: pt.chainRole,
      linkedBlockId: pt.blockId,
      linkedSolidId: pt.solidIds[0],
      ports: pt.ports.map((po) => ({
        id: po.id,
        name: po.name,
        direction: po.direction,
        nature: mapFlowNatureFr(po.nature),
      })),
    })),
    connectors: project.ibd.connectors.map((c) => ({
      id: c.id,
      fromPartId: c.fromPartId,
      toPartId: c.toPartId,
      fromPortId: c.fromPortId,
      toPortId: c.toPortId,
      nature: mapFlowNatureFr(c.nature),
      subType: c.subType,
      label: c.label,
    })),
    metrics: {
      reqCount: m.reqCount,
      blockCount: m.blockCount,
      partCount: m.partCount,
      connectorCount: m.connectorCount,
      coveragePct: m.coveragePct,
      verifiedPct: m.verifiedPct,
      orphanBlockIds: m.orphanBlockIds,
      uncoveredReqIds: m.uncoveredReqIds,
    },
  };

  const check = validateWithSchema(UnifiedSysmlPackageSchema, candidate);
  if (check.ok) {
    return { pkg: check.data, zodOk: true, issues: [] };
  }
  return { pkg: candidate, zodOk: false, issues: check.issues };
}

/**
 * Synchronise automatiquement les solides ISO 3952 non mappés vers des blocs BDD
 * et les liaisons ISO 3952 vers des flux d'énergie mécanique dans l'IBD.
 */
export function syncIsoMechanismIntoSysml(project: MechaProject): {
  nextProject: MechaProject;
  addedBlocks: number;
  addedParts: number;
  addedConnectors: number;
} {
  const mappedSolids = new Set<string>();
  for (const b of project.bddBlocks) {
    for (const s of b.solidIds) mappedSolids.add(s);
  }

  const rootBlock =
    project.bddBlocks.find((b) => b.stereotype === 'system') ?? project.bddBlocks[0] ?? null;
  const newBlocks: SysMLBddBlock[] = [...project.bddBlocks];
  const newRels = [...project.bddRelations];
  let addedBlocks = 0;

  for (const solid of project.solids) {
    if (mappedSolids.has(solid.id)) continue;
    const bid = `BLK-${solid.id}`;
    if (newBlocks.some((b) => b.id === bid)) continue;
    newBlocks.push({
      id: bid,
      name: `${solid.name} (${solid.id})`,
      stereotype: 'mechanical',
      solidIds: [solid.id],
      values: [
        { name: 'masse', value: solid.massKg ?? 0.5, unit: 'kg', editable: true },
        { name: 'matériau', value: solid.material || 'Acier S235', unit: '' },
      ],
      operations: [solid.isGround ? 'fixerRepereR0()' : 'transmettreMouvement()'],
      parts: [],
      description: `Bloc généré automatiquement depuis la classe d'équivalence ${solid.id}.`,
      pos: { x: 120 + (newBlocks.length % 4) * 230, y: 260 + Math.floor(newBlocks.length / 4) * 180 },
    });
    if (rootBlock) {
      newRels.push({
        id: `REL-AUTO-${rootBlock.id}-${bid}`,
        from: rootBlock.id,
        to: bid,
        type: 'composition' as BddRelationType,
        multiplicity: '1',
        label: 'compose',
      });
    }
    addedBlocks++;
  }

  // Synchronise parts IBD par solide si absents
  const newParts: SysMLIbdPart[] = [...project.ibd.parts];
  const solidToPart = new Map<string, SysMLIbdPart>();
  for (const pt of newParts) {
    for (const sid of pt.solidIds) solidToPart.set(sid, pt);
  }
  let addedParts = 0;
  for (const solid of project.solids) {
    if (solidToPart.has(solid.id)) continue;
    const pid = `PART-${solid.id}`;
    const part: SysMLIbdPart = {
      id: pid,
      name: solid.shortName || solid.id,
      typeName: `BLK-${solid.id}`,
      blockId: newBlocks.find((b) => b.solidIds.includes(solid.id))?.id || `BLK-${solid.id}`,
      solidIds: [solid.id],
      chain: 'energie',
      chainRole: solid.isGround ? 'agir' : 'transmettre',
      x: 80 + (newParts.length % 4) * 220,
      y: 110 + Math.floor(newParts.length / 4) * 140,
      width: 170,
      height: 82,
      ports: [
        { id: `${pid}-in`, name: 'Fm_in', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' },
        { id: `${pid}-out`, name: 'Fm_out', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' },
      ],
    };
    newParts.push(part);
    solidToPart.set(solid.id, part);
    addedParts++;
  }

  // Synchronise liaisons ISO vers connecteurs d'énergie mécanique IBD
  const newConnectors: SysMLIbdConnector[] = [...project.ibd.connectors];
  let addedConnectors = 0;
  for (const j of project.joints) {
    const cid = `CON-ISO-${j.id}`;
    if (newConnectors.some((c) => c.id === cid || c.label.includes(j.id))) continue;
    const pA = solidToPart.get(j.solid1);
    const pB = solidToPart.get(j.solid2);
    if (!pA || !pB || pA.id === pB.id) continue;
    newConnectors.push({
      id: cid,
      fromPartId: pA.id,
      fromPortId: pA.ports[pA.ports.length - 1]?.id || 'out',
      toPartId: pB.id,
      toPortId: pB.ports[0]?.id || 'in',
      nature: 'energy',
      label: `${j.id} · ${j.type} (${j.ddl} DDL)`,
      subType: `Puissance mécanique via liaison ${j.type}`,
    });
    addedConnectors++;
  }

  return {
    nextProject: {
      ...project,
      updatedAt: new Date().toISOString(),
      bddBlocks: newBlocks,
      bddRelations: newRels,
      ibd: {
        ...project.ibd,
        parts: newParts,
        connectors: newConnectors,
      },
    },
    addedBlocks,
    addedParts,
    addedConnectors,
  };
}

export type SysmlExportFormat = 'json' | 'markdown' | 'mermaid' | 'plantuml';

export function exportUnifiedSysml(project: MechaProject, format: SysmlExportFormat): string {
  const { pkg, zodOk } = buildUnifiedSysmlPackage(project);

  if (format === 'json') {
    return JSON.stringify({ zodValidated: zodOk, ...pkg }, null, 2);
  }
  if (format === 'mermaid') {
    return [
      `%% ============================================================`,
      `%% SI-Studio — Export SysML Complet (Mermaid.js)`,
      `%% Projet : ${project.name} · Développement de RYAD YAZIDI`,
      `%% ============================================================`,
      '',
      '%% --- 1. DIAGRAMME D’EXIGENCES (REQ) ---',
      generateMermaidReq(project),
      '',
      '%% --- 2. DIAGRAMME DE DÉFINITION DE BLOCS (BDD) ---',
      generateMermaidBdd(project),
      '',
      '%% --- 3. DIAGRAMME DE BLOCS INTERNES (IBD) ---',
      generateMermaidIbd(project),
    ].join('\n');
  }
  if (format === 'plantuml') {
    return [
      `' SI-Studio — Export SysML Complet (PlantUML)`,
      `' Projet : ${project.name} · Développement de RYAD YAZIDI`,
      '',
      generatePlantUmlReq(project),
      '',
      generatePlantUmlBdd(project),
      '',
      generatePlantUmlIbd(project),
    ].join('\n');
  }

  // Markdown technique complet
  const lines = [
    `# Dossier SysML v1.6 — ${project.name}`,
    `> Généré par **SI-Studio** · *Développement de RYAD YAZIDI* · Validation Zod : **${zodOk ? 'OK ✓' : 'À vérifier'}**`,
    '',
    '## 1. Indicateurs de synthèse',
    `- **Exigences (\`REQ\`)** : ${pkg.metrics.reqCount} (Couverture \`<<satisfy>>\` : **${pkg.metrics.coveragePct}%**, Vérifiées : **${pkg.metrics.verifiedPct}%**)`,
    `- **Blocs (\`BDD\`)** : ${pkg.metrics.blockCount} (${pkg.blockRelations.length} relations structurelles)`,
    `- **Flux internes (\`IBD\`)** : ${pkg.metrics.partCount} sous-blocs, ${pkg.metrics.connectorCount} connecteurs MEI`,
    '',
    '## 2. Cahier des charges & Exigences (`REQ`)',
    '| ID | Titre | Type | Critère | Cible | Statut | Satisfait par |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...project.requirements.map(
      (r: SysMLRequirement) =>
        `| ${r.id} | ${r.title} | ${r.type} | ${r.criterion} | ${r.comparator ?? ''} ${r.targetValue ?? '—'} ${r.unit ?? ''} | ${r.status} | ${r.satisfiedBy.join(', ') || '*(aucun)*'} |`
    ),
    '',
    '## 3. Architecture des Blocs (`BDD`)',
    ...project.bddBlocks.map(
      (b) =>
        `### \`${b.id}\` — ${b.name} \`<<${b.stereotype}>>\`\n- Solides ISO liés : ${b.solidIds.join(', ') || 'aucun'}\n- Paramètres : ${b.values.map((v) => `${v.name}=${v.value}${v.unit ? ' ' + v.unit : ''}`).join(', ') || 'aucun'}\n- Opérations : ${b.operations.join(', ') || 'aucune'}`
    ),
    '',
    '## 4. Flux Internes Matière / Énergie / Information (`IBD`)',
    '| ID | De | Vers | Nature | Flux | Détail |',
    '| --- | --- | --- | --- | --- | --- |',
    ...project.ibd.connectors.map(
      (c) => `| ${c.id} | ${c.fromPartId} | ${c.toPartId} | ${c.nature} | ${c.label} | ${c.subType} |`
    ),
  ];
  return lines.join('\n');
}
