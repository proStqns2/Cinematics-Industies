import { z } from 'zod';

export const CAD_AI_MATERIALS = [
  'Acier S235JR', 'Aluminium 6061-T6', 'Inox 316L', 'Titane Ti-6Al-4V',
  'ABS Technique', 'Caoutchouc / Élastomère', 'Cuivre', 'Fonte / béton (hypothèse)',
] as const;

export const CadPrimitiveOperationSchema = z.object({
  op: z.literal('ADD_PRIMITIVE'),
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  kind: z.enum(['box', 'chamfered_box', 'cylinder', 'hollow_tube', 'spur_gear', 'flange_iso', 'l_bracket', 'spring_helix', 'sphere']),
  dimensions: z.object({
    width: z.number().positive().max(2000).optional(), height: z.number().positive().max(2000).optional(), depth: z.number().positive().max(2000).optional(),
    radius: z.number().positive().max(1000).optional(), innerRadius: z.number().min(0).max(990).optional(), teeth: z.number().int().min(6).max(120).optional(),
    module: z.number().positive().max(20).optional(), pitchMm: z.number().positive().max(200).optional(),
  }).passthrough(),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  rotation: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).default([0, 0, 0]),
  material: z.enum(CAD_AI_MATERIALS),
  densityKgM3: z.number().min(50).max(25000),
  color: z.string().regex(/^#[\da-fA-F]{6}$/),
  rationale: z.string().max(300).default(''),
});

export const CadBooleanOperationSchema = z.object({
  op: z.literal('CSG_BOOLEAN'), operation: z.enum(['UNION', 'SUBTRACT', 'INTERSECT']), targetId: z.string(), toolId: z.string(),
  rationale: z.string().max(300).default(''),
});
export const CadConstraintOperationSchema = z.object({
  op: z.literal('ADD_CONSTRAINT'), type: z.enum(['COAXIAL', 'PLANAR_MATE', 'REVOLUTE_JOINT']), partA: z.string(), partB: z.string(),
  axis: z.enum(['x', 'y', 'z']).default('z'), value: z.number().finite().default(0), rationale: z.string().max(300).default(''),
});
export const CadImportGlbOperationSchema = z.object({ op: z.literal('IMPORT_GLB_MESH'), partId: z.string(), glbBase64: z.string().max(25_000_000).optional(), url: z.string().url().optional() }).refine((value) => Boolean(value.glbBase64 || value.url), 'Fournir un maillage GLB.');
export const CadOperationSchema = z.discriminatedUnion('op', [CadPrimitiveOperationSchema, CadBooleanOperationSchema, CadConstraintOperationSchema, CadImportGlbOperationSchema]);
export const CadAssemblyProposalSchema = z.object({
  name: z.string().min(2).max(120), prompt: z.string().min(2).max(4000), source: z.enum(['local-semantic', 'provider']),
  operations: z.array(CadOperationSchema).min(2).max(80), assumptions: z.array(z.string().max(500)).max(20), warnings: z.array(z.string().max(500)).max(20),
}).superRefine((proposal, context) => {
  const partIds = new Set<string>();
  for (const [index, operation] of proposal.operations.entries()) {
    if (operation.op === 'ADD_PRIMITIVE') {
      if (partIds.has(operation.id)) context.addIssue({ code: 'custom', path: ['operations', index, 'id'], message: 'Identifiant de pièce dupliqué.' });
      partIds.add(operation.id);
    }
  }
  for (const [index, operation] of proposal.operations.entries()) {
    if (operation.op === 'ADD_CONSTRAINT' && (!partIds.has(operation.partA) || !partIds.has(operation.partB) || operation.partA === operation.partB)) context.addIssue({ code: 'custom', path: ['operations', index], message: 'La contrainte doit référencer deux pièces générées distinctes.' });
    if (operation.op === 'CSG_BOOLEAN' && (!partIds.has(operation.targetId) || !partIds.has(operation.toolId) || operation.targetId === operation.toolId)) context.addIssue({ code: 'custom', path: ['operations', index], message: 'L’opération CSG doit référencer deux pièces distinctes existantes.' });
  }
  if ([...partIds].length < 2) context.addIssue({ code: 'custom', path: ['operations'], message: 'Une proposition doit générer au moins deux pièces.' });
});

