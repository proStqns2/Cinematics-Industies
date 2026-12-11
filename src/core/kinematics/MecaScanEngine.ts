import { z } from 'zod';

const SolidSchema = z.object({
  id: z.string().regex(/^S\d+$/),
  label: z.string().min(1),
  color: z.string().regex(/^#[\da-fA-F]{6}$/),
  role: z.enum(['ground', 'input', 'intermediate', 'output']),
  x: z.number().finite(),
  y: z.number().finite(),
});

const JointSchema = z.object({
  id: z.string().regex(/^L\d+$/),
  label: z.string().min(1),
  type: z.enum(['pivot', 'glissiere', 'helicoidale', 'appui_plan', 'rotule', 'engrenage', 'came']),
  solid1: z.string().regex(/^S\d+$/),
  solid2: z.string().regex(/^S\d+$/),
  x: z.number().finite(),
  y: z.number().finite(),
  dof: z.number().int().min(0).max(6),
});

const MecaScanResultSchema = z.object({
  schemaVersion: z.literal(1),
  engine: z.literal('deterministic-template'),
  mechanism: z.enum(['slider-crank', 'four-bar', 'gear-pair', 'cam-follower', 'unresolved']),
  title: z.string().min(1),
  summary: z.string().min(1),
  matchedTerms: z.array(z.string()),
  solids: z.array(SolidSchema),
  joints: z.array(JointSchema),
  connectedComponents: z.number().int().min(0),
  cyclomaticNumber: z.number().int().min(0),
  limitations: z.array(z.string()),
}).superRefine((result, context) => {
  const solidIds = new Set(result.solids.map((solid) => solid.id));
  if (solidIds.size !== result.solids.length) {
    context.addIssue({ code: 'custom', path: ['solids'], message: 'Les identifiants de solides doivent être uniques.' });
  }
  const jointIds = new Set(result.joints.map((joint) => joint.id));
  if (jointIds.size !== result.joints.length) {
    context.addIssue({ code: 'custom', path: ['joints'], message: 'Les identifiants de liaisons doivent être uniques.' });
  }
  result.joints.forEach((joint, index) => {
    if (!solidIds.has(joint.solid1) || !solidIds.has(joint.solid2)) {
      context.addIssue({ code: 'custom', path: ['joints', index], message: 'Chaque liaison doit relier deux solides présents.' });
    }
    if (joint.solid1 === joint.solid2) {
      context.addIssue({ code: 'custom', path: ['joints', index], message: 'Une liaison ne peut pas relier un solide à lui-même.' });
    }
  });
  if (result.mechanism === 'unresolved' && (result.solids.length || result.joints.length)) {
    context.addIssue({ code: 'custom', path: ['mechanism'], message: 'Une analyse non résolue ne doit pas fabriquer de topologie.' });
  }
});

export type MecaScanResult = z.infer<typeof MecaScanResultSchema>;
export { MecaScanResultSchema };

const LIMITATIONS = [
  'Analyse lexicale locale : aucune IA, vision par ordinateur ou OpenCV n’est appelé.',
  'La topologie est un gabarit indicatif, pas une reconstruction des pièces, dimensions ou axes du mécanisme réel.',
  'Le nombre cyclomatique décrit uniquement le graphe proposé; mobilité et hyperstatisme ne sont pas calculés.',
];

const SOLID_COLORS = {
  ground: '#94a3b8',
  input: '#38bdf8',
  intermediate: '#f59e0b',
  output: '#34d399',
} as const;

function resultFor(
  mechanism: Exclude<MecaScanResult['mechanism'], 'unresolved'>,
  title: string,
  summary: string,
  matchedTerms: string[],
  solids: MecaScanResult['solids'],
  joints: MecaScanResult['joints'],
): MecaScanResult {
  const connectedComponents = countComponents(solids.map(({ id }) => id), joints);
  const cyclomaticNumber = Math.max(0, joints.length - solids.length + connectedComponents);
  return MecaScanResultSchema.parse({
    schemaVersion: 1,
    engine: 'deterministic-template',
    mechanism,
    title,
    summary,
    matchedTerms,
    solids,
    joints,
    connectedComponents,
    cyclomaticNumber,
    limitations: LIMITATIONS,
  });
}

function countComponents(solidIds: string[], joints: MecaScanResult['joints']): number {
  const adjacency = new Map(solidIds.map((id) => [id, [] as string[]]));
  joints.forEach(({ solid1, solid2 }) => {
    adjacency.get(solid1)?.push(solid2);
    adjacency.get(solid2)?.push(solid1);
  });
  const visited = new Set<string>();
  let components = 0;
  for (const id of solidIds) {
    if (visited.has(id)) continue;
    components += 1;
    const stack = [id];
    visited.add(id);
    while (stack.length) {
      for (const next of adjacency.get(stack.pop()!) ?? []) {
        if (visited.has(next)) continue;
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return components;
}

/**
 * Returns a cautious, local topology template for a small set of recognizable planar mechanisms.
 * It deliberately returns an unresolved result instead of inventing a graph for unknown descriptions.
 */
export function scanMecaDescription(description: string): MecaScanResult {
  const text = description.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
  const has = (pattern: RegExp) => pattern.test(text);

  if (has(/bielle.?manivelle|slider.?crank|manivelle.{0,32}piston|piston.{0,32}manivelle/)) {
    const matchedTerms = ['bielle-manivelle', 'piston/coulisseau'].filter((term) =>
      term === 'bielle-manivelle' ? has(/bielle|manivelle|slider.?crank/) : has(/piston|coulisseau/));
    const solids = [
      { id: 'S0', label: 'Bâti', color: SOLID_COLORS.ground, role: 'ground' as const, x: 92, y: 220 },
      { id: 'S1', label: 'Manivelle', color: SOLID_COLORS.input, role: 'input' as const, x: 250, y: 94 },
      { id: 'S2', label: 'Bielle', color: SOLID_COLORS.intermediate, role: 'intermediate' as const, x: 458, y: 94 },
      { id: 'S3', label: 'Coulisseau', color: SOLID_COLORS.output, role: 'output' as const, x: 650, y: 220 },
    ];
    return resultFor('slider-crank', 'Bielle–manivelle–piston', 'Gabarit plan à quatre solides, trois pivots et un guidage en translation.', matchedTerms, solids, [
      { id: 'L0', label: 'Pivot O', type: 'pivot', solid1: 'S0', solid2: 'S1', x: 171, y: 157, dof: 1 },
      { id: 'L1', label: 'Pivot A', type: 'pivot', solid1: 'S1', solid2: 'S2', x: 354, y: 94, dof: 1 },
      { id: 'L2', label: 'Pivot B', type: 'pivot', solid1: 'S2', solid2: 'S3', x: 554, y: 157, dof: 1 },
      { id: 'L3', label: 'Glissière', type: 'glissiere', solid1: 'S3', solid2: 'S0', x: 371, y: 286, dof: 1 },
    ]);
  }

  if (has(/quadrilatere articule|quatre.?barres|4.?barres|four.?bar|grashof|manivelle.?balancier|double manivelle/)) {
    const matchedTerms = ['quadrilatère articulé'].filter(() => has(/quadrilatere|quatre.?barres|4.?barres|four.?bar|grashof/));
    const solids = [
      { id: 'S0', label: 'Bâti', color: SOLID_COLORS.ground, role: 'ground' as const, x: 115, y: 260 },
      { id: 'S1', label: 'Manivelle', color: SOLID_COLORS.input, role: 'input' as const, x: 250, y: 115 },
      { id: 'S2', label: 'Coupleur', color: SOLID_COLORS.intermediate, role: 'intermediate' as const, x: 520, y: 115 },
      { id: 'S3', label: 'Balancier', color: SOLID_COLORS.output, role: 'output' as const, x: 655, y: 260 },
    ];
    return resultFor('four-bar', 'Quadrilatère articulé', 'Gabarit plan à quatre solides reliés par quatre pivots.', matchedTerms, solids, [
      { id: 'L0', label: 'Pivot O₁', type: 'pivot', solid1: 'S0', solid2: 'S1', x: 183, y: 188, dof: 1 },
      { id: 'L1', label: 'Pivot A', type: 'pivot', solid1: 'S1', solid2: 'S2', x: 385, y: 115, dof: 1 },
      { id: 'L2', label: 'Pivot B', type: 'pivot', solid1: 'S2', solid2: 'S3', x: 588, y: 188, dof: 1 },
      { id: 'L3', label: 'Pivot O₂', type: 'pivot', solid1: 'S3', solid2: 'S0', x: 385, y: 326, dof: 1 },
    ]);
  }

  if (has(/came.?poussoir|cam.?follower|came.{0,30}(galet|suiveur)|galet.{0,30}came/)) {
    const solids = [
      { id: 'S0', label: 'Bâti', color: SOLID_COLORS.ground, role: 'ground' as const, x: 118, y: 220 },
      { id: 'S1', label: 'Came', color: SOLID_COLORS.input, role: 'input' as const, x: 365, y: 105 },
      { id: 'S2', label: 'Poussoir', color: SOLID_COLORS.output, role: 'output' as const, x: 610, y: 220 },
    ];
    return resultFor('cam-follower', 'Came–poussoir', 'Gabarit plan : pivot de came, guidage du poussoir et contact de came.', ['came', 'poussoir'], solids, [
      { id: 'L0', label: 'Pivot', type: 'pivot', solid1: 'S0', solid2: 'S1', x: 242, y: 162, dof: 1 },
      { id: 'L1', label: 'Glissière', type: 'glissiere', solid1: 'S0', solid2: 'S2', x: 365, y: 306, dof: 1 },
      { id: 'L2', label: 'Contact came', type: 'came', solid1: 'S1', solid2: 'S2', x: 487, y: 162, dof: 1 },
    ]);
  }

  if (has(/paire d'engrenages|engrenages? (exterieurs?|interieurs?)|deux engrenages|gear pair|gear train/)) {
    const solids = [
      { id: 'S0', label: 'Bâti', color: SOLID_COLORS.ground, role: 'ground' as const, x: 375, y: 305 },
      { id: 'S1', label: 'Roue menante', color: SOLID_COLORS.input, role: 'input' as const, x: 205, y: 115 },
      { id: 'S2', label: 'Roue menée', color: SOLID_COLORS.output, role: 'output' as const, x: 545, y: 115 },
    ];
    return resultFor('gear-pair', 'Paire d’engrenages', 'Gabarit plan : deux roues en pivot dans le bâti et une transmission par engrènement.', ['paire d’engrenages'], solids, [
      { id: 'L0', label: 'Pivot menant', type: 'pivot', solid1: 'S0', solid2: 'S1', x: 290, y: 210, dof: 1 },
      { id: 'L1', label: 'Pivot mené', type: 'pivot', solid1: 'S0', solid2: 'S2', x: 460, y: 210, dof: 1 },
      { id: 'L2', label: 'Engrènement', type: 'engrenage', solid1: 'S1', solid2: 'S2', x: 375, y: 115, dof: 1 },
    ]);
  }

  return MecaScanResultSchema.parse({
    schemaVersion: 1,
    engine: 'deterministic-template',
    mechanism: 'unresolved',
    title: 'Aucune topologie reconnue',
    summary: description.trim()
      ? 'La description ne correspond pas aux gabarits pris en charge. Aucun solide ni liaison n’a été inventé.'
      : 'Saisissez une description de mécanisme pour lancer l’analyse locale.',
    matchedTerms: [],
    solids: [],
    joints: [],
    connectedComponents: 0,
    cyclomaticNumber: 0,
    limitations: LIMITATIONS,
  });
}
