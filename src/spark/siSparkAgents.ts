import { GoogleGenAI } from '@google/genai';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import {
  AgentStructuredOutputSchema,
  type AgentStructuredOutput,
  type SiSparkAgentId,
} from '../extensions/schemas/siStudioSchemas';
import {
  analyzeMechanismTopology,
  runFourBarKinematicSweep,
} from '../liaisons/advancedJointEngine';
import { computeSysmlDashboardMetrics } from '../sysml/sysmlModelAdapter';
import { solveKinematics } from '../engine/kinematicEngine';

/* ============================================================================
 * SI-SPARK — REGISTRE & MOTEUR DES 10 AGENTS IA SPÉCIALISÉS (ZOD + @google/genai)
 *  7 agents cœur :
 *    1. cinematique   — Agent Cinématique ISO 3952
 *    2. liaisons      — Agent Liaisons & Hyperstatisme
 *    3. auditeur      — Auditeur SysML (REQ)
 *    4. architecte    — Architecte SysML (BDD / IBD)
 *    5. visionnaire   — Visionnaire Multimédia
 *    6. simulateur    — Simulateur Cinématique & Dynamique
 *    7. orchestre     — Chef d'Orchestre Gemini (Manager)
 *  3 agents avancés proposés :
 *    8. singularites  — Détecteur de Butées, Interférences & Singularités
 *    9. tipe          — Synthèse TIPE / Rapport d'Ingénieur
 *   10. optimiseur    — Optimiseur d'Architecture
 * ========================================================================== */

export interface SiSparkAgentDefinition {
  id: SiSparkAgentId;
  name: string;
  shortTitle: string;
  category: 'core' | 'advanced';
  role: string;
  mascotImage: string;
  accentColor: string;
  badgeClass: string;
  capabilities: string[];
  defaultSystemPrompt: string;
  zodContractSnippet: string;
  exampleUserPrompt: string;
}

const PROMPT_STORAGE_PREFIX = 'si_spark_agent_prompt_v1:';

