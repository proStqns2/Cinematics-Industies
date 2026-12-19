import type {
  GeminiConfig,
  KinematicJoint,
  MechaProject,
  MechanismPresetKind,
  SolidClass,
} from '../types/mecha';
import {
  DEMO_CAM_FOLLOWER,
  DEMO_FOUR_BAR,
  DEMO_GENEVA_DRIVE,
  DEMO_PLANETARY_GEAR,
  DEMO_SCREW_GRIPPER,
  DEMO_SLIDER_CRANK,
  DEMO_TOGGLE_CLAMP,
  DEMO_WHITWORTH,
  cloneProject,
} from '../data/demoSystems';
import { createJoint } from '../utils/mechanicalCalc';
import {
  callGeminiStructured,
  sanitizeAxis,
  sanitizeJointType,
  type TelemetryEmitter,
} from './geminiOrchestrator';

export interface SparkGenerationOptions {
  level: 'cpge' | 'bureau_etudes' | 'spatial_3d';
  preferIsostatic: boolean;
}

export interface SparkHistoryItem {
  id: string;
  prompt: string;
  createdAt: string;
  mode: 'gemini' | 'local';
  modelUsed: string;
  project: MechaProject;
}

const SOLID_COLORS = [
  '#64748B', // S0 ground
  '#00F5D4', // S1 cyan
  '#F59E0B', // S2 gold
  '#10B981', // S3 emerald
  '#F43F5E', // S4 rose
  '#A78BFA', // S5 violet
  '#38BDF8', // S6 sky
  '#FB7185', // S7 coral
];

const VALID_PRESETS = new Set<MechanismPresetKind>([
  'slider-crank',
  'screw-gripper',
  'planetary-gear',
  'four-bar',
  'geneva-drive',
  'cam-follower',
  'whitworth-quick-return',
  'toggle-clamp',
  'generic',
]);

export const SPARK_CURATED_PROMPTS: Array<{
  label: string;
  tag: string;
  prompt: string;
}> = [
  {
    label: 'Pompe à piston haute pression',
    tag: 'Bielle-Manivelle',
    prompt: 'Conçois une pompe à piston haute pression entraînée par un vilebrequin (R=46 mm, L=148 mm) avec guidage isostatique et soupapes de refoulement.',
  },
  {
    label: 'Indexeur Croix de Malte 4 positions',
    tag: 'Intermittent',
    prompt: 'Modélise une table rotative d’indexation à croix de Malte 4 encoches pour ligne d’embouteillage, entrée tangentielle sans choc et verrouillage.',
  },
  {
    label: 'Distribution moteur Came & Galet',
    tag: 'Ressort & Loi s(θ)',
    prompt: 'Système de commande de soupape par arbre à cames profilée, galet suiveur anti-frottement et ressort hélicoïdal de rappel (levée 30 mm).',
  },
  {
    label: 'Étau-limeur à retour rapide',
    tag: 'Whitworth 2:1',
    prompt: 'Mécanisme de raboteuse / étau-limeur à coulisse oscillante de Whitworth offrant une coupe lente et un retour rapide ratio 2.1:1.',
  },
  {
    label: 'Presse de bridage à genouillère',
    tag: 'Effort ×9',
    prompt: 'Presse pneumatique de bridage à genouillère symétrique amplifiant un effort vérin de 120 N vers plus de 900 N en fin de course.',
  },
  {
    label: 'Pince robotique vis-écrou',
    tag: 'Robotique',
    prompt: 'Préhenseur robotisé à deux mors symétriques actionnés par vis à billes (pas 4 mm), écrou anti-rotation et double parallélogramme.',
  },
  {
    label: 'Bras manipulateur SCARA 3 axes',
    tag: 'Chaîne ouverte 3D',
    prompt: 'Bras robot industriel SCARA à 2 articulations rotoïdes verticales (pivots z) et 1 axe vertical hélicoïdal/glissière de prise de pièce.',
  },
  {
    label: 'Mécanisme d’essuie-glace',
    tag: '4-Barres Grashof',
    prompt: 'Système d’essuie-glace automobile par quadrilatère articulé manivelle-balancier vérifiant le critère de Grashof (h = 0 en 3D).',
  },
];

export interface RawSparkResponse {
  name?: string;
  subtitle?: string;
  domain?: string;
  description?: string;
  preset?: string;
  dimensions?: Record<string, number>;
  mu?: number;
  mi?: number;
  inputParam?: {
    label?: string;
    symbol?: string;
    unit?: string;
    min?: number;
    max?: number;
    defaultValue?: number;
    step?: number;
    drivenJointId?: string;
  };
  solids?: Array<{
    id?: string;
    name?: string;
    color?: string;
    isGround?: boolean;
    role?: string;
    components?: string[];
    material?: string;
  }>;
  joints?: Array<{
    id?: string;
    name?: string;
    type?: string;
    solid1?: string;
    solid2?: string;
    centerLabel?: string;
    center?: { x?: number; y?: number; z?: number };
    axis?: string;
    secondaryAxis?: string;
    pitchMm?: number;
    gearRatio?: number;
    isAssumed?: boolean;
    confidence?: number;
    geometricCondition?: string;
    notes?: string;
  }>;
  requirements?: Array<{
    id?: string;
    title?: string;
    text?: string;
    type?: string;
    criterion?: string;
    targetValue?: number;
    unit?: string;
  }>;
  auditNotes?: string[];
}

/**
 * Generates a complete, animated ISO 3952 MechaProject from a text prompt
 * using Gemini API (or an intelligent high-fidelity local synthesizer offline).
 */
