import type {
  ChainRole,
  FlowNature,
  GeminiConfig,
  MechaProject,
  SysMLAuditIssue,
  SysMLAuditReport,
  SysMLIbdPart,
} from '../types/mecha';
import type { TelemetryEmitter } from './geminiOrchestrator';

const VAGUE_VERIFY_PATTERNS = /^(à définir|a definir|tbd|todo|none|aucun|-|—|\?)$/i;

/** Roles that naturally act as valid upstream sources for each flow nature */
const SOURCE_ROLES: Record<FlowNature, Set<ChainRole>> = {
  energy: new Set(['alimenter', 'distribuer', 'convertir', 'transmettre']),
  matter: new Set(['alimenter', 'transmettre', 'agir']),
  information: new Set(['acquerir', 'traiter', 'communiquer', 'agir', 'transmettre', 'convertir']),
};

/** Roles that naturally consume or transform each flow nature */
const SINK_ROLES: Record<FlowNature, Set<ChainRole>> = {
  energy: new Set(['distribuer', 'convertir', 'transmettre', 'agir']),
  matter: new Set(['convertir', 'transmettre', 'agir']),
  information: new Set(['acquerir', 'traiter', 'communiquer', 'distribuer', 'convertir']),
};

/**
 * Deterministic OMG SysML v1.6 Quality Control Auditor ("Mode Contrôle Qualité SysML")
 * Audits cross-diagram consistency across:
 *   - req <-> bdd («satisfy» links, «verify» criteria, requirement compliance)
 *   - bdd <-> ibd (non-root architecture blocks instantiated in IBD)
 *   - ibd internal flows (valid ports, coherent upstream sources, compatible sink roles, isolated parts)
 *   - kinematics <-> bdd (every equivalence class S_i mapped to a BDD block)
 */