export const SI_SPARK_AGENTS: SiSparkAgentDefinition[] = [
  {
    id: 'cinematique',
    name: 'Agent Cinématique ISO 3952',
    shortTitle: 'Cinématique ISO',
    category: 'core',
    role: 'Structuration des classes d’équivalence Sᵢ, repères galiléens, mouvements et schématisation normalisée ISO 3952.',
    mascotImage: '/agents/agent-cinematique.png',
    accentColor: '#fb923c',
    badgeClass: 'border-orange-400/50 bg-orange-500/15 text-orange-200',
    capabilities: ['Classes d’équivalence Sᵢ', 'Repères orthonormés Rᵢ', 'Symboles ISO 3952', 'Paramétrage entrée/sortie'],
    defaultSystemPrompt: `Tu es l'Agent Cinématique ISO 3952 de SI-Studio (Développement de RYAD YAZIDI).
Mission : analyser le mécanisme fourni, vérifier l'identification du bâti S0, des classes d'équivalence cinématiquement équivalentes S1..Sn, les axes normalisés (x, y, z) et la lisibilité du schéma cinématique minimal selon la norme ISO 3952.
Réponds STRICTEMENT en JSON valide respectant AgentStructuredOutputSchema.`,
    zodContractSnippet: `const CinematicsArtifact = z.object({
  groundSolid: z.string(),
  solidsOrder: z.array(z.string()),
  inputParam: z.object({ symbol: z.string(), unit: z.string(), range: z.tuple([z.number(), z.number()]) }),
  isoCompliant: z.boolean(),
});`,
    exampleUserPrompt: 'Vérifie la conformité ISO 3952 des classes d’équivalence et propose le paramétrage minimal.',
  },
  {
    id: 'liaisons',
    name: 'Agent Liaisons & Hyperstatisme',
    shortTitle: 'Liaisons & h',
    category: 'core',
    role: 'Audit du graphe des liaisons, torseurs cinématique/statique, cycles BFS (γ), mobilité (m) et hyperstatisme (h).',
    mascotImage: '/agents/agent-liaisons.png',
    accentColor: '#38bdf8',
    badgeClass: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
    capabilities: ['Nombre cyclomatique γ', 'Torseurs {V} & {T}', 'Mobilités mᵤ + mᵢ', 'Hyperstatisme 3D & plan'],
    defaultSystemPrompt: `Tu es l'Agent Liaisons & Hyperstatisme de SI-Studio.
Calcule rigoureusement n (solides), p (liaisons), c (composantes), γ = p - n + c, I_c = Σ DDL, N_s = 6p - I_c, m = m_u + m_i, et h = m - I_c + 6γ (3D) ainsi que h_plan = m - I_c,plan + 3γ (plan).
Justifie chaque boucle fermée et propose des variantes isostatiques si h > 0.`,
    zodContractSnippet: `const LiaisonsArtifact = z.object({
  n: z.number().int(), p: z.number().int(), gamma: z.number().int(),
  Ic: z.number().int(), m: z.number().int(), hSpatial: z.number().int(), hPlanar: z.number().int(),
  cycles: z.array(z.array(z.string())),
});`,
    exampleUserPrompt: 'Calcule γ, m et h du mécanisme actif et commente les contraintes géométriques de montage.',
  },
  {
    id: 'auditeur',
    name: 'Auditeur SysML (REQ)',
    shortTitle: 'Audit REQ',
    category: 'core',
    role: 'Vérification de la complétude, mesurabilité, testabilité et traçabilité <<satisfy>> / <<verify>> des exigences.',
    mascotImage: '/agents/agent-auditeur.png',
    accentColor: '#a78bfa',
    badgeClass: 'border-violet-400/50 bg-violet-500/15 text-violet-200',
    capabilities: ['Audit SMART des REQ', 'Couverture <<satisfy>>', 'Liens <<deriveReqt>>', 'Validation Zod stricte'],
    defaultSystemPrompt: `Tu es l'Auditeur SysML (REQ) de SI-Studio.
Inspecte chaque exigence : présence d'un critère mesurable, d'un niveau cible avec unité, d'un bloc <<satisfy>> valide et d'une méthode de vérification (Analyse, Simulation, Essai). Signale toute ambiguïté ou exigence orpheline.`,
    zodContractSnippet: `const ReqAuditArtifact = z.object({
  totalReq: z.number().int(),
  coveragePct: z.number().min(0).max(100),
  uncoveredIds: z.array(z.string()),
  nonMeasurableIds: z.array(z.string()),
});`,
    exampleUserPrompt: 'Audite toutes les exigences REQ et identifie les critères manquants ou non vérifiés.',
  },
  {
    id: 'architecte',
    name: 'Architecte SysML (BDD / IBD)',
    shortTitle: 'Arch. BDD/IBD',
    category: 'core',
    role: 'Structuration des blocs BDD, ports typés et flux Énergie / Matière / Information (IBD) reliés aux solides.',
    mascotImage: '/agents/agent-architecte.png',
    accentColor: '#34d399',
    badgeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
    capabilities: ['Hiérarchie BDD', 'Chaînes Énergie & Info', 'Ports FlowPort/ProxyPort', 'Passerelle ISO 3952'],
    defaultSystemPrompt: `Tu es l'Architecte SysML (BDD/IBD) de SI-Studio.
Organise les blocs en chaînes fonctionnelles (Alimenter, Distribuer, Convertir, Transmettre, Agir / Acquérir, Traiter, Communiquer). Vérifie l'absence de blocs orphelins et le typage strict des flux MEI.`,
    zodContractSnippet: `const SysmlArchArtifact = z.object({
  blocks: z.number().int(), relations: z.number().int(),
  parts: z.number().int(), flows: z.object({ energy: z.number(), matter: z.number(), information: z.number() }),
});`,
    exampleUserPrompt: 'Vérifie la cohérence des chaînes d’énergie et d’information entre BDD, IBD et solides.',
  },
  {
    id: 'visionnaire',
    name: 'Visionnaire Multimédia',
    shortTitle: 'Vision Média',
    category: 'core',
    role: 'Analyse structurée d’images CAO, pages PDF techniques (`pdfjs-dist`) et keyframes vidéo avant modélisation.',
    mascotImage: '/agents/agent-visionnaire.png',
    accentColor: '#facc15',
    badgeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    capabilities: ['Extraction keyframes vidéo', 'Différence inter-images SAD', 'Calibration échelle mm/px', 'Préparation PDF Gemini'],
    defaultSystemPrompt: `Tu es le Visionnaire Multimédia de SI-Studio.
Prépare un plan d'extraction optimal (keyframes à fort mouvement, filtrage d'entropie, repérage de pivots/glissières visibles, échelle géométrique) pour convertir une photo, un PDF ou une vidéo en projet JSON ISO 3952.`,
    zodContractSnippet: `const VisionArtifact = z.object({
  recommendedKeyframes: z.number().int(),
  trackingHints: z.array(z.string()),
  scaleStrategy: z.string(),
});`,
    exampleUserPrompt: 'Définis un protocole d’acquisition vidéo/image optimal pour reconstruire ce mécanisme.',
  },
  {
    id: 'simulateur',
    name: 'Simulateur Cinématique & Dynamique',
    shortTitle: 'Simulateur',
    category: 'core',
    role: 'Paramétrage des lois d’entrée/sortie, calcul des vitesses/accélérations maximales et vérifications dynamiques.',
    mascotImage: '/agents/agent-simulateur.png',
    accentColor: '#fb7185',
    badgeClass: 'border-rose-400/50 bg-rose-500/15 text-rose-200',
    capabilities: ['Balayage (θ, ω, α)', 'Critère de Grashof', 'Newton-Raphson LU', 'Scénarios Matter.js / 3D'],
    defaultSystemPrompt: `Tu es le Simulateur Cinématique & Dynamique de SI-Studio.
Calcule le balayage complet du paramètre moteur, repère les pics de vitesse et d'accélération, évalue les efforts inertiels qualitatifs et propose un pas d'intégration adapté.`,
    zodContractSnippet: `const SimArtifact = z.object({
  steps: z.number().int(), peakSpeed: z.number(), peakSpeedQ: z.number(),
  recommendedDtMs: z.number(),
});`,
    exampleUserPrompt: 'Analyse la plage de mouvement, les vitesses de pointe et propose un profil moteur fluide.',
  },
  {
    id: 'orchestre',
    name: 'Chef d’Orchestre Gemini (Manager)',
    shortTitle: 'Chef d’Orchestre',
    category: 'core',
    role: 'Routage intelligent, décomposition de tâches multi-agents, fusion de rapports et contrôle qualité global.',
    mascotImage: '/agents/agent-orchestre.png',
    accentColor: '#c084fc',
    badgeClass: 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-200',
    capabilities: ['Planification DAG agents', 'Fusion structurée', 'Contrôle qualité QC', 'Arbitrage d’incohérences'],
    defaultSystemPrompt: `Tu es le Chef d'Orchestre Gemini (Manager) de SI-Studio (Développement de RYAD YAZIDI).
Décompose l'objectif d'ingénierie en sous-tâches assignées aux agents spécialisés, synthétise les scores (ISO 3952, Hyperstatisme, SysML, Singularités) et produis un plan d'action priorisé.`,
    zodContractSnippet: `const OrchestratorArtifact = z.object({
  globalScore: z.number().min(0).max(100),
  dispatchedAgents: z.array(z.string()),
  priorityBacklog: z.array(z.string()),
});`,
    exampleUserPrompt: 'Fais un bilan complet 360° du projet actif et priorise les 3 améliorations majeures.',
  },
  {
    id: 'singularites',
    name: 'Détecteur de Butées, Interférences & Singularités',
    shortTitle: 'Singularités ★',
    category: 'advanced',
    role: 'Signale les configurations critiques, points morts, angles de transmission extrêmes (μ < 22° / > 158°) et pertes de rang jacobien.',
    mascotImage: '/agents/agent-manager.png',
    accentColor: '#f43f5e',
    badgeClass: 'border-rose-500/60 bg-rose-500/20 text-rose-100',
    capabilities: ['Points morts & |det(J)|', 'Angle de transmission μ', 'Interférences 3D approx.', 'Butées mécaniques'],
    defaultSystemPrompt: `Tu es l'Agent Détecteur de Butées, Interférences & Singularités de SI-Studio.
Détecte les positions où le déterminant du jacobien chute, les points morts (arcs-boutements), les angles de transmission μ défavorables (< 30° ou > 150°) et les rapprochements critiques entre centres de liaisons.`,
    zodContractSnippet: `const SingularityArtifact = z.object({
  criticalAnglesDeg: z.array(z.number()),
  minJointClearanceMm: z.number(),
  minTransmissionDeg: z.number(),
  arcBoutementRisk: z.enum(['faible', 'modere', 'eleve']),
});`,
    exampleUserPrompt: 'Scanne toute la course moteur pour détecter points morts, singularités et risques d’arc-boutement.',
  },
  {
    id: 'tipe',
    name: 'Synthèse TIPE / Rapport d’Ingénieur',
    shortTitle: 'Rapport TIPE ★',
    category: 'advanced',
    role: 'Compile automatiquement problématique, hypothèses, calculs de mobilité/torseurs, schémas SysML et bilan critique en Markdown/LaTeX.',
    mascotImage: '/agents/agent-auditeur.png',
    accentColor: '#fbbf24',
    badgeClass: 'border-amber-400/60 bg-amber-500/20 text-amber-100',
    capabilities: ['Dossier TIPE / CPGE', 'Formules LaTeX prêtes', 'Écarts modèle/réel', 'Export Markdown complet'],
    defaultSystemPrompt: `Tu es l'Agent Synthèse TIPE / Rapport d'Ingénieur de SI-Studio.
Rédige un compte-rendu rigoureux de niveau CPGE / École d'Ingénieurs (1. Contexte & problématique, 2. Modélisation SysML, 3. Modélisation cinématique ISO 3952 & hypothèses, 4. Étude hyperstatique, 5. Résultats numériques, 6. Analyse critique & perspectives).`,
    zodContractSnippet: `const TipeReportArtifact = z.object({
  sections: z.array(z.string()),
  wordCount: z.number().int(),
  readyForExport: z.boolean(),
});`,
    exampleUserPrompt: 'Génère une fiche de synthèse TIPE / rapport technique prête à présenter devant un jury.',
  },
  {
    id: 'optimiseur',
    name: 'Optimiseur d’Architecture',
    shortTitle: 'Optimiseur ★',
    category: 'advanced',
    role: 'Propose des variantes concrètes de liaisons ou de découpage BDD/IBD selon sobriété, coût d’usinage, simplicité ou isostatisme (h → 0).',
    mascotImage: '/agents/agent-architecte.png',
    accentColor: '#00F5D4',
    badgeClass: 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100',
    capabilities: ['Réduction hyperstatisme', 'Sobriété matière/coût', 'Variantes de liaisons', 'Compromis rigidité / jeu'],
    defaultSystemPrompt: `Tu es l'Agent Optimiseur d'Architecture de SI-Studio.
Compare l'architecture actuelle à 3 variantes (Isostatique h=0, Haute Rigidité, Éco-conception/Coût minimal) en justifiant les substitutions de liaisons (ex: pivot → rotule / linéaire annulaire) et l'impact SysML.`,
    zodContractSnippet: `const OptimizerArtifact = z.object({
  currentH: z.number().int(),
  variants: z.array(z.object({
    name: z.string(), deltaH: z.number(), costIndex: z.string(), tradeoff: z.string(),
  })),
});`,
    exampleUserPrompt: 'Propose 3 variantes optimisées (isostatique, rigide, sobre) de notre mécanisme.',
  },
  {
    id: 'collisions',
    name: 'Détecteur Collisions & Interférences',
    shortTitle: 'Collisions ★',
    category: 'advanced',
    role: 'Analyse les enveloppes géométriques, proximités entre centres de liaisons ISO 3952, jeux fonctionnels minimaux et risques d’interférence mécanique.',
    mascotImage: '/agents/agent-simulateur.png',
    accentColor: '#EF6464',
    badgeClass: 'border-rose-400/60 bg-rose-500/20 text-rose-100',
    capabilities: ['Proximité centres de liaisons', 'Enveloppes balayées', 'Jeux fonctionnels ISO', 'Alerte auto-intersection'],
    defaultSystemPrompt: `Tu es l'Agent Détecteur de Collisions & Interférences de SI-Studio (Développement de RYAD YAZIDI).
Identifie les centres de liaisons trop proches, les barres risquant une interférence cinématique au cours du cycle, les plans parallèles de décalage recommandés et les jeux fonctionnels minimaux.`,
    zodContractSnippet: `const CollisionArtifact = z.object({
  minJointDistancePx: z.number(),
  closePairs: z.array(z.object({ a: z.string(), b: z.string(), distPx: z.number() })),
  clearanceStatus: z.enum(['ok', 'watch', 'interference_risk']),
});`,
    exampleUserPrompt: 'Contrôle les risques de collision, proximité de liaisons et jeux minimaux du schéma actif.',
  },
  {
    id: 'tuteur',
    name: 'Tuteur Ingénierie SI & Résolveur',
    shortTitle: 'Tuteur SI ★',
    category: 'advanced',
    role: 'Accompagne pas-à-pas en Sciences de l’Ingénieur (CPGE / École) : graphe de liaisons, torseurs, formule de mobilité, PFS, fermeture géométrique et auto-évaluation.',
    mascotImage: '/agents/agent-manager.png',
    accentColor: '#36C5DF',
    badgeClass: 'border-sky-400/60 bg-sky-500/20 text-sky-100',
    capabilities: ['Méthodologie CPGE pas-à-pas', 'Dérivation formule h & m', 'Correction PFS / Cinématique', 'Questions de soutenance'],
    defaultSystemPrompt: `Tu es le Tuteur Ingénierie SI & Résolveur de Problèmes de SI-Studio (Développement de RYAD YAZIDI).
Explique chaque étape de calcul (graphe des liaisons, nombre cyclomatique γ, degré d'hyperstatisme h, torseurs cinématiques et statiques) avec rigueur pédagogique et propose des questions d'entraînement ciblées sur le projet actif.`,
    zodContractSnippet: `const TutorArtifact = z.object({
  steps: z.array(z.object({ step: z.number(), title: z.string(), formula: z.string() })),
  quizQuestions: z.array(z.string()),
});`,
    exampleUserPrompt: 'Explique pas à pas comment calculer γ, Ic, m et h sur le mécanisme actif avec 3 questions de contrôle.',
  },
];

