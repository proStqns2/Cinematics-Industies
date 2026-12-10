import type {
  AdversarialChallenge,
  AdversarialReviewReport,
  GeminiConfig,
  JointType,
  MechaProject,
} from '../types/mecha';
import {
  buildJointWithType,
  computeMechanicalAnalysis,
  JOINT_CATALOG,
} from '../utils/mechanicalCalc';
import { computeComputationalMechanics } from './computationalMechanics';
import {
  callGeminiStructured,
  sanitizeAxis,
  sanitizeJointType,
  type TelemetryEmitter,
} from './geminiOrchestrator';

/** Apply one chosen counter-expertise alternative cleanly to the project */
export function applyAdversarialChallenge(
  project: MechaProject,
  challenge: AdversarialChallenge
): { updatedProject: MechaProject; changeLog: string } {
  const next: MechaProject = JSON.parse(JSON.stringify(project));
  const p = challenge.patch;
  let changeLog = challenge.title;

  if (p.kind === 'joint-type' && p.jointId && p.newType) {
    const idx = next.joints.findIndex((j) => j.id === p.jointId);
    if (idx >= 0) {
      const prev = next.joints[idx];
      const updated = buildJointWithType(prev, p.newType, p.newAxis ?? prev.axis);
      next.joints[idx] = {
        ...updated,
        isAssumed: false,
        confidence: Math.max(prev.confidence, challenge.confidenceAlt),
        notes: `Variante adoptée (Contre-expertise) : ${challenge.counterClaim}`,
      };
      changeLog = `${p.jointId} : ${JOINT_CATALOG[prev.type].shortLabel} → ${JOINT_CATALOG[p.newType].shortLabel} (${updated.ddl} DDL)`;
      next.ambiguities.forEach((a) => {
        if (a.targetIds.includes(p.jointId!)) {
          a.resolved = true;
          a.resolutionNote = `Variante 2e avis adoptée : ${changeLog}`;
        }
      });
    }
  } else if (p.kind === 'solid-reassign' && p.partName && p.fromSolidId && p.toSolidId) {
    const src = next.solids.find((s) => s.id === p.fromSolidId);
    const dst = next.solids.find((s) => s.id === p.toSolidId);
    if (src && dst) {
      src.parts = src.parts.filter((item) => item !== p.partName);
      if (src.parts.length === 0) src.parts = [`Corps ${src.shortName}`];
      if (!dst.parts.includes(p.partName)) dst.parts.push(p.partName);
      changeLog = `Pièce "${p.partName}" transférée de ${src.id} vers ${dst.id}`;
    }
  } else if (p.kind === 'mobility') {
    const parts: string[] = [];
    if (typeof p.newMu === 'number') {
      next.mu = Math.max(0, Math.round(p.newMu));
      parts.push(`m_u → ${next.mu}`);
    }
    if (typeof p.newMi === 'number') {
      next.mi = Math.max(0, Math.round(p.newMi));
      parts.push(`m_i → ${next.mi}`);
    }
    changeLog = `Mobilités révisées : ${parts.join(', ')}`;
  } else if (p.kind === 'gear-teeth' && p.teeth) {
    const sun = next.bddBlocks.find((b) => b.id === 'BLK-SUN')?.values.find((v) => v.name === 'dents_Z1');
    const sat = next.bddBlocks.find((b) => b.id === 'BLK-SAT')?.values.find((v) => v.name === 'dents_Z2');
    const ring = next.bddBlocks.find((b) => b.id === 'BLK-RING')?.values.find((v) => v.name === 'dents_Z0');
    if (sun) sun.value = p.teeth.z1;
    if (sat) sat.value = p.teeth.z2;
    if (ring) ring.value = p.teeth.z0;
    next.kinematics.dimensions.Z1 = p.teeth.z1;
    next.kinematics.dimensions.Z2 = p.teeth.z2;
    next.kinematics.dimensions.Z0 = p.teeth.z0;
    const req21 = next.requirements.find((r) => r.id === 'REQ-2.1');
    if (req21 && (p.teeth.z1 + p.teeth.z0) % 3 === 0) {
      req21.status = 'Vérifié';
      req21.verifiedBy = `AUDIT-GEO-02 ((${p.teeth.z1}+${p.teeth.z0})/3 = ${(p.teeth.z1 + p.teeth.z0) / 3} ∈ ℕ ✓)`;
    }
    const amb = next.ambiguities.find((a) => a.id === 'PAMB-1');
    if (amb) amb.resolved = true;
    changeLog = `Dentures révisées : Z₁=${p.teeth.z1}, Z₂=${p.teeth.z2}, Z₀=${p.teeth.z0}`;
  } else if (p.kind === 'req-add' && p.req) {
    const newId = `REQ-${next.requirements.length + 1}.0`;
    next.requirements.push({
      id: newId,
      title: p.req.title,
      text: p.req.text,
      type: p.req.type,
      criterion: p.req.criterion,
      status: 'À vérifier',
      parentId: next.requirements[0]?.id,
      satisfiedBy: [next.bddBlocks[0]?.id ?? 'BLK-SYS'],
      verifiedBy: 'Essai / Calcul (Contre-expertise)',
      pos: { x: 120 + (next.requirements.length % 3) * 300, y: 540 },
    });
    changeLog = `Exigence ${newId} ("${p.req.title}") ajoutée`;
  }

  next.updatedAt = new Date().toISOString();
  return { updatedProject: next, changeLog };
}

