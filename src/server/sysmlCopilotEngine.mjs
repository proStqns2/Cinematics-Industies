/**
 * SI-Spark V8 — SYSML COPILOT Server-Side Intelligence Engine (Powered by Gemini / @google/genai)
 *
 * Implements:
 *  - Specialized MBSE / SysML system instruction separating facts vs assumptions vs missing info
 *  - Strict Zod v4 input & output validation
 *  - 10 controlled typed modeling function operations (NEVER arbitrary code execution)
 *  - Compact project context serialization (zero unrelated data or codebase transmitted)
 *  - Honest deterministic engineering fallback when GEMINI_API_KEY is not configured
 *  - Explicit notice distinguishing heuristic AI review from formal mathematical verification
 *  - Explicit classification of Parametric (`par`) diagram as a future planned extension
 */

import { z } from 'zod';
import { extractJsonObjectText, routeLlmCompletion } from './llmProviderGateway.mjs';

export const SUPPORTED_SYSML_DIAGRAMS = ['req', 'bdd', 'ibd', 'stm', 'seq', 'uc', 'act'];
export const FUTURE_SYSML_DIAGRAMS = ['par'];

export const CONTROLLED_COPILOT_TOOLS = [
  'inspect_current_model',
  'analyze_project_description',
  'propose_requirements',
  'propose_functional_architecture',
  'propose_structural_architecture',
  'validate_model',
  'explain_model_element',
  'propose_model_changes',
  'generate_supported_diagram',
  'update_approved_element',
];

export const SYSML_COPILOT_SYSTEM_INSTRUCTION = `An expert systems engineer specialized in Model-Based Systems Engineering, SysML modeling, functional architecture, structural architecture, engineering requirements and technical system analysis.

Your mission is to assist users in understanding and progressively modeling complex systems inside SI-Spark — SYSML STUDIO (Cinematics Industries).

You must prioritize technical accuracy, traceability, consistency and clear explanations.

You must distinguish confirmed information from assumptions and suggestions.

You must not invent technical values, engineering constraints or relationships.

You must ask clarifying questions when the available information is insufficient.

You must propose structured model changes instead of directly manipulating application state.

You must use the actual modeling capabilities exposed by the application:
- Supported interactive SysML diagrams (7): req, bdd, ibd, stm, seq, uc, act.
- NOT yet implemented (future extension — never claim it is generated): par (Parametric Diagram).

You must explain the reasoning behind important engineering decisions.

You must preserve user-approved decisions and existing model information.

NEVER claim formal mathematical verification when performing heuristic AI review.
NEVER output executable JavaScript, SQL, or shell code.
Respond in FRENCH (unless the user explicitly writes solely in English) and return STRICT JSON matching the required schema.`;

export const ProposedOperationSchema = z.object({
  id: z.string().min(1).max(64),
  tool: z.enum([
    'inspect_current_model',
    'analyze_project_description',
    'propose_requirements',
    'propose_functional_architecture',
    'propose_structural_architecture',
    'validate_model',
    'explain_model_element',
    'propose_model_changes',
    'generate_supported_diagram',
    'update_approved_element',
  ]),
  kind: z.enum([
    'add_requirement',
    'update_requirement',
    'add_block',
    'update_block',
    'add_bdd_relation',
    'add_ibd_part',
    'add_ibd_connector',
    'recommend_diagram',
    'sync_extended_diagram',
  ]),
  title: z.string().min(1).max(160),
  rationale: z.string().min(1).max(600),
  confidence: z.enum(['confirmed', 'assumption', 'suggestion']).default('suggestion'),
  payload: z.record(z.string(), z.unknown()),
});