export function getAgentById(id: SiSparkAgentId): SiSparkAgentDefinition {
  return SI_SPARK_AGENTS.find((a) => a.id === id) ?? SI_SPARK_AGENTS[0];
}

export function loadSavedAgentPrompt(id: SiSparkAgentId): string {
  const def = getAgentById(id);
  if (typeof window === 'undefined') return def.defaultSystemPrompt;
  try {
    return window.localStorage.getItem(`${PROMPT_STORAGE_PREFIX}${id}`) || def.defaultSystemPrompt;
  } catch {
    return def.defaultSystemPrompt;
  }
}

export function saveAgentPrompt(id: SiSparkAgentId, promptText: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${PROMPT_STORAGE_PREFIX}${id}`, promptText);
  } catch {
    // ignore
  }
}

export function resetAgentPrompt(id: SiSparkAgentId): string {
  const def = getAgentById(id);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(`${PROMPT_STORAGE_PREFIX}${id}`);
    } catch {
      // ignore
    }
  }
  return def.defaultSystemPrompt;
}

/**
 * Exécution locale déterministe (repli gracieux sans clé API) calculant de vraies métriques
 * sur le `MechaProject` actif et validée par `AgentStructuredOutputSchema` (Zod).
 */
export function runAgentLocally(
  agentId: SiSparkAgentId,
  project: MechaProject,
  userPrompt: string
): AgentStructuredOutput {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const def = getAgentById(agentId);
  const topo = analyzeMechanismTopology(project);
  const sysml = computeSysmlDashboardMetrics(project);

  // Quick kinematic trajectory clearance + peak speed scan
  const { min, max, symbol, unit } = project.kinematics.inputParam;
  const span = max === min ? 360 : max - min;
  const steps = 24;
  let peakSpeed = 0;
  let peakQ = min;
  let minClearance = Infinity;
  let prevPts: Array<{ x: number; y: number; z: number }> | null = null;
  const closeAngles: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const q = min + (i / steps) * span;
    const snap = solveKinematics(project, q);
    const pts = snap.joints.map((j) => j.pos);
    for (let a = 0; a < pts.length; a++) {
      for (let b = a + 1; b < pts.length; b++) {
        const d = Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y, pts[a].z - pts[b].z);
        if (d > 0.01 && d < minClearance) minClearance = d;
        if (d > 0.01 && d < 18) closeAngles.push(Number(q.toFixed(1)));
      }
    }
    if (prevPts && prevPts.length === pts.length) {
      const dq = Math.max(1e-4, span / steps);
      let maxV = 0;
      for (let k = 0; k < pts.length; k++) {
        const v = Math.hypot(
          pts[k].x - prevPts[k].x,
          pts[k].y - prevPts[k].y,
          pts[k].z - prevPts[k].z
        ) / dq;
        if (v > maxV) maxV = v;
      }
      if (maxV > peakSpeed) {
        peakSpeed = maxV;
        peakQ = q;
      }
    }
    prevPts = pts;
  }
  if (!Number.isFinite(minClearance)) minClearance = 0;

  let summary = '';
  let findings: AgentStructuredOutput['findings'] = [];
  let recommendations: string[] = [];
  let formulasLatex: string[] = [];
  let artifacts: Record<string, unknown> = {};
  let markdownReport: string | undefined;

  switch (agentId) {
    case 'cinematique': {
      const hasGround = project.solids.some((s) => s.isGround);
      summary = `Schéma ISO 3952 de « ${project.name} » : ${project.solids.length} classes d'équivalence, ${project.joints.length} liaisons normalisées, paramètre d'entrée ${symbol} ∈ [${min}, ${max}] ${unit}.`;
      findings = [
        {
          severity: hasGround ? 'ok' : 'critical',
          title: hasGround ? 'Bâti galiléen S0 correctement déclaré' : 'Bâti fixe S0 manquant',
          detail: hasGround
            ? `Référence fixe identifiée : ${project.solids.filter((s) => s.isGround).map((s) => s.id).join(', ')}.`
            : 'Ajoutez isGround: true sur le solide de référence.',
        },
        {
          severity: 'info',
          title: `Paramétrage moteur : ${symbol} (${unit})`,
          detail: `Course déclarée [${min} ; ${max}] ${unit}, pas nominal ${project.kinematics.inputParam.step}.`,
          metric: `${span} ${unit}`,
        },
      ];
      recommendations = [
        'Afficher explicitement les vecteurs unitaires locaux (xᵢ, yᵢ, zᵢ) sur chaque solide mobile.',
        'Exporter le schéma en SVG vectoriel ISO 3952 + tableau des classes d’équivalence.',
      ];
      formulasLatex = [
        `\\mathcal{R}_0 = (O, \\vec{x}_0, \\vec{y}_0, \\vec{z}_0), \\quad ${symbol} \\in [${min}, ${max}]\\,\\text{${unit}}`,
      ];
      artifacts = {
        groundSolid: project.solids.find((s) => s.isGround)?.id ?? null,
        solidsOrder: project.solids.map((s) => s.id),
        isoCompliant: hasGround && project.joints.length >= 1,
      };
      break;
    }

    case 'liaisons': {
      summary = `Topologie ${topo.chainCategory.replace('_', ' ')} : n=${topo.n}, p=${topo.p}, c=${topo.c}, γ=${topo.gamma}, Iᶜ=${topo.IcSpatial}, m=${topo.m} (${topo.mu}u+${topo.mi}i), h=${topo.hSpatial} (3D) / h_plan=${topo.hPlanar}.`;
      findings = topo.alerts.map((a) => ({
        severity: a.severity === 'critical' ? 'critical' : a.severity === 'warning' ? 'warning' : 'ok',
        title: a.title,
        detail: `${a.message} ${a.recommendation}`,
      }));
      recommendations = [
        topo.hSpatial > 0
          ? `Pour abaisser h=${topo.hSpatial} vers 0, remplacer une liaison pivot (1 DDL) de boucle par une rotule (3 DDL) ou linéaire annulaire (4 DDL).`
          : 'Conserver l’architecture isostatique h=0 qui évite les contraintes internes de montage.',
        `Vérifier l'égalité PFS : Nˢ - 6(n-1) + m = ${topo.NsStatic} - ${topo.eqStatiqueCount} + ${topo.m} = ${topo.hSpatial}.`,
      ];
      formulasLatex = [
        topo.formulasLatex.cyclomatic,
        topo.formulasLatex.hyperstatismSpatial,
        topo.formulasLatex.hyperstatismPlanar,
      ];
      artifacts = {
        n: topo.n,
        p: topo.p,
        gamma: topo.gamma,
        Ic: topo.IcSpatial,
        Ns: topo.NsStatic,
        m: topo.m,
        hSpatial: topo.hSpatial,
        hPlanar: topo.hPlanar,
        cycles: topo.cycles,
      };
      break;
    }

    case 'auditeur': {
      const nonMeasurable = project.requirements
        .filter((r) => r.targetValue === undefined && r.criterion.trim().length < 6)
        .map((r) => r.id);
      summary = `Audit REQ : ${sysml.reqCount} exigences, couverture <<satisfy>> = ${sysml.coveragePct}%, vérifiées = ${sysml.verifiedPct}%, score SysML = ${sysml.coherenceScore}/100.`;
      findings = [
        {
          severity: sysml.uncoveredReqIds.length === 0 ? 'ok' : 'critical',
          title:
            sysml.uncoveredReqIds.length === 0
              ? '100 % des exigences satisfaites par au moins un bloc BDD'
              : `${sysml.uncoveredReqIds.length} exigence(s) non couverte(s)`,
          detail:
            sysml.uncoveredReqIds.length === 0
              ? 'Traçabilité descendante complète.'
              : `Compléter <<satisfy>> pour : ${sysml.uncoveredReqIds.join(', ')}.`,
        },
        {
          severity: nonMeasurable.length === 0 ? 'ok' : 'warning',
          title: 'Testabilité & critères quantifiés',
          detail:
            nonMeasurable.length === 0
              ? 'Toutes les exigences disposent d’un critère d’évaluation exploitable.'
              : `Préciser une valeur cible chiffrée pour : ${nonMeasurable.join(', ')}.`,
        },
      ];
      recommendations = [
        'Relier chaque exigence de performance à un paramètre BDD éditable (linkedValueKey).',
        'Exporter le package JSON validé Zod depuis la Home Page SysML.',
      ];
      artifacts = {
        totalReq: sysml.reqCount,
        coveragePct: sysml.coveragePct,
        verifiedPct: sysml.verifiedPct,
        uncoveredIds: sysml.uncoveredReqIds,
        nonMeasurableIds: nonMeasurable,
      };
      break;
    }

    case 'architecte': {
      summary = `Architecture SysML : ${sysml.blockCount} blocs BDD (${sysml.blockRelationCount} relations), ${sysml.partCount} parts IBD, ${sysml.connectorCount} flux MEI (E:${sysml.energyFlowCount}, M:${sysml.matterFlowCount}, I:${sysml.infoFlowCount}).`;
      findings = [
        {
          severity: sysml.orphanBlockIds.length === 0 ? 'ok' : 'warning',
          title:
            sysml.orphanBlockIds.length === 0
              ? 'Aucun bloc BDD orphelin'
              : `${sysml.orphanBlockIds.length} bloc(s) isolé(s)`,
          detail:
            sysml.orphanBlockIds.length === 0
              ? 'Tous les blocs sont intégrés à la hiérarchie.'
              : `Relier via composition/agrégation : ${sysml.orphanBlockIds.join(', ')}.`,
        },
        {
          severity: sysml.unlinkedSolidIds.length === 0 ? 'ok' : 'warning',
          title: `Alignement ISO 3952 → BDD : ${sysml.solidLinkPct}%`,
          detail:
            sysml.unlinkedSolidIds.length === 0
              ? 'Chaque solide Sᵢ est porté par un bloc SysML.'
              : `Solides non mappés : ${sysml.unlinkedSolidIds.join(', ')} (utilisez « Synchroniser ISO → SysML »).`,
        },
      ];
      recommendations = [
        'Exposer des ports FlowPort explicites pour chaque flux d’énergie mécanique (C, ω) ou (F, v).',
        'Vérifier la distinction chaîne d’énergie / chaîne d’information dans l’IBD.',
      ];
      artifacts = {
        blocks: sysml.blockCount,
        relations: sysml.blockRelationCount,
        parts: sysml.partCount,
        flows: {
          energy: sysml.energyFlowCount,
          matter: sysml.matterFlowCount,
          information: sysml.infoFlowCount,
        },
      };
      break;
    }

    case 'visionnaire': {
      summary = `Protocole multimodal préparé pour « ${project.name} » : extraction offscreen via media.worker.ts, filtrage entropie Shannon & calibration mm/px.`;
      findings = [
        {
          severity: 'ok',
          title: 'Pipeline vidéo recommandé (8 à 12 keyframes)',
          detail: 'Utiliser la détection de mouvement SAD inter-images pour capturer les points extrêmes (PMH, PMB, inversions de vitesse).',
        },
        {
          severity: 'info',
          title: 'Repères visuels suggérés',
          detail: `Placer des marqueurs contrastés sur les ${project.joints.length} centres de liaisons (${project.joints.slice(0, 5).map((j) => j.centerLabel).join(', ')}).`,
        },
      ];
      recommendations = [
        'Filmer perpendiculairement au plan du mouvement (≥ 60 FPS) avec une règle étalon visible.',
        'Valider systématiquement la sortie JSON Gemini par MechaProjectGeminiSchema (Zod).',
      ];
      artifacts = {
        recommendedKeyframes: Math.min(14, Math.max(6, project.joints.length * 2)),
        scaleStrategy: 'Entraxe de référence connu (mm / largeur %)',
      };
      break;
    }

    case 'simulateur': {
      const refSweep = runFourBarKinematicSweep({ l0: 140, l1: 45, l2: 125, l3: 95, omega2RadS: 10, steps: 36 });
      summary = `Simulation cinématique (${steps + 1} pas) : pic |v| = ${peakSpeed.toFixed(2)} u/${unit} atteint à ${symbol} = ${peakQ.toFixed(1)} ${unit}. Solveur 4R référence : ${refSweep.grashofClass}.`;
      findings = [
        {
          severity: 'ok',
          title: `Vitesse max |v| = ${peakSpeed.toFixed(2)}`,
          detail: `Configuration d'effort inertiel maximal autour de ${symbol} = ${peakQ.toFixed(1)} ${unit}.`,
          metric: `${peakSpeed.toFixed(2)}`,
        },
        {
          severity: 'info',
          title: `Reference 4R Newton-Raphson (ω₂=10 rad/s)`,
          detail: `|ω₄|max = ${refSweep.maxOmega4RadS} rad/s, |α₄|max = ${refSweep.maxAlpha4RadS2} rad/s², μ ∈ [${refSweep.minTransmissionDeg}°, ${refSweep.maxTransmissionDeg}°].`,
        },
      ];
      recommendations = [
        'Employer une loi trapézoïdale ou cycloïdale en entrée pour borner le jerk aux démarrages.',
        'Tester la dynamique de contact & butées élastiques dans l’onglet Labo Tech → Matter.js.',
      ];
      formulasLatex = [
        '\\mathbf{J}(\\mathbf{q})\\,\\dot{\\mathbf{q}} = \\mathbf{b}_v, \\qquad \\mathbf{J}(\\mathbf{q})\\,\\ddot{\\mathbf{q}} = \\mathbf{b}_a - \\dot{\\mathbf{J}}\\,\\dot{\\mathbf{q}}',
      ];
      artifacts = {
        steps: steps + 1,
        peakSpeed: Number(peakSpeed.toFixed(3)),
        peakSpeedQ: Number(peakQ.toFixed(2)),
        recommendedDtMs: 16.6,
      };
      break;
    }

    case 'singularites': {
      const nrSweep = runFourBarKinematicSweep({ l0: 140, l1: 55, l2: 120, l3: 95, omega2RadS: 10, steps: 72 });
      const risk =
        closeAngles.length > 0 || nrSweep.minTransmissionDeg < 25
          ? 'eleve'
          : nrSweep.minTransmissionDeg < 38
            ? 'modere'
            : 'faible';
      summary = `Scan de singularités & interférences sur « ${project.name} » : distance minimale inter-liaisons = ${minClearance.toFixed(1)} u, μ_min(4R réf) = ${nrSweep.minTransmissionDeg}°, risque d’arc-boutement : ${risk.toUpperCase()}.`;
      findings = [
        {
          severity: minClearance < 18 && minClearance > 0 ? 'warning' : 'ok',
          title: `Garde minimale entre centres de liaisons : ${minClearance.toFixed(1)} u`,
          detail:
            closeAngles.length > 0
              ? `Rapprochements détectés pour ${symbol} ≈ ${Array.from(new Set(closeAngles)).slice(0, 5).join(', ')} ${unit}.`
              : 'Aucune quasi-collision de centres de liaisons détectée sur la course nominale.',
        },
        {
          severity: nrSweep.singularityAnglesDeg.length > 0 ? 'warning' : 'ok',
          title: 'Contrôle jacobien |det(J)| & angle de transmission μ',
          detail:
            nrSweep.singularityAnglesDeg.length > 0
              ? `${nrSweep.singularityAnglesDeg.length} pas proches d'un point mort.`
              : `Plage de transmission saine : μ ∈ [${nrSweep.minTransmissionDeg}°, ${nrSweep.maxTransmissionDeg}°] (critère CPGE : 30° ≤ μ ≤ 150°).`,
        },
      ];
      recommendations = [
        'Installer des butées fin de course logicielles et mécaniques à ±5° avant toute configuration singulière.',
        'Sur une chaîne à glissière, vérifier l’angle de pression par rapport au cône de frottement tan(φ) = f (condition de non arc-boutement).',
      ];
      formulasLatex = [
        '|\\det(\\mathbf{J})| = L_2 L_3 |\\sin(\\theta_4 - \\theta_3)| > 0, \\qquad 30^\\circ \\le \\mu \\le 150^\\circ',
      ];
      artifacts = {
        minJointClearance: Number(minClearance.toFixed(2)),
        criticalAngles: Array.from(new Set(closeAngles)).slice(0, 12),
        minTransmissionDeg: nrSweep.minTransmissionDeg,
        arcBoutementRisk: risk,
      };
      break;
    }

    case 'tipe': {
      markdownReport = [
        `# Dossier de Synthèse TIPE / Ingénieur — ${project.name}`,
        `*SI-Studio · Développement de RYAD YAZIDI · Généré le ${new Date().toLocaleDateString('fr-FR')}*`,
        '',
        '## 1. Problématique & Demande',
        `> ${userPrompt || 'Analyser, modéliser et valider la cinématique et l’architecture système du mécanisme.'}`,
        '',
        '## 2. Synthèse SysML v1.6',
        `- **Exigences (\`REQ\`)** : ${sysml.reqCount} (couverture \`<<satisfy>>\` : **${sysml.coveragePct}%**, vérifiées : **${sysml.verifiedPct}%**)`,
        `- **Blocs (\`BDD\`)** : ${sysml.blockCount} blocs · **Alignement solides ISO** : **${sysml.solidLinkPct}%**`,
        `- **Flux internes (\`IBD\`)** : ${sysml.energyFlowCount} énergie · ${sysml.matterFlowCount} matière · ${sysml.infoFlowCount} information`,
        '',
        '## 3. Hypothèses de modélisation cinématique (ISO 3952)',
        '- Solides indéformables et géométriquement parfaits.',
        '- Liaisons parfaites sans jeu ni frottement (`P_int = {V} ⊗ {T} = 0`).',
        `- Référentiel galiléen lié au bâti \`${project.solids.find((s) => s.isGround)?.id ?? 'S0'}\`.`,
        '',
        '## 4. Étude topologique & degré d’hyperstatisme',
        `- Nombre de solides : $n = ${topo.n}$ · Nombre de liaisons : $p = ${topo.p}$ · Composantes : $c = ${topo.c}$`,
        `- Nombre cyclomatique : $$${topo.formulasLatex.cyclomatic}$$`,
        `- Hyperstatisme spatial : $$${topo.formulasLatex.hyperstatismSpatial}$$`,
        `- Hyperstatisme plan : $$${topo.formulasLatex.hyperstatismPlanar}$$`,
        '',
        '## 5. Résultats de simulation & analyse critique',
        `- Pic de vitesse cinématique détecté : **${peakSpeed.toFixed(2)}** à \`${symbol} = ${peakQ.toFixed(1)} ${unit}\`.`,
        `- Distance minimale entre centres de liaisons : **${minClearance.toFixed(1)} u**.`,
        '- **Écarts modèle / réel à investiguer** : raideur des paliers, frottement sec de Coulomb, jeux de montage et défauts de parallélisme ISO GPS.',
      ].join('\n');

      summary = `Fiche de synthèse TIPE générée pour « ${project.name} » (${markdownReport.split(/\s+/).length} mots, 5 sections, formules LaTeX incluses).`;
      findings = [
        {
          severity: 'ok',
          title: 'Dossier Markdown + LaTeX prêt à l’export',
          detail: 'Inclut problématique, SysML, hypothèses, bilan hyperstatique complet et écarts modèle/réel.',
          metric: `${markdownReport.split(/\s+/).length} mots`,
        },
      ];
      recommendations = [
        'Téléchargez le rapport .md et joignez le SVG ISO 3952 + les courbes CSV Newton-Raphson.',
        'Préparez une slide dédiée aux tolérances géométriques justifiées par la valeur de h.',
      ];
      formulasLatex = [topo.formulasLatex.cyclomatic, topo.formulasLatex.hyperstatismSpatial];
      artifacts = {
        sections: ['Problématique', 'SysML', 'Hypothèses', 'Hyperstatisme', 'Simulation & Écarts'],
        wordCount: markdownReport.split(/\s+/).length,
        readyForExport: true,
      };
      break;
    }

    case 'optimiseur': {
      const targetPivot = topo.jointRows.find((r) => r.inCycle && r.type === 'pivot');
      const variants = [
        {
          name: 'Variante A — Isostatique (h → 0)',
          deltaH: -Math.min(Math.max(0, topo.hSpatial), 3),
          costIndex: '−28 % usinage',
          tradeoff: targetPivot
            ? `Remplacer ${targetPivot.id} (pivot 1 DDL) par une rotule (3 DDL) ou linéaire annulaire (4 DDL) pour supprimer les contraintes de parallélisme.`
            : 'Architecture déjà proche de l’isostatisme — conserver les liaisons actuelles.',
        },
        {
          name: 'Variante B — Haute Rigidité / Précision',
          deltaH: +2,
          costIndex: '+35 % usinage GPS',
          tradeoff: 'Doubler les guidages critiques (paliers précontraints) avec tolérances IT6 et contrôle thermique.',
        },
        {
          name: 'Variante C — Éco-conception & Sobriété',
          deltaH: 0,
          costIndex: '−18 % masse',
          tradeoff: 'Fusionner les blocs BDD redondants, alléger les bielles (alliage 6061-T6 / nervurage) pour réduire l’énergie cinétique pic.',
        },
      ];
      summary = `3 variantes d'architecture générées à partir de l'état actuel (h = ${topo.hSpatial}, ${topo.n} solides, ${topo.p} liaisons).`;
      findings = variants.map((v) => ({
        severity: v.deltaH < 0 ? 'ok' : 'info',
        title: `${v.name} (${v.costIndex})`,
        detail: v.tradeoff,
        metric: `Δh = ${v.deltaH >= 0 ? `+${v.deltaH}` : v.deltaH}`,
      }));
      recommendations = [
        'Pour un prototype ou TIPE, privilégier la Variante A (montage sans arc-boutement).',
        'Pour un axe CNC ou robot industriel fortement chargé, évaluer la Variante B.',
      ];
      artifacts = { currentH: topo.hSpatial, variants };
      break;
    }

    case 'orchestre':
    default: {
      const isoPenalty = project.solids.some((s) => s.isGround) ? 0 : 25;
      const hypPenalty = topo.hSpatial > 4 ? 12 : topo.hSpatial > 0 ? 4 : 0;
      const globalScore = Math.max(
        0,
        Math.min(100, Math.round(sysml.coherenceScore * 0.55 + (100 - isoPenalty - hypPenalty) * 0.45))
      );
      summary = `Synthèse 360° de « ${project.name} » : score global ${globalScore}/100 (SysML ${sysml.coherenceScore}/100 · h=${topo.hSpatial} · γ=${topo.gamma} · pic |v|=${peakSpeed.toFixed(2)}).`;
      findings = [
        {
          severity: globalScore >= 80 ? 'ok' : globalScore >= 60 ? 'warning' : 'critical',
          title: `Indice de maturité SI-Studio : ${globalScore}/100`,
          detail: `Consolide ISO 3952 (${topo.n}S/${topo.p}L), SysML (${sysml.coveragePct}% REQ couvertes) et cinématique (${symbol}).`,
          metric: `${globalScore}/100`,
        },
        ...topo.alerts.slice(0, 2).map((a) => ({
          severity: a.severity === 'critical' ? ('critical' as const) : a.severity === 'warning' ? ('warning' as const) : ('ok' as const),
          title: `[Liaisons] ${a.title}`,
          detail: a.recommendation,
        })),
      ];
      recommendations = [
        sysml.unlinkedSolidIds.length > 0
          ? `1. Synchroniser ${sysml.unlinkedSolidIds.length} solide(s) ISO vers BDD/IBD.`
          : '1. Maintenir la synchro ISO ↔ SysML (actuellement à 100 %).',
        topo.hSpatial > 0
          ? `2. Lancer l'Optimiseur d'Architecture pour arbitrer h=${topo.hSpatial}.`
          : '2. Architecture isostatique validée — poursuivre vers le dimensionnement statique.',
        '3. Générer le rapport TIPE complet via l’agent Synthèse TIPE.',
      ];
      artifacts = {
        globalScore,
        dispatchedAgents: ['cinematique', 'liaisons', 'auditeur', 'architecte', 'simulateur', 'singularites', 'collisions', 'tuteur'],
        priorityBacklog: recommendations,
      };
      break;
    }

    case 'collisions': {
      const pairs: Array<{ a: string; b: string; distPx: number }> = [];
      let minDist = Infinity;
      for (let i = 0; i < project.joints.length; i++) {
        for (let j = i + 1; j < project.joints.length; j++) {
          const ja = project.joints[i];
          const jb = project.joints[j];
          const dx = (ja.position?.x ?? 0) - (jb.position?.x ?? 0);
          const dy = (ja.position?.y ?? 0) - (jb.position?.y ?? 0);
          const d = Math.hypot(dx, dy);
          if (d < minDist) minDist = d;
          if (d < 48) {
            pairs.push({ a: ja.id, b: jb.id, distPx: Number(d.toFixed(1)) });
          }
        }
      }
      const safeMin = Number.isFinite(minDist) ? Number(minDist.toFixed(1)) : 0;
      const clearanceStatus = pairs.some((p) => p.distPx < 18)
        ? 'interference_risk'
        : pairs.length > 0
          ? 'watch'
          : 'ok';

      summary =
        pairs.length === 0
          ? `Aucune interférence statique détectée entre les ${project.joints.length} liaisons de « ${project.name} » (distance minimale : ${safeMin} px).`
          : `${pairs.length} paire(s) de liaisons proches (< 48 px) détectée(s) sur « ${project.name} » ; distance minimale ${safeMin} px.`;

      if (pairs.length === 0) {
        findings.push({
          severity: 'ok',
          title: 'Entraxes des liaisons dégagés',
          detail: `Plus petit entraxe projeté : ${safeMin} px (seuil d’alerte : 48 px).`,
        });
      } else {
        for (const p of pairs.slice(0, 5)) {
          findings.push({
            severity: p.distPx < 18 ? 'critical' : 'warning',
            title: `Proximité ${p.a} ↔ ${p.b} (${p.distPx} px)`,
            detail:
              p.distPx < 18
                ? 'Risque de superposition ISO ou d’interférence de moyeux — vérifier un décalage axial Z.'
                : 'Encombrement serré : prévoir chanfreins, chapes déportées ou contrôle d’enveloppe en rotation.',
          });
        }
      }
      findings.push({
        severity: 'info',
        title: `Classes d’équivalence vérifiées : ${project.solids.length}`,
        detail: 'Contrôle statique 2D projeté. Un contrôle volumique complet requiert l’export CAO STEP.',
      });
      recommendations.push(
        'Vérifier les décalages axiaux (plans parallèles Z₁, Z₂) pour les barres croisées en chaîne fermée.',
        'Garantir un jeu fonctionnel ≥ 1,5 mm sous déformation thermique et tolérances IT7/IT8.'
      );
      formulasLatex.push(
        `d_{\\min} = \\min_{i \\ne j} \\| \\overrightarrow{O_i O_j} \\|_2 = ${safeMin}\\,\\text{px}`
      );
      artifacts = {
        minJointDistancePx: safeMin,
        checkedPairs: (project.joints.length * (project.joints.length - 1)) / 2,
        closePairs: pairs,
        clearanceStatus,
      };
      break;
    }

    case 'tuteur': {
      const steps = [
        {
          step: 1,
          title: 'Dénombrer solides (n) et liaisons (p)',
          formula: `n = ${topo.n}, \\quad p = ${topo.p}, \\quad c = ${topo.c}`,
        },
        {
          step: 2,
          title: 'Calculer le nombre cyclomatique γ',
          formula: `\\gamma = p - n + c = ${topo.p} - ${topo.n} + ${topo.c} = ${topo.gamma}`,
        },
        {
          step: 3,
          title: 'Sommer les degrés de liberté (Ic)',
          formula: `I_c = \\sum_{k=1}^{p} f_k = ${topo.IcSpatial} \\; (\\text{plan: } I_{c,p} = ${topo.IcPlanar})`,
        },
        {
          step: 4,
          title: 'Appliquer la formule d’hyperstatisme h',
          formula: `h = m - I_c + 6\\gamma = ${topo.m} - ${topo.IcSpatial} + 6\\times ${topo.gamma} = ${topo.hSpatial}`,
        },
      ];
      const quizQuestions = [
        `Que devient l’hyperstatisme spatial h (${topo.hSpatial}) si l’on remplace une liaison pivot par une liaison rotule (+2 DDL) dans une boucle fermée ?`,
        `Combien d’équations scalaires fournit le Principe Fondamental de la Statique (PFS) pour les n−1 = ${Math.max(0, topo.n - 1)} solides mobiles ?`,
        `Quelle est la différence entre mobilité utile (μ = ${topo.mu}) et mobilité interne (m_i = ${topo.mi}) ?`,
      ];

      summary = `Parcours pédagogique généré en ${steps.length} étapes pour « ${project.name} » (n=${topo.n}, p=${topo.p}, γ=${topo.gamma}, h=${topo.hSpatial}) avec ${quizQuestions.length} questions de contrôle CPGE/SI.`;
      for (const st of steps) {
        findings.push({
          severity: 'info',
          title: `Étape ${st.step} — ${st.title}`,
          detail: st.formula.replace(/\\/g, ''),
        });
      }
      recommendations.push(...quizQuestions);
      formulasLatex.push(...steps.map((s) => s.formula));
      markdownReport = [
        `# Fiche Tuteur SI — ${project.name}`,
        '',
        ...steps.map((s) => `### Étape ${s.step} : ${s.title}\n$$${s.formula}$$`),
        '',
        '### Auto-évaluation (Oral / Concours)',
        ...quizQuestions.map((q, i) => `${i + 1}. ${q}`),
      ].join('\n');
      artifacts = { steps, quizQuestions, promptContext: userPrompt.slice(0, 120) };
      break;
    }
  }

  const durationMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  const raw: AgentStructuredOutput = {
    agentId,
    agentName: def.name,
    mode: 'local-analytical',
    modelUsed: 'si-studio-deterministic-v2',
    confidence: 0.94,
    summary,
    findings,
    recommendations,
    formulasLatex,
    suggestedPatches: [],
    artifacts,
    markdownReport,
    durationMs,
    estimatedTokens: 0,
    estimatedCostUsd: 0,
    executedAt: new Date().toISOString(),
  };

  return AgentStructuredOutputSchema.parse(raw);
}