/** Preview exact hyperstatism resulting from a candidate patch */
function simulatePatchH(project: MechaProject, patch: AdversarialChallenge['patch']): number {
  const dummy: AdversarialChallenge = {
    id: 'sim',
    category: 'liaison',
    title: '',
    severity: 'low',
    targetIds: [],
    initialClaim: '',
    counterClaim: '',
    mechanicalImpact: '',
    projectedH: 0,
    deltaH: 0,
    confidenceAlt: 80,
    patch,
  };
  const { updatedProject } = applyAdversarialChallenge(project, dummy);
  return computeMechanicalAnalysis(updatedProject).h;
}

/**
 * Mode "Double Avis / Contre-Expertise IA" (Adversarial Engineering Review)
 * Forces a critical second-opinion engineer role that challenges joint types,
 * equivalence class groupings, internal mobilities and missing constraints.
 */
export async function runAdversarialReview(
  project: MechaProject,
  config: GeminiConfig,
  onLog: TelemetryEmitter
): Promise<AdversarialReviewReport> {
  const baseAnalysis = computeMechanicalAnalysis(project);
  const comp = computeComputationalMechanics(project);

  if (config.apiKey.trim()) {
    onLog(
      'AUDITEUR',
      'humor',
      'Activation du mode Avocat du Diable — un second ingénieur critique remet en cause les hypothèses du modèle…'
    );
    try {
      type RawAdvOut = {
        reviewerSummary: string;
        overallRisk: 'faible' | 'modere' | 'eleve';
        challenges: Array<{
          id?: string;
          category: AdversarialChallenge['category'];
          title: string;
          severity: 'high' | 'medium' | 'low';
          targetIds: string[];
          initialClaim: string;
          counterClaim: string;
          mechanicalImpact: string;
          confidenceAlt: number;
          patchKind: AdversarialChallenge['patch']['kind'];
          jointId?: string;
          newType?: string;
          newAxis?: string;
          partName?: string;
          fromSolidId?: string;
          toSolidId?: string;
          newMu?: number;
          newMi?: number;
          reqTitle?: string;
          reqText?: string;
          reqCriterion?: string;
        }>;
      };

      const res = await callGeminiStructured<RawAdvOut>(
        config,
        `Tu es un Ingénieur Senior de Contre-Expertise (Red-Team / Double Avis CPGE & Bureau d'Études).
Ta mission : remettre en cause de façon rigoureuse et constructive la modélisation actuelle pour éviter l'excès de confiance !
Pose systématiquement des hypothèses alternatives plausibles :
1. "Et si cette liaison n'était pas un pivot mais une rotule / linéaire annulaire / pivot glissant / ponctuelle ?"
2. "Et si une pièce de la nomenclature appartenait plutôt à S_i qu'à S_j (jeu, glissement ou fixation réelle) ?"
3. "Et si une mobilité interne m_i manquait ou si une exigence critique (flambage, montage, irréversibilité, jeu) était omise ?"
Retourne 3 à 5 points contestés actionnables en JSON strict (patchKind parmi: joint-type, solid-reassign, mobility, req-add).
N'utilise QUE des IDs de solides, liaisons et noms de pièces réellement présents dans le projet !`,
        [
          {
            text: `Système : ${project.name} (${project.subtitle})
Bilan actuel : N=${baseAnalysis.N}, L=${baseAnalysis.L}, γ=${baseAnalysis.gamma}, Ic=${baseAnalysis.Ic}, m_u=${baseAnalysis.mu}, m_i=${baseAnalysis.mi}, h=${baseAnalysis.h} (h_plan=${baseAnalysis.hPlanar}, rang jacobien r_c=${comp.jacobian.rankSpatial}/${comp.jacobian.equationsSpatial})
Solides & pièces :
${project.solids.map((s) => `- ${s.id} (${s.name}) : [${s.parts.join(', ')}]`).join('\n')}
Liaisons :
${project.joints.map((j) => `- ${j.id} : ${j.type} (${j.solid1}/${j.solid2}, centre ${j.centerLabel}, axe ${j.axis}, ddl=${j.ddl}, conf=${j.confidence}%, hyp=${Boolean(j.isAssumed)})`).join('\n')}
Joints redondants détectés : ${comp.redundantJoints.map((r) => `${r.jointId}: ${r.reason}`).join(' | ') || 'aucun'}`,
          },
        ],
        undefined,
        onLog
      );

      const out = res.data;
      const validChallenges: AdversarialChallenge[] = [];
      for (let i = 0; i < (out.challenges || []).length; i++) {
        const c = out.challenges[i];
        let patch: AdversarialChallenge['patch'] | null = null;
        if (c.patchKind === 'joint-type' && c.jointId && c.newType && project.joints.some((j) => j.id === c.jointId)) {
          patch = {
            kind: 'joint-type',
            jointId: c.jointId,
            newType: sanitizeJointType(c.newType),
            newAxis: c.newAxis ? sanitizeAxis(c.newAxis) : undefined,
          };
        } else if (
          c.patchKind === 'solid-reassign' &&
          c.partName &&
          c.fromSolidId &&
          c.toSolidId &&
          project.solids.some((s) => s.id === c.fromSolidId) &&
          project.solids.some((s) => s.id === c.toSolidId)
        ) {
          patch = {
            kind: 'solid-reassign',
            partName: c.partName,
            fromSolidId: c.fromSolidId,
            toSolidId: c.toSolidId,
          };
        } else if (c.patchKind === 'mobility' && (typeof c.newMu === 'number' || typeof c.newMi === 'number')) {
          patch = { kind: 'mobility', newMu: c.newMu, newMi: c.newMi };
        } else if (c.patchKind === 'req-add' && c.reqTitle) {
          patch = {
            kind: 'req-add',
            req: {
              title: c.reqTitle,
              text: c.reqText || `Le système doit satisfaire : ${c.reqTitle}.`,
              criterion: c.reqCriterion || 'À chiffrer sur banc',
              type: 'Sécurité',
            },
          };
        }
        if (!patch) continue;
        const projH = simulatePatchH(project, patch);
        validChallenges.push({
          id: c.id || `ADV-${i + 1}`,
          category: c.category || 'liaison',
          title: c.title,
          severity: c.severity === 'high' || c.severity === 'low' ? c.severity : 'medium',
          targetIds: Array.isArray(c.targetIds) ? c.targetIds : [],
          initialClaim: c.initialClaim,
          counterClaim: c.counterClaim,
          mechanicalImpact: c.mechanicalImpact,
          projectedH: projH,
          deltaH: projH - baseAnalysis.h,
          confidenceAlt: Math.max(25, Math.min(96, Math.round(c.confidenceAlt || 68))),
          patch,
        });
      }

      if (validChallenges.length > 0) {
        onLog(
          'AUDITEUR',
          'success',
          `Contre-expertise Gemini prête : ${validChallenges.length} variante(s) critique(s) comparée(s).`
        );
        return {
          generatedAt: new Date().toISOString(),
          mode: 'gemini',
          reviewerSummary: out.reviewerSummary,
          overallRisk: out.overallRisk || 'modere',
          challenges: validChallenges,
        };
      }
    } catch (err) {
      onLog(
        'AUDITEUR',
        'warn',
        `Contre-expertise Gemini indisponible (${err instanceof Error ? err.message : 'erreur'}) — génération par moteur critique déterministe.`
      );
    }
  }

  // Deterministic Local Red-Team Engineering Review (always rich & mathematically exact!)
  const challenges = buildLocalAdversarialChallenges(project, baseAnalysis.h, comp);
  onLog(
    'AUDITEUR',
    'success',
    `Contre-expertise locale (2e avis) générée : ${challenges.length} hypothèse(s) contestée(s).`
  );
  return {
    generatedAt: new Date().toISOString(),
    mode: 'local',
    reviewerSummary: `Contre-expertise déterministe (analyse des visseurs de Plücker, confidences liaisons & boucles γ=${baseAnalysis.gamma}). Comparez l’hypothèse initiale avec chaque variante technologique avant validation.`,
    overallRisk:
      baseAnalysis.h >= 3 || challenges.some((c) => c.severity === 'high')
        ? 'eleve'
        : baseAnalysis.h > 0
        ? 'modere'
        : 'faible',
    challenges,
  };
}

