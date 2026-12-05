import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';

/**
 * Strict Zod schemas for validating Gemini multimodal JSON output BEFORE
 * injecting anything into the ISO 3952 editor, joint graph, or SysML views.
 */

export const AxisNameSchema = z.enum(['x', 'y', 'z', '-x', '-y', '-z']).default('z');

export const JointTypeSchema = z.enum([
  'encastrement',
  'pivot',
  'glissiere',
  'helicoidale',
  'pivot_glissant',
  'rotule',
  'rotule_doigt',
  'appui_plan',
  'lineaire_annulaire',
  'lineaire_rectiligne',
  'ponctuelle',
  'engrenage',
]);

export const Vec3Schema = z.object({
  x: z.number().finite().min(-5000).max(5000),
  y: z.number().finite().min(-5000).max(5000),
  z: z.number().finite().min(-5000).max(5000).default(0),
});

export const SolidGeminiSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^S\d+$/, 'L’identifiant solide doit suivre le format S0, S1, S2…'),
  name: z.string().trim().min(2, 'Nom de solide trop court').max(80),
  shortName: z.string().trim().min(1).max(24).optional(),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Couleur hexadécimale attendue (ex: #00F5D4)')
    .default('#00F5D4'),
  isGround: z.boolean().default(false),
  role: z.string().trim().min(2).max(160).default('Classe d’équivalence mobile'),
  material: z.string().trim().max(60).optional(),
  massKg: z.number().positive().max(100000).optional(),
  parts: z.array(z.string().trim().min(1)).default([]),
});

export const JointGeminiSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^L\d+$/, 'L’identifiant liaison doit suivre le format L01, L12…'),
    name: z.string().trim().min(2).max(80),
    type: JointTypeSchema,
    solid1: z.string().trim().regex(/^S\d+$/),
    solid2: z.string().trim().regex(/^S\d+$/),
    centerLabel: z.string().trim().min(1).max(6),
    position: Vec3Schema,
    axis: AxisNameSchema,
    pitchMm: z.number().positive().max(500).optional(),
    gearRatio: z.number().min(-20).max(20).optional(),
    confidence: z.number().min(0).max(100).default(92),
    geometricCondition: z.string().trim().max(160).optional(),
  })
  .refine((j) => j.solid1 !== j.solid2, {
    message: 'Une liaison doit relier deux solides distincts (solid1 ≠ solid2).',
    path: ['solid2'],
  });

export const RequirementGeminiSchema = z.object({
  id: z.string().trim().min(3).max(24),
  title: z.string().trim().min(3).max(100),
  text: z.string().trim().min(5).max(400),
  type: z
    .enum(['Fonctionnelle', 'Performance', 'Sécurité', 'Contrainte', 'Cinématique', 'Interface'])
    .default('Fonctionnelle'),
  criterion: z.string().trim().min(1).max(120),
  targetValue: z.number().finite(),
  unit: z.string().trim().max(24),
  comparator: z.enum(['<=', '>=', '=', '±', '<', '>']).default('>='),
  status: z.enum(['Validée', 'À vérifier', 'Critique', 'Hypothèse']).default('À vérifier'),
  satisfiedBy: z.array(z.string()).default([]),
  verifiedBy: z.string().default('Simulation cinématique'),
});

export const BddBlockGeminiSchema = z.object({
  id: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(80),
  stereotype: z
    .enum(['system', 'subsystem', 'actuator', 'sensor', 'mechanical', 'controller', 'power'])
    .default('mechanical'),
  solidIds: z.array(z.string()).default([]),
  operations: z.array(z.string()).default([]),
  parts: z.array(z.string()).default([]),
});