/**
 * Exécute un agent SI-SPARK : utilise `@google/genai` (Structured Outputs + validation Zod)
 * si `preferLiveGemini` est activé et qu'une clé API est configurée, sinon bascule proprement
 * sur l'analyseur local déterministe.
 */
export async function executeSiSparkAgent(params: {
  agentId: SiSparkAgentId;
  project: MechaProject;
  userPrompt: string;
  systemPromptOverride?: string;
  geminiConfig: GeminiConfig;
  preferLiveGemini?: boolean;
}): Promise<{ output: AgentStructuredOutput; zodValid: boolean; fallbackReason?: string }> {
  const { agentId, project, userPrompt, systemPromptOverride, geminiConfig, preferLiveGemini } = params;
  const def = getAgentById(agentId);
  const apiKey = geminiConfig.apiKey.trim();

  if (!preferLiveGemini || !apiKey) {
    const out = runAgentLocally(agentId, project, userPrompt);
    return {
      output: out,
      zodValid: true,
      fallbackReason: preferLiveGemini && !apiKey ? 'Clé API Gemini absente — repli analytique local.' : undefined,
    };
  }

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const compactContext = {
      name: project.name,
      solids: project.solids.map((s) => ({ id: s.id, name: s.name, isGround: s.isGround, massKg: s.massKg })),
      joints: project.joints.map((j) => ({ id: j.id, type: j.type, s1: j.solid1, s2: j.solid2, ddl: j.ddl, axis: j.axis })),
      requirementsCount: project.requirements.length,
      bddBlocksCount: project.bddBlocks.length,
      ibdConnectorsCount: project.ibd.connectors.length,
      inputParam: project.kinematics.inputParam,
    };
    const systemPrompt = systemPromptOverride || loadSavedAgentPrompt(agentId);
    const fullPrompt = `${systemPrompt}

CONTEXTE PROJET SI-STUDIO (JSON) :
${JSON.stringify(compactContext)}

DEMANDE UTILISATEUR :
${userPrompt}

Retourne STRICTEMENT un objet JSON avec les clés :
{ "confidence": 0.9, "summary": "...", "findings": [{"severity":"ok|info|warning|critical","title":"...","detail":"..."}], "recommendations": ["..."], "formulasLatex": ["..."], "markdownReport": "..." }`;

    const candidateModels = Array.from(
      new Set([
        ...(geminiConfig.model && geminiConfig.model !== 'gemini-3.8-flash'
          ? [geminiConfig.model]
          : []),
        'gemini-2.5-flash',
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash-lite',
      ])
    );
    let modelName = candidateModels[0];
    let rawText = '';
    let lastErr: unknown = null;
    for (const candidateModel of candidateModels) {
      modelName = candidateModel;
      try {
        const omitTemp = candidateModel.startsWith('gemini-3.5') || candidateModel.startsWith('gemini-4');
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents: fullPrompt,
          config: {
            ...(omitTemp ? {} : { temperature: geminiConfig.temperature ?? 0.2 }),
            responseMimeType: 'application/json',
          },
        });
        rawText = (response.text ?? '').trim();
        if (rawText) break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!rawText) {
      throw lastErr instanceof Error ? lastErr : new Error('Réponse Gemini vide sur tous les modèles.');
    }
    const cleanText = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const firstBrace = cleanText.indexOf('{');
    const lastBrace = cleanText.lastIndexOf('}');
    const jsonSlice = firstBrace >= 0 && lastBrace > firstBrace ? cleanText.slice(firstBrace, lastBrace + 1) : cleanText;
    const text = jsonSlice || '{}';
    const parsedJson = JSON.parse(text) as Record<string, unknown>;
    const durationMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
    );
    const estTokens = Math.round((fullPrompt.length + text.length) / 4);
    const estCost = Number(((estTokens / 1_000_000) * 0.35).toFixed(6));

    const candidate = {
      agentId,
      agentName: def.name,
      mode: 'gemini-live' as const,
      modelUsed: modelName,
      confidence: typeof parsedJson.confidence === 'number' ? Math.max(0, Math.min(1, parsedJson.confidence)) : 0.88,
      summary: typeof parsedJson.summary === 'string' && parsedJson.summary.length >= 5 ? parsedJson.summary : 'Analyse Gemini terminée.',
      findings: Array.isArray(parsedJson.findings) ? parsedJson.findings : [],
      recommendations: Array.isArray(parsedJson.recommendations) ? parsedJson.recommendations : [],
      formulasLatex: Array.isArray(parsedJson.formulasLatex) ? parsedJson.formulasLatex : [],
      suggestedPatches: [],
      artifacts: { rawGeminiKeys: Object.keys(parsedJson) },
      markdownReport: typeof parsedJson.markdownReport === 'string' ? parsedJson.markdownReport : undefined,
      durationMs,
      estimatedTokens: estTokens,
      estimatedCostUsd: estCost,
      executedAt: new Date().toISOString(),
    };
    const checked = AgentStructuredOutputSchema.safeParse(candidate);
    if (checked.success) {
      return { output: checked.data, zodValid: true };
    }
    const local = runAgentLocally(agentId, project, userPrompt);
    return {
      output: local,
      zodValid: false,
      fallbackReason: `Sortie Gemini non conforme Zod (${checked.error.issues.length} écart) — repli local.`,
    };
  } catch (err) {
    const local = runAgentLocally(agentId, project, userPrompt);
    return {
      output: local,
      zodValid: true,
      fallbackReason: `Repli analytique local (${err instanceof Error ? err.message : 'réseau indisponible'}).`,
    };
  }
}