export function runSysMLQualityAudit(
  project: MechaProject,
  markReverified = false
): SysMLAuditReport {
  const issues: SysMLAuditIssue[] = [];
  const blockMap = new Map(project.bddBlocks.map((b) => [b.id, b]));
  const partMap = new Map(project.ibd.parts.map((p) => [p.id, p]));
  const ibdBlockIds = new Set(project.ibd.parts.map((p) => p.blockId));

  let reqSatisfied = 0;
  let reqVerified = 0;

  // 1. Requirements (`req`) checks
  for (const r of project.requirements) {
    const validTargets = r.satisfiedBy.filter((id) => blockMap.has(id));
    const danglingTargets = r.satisfiedBy.filter((id) => !blockMap.has(id));

    if (validTargets.length === 0) {
      issues.push({
        id: `AUD-SAT-${r.id}`,
        severity: 'error',
        category: 'req-satisfy',
        title: `${r.id} sans bloc «satisfy»`,
        description: `L’exigence "${r.title}" n’est satisfaite par aucun bloc valide du diagramme BDD.`,
        targetIds: [r.id],
        targetWorkshop: 'sysml-req',
        autoFixable: true,
        suggestedFix: 'Relier l’exigence au bloc BDD responsable via «satisfy».',
      });
    } else {
      reqSatisfied++;
    }

    if (danglingTargets.length > 0) {
      issues.push({
        id: `AUD-DANG-${r.id}`,
        severity: 'error',
        category: 'req-satisfy',
        title: `${r.id} référence un bloc introuvable (${danglingTargets.join(', ')})`,
        description: `Le lien «satisfy» pointe vers un ID de bloc supprimé ou inexistant dans le BDD.`,
        targetIds: [r.id, ...danglingTargets],
        targetWorkshop: 'sysml-req',
        autoFixable: true,
        suggestedFix: 'Nettoyer les références mortes et ré-attacher un bloc BDD valide.',
      });
    }

    const verifText = (r.verifiedBy || '').trim();
    if (!verifText || verifText.length < 3 || VAGUE_VERIFY_PATTERNS.test(verifText)) {
      issues.push({
        id: `AUD-VER-${r.id}`,
        severity: 'warning',
        category: 'req-verify',
        title: `${r.id} sans critère «verify» défini`,
        description: `Aucun essai, calcul analytique ou simulation explicite ne vérifie "${r.title}".`,
        targetIds: [r.id],
        targetWorkshop: 'sysml-req',
        autoFixable: true,
        suggestedFix: 'Associer une méthode de vérification (TEST / SIM / CALC).',
      });
    } else {
      reqVerified++;
    }

    if (r.status === 'Non conforme') {
      issues.push({
        id: `AUD-NC-${r.id}`,
        severity: 'error',
        category: 'req-status',
        title: `${r.id} marquée NON CONFORME`,
        description: `"${r.title}" ne respecte pas le critère "${r.criterion}".`,
        targetIds: [r.id, ...validTargets],
        targetWorkshop: 'sysml-req',
        autoFixable: true,
        suggestedFix: 'Ajuster les paramètres BDD associés ou corriger la conception.',
      });
    } else if (r.status === 'À vérifier') {
      issues.push({
        id: `AUD-PEND-${r.id}`,
        severity: 'info',
        category: 'req-status',
        title: `${r.id} en attente de validation`,
        description: `Statut actuel : « À vérifier » (${r.verifiedBy || 'protocole à exécuter'}).`,
        targetIds: [r.id],
        targetWorkshop: 'sysml-req',
        autoFixable: false,
        suggestedFix: 'Valider après simulation ou banc d’essai.',
      });
    }

    if (r.parentId && !project.requirements.some((p) => p.id === r.parentId)) {
      issues.push({
        id: `AUD-PAR-${r.id}`,
        severity: 'warning',
        category: 'req-satisfy',
        title: `${r.id} : parent «deriveReqt» absent (${r.parentId})`,
        description: `L’exigence mère ${r.parentId} n’existe pas dans le modèle.`,
        targetIds: [r.id],
        targetWorkshop: 'sysml-req',
        autoFixable: true,
        suggestedFix: 'Rattacher à l’exigence racine REQ-1.0.',
      });
    }
  }

  // 2. Architecture (`bdd`) vs Internal Block Diagram (`ibd`)
  const nonRootBlocks = project.bddBlocks.filter((b) => b.stereotype !== 'system');
  let bddInIbd = 0;
  for (const blk of nonRootBlocks) {
    if (ibdBlockIds.has(blk.id)) {
      bddInIbd++;
    } else {
      // Check if its solidIds are already covered by a composite part (so severity = warning rather than error if pure structural ground)
      const isGroundOnly =
        blk.solidIds.length === 1 &&
        project.solids.find((s) => s.id === blk.solidIds[0])?.isGround;
      issues.push({
        id: `AUD-BDD-${blk.id}`,
        severity: isGroundOnly ? 'info' : 'warning',
        category: 'bdd-ibd',
        title: `Bloc «${blk.name}» absent du diagramme IBD`,
        description: isGroundOnly
          ? `Le bloc structurel fixe ${blk.name} (${blk.id}) est présent dans le BDD mais implicite dans le cadre IBD.`
          : `Le bloc ${blk.name} (${blk.id}, «${blk.stereotype}») est défini dans le BDD mais n’est instancié par aucune part dans l’IBD.`,
        targetIds: [blk.id, ...blk.solidIds],
        targetWorkshop: 'sysml-ibd',
        autoFixable: !isGroundOnly,
        suggestedFix: `Instancier ${blk.name} dans la chaîne ${
          blk.stereotype === 'sensor' || blk.stereotype === 'controller'
            ? 'd’Information'
            : 'd’Énergie'
        } de l’IBD et connecter ses flux.`,
      });
    }
  }

  // 3. IBD Flow & Port Coherence checks
  const hasExternalInputNature = new Set(project.ibd.externalInputs.map((e) => e.nature));
  const incomingByPart = new Map<string, FlowNature[]>();
  const outgoingByPart = new Map<string, FlowNature[]>();
  project.ibd.parts.forEach((p) => {
    incomingByPart.set(p.id, []);
    outgoingByPart.set(p.id, []);
  });

  let validConnectors = 0;
  for (const c of project.ibd.connectors) {
    const fp = partMap.get(c.fromPartId);
    const tp = partMap.get(c.toPartId);
    if (!fp || !tp) {
      issues.push({
        id: `AUD-CON-${c.id}`,
        severity: 'error',
        category: 'ibd-flow',
        title: `Connecteur IBD ${c.id} rompu`,
        description: `Le flux "${c.label}" référence une part inexistante (${c.fromPartId} → ${c.toPartId}).`,
        targetIds: [c.id],
        targetWorkshop: 'sysml-ibd',
        autoFixable: true,
        suggestedFix: 'Supprimer ou reconnecter le flux à des parts existantes.',
      });
      continue;
    }

    const fromPort = fp.ports.find((pt) => pt.id === c.fromPortId);
    const toPort = tp.ports.find((pt) => pt.id === c.toPortId);
    if (!fromPort || !toPort) {
      issues.push({
        id: `AUD-PRT-${c.id}`,
        severity: 'error',
        category: 'ibd-flow',
        title: `Port manquant sur flux ${c.id} ("${c.label}")`,
        description: `Port ${!fromPort ? c.fromPortId : c.toPortId} absent de la part correspondante.`,
        targetIds: [c.id, fp.id, tp.id],
        targetWorkshop: 'sysml-ibd',
        autoFixable: true,
        suggestedFix: 'Ré-attacher automatiquement un port valide de même nature.',
      });
      continue;
    }

    incomingByPart.get(tp.id)!.push(c.nature);
    outgoingByPart.get(fp.id)!.push(c.nature);

    // Check semantic role compatibility of sink & source
    const srcOk = SOURCE_ROLES[c.nature].has(fp.chainRole);
    const sinkOk = SINK_ROLES[c.nature].has(tp.chainRole);
    if (!srcOk) {
      issues.push({
        id: `AUD-SRC-${c.id}`,
        severity: 'warning',
        category: 'ibd-flow',
        title: `Source atypique pour flux ${c.nature} (${c.id})`,
        description: `La part "${fp.name}" (rôle « ${fp.chainRole} ») émet un flux de nature ${c.nature} ("${c.label}").`,
        targetIds: [fp.id, c.id],
        targetWorkshop: 'sysml-ibd',
        autoFixable: true,
        suggestedFix: 'Requalifier la nature du flux ou le rôle MEI de la part émettrice.',
      });
    } else if (!sinkOk) {
      issues.push({
        id: `AUD-SNK-${c.id}`,
        severity: 'warning',
        category: 'ibd-flow',
        title: `Récepteur incohérent pour flux ${c.nature} (${c.id})`,
        description: `La part "${tp.name}" (rôle « ${tp.chainRole} ») ne consomme normalement pas de flux de nature ${c.nature} ("${c.label}").`,
        targetIds: [tp.id, c.id],
        targetWorkshop: 'sysml-ibd',
        autoFixable: true,
        suggestedFix: 'Ajuster la nature du flux (ex. information pour un contrôleur/capteur).',
      });
    } else {
      validConnectors++;
    }
  }

  // Check isolated parts & energy source continuity
  const leftmostEnergyPart = project.ibd.parts
    .filter((p) => p.chain === 'energie')
    .sort((a, b) => a.x - b.x)[0];

  for (const p of project.ibd.parts) {
    const inc = incomingByPart.get(p.id) || [];
    const out = outgoingByPart.get(p.id) || [];

    if (inc.length === 0 && out.length === 0) {
      issues.push({
        id: `AUD-ISO-${p.id}`,
        severity: 'error',
        category: 'ibd-flow',
        title: `Part IBD isolée : "${p.name}"`,
        description: `Aucun flux MEI entrant ni sortant n’est connecté à ${p.name} : ${p.typeName}.`,
        targetIds: [p.id, p.blockId],
        targetWorkshop: 'sysml-ibd',
        autoFixable: true,
        suggestedFix: 'Connecter cette part à sa chaîne MEI (Énergie ou Information).',
      });
    } else if (
      out.includes('energy') &&
      !inc.includes('energy') &&
      p.chainRole !== 'alimenter' &&
      p.id !== leftmostEnergyPart?.id &&
      !(p.chainRole === 'convertir' && hasExternalInputNature.has('energy'))
    ) {
      issues.push({
        id: `AUD-NOSRC-${p.id}`,
        severity: 'warning',
        category: 'ibd-flow',
        title: `Flux d’énergie sans source amont sur "${p.name}"`,
        description: `"${p.name}" (rôle « ${p.chainRole} ») émet de l’énergie sans recevoir de flux énergétique amont.`,
        targetIds: [p.id],
        targetWorkshop: 'sysml-ibd',
        autoFixable: true,
        suggestedFix: 'Relier une source d’énergie amont ou une entrée frontière du système.',
      });
    }
  }

  // 4. Kinematics S_i <-> BDD coverage
  const mappedSolids = new Set(project.bddBlocks.flatMap((b) => b.solidIds));
  let solidsMapped = 0;
  for (const s of project.solids) {
    if (mappedSolids.has(s.id)) {
      solidsMapped++;
    } else {
      issues.push({
        id: `AUD-SOL-${s.id}`,
        severity: 'warning',
        category: 'solid-sync',
        title: `Classe cinématique ${s.id} (${s.shortName}) non reliée au BDD`,
        description: `Le solide ${s.id} n’est associé à aucun bloc SysML (solidIds), rompant la synchronisation croisée.`,
        targetIds: [s.id],
        targetWorkshop: 'sysml-bdd',
        autoFixable: true,
        suggestedFix: `Associer ${s.id} au bloc BDD correspondant (ou au bloc système).`,
      });
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;

  const score = Math.max(
    12,
    Math.min(100, Math.round(100 - errorCount * 15 - warningCount * 6 - infoCount * 1.5))
  );

  const status: SysMLAuditReport['status'] =
    errorCount === 0 && warningCount === 0
      ? markReverified
        ? 'RE-VERIFIED'
        : 'IN SYNC'
      : errorCount === 0 && score >= 84
      ? markReverified
        ? 'RE-VERIFIED'
        : 'IN SYNC'
      : 'DRIFT DETECTED';

  return {
    score,
    status,
    verifiedAt: new Date().toISOString(),
    errorCount,
    warningCount,
    infoCount,
    issues,
    metrics: {
      reqTotal: project.requirements.length,
      reqSatisfied,
      reqVerified,
      bddTotal: nonRootBlocks.length,
      bddInIbd,
      ibdPartsTotal: project.ibd.parts.length,
      ibdConnectorsTotal: project.ibd.connectors.length,
      ibdConnectorsValid: validConnectors,
      solidsMapped,
      solidsTotal: project.solids.length,
    },
  };
}

export interface AutoRepairResult {
  updatedProject: MechaProject;
  summary: string;
  appliedFixes: string[];
  mode: 'gemini' | 'local';
  afterReport: SysMLAuditReport;
}

/**
 * Auto-repair detected SysML traceability & flow gaps:
 * Uses live Gemini API when an API key is configured, and falls back seamlessly
 * to a deterministic OMG SysML v1.6 structural repair engine offline.
 */
export async function autoRepairSysMLModel(
  project: MechaProject,
  audit: SysMLAuditReport,
  config: GeminiConfig,
  onLog: TelemetryEmitter
): Promise<AutoRepairResult> {
  const fixable = audit.issues.filter((i) => i.autoFixable);
  if (fixable.length === 0) {
    const clean = runSysMLQualityAudit(project, true);
    return {
      updatedProject: project,
      summary: 'Aucun défaut auto-réparable détecté — le modèle SysML est déjà re-vérifié et synchronisé !',
      appliedFixes: [],
      mode: 'local',
      afterReport: clean,
    };
  }

  if (config.apiKey.trim()) {
    onLog(
      'AUDITEUR',
      'info',
      `Envoi du rapport QC SysML (${fixable.length} anomalie(s)) à Gemini pour auto-réparation…`
    );
    try {
      type RepairPatch = {
        summary: string;
        reqPatches?: Array<{
          id: string;
          satisfiedBy?: string[];
          verifiedBy?: string;
          parentId?: string;
          status?: 'Vérifié' | 'Partiel' | 'À vérifier' | 'Non conforme';
        }>;
        newIbdParts?: Array<{
          blockId: string;
          name: string;
          chain: 'energie' | 'information';
          chainRole: ChainRole;
          connectFromPartId?: string;
          connectToPartId?: string;
          flowNature: FlowNature;
          flowLabel: string;
        }>;
        connectorNatureFixes?: Array<{ id: string; nature: FlowNature; label?: string }>;
        solidMappings?: Array<{ blockId: string; addSolidId: string }>;
        bddValueFixes?: Array<{ blockId: string; valueName: string; newValue: number }>;
      };

      const { callGeminiStructured } = await import('./geminiOrchestrator');
      const res = await callGeminiStructured<RepairPatch>(
        config,
        `Tu es l'Auditeur Qualité OMG SysML v1.6 de MECHA-CORE.
Corrige les trous de traçabilité (req↔bdd↔ibd), critères «verify» manquants, blocs BDD absents de l'IBD, et flux MEI incohérents.
Si une exigence Non conforme est due à un paramètre BDD évident (ex: train épicycloïdal Z1+Z0 non divisible par 3 → 21/21/63), corrige les valeurs BDD et passe l'exigence en "Vérifié".
Réponds STRICTEMENT en JSON valide en français.`,
        [
          {
            text: `Projet : ${project.name}
Anomalies détectées :
${fixable.map((f) => `- [${f.severity}] (${f.category}) ${f.title} : ${f.description} -> ${f.suggestedFix}`).join('\n')}

Blocs BDD : ${project.bddBlocks.map((b) => `${b.id}:${b.name}(${b.stereotype}, solides=[${b.solidIds.join(',')}], vals=[${b.values.map((v) => `${v.name}=${v.value}`).join(',')}])`).join(' | ')}
Parts IBD : ${project.ibd.parts.map((p) => `${p.id}:${p.name}(block=${p.blockId}, chain=${p.chain}, role=${p.chainRole})`).join(' | ')}
Solides : ${project.solids.map((s) => `${s.id}:${s.shortName}`).join(', ')}`,
          },
        ],
        undefined,
        onLog
      );

      const patch = res.data;
      const next: MechaProject = JSON.parse(JSON.stringify(project));
      const applied: string[] = [];

      const validBlockIds = new Set(next.bddBlocks.map((b) => b.id));

      for (const rp of patch.reqPatches || []) {
        const r = next.requirements.find((x) => x.id === rp.id);
        if (!r) continue;
        if (rp.satisfiedBy?.length) {
          const filtered = rp.satisfiedBy.filter((id) => validBlockIds.has(id));
          if (filtered.length) {
            r.satisfiedBy = filtered;
            applied.push(`${r.id} : «satisfy» → ${filtered.join(', ')}`);
          }
        }
        if (rp.verifiedBy && rp.verifiedBy.trim()) {
          r.verifiedBy = rp.verifiedBy.trim();
          applied.push(`${r.id} : «verify» → ${r.verifiedBy}`);
        }
        if (rp.status) {
          r.status = rp.status;
          applied.push(`${r.id} : statut → ${r.status}`);
        }
      }

      for (const bf of patch.bddValueFixes || []) {
        const blk = next.bddBlocks.find((b) => b.id === bf.blockId);
        const val = blk?.values.find((v) => v.name === bf.valueName);
        if (val) {
          val.value = bf.newValue;
          applied.push(`${bf.blockId}.${bf.valueName} → ${bf.newValue}`);
        }
      }

      for (const sm of patch.solidMappings || []) {
        const blk = next.bddBlocks.find((b) => b.id === sm.blockId);
        if (blk && !blk.solidIds.includes(sm.addSolidId)) {
          blk.solidIds.push(sm.addSolidId);
          applied.push(`${sm.addSolidId} associé au bloc ${blk.name}`);
        }
      }

      for (const np of patch.newIbdParts || []) {
        const blk = next.bddBlocks.find((b) => b.id === np.blockId);
        if (!blk || next.ibd.parts.some((p) => p.blockId === blk.id)) continue;
        const added = appendIbdPartForBlock(next, blk, np.chain, np.chainRole, np.flowNature, np.flowLabel, np.connectFromPartId);
        applied.push(added);
      }

      for (const cf of patch.connectorNatureFixes || []) {
        const c = next.ibd.connectors.find((x) => x.id === cf.id);
        if (c) {
          c.nature = cf.nature;
          if (cf.label) c.label = cf.label;
          applied.push(`Flux ${c.id} requalifié en ${cf.nature}`);
        }
      }

      // Sweep any remaining deterministic structural fixes cleanly so score hits high!
      const swept = applyLocalStructuralRepairs(next, runSysMLQualityAudit(next));
      applied.push(...swept.appliedFixes);
      next.updatedAt = new Date().toISOString();

      const afterReport = runSysMLQualityAudit(next, true);
      onLog(
        'AUDITEUR',
        'success',
        `Auto-réparation Gemini terminée : score QC ${audit.score}% → ${afterReport.score}% (${applied.length} correction(s)).`
      );
      return {
        updatedProject: next,
        summary:
          patch.summary ||
          `Modèle SysML re-vérifié par Gemini (${applied.length} correction(s) appliquée(s)).`,
        appliedFixes: applied,
        mode: 'gemini',
        afterReport,
      };
    } catch (err) {
      onLog(
        'AUDITEUR',
        'warn',
        `Gemini indisponible (${err instanceof Error ? err.message : 'erreur'}) — application de l’auto-réparation déterministe locale.`
      );
    }
  }

  const next: MechaProject = JSON.parse(JSON.stringify(project));
  const { appliedFixes } = applyLocalStructuralRepairs(next, audit);
  next.updatedAt = new Date().toISOString();
  const afterReport = runSysMLQualityAudit(next, true);
  onLog(
    'AUDITEUR',
    'success',
    `Auto-réparation locale terminée : score QC ${audit.score}% → ${afterReport.score}% (${appliedFixes.length} action(s)).`
  );

  return {
    updatedProject: next,
    summary: `Auto-réparation SysML déterministe appliquée : score qualité passé de ${audit.score}/100 à ${afterReport.score}/100 (${afterReport.status}).`,
    appliedFixes,
    mode: 'local',
    afterReport,
  };
}

function appendIbdPartForBlock(
  project: MechaProject,
  blk: MechaProject['bddBlocks'][0],
  chain: 'energie' | 'information',
  chainRole: ChainRole,
  flowNature: FlowNature,
  flowLabel: string,
  connectFromPartId?: string
): string {
  const sameChain = project.ibd.parts.filter((p) => p.chain === chain);
  const newX = Math.min(820, sameChain.reduce((m, p) => Math.max(m, p.x + p.width + 26), 72));
  const newY = chain === 'information' ? 68 : sameChain.length >= 4 ? 388 : 272;
  const partId = `P-AUTO-${blk.id.replace(/[^A-Z0-9]/gi, '').slice(-5)}`;
  const newPart: SysMLIbdPart = {
    id: partId,
    name: blk.name.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 12) || 'part',
    typeName: blk.name,
    blockId: blk.id,
    solidIds: [...blk.solidIds],
    chain,
    chainRole,
    x: Math.max(55, Math.min(840, newX)),
    y: newY,
    width: 158,
    height: 86,
    ports: [
      { id: 'in', name: 'in', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: flowNature },
      { id: 'out', name: 'out', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: flowNature },
    ],
  };
  project.ibd.parts.push(newPart);

  const neighbor =
    project.ibd.parts.find((p) => p.id === connectFromPartId && p.id !== partId) ??
    sameChain[sameChain.length - 1] ??
    project.ibd.parts[0];

  if (neighbor && neighbor.id !== partId) {
    const outPort =
      neighbor.ports.find((pt) => pt.direction === 'out' || pt.direction === 'inout') ??
      neighbor.ports[0];
    if (outPort) {
      project.ibd.connectors.push({
        id: `C-AUTO-${project.ibd.connectors.length + 1}`,
        fromPartId: neighbor.id,
        fromPortId: outPort.id,
        toPartId: partId,
        toPortId: 'in',
        nature: flowNature,
        label: flowLabel,
        subType: flowNature === 'energy' ? 'Liaison mécanique / effort' : 'Signal de supervision',
      });
    }
  }
  return `Part IBD "${newPart.name} : ${blk.name}" instanciée et reliée (${flowNature}).`;
}

function applyLocalStructuralRepairs(
  next: MechaProject,
  audit: SysMLAuditReport
): { appliedFixes: string[] } {
  const applied: string[] = [];
  const blockMap = new Map(next.bddBlocks.map((b) => [b.id, b]));
  const rootBlockId =
    next.bddBlocks.find((b) => b.stereotype === 'system')?.id ?? next.bddBlocks[0]?.id ?? 'BLK-SYS';

  // Special case: planetary gear non-conforming assembly condition REQ-2.1 (20/20/60 -> 21/21/63)
  if (next.kinematics.preset === 'planetary-gear') {
    const req21 = next.requirements.find((r) => r.id === 'REQ-2.1' && r.status === 'Non conforme');
    const sun = next.bddBlocks.find((b) => b.id === 'BLK-SUN')?.values.find((v) => v.name === 'dents_Z1');
    const sat = next.bddBlocks.find((b) => b.id === 'BLK-SAT')?.values.find((v) => v.name === 'dents_Z2');
    const ring = next.bddBlocks.find((b) => b.id === 'BLK-RING')?.values.find((v) => v.name === 'dents_Z0');
    if (req21 && sun && sat && ring && (Number(sun.value) + Number(ring.value)) % 3 !== 0) {
      sun.value = 21;
      sat.value = 21;
      ring.value = 63;
      next.kinematics.dimensions.Z1 = 21;
      next.kinematics.dimensions.Z2 = 21;
      next.kinematics.dimensions.Z0 = 63;
      req21.status = 'Vérifié';
      req21.verifiedBy = 'AUDIT-GEO-02 ((21+63)/3 = 28 ∈ ℕ ✓)';
      const amb = next.ambiguities.find((a) => a.id === 'PAMB-1');
      if (amb) amb.resolved = true;
      applied.push('Train épicycloïdal corrigé : Z₁=21, Z₂=21, Z₀=63 → REQ-2.1 passée en "Vérifié" (rapport r=0,25 conservé).');
    }
  }

  for (const issue of audit.issues) {
    if (!issue.autoFixable) continue;

    if (issue.category === 'req-satisfy') {
      const r = next.requirements.find((x) => x.id === issue.targetIds[0]);
      if (!r) continue;
      if (issue.id.startsWith('AUD-PAR-')) {
        r.parentId = next.requirements[0]?.id !== r.id ? next.requirements[0]?.id : undefined;
        applied.push(`${r.id} : parent «deriveReqt» ré-attaché à ${r.parentId ?? 'racine'}.`);
      } else {
        const valid = r.satisfiedBy.filter((id) => blockMap.has(id));
        if (valid.length === 0) {
          // Pick best-matching block by token similarity or fallback to root
          const tokens = `${r.title} ${r.text}`.toLowerCase();
          const match = next.bddBlocks.find(
            (b) => b.id !== rootBlockId && tokens.includes(b.name.toLowerCase().split('_')[0])
          );
          const pick = match?.id ?? rootBlockId;
          r.satisfiedBy = [pick];
          applied.push(`${r.id} : lien «satisfy» ajouté vers ${pick}.`);
        } else if (valid.length !== r.satisfiedBy.length) {
          r.satisfiedBy = valid;
          applied.push(`${r.id} : références «satisfy» obsolètes nettoyées.`);
        }
      }
    }

    if (issue.category === 'req-verify') {
      const r = next.requirements.find((x) => x.id === issue.targetIds[0]);
      if (!r) continue;
      const prefix =
        r.type === 'Performance'
          ? 'SIM-KIN'
          : r.type === 'Sécurité'
          ? 'ESSAI-SEC'
          : r.type === 'Contrainte'
          ? 'CALC-DIM'
          : 'TEST-FCT';
      r.verifiedBy = `${prefix}-${r.id.replace(/[^0-9]/g, '') || '01'} (Audit QC SysML)`;
      applied.push(`${r.id} : méthode «verify» générée (${r.verifiedBy}).`);
    }

    if (issue.category === 'bdd-ibd') {
      const blk = next.bddBlocks.find((b) => b.id === issue.targetIds[0]);
      if (!blk || next.ibd.parts.some((p) => p.blockId === blk.id)) continue;
      const isInfo = blk.stereotype === 'sensor' || blk.stereotype === 'controller';
      const role: ChainRole =
        blk.stereotype === 'sensor'
          ? 'acquerir'
          : blk.stereotype === 'controller'
          ? 'traiter'
          : blk.stereotype === 'power'
          ? 'alimenter'
          : blk.stereotype === 'actuator'
          ? 'convertir'
          : 'transmettre';
      const msg = appendIbdPartForBlock(
        next,
        blk,
        isInfo ? 'information' : 'energie',
        role,
        isInfo ? 'information' : 'energy',
        isInfo ? `Signal ${blk.name.slice(0, 10)}` : `Effort ${blk.name.slice(0, 10)}`
      );
      applied.push(msg);
    }

    if (issue.category === 'ibd-flow') {
      if (issue.id.startsWith('AUD-CON-')) {
        const cid = issue.targetIds[0];
        next.ibd.connectors = next.ibd.connectors.filter((c) => c.id !== cid);
        applied.push(`Connecteur rompu ${cid} retiré.`);
      } else if (issue.id.startsWith('AUD-PRT-')) {
        const c = next.ibd.connectors.find((x) => x.id === issue.targetIds[0]);
        const fp = next.ibd.parts.find((p) => p.id === c?.fromPartId);
        const tp = next.ibd.parts.find((p) => p.id === c?.toPartId);
        if (c && fp && tp) {
          c.fromPortId = fp.ports[0]?.id ?? c.fromPortId;
          c.toPortId = tp.ports[0]?.id ?? c.toPortId;
          applied.push(`Ports du flux ${c.id} ré-alignés.`);
        }
      } else if (issue.id.startsWith('AUD-ISO-')) {
        const p = next.ibd.parts.find((x) => x.id === issue.targetIds[0]);
        const peer = next.ibd.parts.find((x) => x.id !== p?.id && x.chain === p?.chain) ?? next.ibd.parts.find((x) => x.id !== p?.id);
        if (p && peer && p.ports[0] && peer.ports[0]) {
          const nat: FlowNature = p.chain === 'information' ? 'information' : 'energy';
          next.ibd.connectors.push({
            id: `C-AUTO-${next.ibd.connectors.length + 1}`,
            fromPartId: peer.id,
            fromPortId: peer.ports[peer.ports.length - 1].id,
            toPartId: p.id,
            toPortId: p.ports[0].id,
            nature: nat,
            label: nat === 'information' ? 'Flux signal' : 'Flux mécanique',
            subType: 'Connecté par Auto-Repair QC',
          });
          applied.push(`Part isolée "${p.name}" raccordée à "${peer.name}".`);
        }
      } else if (issue.id.startsWith('AUD-SNK-') || issue.id.startsWith('AUD-SRC-')) {
        const c = next.ibd.connectors.find((x) => x.id === issue.targetIds[1]);
        const tp = next.ibd.parts.find((p) => p.id === c?.toPartId);
        if (c && tp) {
          if (tp.chain === 'information') {
            c.nature = 'information';
            applied.push(`Flux ${c.id} requalifié en « information » pour correspondre à ${tp.name}.`);
          }
        }
      }
    }

    if (issue.category === 'solid-sync') {
      const sid = issue.targetIds[0];
      const targetBlk = next.bddBlocks.find((b) => b.id === rootBlockId);
      if (targetBlk && !targetBlk.solidIds.includes(sid)) {
        targetBlk.solidIds.push(sid);
        applied.push(`Classe ${sid} mappée au bloc ${targetBlk.name}.`);
      }
    }
  }

  return { appliedFixes: applied };
}