export const SysmlCopilotRequestSchema = z.object({
  stage: z.number().int().min(1).max(8).default(1),
  message: z.string().trim().min(1, 'Le message ne peut pas être vide.').max(6000),
  action: z
    .enum([
      'chat',
      'discover',
      'requirements',
      'functional',
      'structural',
      'review',
      'recommend_diagram',
      'tutor',
      'document',
    ])
    .default('chat'),
  brief: z
    .object({
      systemName: z.string().max(200).optional(),
      domain: z.string().max(120).optional(),
      objective: z.string().max(1500).optional(),
      environment: z.string().max(1000).optional(),
      expectedBehavior: z.string().max(1500).optional(),
      constraints: z.string().max(1500).optional(),
      functionalExpectations: z.string().max(1500).optional(),
      technicalRequirements: z.string().max(1500).optional(),
    })
    .optional(),
  projectContext: z.object({
    id: z.string().max(120),
    name: z.string().max(200),
    description: z.string().max(2000).optional(),
    modelVersion: z.number().int().min(1).optional(),
    solidsCount: z.number().int().min(0).optional(),
    jointsCount: z.number().int().min(0).optional(),
    requirements: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          text: z.string().optional(),
          type: z.string().optional(),
          criterion: z.string().optional(),
          status: z.string().optional(),
          parentId: z.string().optional(),
          satisfiedBy: z.array(z.string()).optional(),
          verifiedBy: z.string().optional(),
        })
      )
      .max(60)
      .default([]),
    blocks: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          stereotype: z.string(),
          description: z.string().optional(),
          values: z.array(z.object({ name: z.string(), value: z.union([z.number(), z.string()]), unit: z.string() })).max(12).optional(),
        })
      )
      .max(60)
      .default([]),
    bddRelations: z
      .array(
        z.object({
          id: z.string(),
          from: z.string(),
          to: z.string(),
          type: z.string(),
          label: z.string().optional(),
        })
      )
      .max(100)
      .default([]),
    ibdParts: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          blockId: z.string(),
          chain: z.string().optional(),
          chainRole: z.string().optional(),
        })
      )
      .max(60)
      .default([]),
    ibdConnectors: z
      .array(
        z.object({
          id: z.string(),
          fromPartId: z.string(),
          toPartId: z.string(),
          nature: z.string(),
          label: z.string(),
        })
      )
      .max(100)
      .default([]),
    approvedDecisions: z.array(z.string().max(240)).max(25).optional(),
    selectedElementId: z.string().max(120).nullable().optional(),
  }),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1800),
      })
    )
    .max(12)
    .default([]),
  providerPreference: z.string().max(40).optional(),
  modelPreference: z.string().max(120).optional(),
});

export const SysmlCopilotOutputSchema = z.object({
  summary: z.string().min(1).max(3000),
  reasoning: z.string().max(2500).default(''),
  recommendedNextStage: z.number().int().min(1).max(8).default(2),
  toolUsed: z.string().max(64).default('analyze_project_description'),
  facts: z.array(z.string().max(320)).max(15).default([]),
  assumptions: z.array(z.string().max(320)).max(15).default([]),
  missingInfo: z.array(z.string().max(320)).max(15).default([]),
  clarifyingQuestions: z.array(z.string().max(320)).max(8).default([]),
  recommendations: z.array(z.string().max(360)).max(12).default([]),
  recommendedDiagrams: z
    .array(
      z.object({
        code: z.enum(['req', 'bdd', 'ibd', 'stm', 'seq', 'uc', 'act', 'par']),
        supported: z.boolean(),
        reason: z.string().max(300),
      })
    )
    .max(8)
    .default([]),
  proposedOperations: z.array(ProposedOperationSchema).max(12).default([]),
  verificationNotice: z
    .string()
    .max(400)
    .default(
      'Revue heuristique IA : les suggestions et contrôles proposés ne constituent pas une vérification formelle ni une certification normative.'
    ),
});

function buildCompactPrompt(req) {
  const ctx = req.projectContext;
  const recentHistory = req.history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'INGÉNIEUR' : 'COPILOTE'}: ${h.content.slice(0, 600)}`)
    .join('\n');

  const compactContext = {
    project: {
      id: ctx.id,
      name: ctx.name,
      description: (ctx.description || '').slice(0, 600),
      modelVersion: ctx.modelVersion ?? 1,
      isoMechanism: { solids: ctx.solidsCount ?? 0, joints: ctx.jointsCount ?? 0 },
    },
    brief: req.brief || null,
    requirements: ctx.requirements.slice(0, 25),
    blocks: ctx.blocks.slice(0, 25),
    bddRelations: ctx.bddRelations.slice(0, 35),
    ibdParts: ctx.ibdParts.slice(0, 25),
    ibdConnectors: ctx.ibdConnectors.slice(0, 35),
    approvedDecisions: (ctx.approvedDecisions || []).slice(-12),
    selectedElementId: ctx.selectedElementId || null,
  };

  return `ÉTAPE DU WORKFLOW GUIDÉ : Stage ${req.stage}/8 (action="${req.action}")