export type CadAssemblyProposal = z.infer<typeof CadAssemblyProposalSchema>;
export type CadPrimitiveOperation = z.infer<typeof CadPrimitiveOperationSchema>;

const MAT = {
  steel: { material: 'Acier S235JR' as const, density: 7850, color: '#8995a3' },
  hardened: { material: 'Acier S235JR' as const, density: 7850, color: '#596777' },
  inox: { material: 'Inox 316L' as const, density: 8000, color: '#d7e0ea' },
  alu: { material: 'Aluminium 6061-T6' as const, density: 2700, color: '#b6c3d3' },
  abs: { material: 'ABS Technique' as const, density: 1040, color: '#f2f4f6' },
  rubber: { material: 'Caoutchouc / Élastomère' as const, density: 1150, color: '#222a33' },
  concrete: { material: 'Fonte / béton (hypothèse)' as const, density: 2100, color: '#6c7074' },
  copper: { material: 'Cuivre' as const, density: 8960, color: '#bf754a' },
};

function part(id: string, name: string, kind: CadPrimitiveOperation['kind'], dimensions: CadPrimitiveOperation['dimensions'], position: [number, number, number], material: keyof typeof MAT, rationale = ''): CadPrimitiveOperation {
  return CadPrimitiveOperationSchema.parse({ op: 'ADD_PRIMITIVE', id, name, kind, dimensions, position, rotation: [0, 0, 0], ...MAT[material], densityKgM3: MAT[material].density, rationale });
}
function mate(partA: string, partB: string, type: 'COAXIAL' | 'PLANAR_MATE' | 'REVOLUTE_JOINT', rationale = '') {
  return { op: 'ADD_CONSTRAINT' as const, type, partA, partB, axis: 'z' as const, value: 0, rationale };
}
function slugId(name: string, index: number) { return `${name}-${index + 1}`; }