function buildLocalAdversarialChallenges(
  project: MechaProject,
  baseH: number,
  comp: ReturnType<typeof computeComputationalMechanics>
): AdversarialChallenge[] {
  const list: AdversarialChallenge[] = [];

  const pushChallenge = (
    draft: Omit<AdversarialChallenge, 'projectedH' | 'deltaH'>
  ) => {
    const projectedH = simulatePatchH(project, draft.patch);
    list.push({
      ...draft,
      projectedH,
      deltaH: projectedH - baseH,
    });
  };

  // 1. Planetary gear assembly alert if non-integer
  if (project.kinematics.preset === 'planetary-gear') {
    const z1 = Number(project.bddBlocks.find((b) => b.id === 'BLK-SUN')?.values.find((v) => v.name === 'dents_Z1')?.value ?? 20);
    const z0 = Number(project.bddBlocks.find((b) => b.id === 'BLK-RING')?.values.find((v) => v.name === 'dents_Z0')?.value ?? 60);
    if ((z1 + z0) % 3 !== 0) {
      pushChallenge({
        id: 'ADV-GEAR-1',
        category: 'geometrie',
        title: 'Dentures incompatibles avec 3 satellites à 120°',
        severity: 'high',
        targetIds: ['S1', 'S2', 'S0', 'REQ-2.1'],
        initialClaim: `Jeu de dentures Z₁=${z1}, Z₀=${z0} ((Z₁+Z₀)/3 = ${((z1 + z0) / 3).toFixed(2)} ∉ ℕ).`,
        counterClaim: 'Adopter Z₁=21, Z₂=21, Z₀=63 : montage équidistant à 120° exact (84/3 = 28) à rapport de Willis strictement identique r = 0,25 !',
        mechanicalImpact: 'Supprime le blocage d’assemblage des 3 satellites et passe REQ-2.1 en Vérifié.',
        confidenceAlt: 96,
        patch: { kind: 'gear-teeth', teeth: { z1: 21, z2: 21, z0: 63 } },
      });
    }
  }

  // 2. Challenge assumed or lowest-confidence joints (e.g. rotule <-> pivot, glissiere <-> ponctuelle, engrenage <-> ponctuelle)
  const candidateJoints = [...project.joints].sort(
    (a, b) => (a.isAssumed ? 0 : 1) - (b.isAssumed ? 0 : 1) || a.confidence - b.confidence
  );

  for (const j of candidateJoints.slice(0, 2)) {
    let altType: JointType | null = null;
    let counterText = '';
    let impactText = '';

    if (j.type === 'rotule') {
      altType = 'pivot';
      counterText = `Et si ${j.id} était un simple palier lisse/roulement (Pivot 1 DDL d’axe ${j.axis}⃗) plutôt qu’une rotule idéale (3 DDL) ?`;
      impactText = 'Modèle technologique réaliste (palier court à jeu négligé) : augmente l’hyperstatisme de +2 par liaison.';
    } else if (j.type === 'pivot') {
      altType = baseH > 0 ? 'lineaire_annulaire' : 'rotule';
      counterText =
        altType === 'lineaire_annulaire'
          ? `Et si ${j.id} était monté sur roulement à rotule non arrêté axialement (Linéaire annulaire 4 DDL) pour relaxer h=${baseH} ?`
          : `Et si ${j.id} possédait un jeu de rotulage (Rotule 3 DDL) pour absorber les défauts d’alignement d’arbre ?`;
      impactText = 'Relaxation géométrique hors-plan : réduit les contraintes de parallélisme au montage.';
    } else if (j.type === 'glissiere') {
      altType = 'ponctuelle';
      counterText = `Et si le guidage anti-rotation ${j.id} était réduit à un simple doigt en appui (Ponctuelle 5 DDL) au lieu d’une glissière complète (1 DDL) ?`;
      impactText = 'Supprime 4 degrés d’hyperstatisme redondants (Δh = −4) tout en conservant le blocage en rotation !';
    } else if (j.type === 'pivot_glissant') {
      altType = 'glissiere';
      counterText = `Et si ${j.id} était bloqué en rotation (clavette/jupe guidée → Glissière 1 DDL) plutôt que libre (Pivot glissant 2 DDL) ?`;
      impactText = 'Introduit un blocage de rotation supplémentaire autour de l’axe (Δh = +1).';
    } else if (j.type === 'engrenage') {
      altType = 'ponctuelle';
      counterText = `Et si la denture de ${j.id} était bombée (contact ponctuel 5 DDL) au lieu d’une linéaire rectiligne (4 DDL) ?`;
      impactText = 'Réduit la sensibilité au défaut de parallélisme d’axe (Δh = −1).';
    }

    if (altType) {
      pushChallenge({
        id: `ADV-J-${j.id}`,
        category: 'liaison',
        title: `Requalifier ${j.id} : ${JOINT_CATALOG[j.type].shortLabel} vs ${JOINT_CATALOG[altType].shortLabel}`,
        severity: j.isAssumed || baseH >= 3 ? 'high' : 'medium',
        targetIds: [j.id, j.solid1, j.solid2],
        initialClaim: `${j.id} modélisée en ${JOINT_CATALOG[j.type].label} (${j.ddl} DDL, confiance ${j.confidence}%).`,
        counterClaim: counterText,
        mechanicalImpact: impactText,
        confidenceAlt: j.isAssumed ? 78 : 66,
        patch: { kind: 'joint-type', jointId: j.id, newType: altType, newAxis: altType === 'ponctuelle' && j.axis === 'x' ? 'y' : j.axis },
      });
    }
  }

  // 3. Challenge a part assignment between two adjacent solid equivalence classes
  const donorSolid = project.solids.find((s) => !s.isGround && s.parts.length >= 2);
  if (donorSolid) {
    const adjJoint = project.joints.find(
      (j) => j.solid1 === donorSolid.id || j.solid2 === donorSolid.id
    );
    const targetId = adjJoint
      ? adjJoint.solid1 === donorSolid.id
        ? adjJoint.solid2
        : adjJoint.solid1
      : project.solids[0]?.id;
    const targetSolid = project.solids.find((s) => s.id === targetId);
    if (targetSolid && targetSolid.id !== donorSolid.id) {
      const partName = donorSolid.parts[donorSolid.parts.length - 1];
      pushChallenge({
        id: `ADV-CL-${donorSolid.id}`,
        category: 'classe_equivalence',
        title: `Appartenance de « ${partName} » (${donorSolid.id} vs ${targetSolid.id})`,
        severity: 'low',
        targetIds: [donorSolid.id, targetSolid.id],
        initialClaim: `« ${partName} » regroupée dans la classe ${donorSolid.id} (${donorSolid.shortName}).`,
        counterClaim: `Et si « ${partName} » était en réalité solidaire de ${targetSolid.id} (${targetSolid.shortName}) par montage serré (ajustement H7/p6) ?`,
        mechanicalImpact: 'Déplace la frontière de la surface fonctionnelle de contact sans modifier le graphe topologique (Δh = 0), mais modifie l’inertie de chaque classe.',
        confidenceAlt: 58,
        patch: {
          kind: 'solid-reassign',
          partName,
          fromSolidId: donorSolid.id,
          toSolidId: targetSolid.id,
        },
      });
    }
  }

  // 4. Jacobian rank / internal mobility discrepancy check
  if (comp.jacobian.isSingular || comp.jacobian.nullitySpatial !== project.mu + project.mi) {
    const suggestedMi = Math.max(0, comp.jacobian.nullitySpatial - project.mu);
    if (suggestedMi !== project.mi) {
      pushChallenge({
        id: 'ADV-MOB-1',
        category: 'mobilite',
        title: `Écart sur la mobilité interne mᵢ (rang jacobien)`,
        severity: 'medium',
        targetIds: project.solids.slice(0, 2).map((s) => s.id),
        initialClaim: `Mobilités déclarées : m_u = ${project.mu}, m_i = ${project.mi} (m = ${project.mu + project.mi}).`,
        counterClaim: `Le noyau de la matrice des visseurs de Plücker donne dim(ker J) = ${comp.jacobian.nullitySpatial} ⇒ tester m_i = ${suggestedMi} ?`,
        mechanicalImpact: 'Aligne la formule algébrique h = m − Ic + 6γ sur le rang numérique exact des équations de fermeture cinématique.',
        confidenceAlt: 74,
        patch: { kind: 'mobility', newMu: project.mu, newMi: suggestedMi },
      });
    }
  }

  // 5. Missing safety / mechanical endurance requirement challenge
  const hasFatigue = project.requirements.some((r) =>
    /flamb|fatigu|gripp|jeu|lubrif/i.test(`${r.title} ${r.text}`)
  );
  if (!hasFatigue) {
    pushChallenge({
      id: 'ADV-REQ-1',
      category: 'exigence',
      title: 'Exigence manquante : jeux fonctionnels & non-grippage',
      severity: baseH >= 2 ? 'medium' : 'low',
      targetIds: ['REQ-1.0'],
      initialClaim: `${project.requirements.length} exigences présentes, sans spécification explicite de tolérancement géométrique lié à h = ${baseH}.`,
      counterClaim:
        baseH > 0
          ? `Avec h = ${baseH}, ajouter une exigence de contrainte GPS (coaxialité / parallélisme ≤ 0,03 mm) pour garantir l’absence de coincement !`
          : 'Ajouter une exigence de sécurité sur la tenue en fatigue / flambage des organes élancés (coeff. s ≥ 2).',
      mechanicalImpact: 'Renforce la robustesse du dossier SysML face à une revue de conception ou un jury TIPE.',
      confidenceAlt: 84,
      patch: {
        kind: 'req-add',
        req: {
          title: baseH > 0 ? 'Tolérancement GPS & Non-grippage' : 'Coefficient de sécurité fatigue',
          text:
            baseH > 0
              ? `Le système doit respecter les ${baseH} conditions géométriques d'hyperstatisme pour s'assembler sans effort parasite.`
              : 'Les liaisons et barres mobiles doivent résister au flambage et à la fatigue avec un coefficient de sécurité minimal de 2.',
          criterion: baseH > 0 ? `IT ≤ 0,03 mm (h = ${baseH})` : 's ≥ 2,0 @ 10⁷ cycles',
          type: 'Sécurité',
        },
      },
    });
  }

  return list.slice(0, 5);
}