export const MechaProjectGeminiSchema = z
  .object({
    name: z.string().trim().min(3, 'Nom du mécanisme requis (min 3 car.)').max(120),
    subtitle: z.string().trim().max(220).default('Généré par Gemini Multimodal'),
    domain: z.string().trim().max(80).default('Mécanique industrielle'),
    solids: z.array(SolidGeminiSchema).min(2, 'Il faut au moins 2 solides (S0 bâti + S1 mobile).'),
    joints: z.array(JointGeminiSchema).min(1, 'Il faut au moins 1 liaison ISO 3952.'),
    requirements: z.array(RequirementGeminiSchema).default([]),
    bddBlocks: z.array(BddBlockGeminiSchema).default([]),
    mu: z.number().int().min(0).max(12).default(1),
    mi: z.number().int().min(0).max(12).default(0),
    pedagogicalNotes: z.string().max(2000).default(''),
  })
  .superRefine((proj, ctx) => {
    const solidSet = new Set(proj.solids.map((s) => s.id));
    if (!proj.solids.some((s) => s.isGround)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['solids'],
        message: 'Aucun solide bâti fixe (isGround: true) n’a été déclaré.',
      });
    }
    proj.joints.forEach((j, idx) => {
      if (!solidSet.has(j.solid1)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['joints', idx, 'solid1'],
          message: `Référence inconnue solid1="${j.solid1}" (absente de solids[]).`,
        });
      }
      if (!solidSet.has(j.solid2)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['joints', idx, 'solid2'],
          message: `Référence inconnue solid2="${j.solid2}" (absente de solids[]).`,
        });
      }
    });
  });

export type ValidatedGeminiMechaProject = z.infer<typeof MechaProjectGeminiSchema>;

export interface ZodValidationIssue {
  path: string;
  message: string;
  code: string;
}

export interface ZodValidationReport {
  ok: boolean;
  data?: ValidatedGeminiMechaProject;
  issues: ZodValidationIssue[];
  parseError?: string;
  stats: {
    solids: number;
    joints: number;
    requirements: number;
    bddBlocks: number;
    checkedAt: string;
  };
}