export async function generateSparkMechanism(
  prompt: string,
  geminiConfig: GeminiConfig,
  options: SparkGenerationOptions,
  onLog?: TelemetryEmitter
): Promise<{ project: MechaProject; mode: 'gemini' | 'local'; modelUsed: string }> {
  const clean = prompt.trim();
  if (!clean) {
    throw new Error('Veuillez saisir une description du système mécanique à créer.');
  }

  if (!geminiConfig.apiKey.trim()) {
    onLog?.('CINÉMATIQUE', 'info', `Spark Local : synthèse cinématique pour « ${clean.slice(0, 60)} »…`);
    const localProj = synthesizeLocalSparkProject(clean, options);
    onLog?.('CINÉMATIQUE', 'success', `Spark Local : « ${localProj.name} » (${localProj.solids.length} solides, ${localProj.joints.length} liaisons ISO).`);
    return { project: localProj, mode: 'local', modelUsed: 'Spark Local Engine v2' };
  }

  onLog?.('CINÉMATIQUE', 'info', `Cinematics Spark IA (${geminiConfig.model}) : conception de « ${clean.slice(0, 70)} »…`);

  const levelHint =
    options.level === 'cpge'
      ? 'Niveau CPGE (MPSI/PCSI/PSI/PT) : schéma clair 3 à 7 classes d’équivalence S0..Sn, notation rigoureuse, conditions géométriques exactes.'
      : options.level === 'spatial_3d'
        ? 'Système spatial 3D : exploite les 3 coordonnées (x,y,z) non nulles et les axes x, y, z.'
        : 'Bureau d’Études industriel : matériaux réalistes, sous-ensembles précis, 4 à 8 solides.';

  const systemInstruction = `Tu es CINEMATICS SPARK, architecte principal en génie mécanique, schématisation cinématique normalisée ISO 3952 et SysML.
À partir du prompt utilisateur, génère en JSON STRICT et en FRANÇAIS un mécanisme complet, cohérent et animable.

${levelHint}
${options.preferIsostatic ? 'PRIORITÉ : privilégie une modélisation isostatique (h = 0 en 3D ou h_plan = 0 en plan) en substituant judicieusement rotule / linéaire annulaire / pivot glissant si nécessaire.' : 'Modélise les liaisons technologiques réelles même si hyperstatiques (note les hypothèses dans auditNotes).'}

RÈGLE CRUCIALE DE SOLVEUR (champ "preset") :
- Si le système correspond clairement à un solveur analytique haute fidélité, choisis :
  * "slider-crank" (moteur piston, pompe à piston, compresseur bielle-manivelle) -> dimensions { R, L }
  * "screw-gripper" (pince robotique vis-écrou, préhenseur symétrique) -> dimensions { pitch }
  * "planetary-gear" (train épicycloïdal, réducteur planétaire) -> dimensions { z0, z1, z2, module }
  * "four-bar" (4-barres Grashof, essuie-glace, suspension quadrilatère) -> dimensions { a, b, c, d }
  * "geneva-drive" (croix de Malte, indexeur intermittent Genève) -> dimensions { slots, crankR }
  * "cam-follower" (came + galet/poussoir + ressort, distribution soupape) -> dimensions { baseR, lift, rollerR }
  * "whitworth-quick-return" (étau-limeur, retour rapide, coulisse oscillante) -> dimensions { crankR, centerDist, armLen, linkLen }
  * "toggle-clamp" (presse/bride à genouillère) -> dimensions { L1, L2 }
  IMPORTANT : si tu choisis l'un de ces 8 presets, utilise EXACTEMENT les IDs de solides (S0, S1, ...) et de liaisons correspondants, OU utilise "generic" pour tout autre mécanisme original (robot SCARA, bras 6 axes, suspension MacPherson, grue, cric losange, portique, pédalier, cardan, etc.) !
- Pour "generic" : place les coordonnées center {x, y, z} en mm entre -150 et +150 pour former un dessin cinématique SUPER LISIBLE, bien étalé, sans points confondus ! Chaque solide mobile doit être relié par des liaisons valides (graphe connexe depuis S0).

Types de liaisons ISO autorisés (champ "type") :
encastrement, pivot, glissiere, helicoidale, pivot_glissant, rotule, rotule_doigt, appui_plan, lineaire_annulaire, lineaire_rectiligne, ponctuelle, engrenage, courroie_poulie, chaine_pignon, came_galet, cremaillere, cardan, ressort, amortisseur, verin.
Axes autorisés : x, y, z, -x, -y, -z.

Renvoie UNIQUEMENT un objet JSON valide avec les champs :
{
  "name": string,
  "subtitle": string,
  "domain": string,
  "description": string,
  "preset": string,
  "dimensions": object,
  "inputParam": { "label": string, "symbol": string, "unit": string, "min": number, "max": number, "defaultValue": number, "step": number, "drivenJointId": string },
  "solids": [{ "id": "S0", "name": string, "isGround": boolean, "role": string, "components": string[], "material": string }],
  "joints": [{ "id": "L01", "name": string, "type": string, "solid1": "S0", "solid2": "S1", "centerLabel": "O", "center": {"x":0,"y":0,"z":0}, "axis": "z", "pitchMm": number?, "gearRatio": number?, "isAssumed": boolean?, "geometricCondition": string, "notes": string? }],
  "requirements": [{ "id": "REQ-1.0", "title": string, "text": string, "type": "Fonctionnelle"|"Performance"|"Contrainte"|"Sécurité", "criterion": string, "targetValue": number?, "unit": string? }],
  "auditNotes": string[]
}`;

  try {
    const { data } = await callGeminiStructured<RawSparkResponse>(
      geminiConfig,
      systemInstruction,
      [{ text: `Conçois le schéma cinématique ISO 3952 et le schéma des liaisons complets pour : ${clean}` }],
      undefined,
      onLog
    );

    const built = normalizeSparkResponse(data, clean);
    onLog?.(
      'CINÉMATIQUE',
      'success',
      `Doom Spark IA prêt : « ${built.name} » (${built.solids.length} solides, ${built.joints.length} liaisons, solveur ${built.kinematics.preset}).`
    );
    return { project: built, mode: 'gemini', modelUsed: geminiConfig.model };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Erreur réseau API Gemini';
    onLog?.('CINÉMATIQUE', 'warn', `Gemini indisponible (${reason}) — repli analytique local activé.`);
    const localProj = synthesizeLocalSparkProject(clean, options);
    localProj.sourceSummary = `Repli analytique (${reason.slice(0, 140)}) · Prompt : ${clean}`;
    return {
      project: localProj,
      mode: 'local',
      modelUsed: `Repli local (${reason.slice(0, 90)})`,
    };
  }
}