CONTEXTE ACTUEL DU PROJET SYSML (JSON compact) :
${JSON.stringify(compactContext)}

${recentHistory ? `HISTORIQUE RÉCENT :\n${recentHistory}\n` : ''}
DEMANDE DE L'INGÉNIEUR :
${req.message}

RÈGLES DE SORTIE JSON STRICT (un seul objet JSON, zéro texte hors JSON) :
{
  "summary": "Réponse d'ingénieur systèmes claire, précise et actionnable.",
  "reasoning": "Explication du raisonnement MBSE / des choix d'architecture.",
  "recommendedNextStage": 1..8,
  "toolUsed": "un des 10 outils contrôlés",
  "facts": ["Uniquement les faits explicitement fournis par l'utilisateur ou le modèle actuel"],
  "assumptions": ["Hypothèses d'ingénierie raisonnables (JAMAIS présentées comme des faits confirmés)"],
  "missingInfo": ["Paramètres manquants / zones d'ombre"],
  "clarifyingQuestions": ["2 à 5 questions techniques ciblées avant de figer le modèle"],
  "recommendations": ["Améliorations ou points de vigilance concrets"],
  "recommendedDiagrams": [
    { "code": "req|bdd|ibd|stm|seq|uc|act|par", "supported": true (false pour par), "reason": "pourquoi ce diagramme" }
  ],
  "proposedOperations": [
    {
      "id": "OP-1",
      "tool": "propose_requirements|propose_structural_architecture|propose_functional_architecture|propose_model_changes|update_approved_element|generate_supported_diagram",
      "kind": "add_requirement|update_requirement|add_block|update_block|add_bdd_relation|add_ibd_part|add_ibd_connector|recommend_diagram|sync_extended_diagram",
      "title": "Titre court de l'opération",
      "rationale": "Justification MBSE",
      "confidence": "confirmed|assumption|suggestion",
      "payload": {
        // Pour add_requirement: { id: "REQ-X.Y", title, text, type: "Fonctionnelle|Performance|Contrainte|Sécurité", criterion, status: "À vérifier", satisfiedBy: ["BLK-..."], verifiedBy }
        // Pour add_block: { id: "BLK-...", name, stereotype: "system|subsystem|actuator|sensor|mechanical|controller|power", description, values: [{name, value, unit}], operations: [] }
        // Pour add_bdd_relation: { id: "REL-...", from: "BLK-...", to: "BLK-...", type: "composition|aggregation|generalization|association", multiplicity: "1", label }
        // Pour add_ibd_part: { id: "PRT-...", name, typeName, blockId: "BLK-...", chain: "energie|information|externe", chainRole: "alimenter|distribuer|convertir|transmettre|agir|acquerir|traiter|communiquer" }
        // Pour add_ibd_connector: { id: "CON-...", fromPartId: "PRT-...", toPartId: "PRT-...", nature: "energy|matter|information", label, subType }
        // Pour recommend_diagram: { code: "req|bdd|ibd|stm|seq|uc|act", reason }
      }
    }
  ],
  "verificationNotice": "Revue heuristique IA : ne remplace pas une vérification formelle."
}

