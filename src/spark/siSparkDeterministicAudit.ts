import type { AmbiguityFlag, MechaProject } from '../types/mecha';
import { computeMechanicalAnalysis } from '../utils/mechanicalCalc';

const AUDIT_PREFIX = 'SISPARK-AUDIT-';

/**
 * Deterministic structural checks for SI-Spark artifacts. These flags are review
 * prompts, not proof of physical correctness and never auto-certify a design.
 */
export function auditSiSparkProject(project: MechaProject): MechaProject {
  const generated: AmbiguityFlag[] = [];
  const grounds = project.solids.filter((solid) => solid.isGround);
  if (grounds.length !== 1 || grounds[0]?.id !== 'S0') {
    generated.push({
      id: `${AUDIT_PREFIX}GROUND`,
      severity: 'critical',
      title: 'Référentiel fixe à confirmer',
      description: `Le modèle compte ${grounds.length} solide(s) marqué(s) bâti; SI-Spark attend un unique bâti S0.`,
      targetIds: grounds.map((solid) => solid.id).concat(grounds.length === 0 ? ['S0'] : []),
      suggestedPrompt: 'Confirmer quel solide est le bâti fixe et corriger les références des liaisons.',
    });
  }

  const analysis = computeMechanicalAnalysis(project);
  if (analysis.connectedComponents > 1) {
    generated.push({
      id: `${AUDIT_PREFIX}CONNECTIVITY`,
      severity: 'critical',
      title: 'Graphe cinématique déconnecté',
      description: `Le graphe comporte ${analysis.connectedComponents} composantes non reliées. Vérifier les solides isolés et les liaisons manquantes.`,
      targetIds: project.solids.map((solid) => solid.id),
      suggestedPrompt: 'Relier les solides qui appartiennent au mécanisme et identifier explicitement tout élément hors mécanisme.',
    });
  }

  const assumedJoints = project.joints.filter((joint) => joint.isAssumed !== false);
  if (assumedJoints.length > 0) {
    generated.push({
      id: `${AUDIT_PREFIX}ASSUMPTIONS`,
      severity: 'warning',
      title: 'Hypothèses de liaisons à revoir',
      description: `${assumedJoints.length} liaison(s) porte(nt) une hypothèse non confirmée; les types, axes et conditions géométriques doivent être relus.`,
      targetIds: assumedJoints.map((joint) => joint.id),
      suggestedPrompt: 'Pour chaque liaison signalée, confirmer le type ISO 3952, son axe, son centre et sa condition géométrique à partir du plan ou des mesures.',
    });
  }

  if (analysis.status === 'bloque' || analysis.status === 'hypostatique') {
    generated.push({
      id: `${AUDIT_PREFIX}MOBILITY`,
      severity: 'critical',
      title: analysis.status === 'bloque' ? 'Mobilité utile nulle' : 'Mobilité / hyperstatisme à clarifier',
      description: `Le calcul déterministe donne h = ${analysis.h} et le statut « ${analysis.status} ». Ce calcul topologique ne prouve pas à lui seul la mobilité physique; vérifier les mobilités et contraintes retenues.`,
      targetIds: project.joints.map((joint) => joint.id),
      suggestedPrompt: 'Vérifier les mobilités utiles et internes, les liaisons redondantes et les contraintes géométriques du mécanisme.',
    });
  } else if (analysis.status === 'hyperstatique_modere' || analysis.status === 'hyperstatique_critique') {
    generated.push({
      id: `${AUDIT_PREFIX}HYPERSTATICITY`,
      severity: 'warning',
      title: 'Hyperstatisme à vérifier',
      description: `L’estimation déterministe donne h = ${analysis.h} (${analysis.status}). Confirmer les redondances, tolérances et conditions de montage; ce score n’est pas une preuve de grippage.`,
      targetIds: project.joints.map((joint) => joint.id),
      suggestedPrompt: 'Revoir l’isostatisme, les contraintes redondantes et les tolérances de montage; documenter toute hypothèse acceptée.',
    });
  }

  const existingAudit = new Map(project.ambiguities.filter((flag) => flag.id.startsWith(AUDIT_PREFIX)).map((flag) => [flag.id, flag]));
  const preserved = project.ambiguities.filter((flag) => !flag.id.startsWith(AUDIT_PREFIX));
  const auditFlags = generated.map((flag) => {
    const previous = existingAudit.get(flag.id);
    return { ...previous, ...flag, resolved: previous?.resolved ?? false, resolutionNote: previous?.resolutionNote };
  });

  return { ...project, ambiguities: [...preserved, ...auditFlags] };
}