export function normalizeSparkResponse(raw: RawSparkResponse, originalPrompt: string): MechaProject {
  const today = new Date().toISOString().slice(0, 10);
  const rawPreset = (raw.preset ?? 'generic') as MechanismPresetKind;
  const preset: MechanismPresetKind = VALID_PRESETS.has(rawPreset) ? rawPreset : 'generic';

  // If Gemini returned one of the 8 analytical presets without full matching joint IDs, merge gracefully onto template
  const presetMap: Partial<Record<MechanismPresetKind, MechaProject>> = {
    'slider-crank': DEMO_SLIDER_CRANK,
    'screw-gripper': DEMO_SCREW_GRIPPER,
    'planetary-gear': DEMO_PLANETARY_GEAR,
    'four-bar': DEMO_FOUR_BAR,
    'geneva-drive': DEMO_GENEVA_DRIVE,
    'cam-follower': DEMO_CAM_FOLLOWER,
    'whitworth-quick-return': DEMO_WHITWORTH,
    'toggle-clamp': DEMO_TOGGLE_CLAMP,
  };

  const rawSolids = Array.isArray(raw.solids) && raw.solids.length >= 2 ? raw.solids : [];
  const rawJoints = Array.isArray(raw.joints) && raw.joints.length >= 1 ? raw.joints : [];

  if (preset !== 'generic' && presetMap[preset] && rawJoints.length < 3) {
    const base = cloneProject(presetMap[preset]!);
    base.id = `spark-${Date.now().toString(36)}`;
    base.name = raw.name?.trim() || base.name;
    base.subtitle = raw.subtitle?.trim() || `Généré par Cinematics Spark · ${base.subtitle}`;
    base.domain = raw.domain?.trim() || base.domain;
    base.sourceSummary = `Prompt Spark : ${originalPrompt}`;
    base.updatedAt = today;
    if (raw.dimensions && typeof raw.dimensions === 'object') {
      base.kinematics.dimensions = { ...base.kinematics.dimensions, ...raw.dimensions };
    }
    return base;
  }

  const solids: SolidClass[] =
    rawSolids.length >= 2
      ? rawSolids.map((s, idx) => {
          const nm = s.name?.trim() || (idx === 0 ? 'Bâti fixe' : `Solide S${idx}`);
          return {
            id: s.id?.trim() || `S${idx}`,
            name: nm,
            shortName: nm.slice(0, 11),
            color: s.color && /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : SOLID_COLORS[idx % SOLID_COLORS.length],
            isGround: idx === 0 ? true : Boolean(s.isGround),
            role: s.role?.trim() || (idx === 0 ? 'Référentiel fixe' : 'Corps mobile'),
            parts: Array.isArray(s.components) && s.components.length > 0 ? s.components.map(String) : [nm],
            material: s.material?.trim() || 'Acier',
          };
        })
      : [
          { id: 'S0', name: 'Bâti fixe', shortName: 'Bâti', color: '#64748B', isGround: true, role: 'Support principal', parts: ['Châssis'], material: 'Acier' },
          { id: 'S1', name: 'Entrée motrice', shortName: 'Moteur', color: '#00F5D4', isGround: false, role: 'Actionneur', parts: ['Arbre'], material: 'Acier 42CrMo4' },
          { id: 'S2', name: 'Effecteur', shortName: 'Sortie', color: '#F59E0B', isGround: false, role: 'Sortie utile', parts: ['Bras'], material: 'Alu 6061' },
        ];

  if (!solids.some((s) => s.isGround)) solids[0].isGround = true;
  const solidIds = new Set(solids.map((s) => s.id));

  const joints: KinematicJoint[] = rawJoints
    .filter((j) => j.solid1 && j.solid2 && solidIds.has(j.solid1) && solidIds.has(j.solid2) && j.solid1 !== j.solid2)
    .map((j, idx) =>
      createJoint({
        id: j.id?.trim() || `L${idx + 1}`,
        name: j.name?.trim() || `Liaison ${idx + 1}`,
        type: sanitizeJointType(j.type ?? 'pivot'),
        solid1: j.solid1!,
        solid2: j.solid2!,
        centerLabel: j.centerLabel?.trim() || String.fromCharCode(65 + (idx % 20)),
        position: {
          x: clampNum(j.center?.x, -165, 165, -80 + idx * 52),
          y: clampNum(j.center?.y, -110, 110, (idx % 2 === 0 ? 1 : -1) * 28),
          z: clampNum(j.center?.z, -80, 80, 0),
        },
        axis: sanitizeAxis(j.axis ?? 'z'),
        secondaryAxis: j.secondaryAxis ? sanitizeAxis(j.secondaryAxis) : undefined,
        pitchMm: typeof j.pitchMm === 'number' && j.pitchMm > 0 ? j.pitchMm : undefined,
        gearRatio: typeof j.gearRatio === 'number' && j.gearRatio !== 0 ? j.gearRatio : undefined,
        isAssumed: j.isAssumed ?? true,
        confidence: clampNum(j.confidence, 40, 90, j.isAssumed === false ? 78 : 68),
        geometricCondition: j.geometricCondition?.trim() || 'Hypothèse de liaison générée — axes et montage à vérifier.',
        notes: j.notes?.trim(),
      })
    );

  // If Gemini chose an analytical preset, verify its required core joint count; otherwise use generic BFS so every custom joint shows!
  const effectivePreset: MechanismPresetKind =
    preset !== 'generic' &&
    presetMap[preset] &&
    presetMap[preset]!.joints.every((tj) => joints.some((j) => j.id === tj.id))
      ? preset
      : 'generic';

  const finalJoints =
    joints.length >= 1
      ? joints
      : [
          createJoint({
            id: 'L01',
            name: 'Pivot moteur',
            type: 'pivot',
            solid1: solids[0].id,
            solid2: solids[1].id,
            centerLabel: 'O',
            center: { x: -60, y: 0, z: 0 },
            axis: 'z',
            confidence: 90,
            geometricCondition: 'Axe (O,z)',
          }),
        ];

  const drivenDefault = finalJoints.find((j) => j.solid1 === solids[0].id || j.solid2 === solids[0].id)?.id ?? finalJoints[0].id;
  const isTranslationalDriven = finalJoints.find((j) => j.id === drivenDefault)?.type === 'glissiere';

  const reqs =
    Array.isArray(raw.requirements) && raw.requirements.length > 0
      ? raw.requirements.map((r, idx) => ({
          id: r.id?.trim() || `REQ-${idx + 1}.0`,
          title: r.title?.trim() || `Exigence ${idx + 1}`,
          text: r.text?.trim() || 'Exigence système issue du prompt Spark.',
          type: (['Fonctionnelle', 'Performance', 'Contrainte', 'Sécurité'].includes(String(r.type))
            ? r.type
            : 'Fonctionnelle') as MechaProject['requirements'][number]['type'],
          criterion: r.criterion?.trim() || 'À valider',
          targetValue: typeof r.targetValue === 'number' ? r.targetValue : undefined,
          unit: r.unit?.trim() || '',
          status: 'À vérifier' as const,
          satisfiedBy: ['BLK-SYS'],
          verifiedBy: 'À valider dans l’atelier et par essai/mesure',
        }))
      : [
          {
            id: 'REQ-1.0',
            title: 'Cinématique principale',
            text: `Réaliser la fonction mécanique décrite : ${originalPrompt}`,
            type: 'Fonctionnelle' as const,
            criterion: 'm_u ≥ 1',
            targetValue: 1,
            unit: 'ddl',
            status: 'À vérifier' as const,
            satisfiedBy: ['BLK-SYS'],
            verifiedBy: 'À valider dans l’atelier et par essai/mesure',
          },
        ];

  const bddBlocks: MechaProject['bddBlocks'] = [
    {
      id: 'BLK-SYS',
      name: raw.name?.trim() || 'Système Spark',
      stereotype: 'system',
      solidIds: solids.map((s) => s.id),
      values: [
        { name: 'nb_solides', value: solids.length, unit: '' },
        { name: 'nb_liaisons', value: finalJoints.length, unit: '' },
      ],
      operations: ['animerMecanisme()'],
      parts: solids.filter((s) => !s.isGround).map((s) => s.name),
    },
    ...solids
      .filter((s) => !s.isGround)
      .slice(0, 6)
      .map((s, idx) => ({
        id: `BLK-${s.id}`,
        name: s.name,
        stereotype: (idx === 0 ? 'actuator' : 'mechanical') as 'actuator' | 'mechanical',
        solidIds: [s.id],
        values: [],
        operations: [s.role.slice(0, 28)],
        parts: s.parts,
      })),
  ];

  const bddRelations: MechaProject['bddRelations'] = bddBlocks.slice(1).map((b, i) => ({
    id: `rel-${i + 1}`,
    from: 'BLK-SYS',
    to: b.id,
    type: 'composition',
    multiplicity: '1',
  }));

  const ibdSlice = bddBlocks.slice(1, 5);
  const ibdParts: MechaProject['ibd']['parts'] = ibdSlice.map((b, i) => ({
    id: `ib-${b.id}`,
    name: b.name,
    typeName: i === 0 ? 'Actionneur' : 'Sous-ensemble',
    blockId: b.id,
    solidIds: b.solidIds,
    chain: 'energie',
    chainRole: i === 0 ? 'convertir' : i === ibdSlice.length - 1 ? 'agir' : 'transmettre',
    x: 60 + i * 210,
    y: 120,
    width: 170,
    height: 82,
    ports: [
      ...(i > 0
        ? [{ id: `p-in-${i}`, name: 'In', kind: 'FlowPort' as const, side: 'left' as const, offsetPct: 50, direction: 'in' as const, nature: 'energy' as const }]
        : []),
      ...(i < ibdSlice.length - 1
        ? [{ id: `p-out-${i}`, name: 'Out', kind: 'FlowPort' as const, side: 'right' as const, offsetPct: 50, direction: 'out' as const, nature: 'energy' as const }]
        : []),
    ],
  }));

  const ibdConnectors: MechaProject['ibd']['connectors'] = ibdParts.slice(0, -1).map((blk, i) => ({
    id: `ic-${i + 1}`,
    fromPartId: blk.id,
    fromPortId: `p-out-${i}`,
    toPartId: ibdParts[i + 1].id,
    toPortId: `p-in-${i + 1}`,
    label: 'Puissance méca.',
    nature: 'energy' as const,
    subType: 'Énergie mécanique (ω, C)',
  }));

  const projTitle = raw.name?.trim() || originalPrompt.slice(0, 44);
  return {
    id: `spark-${Date.now().toString(36)}`,
    version: '2.0',
    name: projTitle,
    subtitle: raw.subtitle?.trim() || 'Généré par Cinematics Spark IA · ISO 3952',
    domain: raw.domain?.trim() || 'Ingénierie Mécanique',
    sourceType: 'demo',
    sourceSummary: `Cinematics Spark IA — Prompt : « ${originalPrompt} »`,
    createdAt: today,
    updatedAt: today,
    sourceClarity: 94,
    mu: 1,
    mi: 0,
    pedagogicalNotes:
      Array.isArray(raw.auditNotes) && raw.auditNotes.length > 0
        ? raw.auditNotes.map(String).join(' ')
        : 'Schéma cinématique & graphe des liaisons synthétisés automatiquement par Cinematics Spark.',
    loopExplanations: [],
    visionDetections: [],
    solids,
    joints: finalJoints,
    kinematics: {
      preset: effectivePreset,
      inputParam: {
        id: 'q',
        label: raw.inputParam?.label?.trim() || (isTranslationalDriven ? 'Course d’entrée x' : 'Angle moteur θ'),
        symbol: raw.inputParam?.symbol?.trim() || (isTranslationalDriven ? 'x' : 'θ'),
        unit: raw.inputParam?.unit?.trim() || (isTranslationalDriven ? 'mm' : '°'),
        min: typeof raw.inputParam?.min === 'number' ? raw.inputParam.min : 0,
        max: typeof raw.inputParam?.max === 'number' ? raw.inputParam.max : isTranslationalDriven ? 50 : 360,
        defaultValue: typeof raw.inputParam?.defaultValue === 'number' ? raw.inputParam.defaultValue : isTranslationalDriven ? 20 : 35,
        step: typeof raw.inputParam?.step === 'number' && raw.inputParam.step > 0 ? raw.inputParam.step : 1,
        drivenJointId:
          raw.inputParam?.drivenJointId && finalJoints.some((j) => j.id === raw.inputParam!.drivenJointId)
            ? raw.inputParam.drivenJointId
            : drivenDefault,
      },
      dimensions: raw.dimensions ?? {},
      segments: [],
      description: raw.description?.trim() || `Modèle cinématique généré pour : ${originalPrompt}`,
    },
    requirements: reqs,
    bddBlocks,
    bddRelations,
    ibd: {
      systemFrameName: projTitle,
      externalInputs: [{ id: 'in-1', label: 'Énergie motrice', nature: 'energy', y: 160 }],
      externalOutputs: [{ id: 'out-1', label: 'Mouvement utile', nature: 'energy', y: 160 }],
      parts: ibdParts,
      connectors: ibdConnectors,
    },
    ambiguities: [],
  };
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** Smart offline synthesizer matching rich analytical templates OR constructing articulated SCARA/robot/crane chains. */
function synthesizeLocalSparkProject(prompt: string, options: SparkGenerationOptions): MechaProject {
  const low = prompt.toLowerCase();
  const today = new Date().toISOString().slice(0, 10);

  if (/machine\s*(a|à)\s*laver|lave[- ]linge|washing machine/.test(low)) {
    const chainTransmission = /cha[iî]ne/.test(low);
    return createLocalArchitecture(prompt, 'Machine à laver — chaîne tambour', 'Électromécanique / électroménager', {
      description: chainTransmission
        ? 'Gabarit conceptuel : bâti, cuve suspendue, rotor moteur et tambour. La demande mentionne une transmission par chaîne; le rapport, les nombres de dents et les paramètres réels ne sont pas fournis.'
        : 'Gabarit conceptuel : bâti, cuve suspendue (contrepoids et stator regroupés), rotor/poulie motrice et tambour/poulie menée. La suspension est ramenée à une glissière; paramètres réels à relever.',
      preset: 'generic', dimensions: chainTransmission ? {} : { rapportPouliesIndicatif: 0.25 },
      inputParam: { label: 'Angle rotor moteur', symbol: 'θm', unit: '°', min: 0, max: 360, defaultValue: 0, step: 1, drivenJointId: 'L12' },
      solids: [
        { id: 'S0', name: 'Bâti / châssis fixe', isGround: true, role: 'Référentiel; carrosserie et support', components: ['Châssis', 'Carrosserie', 'Pieds'], material: 'Acier peint' },
        { id: 'S1', name: 'Cuve suspendue + contrepoids', role: 'Sous-ensemble mobile; stator fixé à la cuve', components: ['Cuve', 'Contrepoids', 'Stator moteur', 'Amortisseurs'], material: 'Acier / béton' },
        { id: 'S2', name: chainTransmission ? 'Rotor moteur + pignon menant' : 'Rotor + poulie motrice', role: 'Entrée rotative', components: chainTransmission ? ['Rotor moteur', 'Pignon menant'] : ['Rotor moteur', 'Poulie motrice'], material: 'Acier / aluminium' },
        { id: 'S3', name: chainTransmission ? 'Tambour + pignon mené' : 'Tambour + poulie menée', role: 'Sortie rotative utile', components: chainTransmission ? ['Tambour perforé', 'Axe', 'Pignon mené'] : ['Tambour perforé', 'Axe', 'Poulie menée'], material: 'Inox' },
      ],
      joints: [
        { id: 'L01', name: 'Guidage vertical équivalent de cuve', type: 'glissiere', solid1: 'S0', solid2: 'S1', centerLabel: 'G', center: { x: 0, y: -80, z: 0 }, axis: 'y', isAssumed: true, geometricCondition: 'Approximation de la suspension souple; ressorts/amortisseurs non résolus en dynamique.' },
        { id: 'L12', name: 'Pivot rotor / stator', type: 'pivot', solid1: 'S1', solid2: 'S2', centerLabel: 'Om', center: { x: -70, y: 0, z: 0 }, axis: 'z', isAssumed: true, geometricCondition: 'Axe moteur supposé parallèle à l’axe du tambour.' },
        { id: 'L13', name: 'Pivot tambour / cuve', type: 'pivot', solid1: 'S1', solid2: 'S3', centerLabel: 'Ot', center: { x: 75, y: 0, z: 0 }, axis: 'z', isAssumed: true, geometricCondition: 'Position des roulements à confirmer.' },
        {
          id: 'L23',
          name: chainTransmission ? 'Transmission chaîne-pignons' : 'Transmission poulies-courroie',
          type: chainTransmission ? 'chaine_pignon' : 'courroie_poulie',
          solid1: 'S2', solid2: 'S3', centerLabel: 'T', center: { x: 0, y: 70, z: 0 }, axis: 'z',
          ...(chainTransmission ? {} : { gearRatio: 0.25 }),
          isAssumed: true,
          geometricCondition: chainTransmission
            ? 'Transmission par chaîne demandée; nombres de dents et rapport non fournis.'
            : 'Rapport indicatif 0,25; à remplacer par les diamètres mesurés.',
        },
      ],
      auditNotes: [
        '4 classes d’équivalence; contrepoids et stator regroupés avec la cuve car fixés à celle-ci.',
        'Gabarit local : la mobilité et l’hyperstatisme calculés doivent être vérifiés, car la suspension souple n’est pas modélisée comme une liaison rigide.',
      ],
    });
  }

  if (/(?:^|[^a-z])(?:étau|étaux|etau|etaux|vice)(?![- ]limeur)(?:$|[^a-z])/.test(low)) {
    return createLocalArchitecture(prompt, 'Étau — modèle cinématique conceptuel', 'Mécanisme de serrage', {
      description: 'Topologie conceptuelle avec bâti, mors mobile et vis de manœuvre. La demande ne précise ni géométrie, ni pas de vis, ni dimensions; aucune cote ou transmission numérique n’est déduite.',
      preset: 'generic',
      dimensions: {},
      mu: 1,
      mi: 0,
      inputParam: { label: 'Rotation de la vis', symbol: 'θv', unit: '°', min: 0, max: 360, defaultValue: 0, step: 1, drivenJointId: 'L02' },
      solids: [
        { id: 'S0', name: 'Bâti et mors fixe', isGround: true, role: 'Référentiel fixe', components: ['Bâti', 'Mors fixe'], material: 'Non spécifié' },
        { id: 'S1', name: 'Mors mobile', role: 'Mors guidé en translation', components: ['Mors mobile'], material: 'Non spécifié' },
        { id: 'S2', name: 'Vis de manœuvre', role: 'Organe de serrage rotatif', components: ['Vis'], material: 'Non spécifié' },
      ],
      joints: [
        { id: 'L01', name: 'Guidage du mors mobile', type: 'glissiere', solid1: 'S0', solid2: 'S1', centerLabel: 'G', center: { x: 0, y: 0, z: 0 }, axis: 'x', isAssumed: true, geometricCondition: 'Direction de translation supposée; guidage exact à vérifier sur plan.' },
        { id: 'L02', name: 'Pivot de la vis dans le bâti', type: 'pivot', solid1: 'S0', solid2: 'S2', centerLabel: 'O', center: { x: -55, y: 0, z: 0 }, axis: 'x', isAssumed: true, geometricCondition: 'Maintien axial de la vis représenté schématiquement; montage réel non décrit.' },
        { id: 'L12', name: 'Filetage vis / mors mobile', type: 'helicoidale', solid1: 'S2', solid2: 'S1', centerLabel: 'F', center: { x: 45, y: 0, z: 0 }, axis: 'x', isAssumed: true, geometricCondition: 'Pas de vis non fourni; relation course/tour non calculée.' },
      ],
      auditNotes: [
        'Gabarit local de topologie uniquement; il ne décrit pas un étau constructeur particulier.',
        'Pas, diamètres, course, frottements, effort de serrage et conditions de montage non fournis; ne pas interpréter les coordonnées de schéma comme des mesures.',
        'Bilan de contraintes potentiellement hyperstatique : revue humaine nécessaire; aucune validation physique ou de résistance n’est effectuée.',
      ],
    });
  }

  if (/\b(robot|manipulateur|bras robot)\b.{0,32}(?:6|six)[ -]?axes?|(?:6|six)[ -]?axes?.{0,32}\b(robot|manipulateur|bras)\b/.test(low)) {
    const robotSolids = [
      { id: 'S0', name: 'Base fixe', isGround: true, role: 'Référentiel du robot', components: ['Base'], material: 'Non spécifié' },
      { id: 'S1', name: 'Maillon 1 · épaule', role: 'Premier axe rotatif', components: ['Maillon 1'], material: 'Non spécifié' },
      { id: 'S2', name: 'Maillon 2 · bras supérieur', role: 'Deuxième axe rotatif', components: ['Maillon 2'], material: 'Non spécifié' },
      { id: 'S3', name: 'Maillon 3 · avant-bras', role: 'Troisième axe rotatif', components: ['Maillon 3'], material: 'Non spécifié' },
      { id: 'S4', name: 'Maillon 4 · poignet', role: 'Quatrième axe rotatif', components: ['Maillon 4'], material: 'Non spécifié' },
      { id: 'S5', name: 'Maillon 5 · poignet', role: 'Cinquième axe rotatif', components: ['Maillon 5'], material: 'Non spécifié' },
      { id: 'S6', name: 'Effecteur', role: 'Sixième axe rotatif et interface outil', components: ['Bride outil'], material: 'Non spécifié' },
    ];
    const robotJoints = [
      { id: 'L01', name: 'Axe 1 · base', solid1: 'S0', solid2: 'S1', centerLabel: 'A1', center: { x: -70, y: -70, z: 0 }, axis: 'z' },
      { id: 'L12', name: 'Axe 2 · épaule', solid1: 'S1', solid2: 'S2', centerLabel: 'A2', center: { x: -45, y: -35, z: 20 }, axis: 'y' },
      { id: 'L23', name: 'Axe 3 · coude', solid1: 'S2', solid2: 'S3', centerLabel: 'A3', center: { x: -15, y: 5, z: 30 }, axis: 'y' },
      { id: 'L34', name: 'Axe 4 · poignet', solid1: 'S3', solid2: 'S4', centerLabel: 'A4', center: { x: 20, y: 40, z: 20 }, axis: 'x' },
      { id: 'L45', name: 'Axe 5 · poignet', solid1: 'S4', solid2: 'S5', centerLabel: 'A5', center: { x: 45, y: 65, z: 10 }, axis: 'y' },
      { id: 'L56', name: 'Axe 6 · poignet', solid1: 'S5', solid2: 'S6', centerLabel: 'A6', center: { x: 70, y: 85, z: 0 }, axis: 'x' },
    ].map((joint) => ({ ...joint, type: 'pivot', isAssumed: true, geometricCondition: 'Axe et position schématiques; géométrie constructeur non fournie.' }));
    const project = createLocalArchitecture(prompt, 'Robot articulé 6 axes — squelette topologique', 'Robotique industrielle', {
      description: 'Chaîne sérielle conceptuelle à six liaisons pivot. Cette topologie ne représente pas un modèle constructeur : axes, centres, enveloppe, limites articulaires et dimensions restent à définir.',
      preset: 'generic',
      dimensions: {},
      mu: 6,
      mi: 0,
      inputParam: { label: 'Angle axe 1', symbol: 'θ₁', unit: '°', min: -180, max: 180, defaultValue: 0, step: 1, drivenJointId: 'L01' },
      solids: robotSolids,
      joints: robotJoints,
      auditNotes: [
        'Six pivots en série et six ddl articulaires sont représentés; les caractéristiques d’un robot réel ne sont pas inférées.',
        'Coordonnées de dessin indicatives uniquement, pas des dimensions mesurées; l’intervalle du curseur est un placeholder, pas une limite constructeur. Définir le modèle, les axes, les courses et les limites avant toute simulation.',
      ],
    });
    return project;
  }

  if (/turbine|turbomach|turbine generator|turbine-generateur/.test(low)) {
    return createLocalArchitecture(prompt, 'Turbine — rotor sur paliers', 'Énergie / turbomachines', {
      description: 'Chaîne cinématique minimale rotor-arbre sur bâti. Aubages, écoulement fluide, efforts et rendement ne sont pas reconstruits par ce gabarit.',
      preset: 'generic', dimensions: { vitesseNominaleRpmIndicative: 3000 },
      inputParam: { label: 'Angle rotor', symbol: 'θ', unit: '°', min: 0, max: 360, defaultValue: 0, step: 1, drivenJointId: 'L01' },
      solids: [
        { id: 'S0', name: 'Carcasse / stator', isGround: true, role: 'Référentiel et support des paliers', components: ['Carcasse', 'Paliers', 'Bâti'], material: 'Acier allié' },
        { id: 'S1', name: 'Rotor / arbre turbine', role: 'Entrée ou sortie rotative', components: ['Arbre', 'Disque rotor', 'Aubages regroupés'], material: 'Alliage haute température' },
      ],
      joints: [{ id: 'L01', name: 'Pivot rotor sur paliers', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', center: { x: 0, y: 0, z: 0 }, axis: 'x', isAssumed: true, geometricCondition: 'Axe d’arbre supposé; vitesse nominale indicative à confirmer.' }],
      auditNotes: ['Topologie cinématique locale seulement; pas de simulation thermofluidique ni de résistance des matériaux.', 'Aubages regroupés avec le rotor; 3000 tr/min est une hypothèse non mesurée.'],
    });
  }

  if (/réducteur|reducteur|gearbox|gear train|train d.engrenages/.test(low) && !/épicycl|epicycl|planétaire|planetaire/.test(low)) {
    return createLocalArchitecture(prompt, 'Réducteur à deux étages — modèle conceptuel', 'Transmission mécanique', {
      description: 'Carter fixe, arbre d’entrée, arbre intermédiaire portant deux roues solidaires et arbre de sortie. Nombres de dents et rapports sont des valeurs de démonstration à remplacer.',
      preset: 'generic', dimensions: { zEntree: 20, zIntermediaire1: 60, zIntermediaire2: 18, zSortie: 54, rapportTotalIndicatif: 9 },
      inputParam: { label: 'Angle arbre d’entrée', symbol: 'θ1', unit: '°', min: 0, max: 360, defaultValue: 25, step: 1, drivenJointId: 'L01' },
      solids: [
        { id: 'S0', name: 'Carter / bâti', isGround: true, role: 'Référentiel fixe', components: ['Carter', 'Couvercle', 'Paliers'], material: 'Fonte' },
        { id: 'S1', name: 'Arbre d’entrée + pignon', role: 'Entrée motrice', components: ['Arbre primaire', 'Pignon Z1'], material: 'Acier traité' },
        { id: 'S2', name: 'Arbre intermédiaire composé', role: 'Transmission intermédiaire', components: ['Arbre secondaire', 'Roue Z2', 'Pignon Z3'], material: 'Acier traité' },
        { id: 'S3', name: 'Arbre de sortie + roue', role: 'Sortie réductée', components: ['Arbre de sortie', 'Roue Z4'], material: 'Acier traité' },
      ],
      joints: [
        { id: 'L01', name: 'Pivot arbre d’entrée', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O1', center: { x: -90, y: 0, z: 0 }, axis: 'z', isAssumed: true, geometricCondition: 'Axes parallèles supposés.' },
        { id: 'L02', name: 'Pivot arbre intermédiaire', type: 'pivot', solid1: 'S0', solid2: 'S2', centerLabel: 'O2', center: { x: 0, y: 65, z: 0 }, axis: 'z', isAssumed: true, geometricCondition: 'Entraxe non mesuré.' },
        { id: 'L03', name: 'Pivot arbre de sortie', type: 'pivot', solid1: 'S0', solid2: 'S3', centerLabel: 'O3', center: { x: 90, y: 0, z: 0 }, axis: 'z', isAssumed: true, geometricCondition: 'Axes parallèles supposés.' },
        { id: 'L12', name: 'Engrènement étage 1', type: 'engrenage', solid1: 'S1', solid2: 'S2', centerLabel: 'E1', center: { x: -45, y: 35, z: 0 }, axis: 'z', gearRatio: -3, isAssumed: true, geometricCondition: 'Rapport indicatif −Z1/Z2 = −20/60.' },
        { id: 'L23', name: 'Engrènement étage 2', type: 'engrenage', solid1: 'S2', solid2: 'S3', centerLabel: 'E2', center: { x: 45, y: 35, z: 0 }, axis: 'z', gearRatio: -3, isAssumed: true, geometricCondition: 'Rapport indicatif −Z3/Z4 = −18/54.' },
      ],
      auditNotes: ['Topologie locale à deux étages.', 'Rapport de démonstration 9:1 calculé depuis des nombres de dents supposés; remplacez-les par les valeurs de conception.'],
    });
  }

  if (/\bpompe\b/.test(low) && !/pompe.{0,16}(?:piston|volum|membrane)/.test(low)) {
    return createLocalArchitecture(prompt, 'Pompe centrifuge — arbre et roue', 'Hydraulique / turbomachines', {
      description: 'Modèle cinématique minimal de la chaîne arbre-roue dans un corps de pompe fixe. Le fluide, les conduites et les courbes de performance ne sont pas simulés.',
      preset: 'generic', dimensions: { vitesseReferenceRpmIndicative: 1450 },
      inputParam: { label: 'Angle arbre moteur', symbol: 'θ', unit: '°', min: 0, max: 360, defaultValue: 0, step: 1, drivenJointId: 'L01' },
      solids: [
        { id: 'S0', name: 'Corps de pompe / bâti', isGround: true, role: 'Référentiel fixe', components: ['Volute', 'Corps', 'Paliers'], material: 'Fonte' },
        { id: 'S1', name: 'Arbre moteur + accouplement', role: 'Entrée rotative', components: ['Arbre moteur', 'Accouplement'], material: 'Acier' },
        { id: 'S2', name: 'Roue centrifuge', role: 'Rotor hydraulique', components: ['Roue', 'Aubes'], material: 'Inox' },
      ],
      joints: [
        { id: 'L01', name: 'Pivot arbre dans le corps', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', center: { x: -45, y: 0, z: 0 }, axis: 'z', isAssumed: true, geometricCondition: 'Axe de rotation supposé.' },
        { id: 'L12', name: 'Encastrement roue-arbre', type: 'encastrement', solid1: 'S1', solid2: 'S2', centerLabel: 'A', center: { x: 45, y: 0, z: 0 }, axis: 'z', isAssumed: true, geometricCondition: 'Roue supposée solidaire de l’arbre.' },
      ],
      auditNotes: ['Type de pompe supposé centrifuge si la demande ne précise pas le principe.', 'Vitesse indicative; aucun calcul de débit, hauteur manométrique ou cavitation.'],
    });
  }

  let base: MechaProject | null = null;
  if (/malte|gen[eè]ve|index|intermittent|plateau rotatif/.test(low)) {
    base = cloneProject(DEMO_GENEVA_DRIVE);
  } else if (/came|soupape|galet|ressort|distribution|lobe/.test(low)) {
    base = cloneProject(DEMO_CAM_FOLLOWER);
  } else if (/whitworth|retour rapide|limeur|raboteuse|coulisse oscillante/.test(low)) {
    base = cloneProject(DEMO_WHITWORTH);
  } else if (/genouill[eè]re|bridage|presse|toggle|serrage fort|emboutissage/.test(low)) {
    base = cloneProject(DEMO_TOGGLE_CLAMP);
  } else if (/pince|pr[eé]henseur|mors|vis[- ]?[eé]crou|cric|serre/.test(low)) {
    base = cloneProject(DEMO_SCREW_GRIPPER);
  } else if (/[eé]picyclo|plan[eé]taire|engrenage|r[eé]ducteur|diff[eé]rentiel|pignon|bo[iî]te/.test(low)) {
    base = cloneProject(DEMO_PLANETARY_GEAR);
  } else if (/4[- ]?barres|quadrilat[eè]re|grashof|essuie[- ]?glace|parall[eé]logramme|suspension|balancier/.test(low)) {
    base = cloneProject(DEMO_FOUR_BAR);
  } else if (/piston|pompe|compresseur|bielle|manivelle|vilebrequin|moteur|thermique/.test(low)) {
    base = cloneProject(DEMO_SLIDER_CRANK);
  }

  if (base) {
    base.id = `spark-local-${Date.now().toString(36)}`;
    const cleanTitle = prompt.length > 46 ? `${prompt.slice(0, 44).trim()}…` : prompt;
    base.name = cleanTitle;
    base.subtitle = `Spark Instantané · Solveur analytique ${base.kinematics.preset}`;
    base.sourceSummary = `Prompt Spark (mode local) : « ${prompt} »`;
    base.updatedAt = today;
    base.pedagogicalNotes = `${base.pedagogicalNotes} Mode local : ce modèle provient d’un gabarit prédéfini et ne constitue pas une analyse fournisseur ni un modèle sur mesure. Ajoutez un fournisseur IA pour générer une topologie adaptée à la demande.`;
    return markLocalSparkProject(base);
  }

  // Synthesize a crisp articulated topology — varied by prompt hash so the
  // offline engine never returns the same "template" mechanism twice.
  const is3D = options.level === 'spatial_3d' || /scara|robot|bras|grue|manipulateur|portique/.test(low);
  const topology = pickLocalTopology(prompt, is3D);
  const { solids, joints } = topology;

  const project = normalizeSparkResponse(
    {
      name: prompt.length > 46 ? `${prompt.slice(0, 44).trim()}…` : prompt,
      subtitle: `Spark Instantané · schéma cinématique ISO 3952 (${topology.domain})`,
      domain: topology.domain,
      description: `Chaîne cinématique articulée générée pour : ${prompt}`,
      preset: 'generic',
      solids: solids.map((s) => ({
        id: s.id,
        name: s.name,
        color: s.color,
        isGround: s.isGround,
        role: s.role,
        components: s.parts,
        material: s.material,
      })),
      joints: joints.map((j) => ({
        id: j.id,
        name: j.name,
        type: j.type,
        solid1: j.solid1,
        solid2: j.solid2,
        centerLabel: j.centerLabel,
        center: j.position,
        axis: j.axis,
        geometricCondition: j.geometricCondition,
      })),
      auditNotes: [
        'Chaîne ouverte isostatique (γ = 0, h = 0) : configurez votre clé API Gemini pour des mécanismes complexes multi-boucles sur-mesure.',
      ],
    },
    prompt
  );
  return markLocalSparkProject(project);
}

interface LocalTopology {
  solids: SolidClass[];
  joints: KinematicJoint[];
  domain: string;
}

function mkSolid(
  id: string, name: string, color: string, role: string, parts: string[], material: string, isGround = false,
): SolidClass {
  return { id, name, shortName: name.slice(0, 11), color, isGround, role, parts, material };
}
function mkJoint(
  id: string, name: string, type: string, s1: string, s2: string, label: string,
  x: number, y: number, z: number, axis: string, cond: string,
): KinematicJoint {
  return createJoint({
    id, name, type: sanitizeJointType(type), solid1: s1, solid2: s2, centerLabel: label,
    position: { x, y, z }, axis: sanitizeAxis(axis), confidence: 90, geometricCondition: cond,
  });
}

// Six distinct, well-laid-out canonical topologies chosen by prompt hash.
const LOCAL_TOPOLOGY_BUILDERS: Array<(is3D: boolean) => LocalTopology> = [
  // 1. Open 3R arm (SCARA-style)
  (is3D) => ({
    domain: 'Robotique / Mécanique',
    solids: [
      mkSolid('S0', 'Embase fixe', '#64748B', 'Socle boulonné au sol', ['Colonne base'], 'Fonte', true),
      mkSolid('S1', 'Bras épaule S1', '#00F5D4', 'Rotation primaire θ₁', ['Bras L₁ = 95 mm'], 'Alu 7075'),
      mkSolid('S2', 'Avant-bras S2', '#F59E0B', 'Rotation secondaire θ₂', ['Bras L₂ = 78 mm'], 'Alu 7075'),
      mkSolid('S3', 'Effecteur S3', '#10B981', is3D ? 'Translation verticale Z' : 'Positionnement outil', ['Pince / Outil'], 'Acier inox'),
    ],
    joints: [
      mkJoint('L01', 'Pivot épaule', 'pivot', 'S0', 'S1', 'O', -75, -15, 0, 'z', 'Axe vertical (O,z)'),
      mkJoint('L12', 'Pivot coude', 'pivot', 'S1', 'S2', 'A', 10, 42, is3D ? 18 : 0, 'z', 'Parallèle à (O,z)'),
      mkJoint('L23', is3D ? 'Axe outil' : 'Pivot poignet', is3D ? 'pivot_glissant' : 'pivot', 'S2', 'S3', 'B', 86, 12, is3D ? -14 : 0, is3D ? 'y' : 'z', 'Chaîne ouverte isostatique (h = 0)'),
    ],
  }),
  // 2. Bielle-manivelle (slider-crank sketch)
  () => ({
    domain: 'Moteur / Pompage',
    solids: [
      mkSolid('S0', 'Bâti fixe', '#64748B', 'Référentiel fixe', ['Carter'], 'Fonte', true),
      mkSolid('S1', 'Vilebrequin', '#00F5D4', 'Arbre moteur', ['Manivelle R'], 'Acier 42CrMo4'),
      mkSolid('S2', 'Bielle', '#F59E0B', 'Liaison intermédiaire', ['Bielle L'], 'Acier'),
      mkSolid('S3', 'Piston', '#F43F5E', 'Sortie translation', ['Tête de piston'], 'Aluminium'),
    ],
    joints: [
      mkJoint('L01', 'Pivot manivelle', 'pivot', 'S0', 'S1', 'O', -70, 0, 0, 'z', 'Axe (O,z)'),
      mkJoint('L12', 'Pivot bielle', 'pivot', 'S1', 'S2', 'A', 0, 0, 0, 'z', 'Axe parallèle (A,z)'),
      mkJoint('L23', 'Pivot-glissant piston', 'pivot_glissant', 'S2', 'S3', 'B', 70, 0, 0, 'x', 'Guidage axial (B,x)'),
    ],
  }),
  // 3. Quadrilatère articulé (Grashof four-bar)
  () => ({
    domain: 'Mécanismes à barres',
    solids: [
      mkSolid('S0', 'Bâti', '#64748B', 'Châssis', ['Cadre'], 'Acier', true),
      mkSolid('S1', 'Manivelle', '#00F5D4', 'Barre motrice', ['a'], 'Alu'),
      mkSolid('S2', 'Couplante', '#F59E0B', 'Bielle de couplage', ['c'], 'Acier'),
      mkSolid('S3', 'Balancier', '#A78BFA', 'Barre menée', ['d'], 'Acier'),
    ],
    joints: [
      mkJoint('L01', 'Pivot bâti-manivelle', 'pivot', 'S0', 'S1', 'O1', -80, 0, 0, 'z', 'Pivot entraînement'),
      mkJoint('L12', 'Pivot manivelle-couplante', 'pivot', 'S1', 'S2', 'A', 0, 30, 0, 'z', 'Articulation'),
      mkJoint('L23', 'Pivot couplante-balancier', 'pivot', 'S2', 'S3', 'B', 70, 50, 0, 'z', 'Articulation'),
      mkJoint('L03', 'Pivot bâti-balancier', 'pivot', 'S0', 'S3', 'O2', 80, 0, 0, 'z', 'Pivot fixe'),
    ],
  }),
  // 4. Cric à vis-écrou (screw jack)
  () => ({
    domain: 'Mécanismes de levage',
    solids: [
      mkSolid('S0', 'Bâti / socle', '#64748B', 'Référentiel', ['Socle'], 'Acier', true),
      mkSolid('S1', 'Vis de levage', '#00F5D4', 'Organe rotatif', ['Vis pas P'], 'Acier traité'),
      mkSolid('S2', 'Écrou / plateau', '#F59E0B', 'Sortie translation', ['Plateau'], 'Alu'),
    ],
    joints: [
      mkJoint('L01', 'Pivot vis dans bâti', 'pivot', 'S0', 'S1', 'O', -40, 0, 0, 'z', 'Maintien axial schématique'),
      mkJoint('L12', 'Filetage vis-écrou', 'helicoidale', 'S1', 'S2', 'F', 45, 0, 0, 'z', 'Relation course = P·θ / 2π'),
    ],
  }),
  // 5. Réducteur 2 étages (train d'engrenages)
  () => ({
    domain: 'Transmission mécanique',
    solids: [
      mkSolid('S0', 'Carter', '#64748B', 'Référentiel', ['Carter'], 'Fonte', true),
      mkSolid('S1', 'Arbre entrée', '#00F5D4', 'Entrée motrice', ['Pignon Z1'], 'Acier'),
      mkSolid('S2', 'Arbre intermédiaire', '#F59E0B', 'Transmission', ['Roue Z2 / Pignon Z3'], 'Acier'),
      mkSolid('S3', 'Arbre sortie', '#10B981', 'Sortie réductée', ['Roue Z4'], 'Acier'),
    ],
    joints: [
      mkJoint('L01', 'Pivot entrée', 'pivot', 'S0', 'S1', 'O1', -90, 0, 0, 'z', 'Axe (O1,z)'),
      mkJoint('L02', 'Pivot intermédiaire', 'pivot', 'S0', 'S2', 'O2', 0, 60, 0, 'z', 'Axe (O2,z)'),
      mkJoint('L03', 'Pivot sortie', 'pivot', 'S0', 'S3', 'O3', 90, 0, 0, 'z', 'Axe (O3,z)'),
      mkJoint('L12', 'Engrènement étage 1', 'engrenage', 'S1', 'S2', 'E1', -45, 30, 0, 'z', 'Rapport −Z1/Z2'),
      mkJoint('L23', 'Engrènement étagé 2', 'engrenage', 'S2', 'S3', 'E2', 45, 30, 0, 'z', 'Rapport −Z3/Z4'),
    ],
  }),
  // 6. Cisaille / ciseaux (scissor lift)
  () => ({
    domain: 'Mécanismes élévateurs',
    solids: [
      mkSolid('S0', 'Base', '#64748B', 'Référentiel', ['Châssis bas'], 'Acier', true),
      mkSolid('S1', 'Bras inférieur', '#00F5D4', 'Maillon 1', ['Barre'], 'Alu'),
      mkSolid('S2', 'Bras supérieur', '#F59E0B', 'Maillon 2', ['Barre'], 'Alu'),
      mkSolid('S3', 'Plateau', '#A78BFA', 'Charge', ['Plateau'], 'Acier'),
    ],
    joints: [
      mkJoint('L01', 'Pivot base-bas', 'pivot', 'S0', 'S1', 'O1', -60, -40, 0, 'z', 'Articulation'),
      mkJoint('L12', 'Croisement central', 'rotule', 'S1', 'S2', 'C', 0, 0, 0, 'z', 'Rotule centrale'),
      mkJoint('L23', 'Pivot haut-plateau', 'pivot', 'S2', 'S3', 'O2', 60, 40, 0, 'z', 'Articulation'),
      mkJoint('L03', 'Glissière base-plateau', 'glissiere', 'S0', 'S3', 'G', 70, -40, 0, 'x', 'Guidage translation'),
    ],
  }),
];

/** Picks a deterministic-but-varied topology from the prompt so the offline
 * synthesizer produces visibly different mechanisms instead of one repeating template. */
function pickLocalTopology(prompt: string, is3D: boolean): LocalTopology {
  const hash = [...prompt].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const builder = LOCAL_TOPOLOGY_BUILDERS[hash % LOCAL_TOPOLOGY_BUILDERS.length]!;
  return builder(is3D);
}

function markLocalSparkProject(project: MechaProject): MechaProject {
  project.subtitle = 'Synthèse locale · gabarit indicatif à valider';
  project.sourceClarity = Math.min(project.sourceClarity, 62);
  project.joints = project.joints.map((joint) => ({
    ...joint,
    isAssumed: true,
    confidence: Math.min(joint.confidence, 68),
  }));
  project.requirements = project.requirements.map((requirement) => ({
    ...requirement,
    status: 'À vérifier',
    verifiedBy: 'À valider dans l’atelier et par essai/mesure',
  }));
  return project;
}

function createLocalArchitecture(
  prompt: string,
  name: string,
  domain: string,
  raw: Omit<RawSparkResponse, 'name' | 'domain'>,
): MechaProject {
  const project = normalizeSparkResponse({ ...raw, name, domain, preset: raw.preset ?? 'generic' }, prompt);
  const date = new Date().toISOString().slice(0, 10);
  project.name = name;
  project.subtitle = 'Synthèse sémantique locale · gabarit indicatif à valider';
  project.sourceSummary = `Généré hors-ligne à partir de règles sémantiques. Demande : « ${prompt} »`;
  project.updatedAt = date;
  project.mu = typeof raw.mu === 'number' ? raw.mu : project.mu;
  project.mi = typeof raw.mi === 'number' ? raw.mi : project.mi;
  markLocalSparkProject(project);
  project.pedagogicalNotes = [
    'Gabarit hors-ligne : les cotes, matériaux et paramètres non fournis sont des hypothèses, pas des mesures.',
    ...(raw.auditNotes ?? []),
  ].join(' ');
  return project;
}