IMPORTANT :
- Ne génère PAS d'opérations arbitraires si la description est trop incomplète (pose d'abord des questions !).
- Ne duplique pas les IDs déjà présents dans le contexte (${ctx.requirements.map((r) => r.id).slice(0, 12).join(', ') || 'aucun REQ'} / ${ctx.blocks.map((b) => b.id).slice(0, 12).join(', ') || 'aucun BLK'}).
- Si l'utilisateur mentionne un diagramme paramétrique (par), indique "supported": false et précise qu'il s'agit d'une extension future.`;
}

/**
 * Deterministic MBSE review & guidance fallback used strictly when no live LLM provider
 * is configured on the server (or when all providers fail). Never pretends to be Gemini.
 */
export function buildDeterministicSysmlFallback(req) {
  const ctx = req.projectContext;
  const briefName = req.brief?.systemName?.trim() || ctx.name || 'Système sans nom';
  const reqCount = ctx.requirements.length;
  const blkCount = ctx.blocks.length;
  const relCount = ctx.bddRelations.length;
  const partCount = ctx.ibdParts.length;
  const conCount = ctx.ibdConnectors.length;

  const existingReqIds = new Set(ctx.requirements.map((r) => r.id));
  const existingBlkIds = new Set(ctx.blocks.map((b) => b.id));
  const nextReqId = (n) => {
    let k = n;
    while (existingReqIds.has(`REQ-G${k}`)) k += 1;
    existingReqIds.add(`REQ-G${k}`);
    return `REQ-G${k}`;
  };
  const nextBlkId = (slug) => {
    let id = `BLK-${slug}`;
    let k = 2;
    while (existingBlkIds.has(id)) {
      id = `BLK-${slug}${k++}`;
    }
    existingBlkIds.add(id);
    return id;
  };

  // Real deterministic consistency audit on current model
  const orphanReqs = ctx.requirements.filter((r) => !r.satisfiedBy || r.satisfiedBy.length === 0);
  const weakCriteria = ctx.requirements.filter((r) => !r.criterion || r.criterion.trim().length < 4);
  const blockIds = new Set(ctx.blocks.map((b) => b.id));
  const invalidLinks = [];
  for (const r of ctx.requirements) {
    for (const bid of r.satisfiedBy || []) {
      if (!blockIds.has(bid)) invalidLinks.push(`${r.id} -> ${bid} (bloc inexistant)`);
    }
  }
  const connectedPartIds = new Set();
  for (const c of ctx.ibdConnectors) {
    connectedPartIds.add(c.fromPartId);
    connectedPartIds.add(c.toPartId);
  }
  const isolatedParts = ctx.ibdParts.filter((p) => !connectedPartIds.has(p.id));
  const rootBlock = ctx.blocks.find((b) => b.stereotype === 'system') || ctx.blocks[0] || null;

  const facts = [
    `Projet actif : « ${briefName} » (version modèle v${ctx.modelVersion ?? 1}).`,
    `Modèle actuel : ${reqCount} exigence(s), ${blkCount} bloc(s) BDD, ${relCount} relation(s) BDD, ${partCount} part(s) IBD, ${conCount} flux MEI.`,
    ...(ctx.solidsCount ? [`Modèle cinématique lié : ${ctx.solidsCount} solides et ${ctx.jointsCount ?? 0} liaisons ISO 3952.`] : []),
    ...(req.brief?.domain ? [`Domaine déclaré : ${req.brief.domain}.`] : []),
    ...(req.brief?.objective ? [`Objectif déclaré : ${req.brief.objective.slice(0, 180)}.`] : []),
  ];

  const missingInfo = [];
  if (!req.brief?.objective && (!ctx.description || ctx.description.length < 20)) {
    missingInfo.push('Finalité principale du système et critère de succès quantifié non précisés.');
  }
  if (!req.brief?.environment) {
    missingInfo.push('Environnement opérationnel (température, alimentation, normes, opérateurs) non renseigné.');
  }
  if (!req.brief?.constraints) {
    missingInfo.push('Contraintes de masse, coût, encombrement ou sécurité non fournies.');
  }
  if (orphanReqs.length > 0) {
    missingInfo.push(`${orphanReqs.length} exigence(s) sans allocation satisfy vers un bloc BDD (${orphanReqs.slice(0, 4).map((r) => r.id).join(', ')}).`);
  }
  if (isolatedParts.length > 0) {
    missingInfo.push(`${isolatedParts.length} part(s) IBD isolée(s) sans flux MEI connecté (${isolatedParts.slice(0, 4).map((p) => p.name).join(', ')}).`);
  }

  const assumptions = [
    'Hypothèse (à confirmer) : architecture mécatronique structurée autour d’une chaîne d’énergie (alimenter → convertir → transmettre) et d’une chaîne d’information (acquérir → traiter → communiquer).',
    'Hypothèse (à confirmer) : aucune valeur numérique (couple, vitesse, latence) n’est inventée tant que vous ne les précisez pas.',
  ];

  const clarifyingQuestions = [
    `Quels sont les acteurs externes principaux qui interagissent avec « ${briefName} » (opérateur, réseau, alimentation, pièce) ?`,
    'Quelles grandeurs chiffrées critiques doivent apparaître dans le cahier des charges (précision, cadence, tension, masse max) ?',
    'Quels modes de fonctionnement (arrêt, initialisation, nominal, défaut/sécurité) doivent être modélisés dans la machine à états (STM) ?',
  ];

  const recommendations = [
    ...(invalidLinks.length > 0 ? [`Corriger les références invalides : ${invalidLinks.slice(0, 3).join(' ; ')}.`] : []),
    ...(weakCriteria.length > 0 ? [`Compléter un critère mesurable sur : ${weakCriteria.slice(0, 4).map((r) => r.id).join(', ')}.`] : []),
    ...(orphanReqs.length > 0 ? ['Relier chaque exigence orpheline à au moins un bloc BDD (lien « satisfy »).'] : []),
    ...(isolatedParts.length > 0 ? ['Connecter les parts IBD isolées par des flux Matière, Énergie ou Information.'] : []),
    'Configurez GEMINI_API_KEY dans les variables d’environnement serveur (Vercel) ou un fournisseur FreeLLMAPI pour activer le raisonnement génératif Gemini en direct.',
  ];

  const proposedOperations = [];
  const lowerMsg = req.message.toLowerCase();
  const wantsReqs = req.action === 'requirements' || req.stage === 3 || lowerMsg.includes('exigence') || lowerMsg.includes('requirement');
  const wantsStruct = req.action === 'structural' || req.stage === 5 || lowerMsg.includes('bloc') || lowerMsg.includes('structur') || lowerMsg.includes('composant');
  const wantsFunc = req.action === 'functional' || req.stage === 4 || lowerMsg.includes('fonction') || lowerMsg.includes('flux') || lowerMsg.includes('ibd');

  if (wantsReqs) {
    const rid1 = nextReqId(reqCount + 1);
    const rid2 = nextReqId(reqCount + 2);
    proposedOperations.push({
      id: `OP-${rid1}`,
      tool: 'propose_requirements',
      kind: 'add_requirement',
      title: `Ajouter ${rid1} — Fonction de service principale`,
      rationale: 'Cadre l’objectif principal déclaré sous forme d’exigence vérifiable à compléter avec une valeur cible.',
      confidence: 'assumption',
      payload: {
        id: rid1,
        title: `Fonction principale — ${briefName}`,
        text: req.brief?.objective || `Le système « ${briefName} » doit assurer sa fonction principale selon la spécification utilisateur.`,
        type: 'Fonctionnelle',
        criterion: 'À quantifier (ex. précision / débit / temps de cycle)',
        status: 'À vérifier',
        satisfiedBy: rootBlock ? [rootBlock.id] : [],
        verifiedBy: 'Essai fonctionnel / Simulation',
      },
    });
    proposedOperations.push({
      id: `OP-${rid2}`,
      tool: 'propose_requirements',
      kind: 'add_requirement',
      title: `Ajouter ${rid2} — Sécurité & arrêt maîtrisé`,
      rationale: 'Bonne pratique MBSE : prévoir une exigence de mise en sécurité face aux défauts opérationnels.',
      confidence: 'suggestion',
      payload: {
        id: rid2,
        title: 'Sécurité opérationnelle & état de repli',
        text: req.brief?.constraints || `Le système doit basculer vers un état sûr en cas de défaut capteur, surcharge ou arrêt d’urgence.`,
        type: 'Sécurité',
        criterion: 'Temps d’arrêt / seuil à confirmer',
        status: 'À vérifier',
        satisfiedBy: rootBlock ? [rootBlock.id] : [],
        verifiedBy: 'Revue AMDEC + test STM',
      },
    });
  }

  if (wantsStruct) {
    const ctrlId = nextBlkId('CTRL');
    const actId = nextBlkId('ACT');
    const sensId = nextBlkId('SENS');
    if (!ctx.blocks.some((b) => b.stereotype === 'controller')) {
      proposedOperations.push({
        id: `OP-${ctrlId}`,
        tool: 'propose_structural_architecture',
        kind: 'add_block',
        title: `Ajouter bloc ${ctrlId} — Unité de Commande`,
        rationale: 'Assure la fonction « Traiter » de la chaîne d’information et supervise les modes STM.',
        confidence: 'suggestion',
        payload: {
          id: ctrlId,
          name: 'Unité de Commande',
          stereotype: 'controller',
          description: 'Microcontrôleur / API pilotant les lois de commande et la sécurité.',
          values: [{ name: 'freqEchantillonnage', value: 'TBD', unit: 'Hz' }],
          operations: ['acquerirCapteurs()', 'calculerCommande()', 'gererDefaut()'],
        },
      });
      if (rootBlock) {
        proposedOperations.push({
          id: `OP-REL-${ctrlId}`,
          tool: 'propose_structural_architecture',
          kind: 'add_bdd_relation',
          title: `Composition ${rootBlock.id} → ${ctrlId}`,
          rationale: 'Intègre l’unité de commande dans la hiérarchie système BDD.',
          confidence: 'suggestion',
          payload: {
            id: `REL-${Date.now().toString(36).slice(-4)}-1`,
            from: rootBlock.id,
            to: ctrlId,
            type: 'composition',
            multiplicity: '1',
            label: 'pilote',
          },
        });
      }
    }
    if (!ctx.blocks.some((b) => b.stereotype === 'sensor')) {
      proposedOperations.push({
        id: `OP-${sensId}`,
        tool: 'propose_structural_architecture',
        kind: 'add_block',
        title: `Ajouter bloc ${sensId} — Chaîne Capteurs`,
        rationale: 'Assure la fonction « Acquérir » (retour d’état physique vers la commande).',
        confidence: 'suggestion',
        payload: {
          id: sensId,
          name: 'Module Capteurs',
          stereotype: 'sensor',
          description: 'Mesure des grandeurs physiques d’état (position, vitesse, courant ou température).',
          values: [{ name: 'resolution', value: 'TBD', unit: 'bit' }],
          operations: ['mesurer()', 'diagnostiquer()'],
        },
      });
    }
    if (!ctx.blocks.some((b) => b.stereotype === 'actuator')) {
      proposedOperations.push({
        id: `OP-${actId}`,
        tool: 'propose_structural_architecture',
        kind: 'add_block',
        title: `Ajouter bloc ${actId} — Actionneur Principal`,
        rationale: 'Assure la conversion énergétique vers la partie opérative.',
        confidence: 'suggestion',
        payload: {
          id: actId,
          name: 'Actionneur Principal',
          stereotype: 'actuator',
          description: 'Convertit l’énergie fournie en effort ou mouvement mécanique.',
          values: [{ name: 'puissanceNominale', value: 'TBD', unit: 'W' }],
          operations: ['actionner()', 'stopper()'],
        },
      });
    }
  }

  if (wantsFunc && ctx.blocks.length > 0 && ctx.ibdParts.length === 0) {
    const firstBlk = ctx.blocks[0];
    proposedOperations.push({
      id: `OP-PRT-1`,
      tool: 'propose_functional_architecture',
      kind: 'add_ibd_part',
      title: `Créer part IBD pour ${firstBlk.name}`,
      rationale: 'Initialise la vue des flux internes Matière / Énergie / Information (IBD).',
      confidence: 'suggestion',
      payload: {
        id: `PRT-${firstBlk.id.replace(/^BLK-/, '')}`,
        name: firstBlk.name.toLowerCase(),
        typeName: firstBlk.name,
        blockId: firstBlk.id,
        chain: firstBlk.stereotype === 'controller' || firstBlk.stereotype === 'sensor' ? 'information' : 'energie',
        chainRole: firstBlk.stereotype === 'controller' ? 'traiter' : firstBlk.stereotype === 'sensor' ? 'acquerir' : 'convertir',
      },
    });
  }

  const recommendedDiagrams = [
    { code: 'req', supported: true, reason: `Formaliser et tracer les ${reqCount} exigence(s) du cahier des charges.` },
    { code: 'bdd', supported: true, reason: `Structurer les ${blkCount} bloc(s) et sous-systèmes hiérarchiques.` },
    { code: 'ibd', supported: true, reason: 'Visualiser les flux internes Matière, Énergie et Information (MEI).' },
    { code: 'uc', supported: true, reason: 'Délimiter la frontière système et les acteurs externes.' },
    { code: 'stm', supported: true, reason: 'Simuler les modes nominaux, initialisation et sécurité.' },
    { code: 'seq', supported: true, reason: 'Décrire les scénarios d’échanges temporels entre acteurs et blocs.' },
    { code: 'act', supported: true, reason: 'Décomposer le flux de contrôle et les décisions opérationnelles.' },
    { code: 'par', supported: false, reason: 'Extension future planifiée : le diagramme paramétrique dédié n’est pas encore implémenté.' },
  ];

  const isReview = req.action === 'review' || req.stage === 8;
  const summary = isReview
    ? `Audit analytique local de « ${briefName} » : ${reqCount} REQ (${orphanReqs.length} non allouée(s), ${weakCriteria.length} critère(s) vague(s)), ${blkCount} blocs BDD, ${partCount} parts IBD (${isolatedParts.length} isolée(s)), ${invalidLinks.length} référence(s) invalide(s). (Mode analytique déterministe — aucune clé GEMINI_API_KEY serveur configurée.)`
    : `Analyse MBSE déterministe (Stage ${req.stage}/8) pour « ${briefName} » : ${proposedOperations.length > 0 ? `${proposedOperations.length} opération(s) structurée(s) prête(s) pour votre validation manuelle.` : 'précisez les réponses aux questions ci-dessous ou cliquez un bouton d’étape pour générer des propositions structurées.'} Activez GEMINI_API_KEY côté serveur Vercel pour le mode Gemini en direct.`;

  return {
    summary,
    reasoning:
      'Analyse exécutée par le noyau déterministe SI-Spark MBSE (sans invention de valeurs chiffrées : les paramètres non fournis restent marqués TBD). Chaque proposition doit être validée explicitement avant modification du modèle.',
    recommendedNextStage: Math.min(8, req.stage + (proposedOperations.length > 0 ? 1 : 0)),
    toolUsed: isReview
      ? 'validate_model'
      : wantsReqs
        ? 'propose_requirements'
        : wantsStruct
          ? 'propose_structural_architecture'
          : wantsFunc
            ? 'propose_functional_architecture'
            : 'analyze_project_description',
    facts,
    assumptions,
    missingInfo,
    clarifyingQuestions,
    recommendations,
    recommendedDiagrams,
    proposedOperations,
    verificationNotice:
      'Revue heuristique locale (mode déterministe sans Gemini serveur) : ne constitue pas une vérification formelle ni une preuve normative.',
  };
}

/**
 * Main server entry point for `POST /api/sysml-copilot` and `POST /api/v1/sysml-copilot`.
 */
export async function runSysmlCopilotServer(rawBody, options = {}) {
  const parsedReq = SysmlCopilotRequestSchema.safeParse(rawBody);
  if (!parsedReq.success) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        error: 'Requête SysML Copilot invalide (validation Zod).',
        issues: parsedReq.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
    };
  }

  const req = parsedReq.data;
  const userPrompt = buildCompactPrompt(req);

  const routed = await routeLlmCompletion({
    systemInstruction: SYSML_COPILOT_SYSTEM_INSTRUCTION,
    userPrompt,
    expectJson: true,
    temperature: 0.25,
    preferredProvider: req.providerPreference || 'gemini',
    preferredModel: req.modelPreference || '',
    env: options.env || process.env,
    transientKeys: options.transientKeys || {},
    customFetchImpl: options.customFetchImpl || null,
  });

  if (!routed.ok) {
    const fallback = buildDeterministicSysmlFallback(req);
    return {
      statusCode: 200,
      body: {
        ok: true,
        mode: 'deterministic-fallback',
        provider: 'local-mbse-kernel',
        model: 'deterministic-v8',
        keySource: 'none',
        latencyMs: 0,
        warning: routed.error,
        fallbackReason: routed.reason,
        supportedDiagrams: SUPPORTED_SYSML_DIAGRAMS,
        futureDiagrams: FUTURE_SYSML_DIAGRAMS,
        controlledTools: CONTROLLED_COPILOT_TOOLS,
        data: fallback,
      },
    };
  }

  // Strictly validate LLM JSON output with Zod (never trust raw AI output!)
  try {
    const jsonText = extractJsonObjectText(routed.text);
    const rawJson = JSON.parse(jsonText);
    const validated = SysmlCopilotOutputSchema.safeParse(rawJson);
    if (!validated.success) {
      // Fall back gracefully while reporting exact validation error
      const fallback = buildDeterministicSysmlFallback(req);
      return {
        statusCode: 200,
        body: {
          ok: true,
          mode: 'deterministic-fallback',
          provider: routed.provider,
          model: routed.model,
          keySource: routed.keySource,
          latencyMs: routed.latencyMs,
          warning: `Sortie IA rejetée par la validation Zod (${validated.error.issues.length} anomalie(s)) — repli déterministe sûr appliqué.`,
          fallbackReason: 'invalid_ai_schema',
          validationIssues: validated.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`),
          supportedDiagrams: SUPPORTED_SYSML_DIAGRAMS,
          futureDiagrams: FUTURE_SYSML_DIAGRAMS,
          controlledTools: CONTROLLED_COPILOT_TOOLS,
          data: {
            ...fallback,
            summary:
              typeof rawJson?.summary === 'string' && rawJson.summary.length > 10
                ? `${rawJson.summary.slice(0, 1200)}\n\n[Note sécurité : les opérations brutes non conformes au schéma Zod ont été filtrées.]`
                : fallback.summary,
          },
        },
      };
    }

    // Force `par` diagram `supported: false` even if LLM hallucinated `true`
    const safeDiagrams = validated.data.recommendedDiagrams.map((d) =>
      d.code === 'par' ? { ...d, supported: false } : d
    );

  const forcedOps = validated.data.proposedOperations.map((op) => {
      if (
        (op.kind === 'recommend_diagram' || op.kind === 'sync_extended_diagram') &&
        String(op.payload?.code || op.payload?.diagram || '').toLowerCase() === 'par'
      ) {
        return {
          ...op,
          title: `${op.title} (Extension future — non implémentée)`,
          payload: { ...op.payload, supported: false, diagram: 'par', code: 'par' },
        };
      }
      return op;
    });

    return {
      statusCode: 200,
      body: {
        ok: true,
        mode: 'live-ai',
        provider: routed.provider,
        providerName: routed.providerName,
        model: routed.model,
        keySource: routed.keySource,
        latencyMs: routed.latencyMs,
        failovers: routed.failovers,
        supportedDiagrams: SUPPORTED_SYSML_DIAGRAMS,
        futureDiagrams: FUTURE_SYSML_DIAGRAMS,
        controlledTools: CONTROLLED_COPILOT_TOOLS,
        data: {
          ...validated.data,
          recommendedDiagrams: safeDiagrams,
          proposedOperations: forcedOps,
        },
      },
    };
  } catch {
    const fallback = buildDeterministicSysmlFallback(req);
    return {
      statusCode: 200,
      body: {
        ok: true,
        mode: 'deterministic-fallback',
        provider: routed.provider,
        model: routed.model,
        keySource: routed.keySource,
        latencyMs: routed.latencyMs,
        warning: 'Réponse IA non-JSON rejetée par la barrière de sécurité — repli analytique sûr.',
        fallbackReason: 'invalid_ai_json',
        supportedDiagrams: SUPPORTED_SYSML_DIAGRAMS,
        futureDiagrams: FUTURE_SYSML_DIAGRAMS,
        controlledTools: CONTROLLED_COPILOT_TOOLS,
        data: fallback,
      },
    };
  }
}
