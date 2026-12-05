import * as Comlink from 'comlink';
import type { MechaProject } from '../types/mecha';
import type { SysmlAuditIssue, SysmlAuditWorkerResult } from '../types/liveWorkers';

function sanitizeId(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_]/g, '_');
}

function buildQuickMermaidJoints(project: MechaProject): string {
  const lines = ['flowchart LR'];
  for (const s of project.solids) {
    const label = `${s.id}: ${s.shortName || s.name}`.replace(/"/g, "'");
    lines.push(s.isGround ? `  ${sanitizeId(s.id)}[/"${label} (Bâti)"/]` : `  ${sanitizeId(s.id)}["${label}"]`);
  }
  for (const j of project.joints) {
    const lbl = `${j.id} · ${j.type} (${j.ddl} ddl)`.replace(/"/g, "'");
    lines.push(`  ${sanitizeId(j.solid1)} <-->|"${lbl}"| ${sanitizeId(j.solid2)}`);
  }
  return lines.join('\n');
}

function buildQuickMermaidBdd(project: MechaProject): string {
  const lines = ['classDiagram'];
  for (const b of project.bddBlocks) {
    const bid = sanitizeId(b.id);
    lines.push(`  class ${bid} {`);
    lines.push(`    <<${b.stereotype}>>`);
    for (const v of b.values.slice(0, 4)) {
      lines.push(`    +${v.name}: ${v.value} ${v.unit}`.trimEnd());
    }
    for (const op of b.operations.slice(0, 3)) {
      lines.push(`    +${op}`);
    }
    lines.push('  }');
  }
  for (const r of project.bddRelations) {
    const arrow = r.type === 'composition' ? '*--' : r.type === 'aggregation' ? 'o--' : '-->';
    lines.push(`  ${sanitizeId(r.from)} ${arrow} ${sanitizeId(r.to)} : ${r.label || r.type}`);
  }
  return lines.join('\n');
}

function buildQuickPlantUmlBdd(project: MechaProject): string {
  const lines = [
    '@startuml',
    `title BDD SysML — ${project.name}`,
    'skinparam classAttributeIconSize 0',
    'skinparam backgroundColor #0A101E',
    'skinparam classBackgroundColor #111C33',
    'skinparam classBorderColor #00F5D4',
    'skinparam classFontColor #E2E8F0',
  ];
  for (const b of project.bddBlocks) {
    lines.push(`class "${b.name}" as ${sanitizeId(b.id)} <<${b.stereotype}>> {`);
    for (const v of b.values) {
      lines.push(`  ${v.name} = ${v.value} ${v.unit}`.trimEnd());
    }
    for (const op of b.operations) {
      lines.push(`  +${op}`);
    }
    lines.push('}');
  }
  for (const r of project.bddRelations) {
    const arrow = r.type === 'composition' ? '*--' : r.type === 'aggregation' ? 'o--' : '-->';
    lines.push(`${sanitizeId(r.from)} ${arrow} ${sanitizeId(r.to)} : ${r.label || r.type}`);
  }
  lines.push('@enduml');
  return lines.join('\n');
}

export function runSysmlAuditCore(
  project: MechaProject,
  executedInWorker = false
): SysmlAuditWorkerResult {
  const t0 = performance.now();
  const issues: SysmlAuditIssue[] = [];
  let penalty = 0;

  // 1. Ground solid check
  const hasGround = project.solids.some((s) => s.isGround);
  if (!hasGround) {
    penalty += 18;
    issues.push({
      id: 'meca-no-ground',
      severity: 'error',
      domain: 'MECA',
      title: 'Aucun bâti fixe (S0) déclaré',
      detail: 'Marquez au moins une classe d’équivalence avec isGround=true pour ancrer le référentiel R₀.',
    });
  }

  // 2. Orphan solids (not connected by any joint)
  const linkedSolids = new Set<string>();
  for (const j of project.joints) {
    linkedSolids.add(j.solid1);
    linkedSolids.add(j.solid2);
  }
  const orphanSolids = project.solids.filter((s) => !linkedSolids.has(s.id)).map((s) => s.id);
  if (orphanSolids.length > 0 && project.solids.length > 1) {
    penalty += Math.min(20, orphanSolids.length * 7);
    issues.push({
      id: 'meca-orphan-solids',
      severity: 'warning',
      domain: 'MECA',
      title: `${orphanSolids.length} solide(s) isolé(s) : ${orphanSolids.join(', ')}`,
      detail: 'Ajoutez une liaison ISO 3952 pour relier chaque solide au graphe cinématique.',
      targetId: orphanSolids[0],
    });
  }

  // 3. Requirements traceability
  const blockIds = new Set(project.bddBlocks.map((b) => b.id));
  const reqTotal = project.requirements.length;
  let reqSatisfied = 0;
  let reqVerified = 0;

  if (reqTotal === 0) {
    penalty += 15;
    issues.push({
      id: 'req-empty',
      severity: 'warning',
      domain: 'REQ',
      title: 'Aucune exigence SysML (req) définie',
      detail: 'Ajoutez au moins une exigence fonctionnelle ou cinématique chiffrée.',
    });
  }

  for (const r of project.requirements) {
    const validLinks = (r.satisfiedBy ?? []).filter((id) => blockIds.has(id));
    if (validLinks.length > 0) reqSatisfied++;
    else {
      penalty += 5;
      issues.push({
        id: `req-unsat-${r.id}`,
        severity: 'warning',
        domain: 'REQ',
        title: `Exigence ${r.id} non allouée à un bloc BDD`,
        detail: `« ${r.title} » n’a pas de lien <<satisfy>> valide vers un bloc existant.`,
        targetId: r.id,
      });
    }
    if (r.verifiedBy && r.verifiedBy.trim().length > 2) reqVerified++;
    else {
      penalty += 3;
      issues.push({
        id: `req-unver-${r.id}`,
        severity: 'info',
        domain: 'REQ',
        title: `Méthode de vérification absente pour ${r.id}`,
        detail: 'Renseignez le critère <<verify>> (simulation, essai, calcul analytique).',
        targetId: r.id,
      });
    }
  }

  // 4. BDD solid coverage & orphan blocks
  const coveredSolids = new Set<string>();
  const relBlocks = new Set<string>();
  for (const r of project.bddRelations) {
    relBlocks.add(r.from);
    relBlocks.add(r.to);
  }
  for (const b of project.bddBlocks) {
    for (const sid of b.solidIds) coveredSolids.add(sid);
  }
  const orphanBlocks =
    project.bddBlocks.length > 1
      ? project.bddBlocks.filter((b) => !relBlocks.has(b.id)).map((b) => b.id)
      : [];
  if (orphanBlocks.length > 0) {
    penalty += Math.min(12, orphanBlocks.length * 4);
    issues.push({
      id: 'bdd-orphan-blocks',
      severity: 'info',
      domain: 'BDD',
      title: `${orphanBlocks.length} bloc(s) BDD sans relation`,
      detail: `Blocs détachés : ${orphanBlocks.join(', ')}. Reliez-les par composition (*--).`,
      targetId: orphanBlocks[0],
    });
  }

  const uncoveredSolids = project.solids.filter((s) => !coveredSolids.has(s.id)).map((s) => s.id);
  if (uncoveredSolids.length > 0 && project.bddBlocks.length > 0) {
    penalty += Math.min(10, uncoveredSolids.length * 3);
    issues.push({
      id: 'bdd-solid-gap',
      severity: 'info',
      domain: 'BDD',
      title: `Solide(s) non mappés dans le BDD : ${uncoveredSolids.join(', ')}`,
      detail: 'Associez chaque solide Sᵢ à un bloc SysML pour assurer la traçabilité complète.',
    });
  }

  // 5. IBD flows M·E·I & disconnected parts
  const flowCounts = { energy: 0, matter: 0, information: 0 };
  const connectedParts = new Set<string>();
  for (const c of project.ibd.connectors) {
    if (c.nature === 'energy') flowCounts.energy++;
    else if (c.nature === 'matter') flowCounts.matter++;
    else if (c.nature === 'information') flowCounts.information++;
    connectedParts.add(c.fromPartId);
    connectedParts.add(c.toPartId);
  }
  const disconnectedIbdParts = project.ibd.parts
    .filter((p) => !connectedParts.has(p.id))
    .map((p) => p.id);

  if (project.ibd.parts.length === 0) {
    penalty += 8;
    issues.push({
      id: 'ibd-empty',
      severity: 'info',
      domain: 'IBD',
      title: 'Diagramme IBD interne vide',
      detail: 'Ajoutez des parts et des flux Énergie / Matière / Information dans l’atelier IBD.',
    });
  } else if (disconnectedIbdParts.length > 0) {
    penalty += Math.min(12, disconnectedIbdParts.length * 4);
    issues.push({
      id: 'ibd-disconnected',
      severity: 'warning',
      domain: 'IBD',
      title: `${disconnectedIbdParts.length} part(s) IBD non connectée(s)`,
      detail: `Reliez ${disconnectedIbdParts.join(', ')} à un connecteur de flux M·E·I.`,
      targetId: disconnectedIbdParts[0],
    });
  }

  if (issues.length === 0) {
    issues.push({
      id: 'audit-perfect',
      severity: 'ok',
      domain: 'REQ',
      title: 'Cohérence SysML & ISO 3952 exemplaire !',
      detail: 'Toutes les exigences, blocs BDD, flux IBD et solides sont tracés et cohérents.',
    });
  }

  const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  const grade: SysmlAuditWorkerResult['grade'] =
    score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D';

  return {
    score,
    grade,
    reqTotal,
    reqSatisfied,
    reqVerified,
    orphanSolids,
    orphanBlocks,
    disconnectedIbdParts,
    flowCounts,
    issues,
    mermaidJoints: buildQuickMermaidJoints(project),
    mermaidBdd: buildQuickMermaidBdd(project),
    plantUmlBdd: buildQuickPlantUmlBdd(project),
    durationMs: Number((performance.now() - t0).toFixed(2)),
    executedInWorker,
  };
}

export const sysmlAuditWorkerApi = {
  auditProject(project: MechaProject): SysmlAuditWorkerResult {
    return runSysmlAuditCore(project, true);
  },
};

export type SysmlAuditWorkerApi = typeof sysmlAuditWorkerApi;

if (typeof self !== 'undefined' && typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function' && typeof window === 'undefined') {
  Comlink.expose(sysmlAuditWorkerApi);
}