/** Deterministic, prompt-aware assemblies. All dimensions are design assumptions, never measured facts. */
export function buildCadAssemblyProposal(prompt: string): CadAssemblyProposal {
  const query = prompt.trim();
  const low = query.toLocaleLowerCase('fr');
  const operations: CadAssemblyProposal['operations'] = [];
  let name = 'Assemblage mécanique conceptuel';
  const add = (label: string, kind: CadPrimitiveOperation['kind'], dims: CadPrimitiveOperation['dimensions'], pos: [number, number, number], mat: keyof typeof MAT, why = '') => operations.push(part(slugId('piece', operations.filter((op) => op.op === 'ADD_PRIMITIVE').length), label, kind, dims, pos, mat, why));

  if (/lave[- ]linge|machine\s*(a|à)\s*laver|washing machine/.test(low)) {
    name = 'Lave-linge frontal — assemblage paramétrique conceptuel';
    add('Flanc gauche de châssis tôlerie', 'chamfered_box', { width: 24, height: 820, depth: 560 }, [-288, 410, 0], 'steel', 'Panneau latéral; épaisseur nominale 24 mm modélisée comme volume.');
    add('Flanc droit de châssis tôlerie', 'chamfered_box', { width: 24, height: 820, depth: 560 }, [288, 410, 0], 'steel');
    add('Traverse supérieure du châssis', 'chamfered_box', { width: 600, height: 24, depth: 560 }, [0, 808, 0], 'steel');
    add('Socle du châssis', 'chamfered_box', { width: 600, height: 36, depth: 560 }, [0, 18, 0], 'steel');
    add('Cuve externe étanche (Ø510)', 'hollow_tube', { radius: 255, innerRadius: 235, height: 330 }, [0, 455, 5], 'abs', 'Axe Z; cuve et volume d’eau représentés par une enveloppe tubulaire simplifiée.');
    add('Tambour perforé inox (Ø460)', 'hollow_tube', { radius: 230, innerRadius: 215, height: 300 }, [0, 455, 12], 'inox', 'Les perforations ne sont pas individualisées dans ce maillage paramétrique.');
    add('Arbre d’entraînement Ø30', 'cylinder', { radius: 15, height: 260 }, [0, 455, -190], 'hardened');
    add('Grande poulie menée Ø280', 'spur_gear', { radius: 140, innerRadius: 15, height: 16, teeth: 56, module: 5 }, [0, 455, -225], 'alu', 'Géométrie de couronne estimée; nombre de dents et profil de courroie à valider.');
    add('Moteur électrique sous cuve', 'chamfered_box', { width: 150, height: 120, depth: 190 }, [-175, 265, -215], 'steel');
    add('Contrepoids supérieur', 'chamfered_box', { width: 190, height: 105, depth: 75 }, [175, 650, 20], 'concrete');
    add('Ressort de suspension gauche', 'spring_helix', { radius: 16, height: 115, pitchMm: 14 }, [-180, 740, 0], 'steel');
    add('Ressort de suspension droit', 'spring_helix', { radius: 16, height: 115, pitchMm: 14 }, [180, 740, 0], 'steel');
    operations.push(mate('piece-5', 'piece-6', 'COAXIAL', 'Cuve et tambour coaxiaux; jeu radial indicatif de 5 mm.'));
    operations.push(mate('piece-6', 'piece-7', 'REVOLUTE_JOINT', 'L’arbre entraîne le tambour en rotation.'));
    operations.push(mate('piece-7', 'piece-8', 'COAXIAL', 'Poulie centrée sur l’arbre.'));
  } else if (/réducteur|reducteur|gearbox|train d.engrenages/.test(low)) {
    name = 'Réducteur deux étages — assemblage paramétrique conceptuel';
    add('Carter inférieur', 'chamfered_box', { width: 230, height: 28, depth: 150 }, [0, -55, 0], 'steel');
    add('Arbre d’entrée', 'cylinder', { radius: 12, height: 150 }, [-48, 0, 0], 'hardened');
    add('Pignon d’entrée Z20 m2.5', 'spur_gear', { radius: 25, innerRadius: 12, height: 18, teeth: 20, module: 2.5 }, [-48, 0, 0], 'hardened');
    add('Arbre intermédiaire', 'cylinder', { radius: 15, height: 150 }, [27, 0, 0], 'hardened');
    add('Roue menée Z60 m2.5', 'spur_gear', { radius: 75, innerRadius: 15, height: 20, teeth: 60, module: 2.5 }, [27, 0, 0], 'steel');
    add('Pignon secondaire Z18 m2', 'spur_gear', { radius: 18, innerRadius: 15, height: 18, teeth: 18, module: 2 }, [27, 0, 48], 'hardened');
    add('Arbre de sortie', 'cylinder', { radius: 15, height: 150 }, [91, 0, 48], 'hardened');
    add('Roue de sortie Z54 m2', 'spur_gear', { radius: 54, innerRadius: 15, height: 22, teeth: 54, module: 2 }, [91, 0, 48], 'steel');
    add('Couvercle de carter', 'chamfered_box', { width: 230, height: 20, depth: 150 }, [0, 65, 0], 'steel');
    operations.push(mate('piece-2', 'piece-3', 'COAXIAL'), mate('piece-4', 'piece-5', 'COAXIAL'), mate('piece-7', 'piece-8', 'COAXIAL'));
  } else if (/pompe/.test(low)) {
    name = 'Pompe centrifuge — assemblage conceptuel';
    add('Socle pompe', 'chamfered_box', { width: 260, height: 24, depth: 150 }, [0, -55, 0], 'steel');
    add('Corps volute simplifié', 'hollow_tube', { radius: 105, innerRadius: 45, height: 70 }, [0, 0, 0], 'steel');
    add('Roue hydraulique', 'spur_gear', { radius: 82, innerRadius: 12, height: 24, teeth: 12, module: 6 }, [0, 0, 0], 'inox');
    add('Arbre moteur', 'cylinder', { radius: 12, height: 180 }, [0, 0, -95], 'hardened');
    add('Bride aspiration', 'flange_iso', { radius: 58, innerRadius: 34, height: 14 }, [0, 0, 80], 'inox');
    add('Bride refoulement', 'flange_iso', { radius: 45, innerRadius: 25, height: 14 }, [90, 0, 0], 'inox');
    add('Moteur électrique', 'chamfered_box', { width: 110, height: 135, depth: 130 }, [0, -20, -190], 'steel');
    add('Accouplement élastomère', 'cylinder', { radius: 25, height: 35 }, [0, 0, -75], 'rubber');
    operations.push(mate('piece-3', 'piece-4', 'COAXIAL'), mate('piece-4', 'piece-5', 'COAXIAL'));
  } else if (/rover|ch[aâ]ssis|véhicule|vehicule/.test(low)) {
    name = 'Châssis de rover — assemblage conceptuel';
    add('Plateau central du châssis', 'chamfered_box', { width: 460, height: 28, depth: 340 }, [0, 180, 0], 'alu');
    add('Traverses avant/arrière', 'box', { width: 460, height: 32, depth: 36 }, [0, 160, -150], 'alu');
    add('Traverse arrière', 'box', { width: 460, height: 32, depth: 36 }, [0, 160, 150], 'alu');
    add('Support batterie', 'chamfered_box', { width: 180, height: 20, depth: 130 }, [0, 205, 0], 'steel');
    for (const [i, x] of [-1, 1].entries()) for (const [j, z] of [-1, 1].entries()) add(`Roue motrice ${i * 2 + j + 3}`, 'cylinder', { radius: 78, height: 42 }, [x * 255, 80, z * 175], 'rubber');
    add('Mât capteurs', 'cylinder', { radius: 14, height: 260 }, [0, 350, 0], 'alu');
    add('Plateforme capteurs', 'chamfered_box', { width: 150, height: 35, depth: 120 }, [0, 480, 0], 'abs');
  } else if (/support.*moteur|moteur.*support|bracket|équerre|equerre/.test(low)) {
    name = 'Support moteur — assemblage paramétrique conceptuel';
    add('Semelle de fixation', 'chamfered_box', { width: 180, height: 16, depth: 130 }, [0, 8, 0], 'alu');
    add('Flasque verticale', 'chamfered_box', { width: 16, height: 150, depth: 130 }, [-82, 83, 0], 'alu');
    add('Nervure gauche', 'l_bracket', { width: 25, height: 110, depth: 85 }, [-40, 70, 0], 'steel');
    add('Nervure droite', 'l_bracket', { width: 25, height: 110, depth: 85 }, [40, 70, 0], 'steel');
    add('Moteur de référence', 'cylinder', { radius: 48, height: 120 }, [0, 155, 0], 'steel');
    add('Arbre moteur', 'cylinder', { radius: 12, height: 80 }, [0, 155, 95], 'hardened');
    add('Bride de moteur', 'flange_iso', { radius: 64, innerRadius: 12, height: 10 }, [0, 155, 54], 'alu');
    for (let i = 0; i < 4; i++) add(`Vis de fixation M8 ${i + 1}`, 'cylinder', { radius: 4, height: 28 }, [i % 2 ? 55 : -55, 20, i < 2 ? -45 : 45], 'hardened');
  } else if (/bras robot|robotique|robot arm|manipulateur/.test(low)) {
    name = 'Bras robotique plan — chaîne de liaisons conceptuelle';
    add('Embase fixe', 'cylinder', { radius: 68, height: 30 }, [0, 15, 0], 'steel');
    add('Colonne', 'cylinder', { radius: 35, height: 230 }, [0, 145, 0], 'alu');
    add('Bras proximal', 'box', { width: 52, height: 46, depth: 240 }, [0, 300, 110], 'alu');
    add('Articulation coude', 'cylinder', { radius: 48, height: 42 }, [0, 300, 235], 'steel');
    add('Avant-bras', 'box', { width: 40, height: 38, depth: 210 }, [0, 300, 350], 'alu');
    add('Poignet', 'cylinder', { radius: 30, height: 40 }, [0, 300, 465], 'steel');
    add('Effecteur terminal', 'chamfered_box', { width: 90, height: 50, depth: 70 }, [0, 270, 520], 'steel');
    operations.push(mate('piece-2', 'piece-3', 'REVOLUTE_JOINT'), mate('piece-3', 'piece-5', 'REVOLUTE_JOINT'), mate('piece-5', 'piece-7', 'REVOLUTE_JOINT'));
  } else if (/suspension|amortisseur/.test(low)) {
    name = 'Suspension double triangulation — assemblage conceptuel';
    add('Berceau châssis', 'chamfered_box', { width: 420, height: 55, depth: 160 }, [0, 230, 0], 'steel');
    add('Bras inférieur gauche', 'l_bracket', { width: 240, height: 25, depth: 100 }, [-170, 125, 0], 'alu');
    add('Bras supérieur gauche', 'l_bracket', { width: 180, height: 20, depth: 75 }, [-140, 320, 0], 'alu');
    add('Porte-moyeu', 'hollow_tube', { radius: 55, innerRadius: 24, height: 90 }, [-315, 225, 0], 'steel');
    add('Amortisseur hélicoïdal', 'spring_helix', { radius: 34, height: 220, pitchMm: 24 }, [-210, 260, 0], 'steel');
    add('Tige amortisseur', 'cylinder', { radius: 12, height: 210 }, [-210, 260, 0], 'hardened');
    add('Bras inférieur droit', 'l_bracket', { width: 240, height: 25, depth: 100 }, [170, 125, 0], 'alu');
    add('Bras supérieur droit', 'l_bracket', { width: 180, height: 20, depth: 75 }, [140, 320, 0], 'alu');
    add('Porte-moyeu droit', 'hollow_tube', { radius: 55, innerRadius: 24, height: 90 }, [315, 225, 0], 'steel');
  } else if (/turbine|turbomach/.test(low)) {
    name = 'Turbine rotor / stator — assemblage conceptuel';
    add('Carcasse', 'hollow_tube', { radius: 180, innerRadius: 140, height: 280 }, [0, 0, 0], 'steel');
    add('Arbre rotor', 'cylinder', { radius: 25, height: 360 }, [0, 0, 0], 'hardened');
    add('Disque rotor 1', 'flange_iso', { radius: 135, innerRadius: 25, height: 22 }, [0, 0, -75], 'hardened');
    add('Disque rotor 2', 'flange_iso', { radius: 135, innerRadius: 25, height: 22 }, [0, 0, 75], 'hardened');
    add('Palier amont', 'hollow_tube', { radius: 48, innerRadius: 25, height: 32 }, [0, 0, -145], 'steel');
    add('Palier aval', 'hollow_tube', { radius: 48, innerRadius: 25, height: 32 }, [0, 0, 145], 'steel');
    add('Couronne statorique amont', 'flange_iso', { radius: 128, innerRadius: 70, height: 14 }, [0, 0, -115], 'steel');
    add('Couronne statorique aval', 'flange_iso', { radius: 128, innerRadius: 70, height: 14 }, [0, 0, 115], 'steel');
  } else {
    name = `Assemblage conceptuel — ${query.slice(0, 64)}`;
    // Never present a lone generic block. Unsupported domains receive a multi-component architecture scaffold.
    add('Bâti / support principal', 'chamfered_box', { width: 180, height: 28, depth: 120 }, [0, 0, 0], 'steel', 'Gabarit structural multi-pièces; adapter les dimensions au cahier des charges.');
    add('Arbre ou axe fonctionnel', 'cylinder', { radius: 16, height: 110 }, [0, 50, 0], 'hardened');
    add('Flasque interface', 'flange_iso', { radius: 48, innerRadius: 16, height: 12 }, [0, 0, 50], 'alu');
    add('Support secondaire gauche', 'l_bracket', { width: 36, height: 90, depth: 70 }, [-65, 45, 0], 'alu');
    add('Support secondaire droit', 'l_bracket', { width: 36, height: 90, depth: 70 }, [65, 45, 0], 'alu');
    add('Entretoise', 'cylinder', { radius: 18, height: 70 }, [65, 45, 0], 'steel');
    add('Couvercle / protection', 'chamfered_box', { width: 140, height: 12, depth: 90 }, [0, 82, 0], 'abs');
    operations.push(mate('piece-2', 'piece-3', 'COAXIAL'));
  }

  const assumptions = [
    'Assemblage sémantique local de premier jet; les cotes non fournies sont des hypothèses et non des mesures.',
    'Les liaisons CAO décrivent une intention de montage; elles ne remplacent ni tolérancement, ni calcul mécanique, ni validation de sécurité.',
    'Géométrie de maillage Three.js paramétrique; elle ne constitue pas un solide B-Rep certifié. Les opérations non prises en charge restent signalées.',
  ];
  return CadAssemblyProposalSchema.parse({ name, prompt: query, source: 'local-semantic', operations, assumptions, warnings: ['Vérifier jeux, interférences, perçages, matière et charge avant fabrication.'] });
}