/** Parse raw JSON text and strictly validate it against `MechaProjectGeminiSchema`. */
export function validateGeminiProjectJson(rawJson: string): ZodValidationReport {
  const checkedAt = new Date().toLocaleTimeString('fr-FR');
  let parsed: unknown;
  try {
    // Strip markdown ```json fences if Gemini returned them
    const cleaned = rawJson
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '');
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      parseError: err instanceof Error ? err.message : 'Erreur de syntaxe JSON',
      issues: [
        {
          path: '$root',
          code: 'invalid_json',
          message: `JSON mal formé : ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
      stats: { solids: 0, joints: 0, requirements: 0, bddBlocks: 0, checkedAt },
    };
  }

  const res = MechaProjectGeminiSchema.safeParse(parsed);
  if (res.success) {
    return {
      ok: true,
      data: res.data,
      issues: [],
      stats: {
        solids: res.data.solids.length,
        joints: res.data.joints.length,
        requirements: res.data.requirements.length,
        bddBlocks: res.data.bddBlocks.length,
        checkedAt,
      },
    };
  }

  const rec = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  return {
    ok: false,
    issues: res.error.issues.map((iss) => ({
      path: iss.path.length > 0 ? iss.path.join('.') : '$root',
      message: iss.message,
      code: iss.code,
    })),
    stats: {
      solids: Array.isArray(rec.solids) ? rec.solids.length : 0,
      joints: Array.isArray(rec.joints) ? rec.joints.length : 0,
      requirements: Array.isArray(rec.requirements) ? rec.requirements.length : 0,
      bddBlocks: Array.isArray(rec.bddBlocks) ? rec.bddBlocks.length : 0,
      checkedAt,
    },
  };
}

/**
 * Sample structured Gemini JSON payload (useful in the interactive Zod Auditeur sandbox).
 */
export const SAMPLE_GEMINI_VALID_JSON = JSON.stringify(
  {
    name: 'Presse à genouillère isostatique',
    subtitle: 'Modèle ISO 3952 validé par Zod + @google/genai',
    domain: 'Robotique & Assemblage',
    mu: 1,
    mi: 0,
    solids: [
      { id: 'S0', name: 'Bâti fixe', shortName: 'Bâti', color: '#64748B', isGround: true, role: 'Référentiel R0', material: 'Acier S235', massKg: 4.2, parts: ['Socle'] },
      { id: 'S1', name: 'Levier moteur', shortName: 'Levier', color: '#00F5D4', isGround: false, role: 'Entrée angulaire θ1', material: 'Aluminium 6061', massKg: 0.65, parts: ['Manivelle'] },
      { id: 'S2', name: 'Bielle intermédiaire', shortName: 'Bielle', color: '#F59E0B', isGround: false, role: 'Transmission efforts', material: 'Acier 42CrMo4', massKg: 0.45, parts: ['Tige'] },
      { id: 'S3', name: 'Coulisseau presseur', shortName: 'Piston', color: '#38BDF8', isGround: false, role: 'Translation sortie x', material: 'Bronze CuSn8', massKg: 0.9, parts: ['Patin'] },
    ],
    joints: [
      { id: 'L01', name: 'Pivot moteur O', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', position: { x: -80, y: 0, z: 0 }, axis: 'z', confidence: 98 },
      { id: 'L12', name: 'Pivot A', type: 'pivot', solid1: 'S1', solid2: 'S2', centerLabel: 'A', position: { x: -20, y: 55, z: 0 }, axis: 'z', confidence: 96 },
      { id: 'L23', name: 'Rotule B', type: 'rotule', solid1: 'S2', solid2: 'S3', centerLabel: 'B', position: { x: 85, y: 0, z: 0 }, axis: 'z', confidence: 94 },
      { id: 'L03', name: 'Glissière bâti', type: 'glissiere', solid1: 'S0', solid2: 'S3', centerLabel: 'C', position: { x: 110, y: 0, z: 0 }, axis: 'x', confidence: 99 },
    ],
    requirements: [
      { id: 'REQ-01', title: 'Effort de serrage nominal', text: 'Appliquer un effort minimal de 1500 N en position verrouillée.', type: 'Performance', criterion: 'F_serrage ≥ 1500 N', targetValue: 1500, unit: 'N', comparator: '>=', status: 'À vérifier', satisfiedBy: ['BLK-S3'], verifiedBy: 'Simulation statique' },
    ],
    bddBlocks: [
      { id: 'BLK-SYS', name: 'Presse genouillère', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3'], operations: ['serrer()', 'ouvrir()'], parts: ['S0', 'S1', 'S2', 'S3'] },
      { id: 'BLK-S3', name: 'Coulisseau presseur', stereotype: 'mechanical', solidIds: ['S3'], operations: ['guider()'], parts: ['Patin'] },
    ],
    pedagogicalNotes: 'Amplification mécanique élevée près du point mort haut (α → 0).',
  },
  null,
  2
);

/**
 * Real `@google/genai` SDK wrapper forcing JSON output and running strict Zod validation.
 * Works directly in browser when the user provides their own Gemini API key.
 */
export async function generateValidatedMechaWithGenAI(params: {
  apiKey: string;
  model?: string;
  prompt: string;
  inlineImages?: Array<{ mimeType: string; dataBase64: string }>;
}): Promise<{ rawText: string; validation: ZodValidationReport; modelUsed: string }> {
  const modelUsed = params.model || 'gemini-2.5-flash';
  const ai = new GoogleGenAI({ apiKey: params.apiKey });

  const systemInstruction = `Tu es un ingénieur mécanique CPGE / SysML expert en schématisation cinématique ISO 3952.
Réponds UNIQUEMENT avec un objet JSON strict respectant exactement ces clés :
{ name, subtitle, domain, mu, mi, solids: [{ id:"S0", name, shortName, color:"#RRGGBB", isGround, role, material, massKg, parts:[] }], joints: [{ id:"L01", name, type, solid1, solid2, centerLabel, position:{x,y,z}, axis:"z", confidence }], requirements: [{ id, title, text, type, criterion, targetValue, unit, comparator, status, satisfiedBy:[], verifiedBy }], bddBlocks: [{ id, name, stereotype, solidIds:[], operations:[], parts:[] }], pedagogicalNotes }.
Types de liaison autorisés : encastrement, pivot, glissiere, helicoidale, pivot_glissant, rotule, rotule_doigt, appui_plan, lineaire_annulaire, lineaire_rectiligne, ponctuelle, engrenage.`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: `${systemInstruction}\n\nDemande utilisateur : ${params.prompt}` },
  ];

  for (const img of params.inlineImages ?? []) {
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.dataBase64 } });
  }

  const response = await ai.models.generateContent({
    model: modelUsed,
    contents: [{ role: 'user', parts }],
    config: {
      responseMimeType: 'application/json',
      temperature: 0.25,
    },
  });

  const rawText = response.text ?? '{}';
  const validation = validateGeminiProjectJson(rawText);
  return { rawText, validation, modelUsed };
}