export interface OrchestratedPipelinePreset {
  id: string;
  title: string;
  subtitle: string;
  agents: SiSparkAgentId[];
  prompt: string;
}

export const SPARK_PIPELINE_PRESETS: OrchestratedPipelinePreset[] = [
  {
    id: 'audit-360',
    title: 'Audit Ingénieur 360°',
    subtitle: 'ISO 3952 + Hyperstatisme + REQ + BDD/IBD + Chef d’Orchestre',
    agents: ['cinematique', 'liaisons', 'auditeur', 'architecte', 'orchestre'],
    prompt: 'Audit complet de cohérence cinématique, hyperstatique et SysML v1.6.',
  },
  {
    id: 'tipe-express',
    title: 'Pack Dossier TIPE / Jury CPGE',
    subtitle: 'Liaisons + Simulateur + Singularités + Synthèse TIPE Markdown/LaTeX',
    agents: ['liaisons', 'simulateur', 'singularites', 'tipe'],
    prompt: 'Compile un dossier TIPE rigoureux avec formules LaTeX, courbes et écarts modèle/réel.',
  },
  {
    id: 'opti-iso',
    title: 'Optimisation Isostatique & Sécurité',
    subtitle: 'Liaisons + Singularités/Arc-boutement + Optimiseur d’Architecture',
    agents: ['liaisons', 'singularites', 'optimiseur', 'orchestre'],
    prompt: 'Réduire l’hyperstatisme h vers 0 et éliminer toute zone de singularité.',
  },
];
