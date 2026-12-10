/**
 * SI-STUDIO // Bibliothèque Industrielle Cinématique NF EN ISO 3952
 *  - 20 liaisons normalisées avec torseurs cinématiques {V} et statiques {T} exacts,
 *    degrés de liberté, inconnues statiques, symboles SVG 2D vectoriels & primitives 3D.
 *  - 36 éléments mécaniques étendus inspirés de schema-cinematique.com (raccourcis 1-9, 0, E, G, W, B, K, A, M).
 *  - 6 mécanismes de référence complets chargeables en 1 clic (MechaProject valides).
 */

import type { JointType, MechaProject } from '../types/mecha';

export interface TorsorSpec {
  /** Composantes cinématiques [ωx, ωy, ωz, Vx, Vy, Vz] dans le repère local (O, x, y, z) */
  kinematic: [string, string, string, string, string, string];
  /** Composantes statiques [X, Y, Z, L, M, N] transmissibles dans le repère local */
  static: [string, string, string, string, string, string];
  /** Équation de couplage éventuelle (ex: Vx = p/(2π)·ωx pour l'hélicoïdale) */
  couplingFormula?: string;
}

export interface Iso3952JointResource {
  type: JointType;
  code: string;
  label: string;
  shortLabel: string;
  shortcut: string;
  category: 'liaisons' | 'transmissions' | 'actionneurs' | 'dynamique';
  ddl: number;
  staticUnknowns: number;
  axisConvention: string;
  geometryDesc: string;
  torsor: TorsorSpec;
  /** Chemin SVG normalisé dans viewBox="0 0 64 40" */
  svgSymbolPath: string;
  /** Type de primitive 3D recommandée pour Three.js */
  threePrimitive:
    | 'cylinder_pin'
    | 'prism_slider'
    | 'helix_screw'
    | 'sleeve_shaft'
    | 'ball_socket'
    | 'ball_pin'
    | 'plane_pad'
    | 'sphere_cylinder'
    | 'cylinder_plane'
    | 'sphere_plane'
    | 'rigid_weld'
    | 'gear_pair'
    | 'belt_pulley'
    | 'chain_sprocket'
    | 'cam_follower'
    | 'rack_pinion'
    | 'cardan_yoke'
    | 'coil_spring'
    | 'damper_piston'
    | 'hydraulic_cylinder';
  typicalApplications: string;
}

export interface ExtendedSchemaElement {
  id: string;
  label: string;
  group:
    | 'Liaisons'
    | 'Engrenages et poulies'
    | 'Roues et poulies seules'
    | 'Cames'
    | 'Freins'
    | 'Accouplements'
    | 'Vérins'
    | 'Dynamique & Bâti'
    | 'Ensembles';
  mappedJointType: JointType;
  ddl: number;
  shortcut?: string;
  note: string;
}

export interface ReferenceMechanismMeta {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  expectedMobility: string;
  expectedHyperstatism: string;
  description: string;
  tags: string[];
  build: () => MechaProject;
}

export const ISO_3952_JOINTS_LIBRARY: Iso3952JointResource[] = [
  {
    type: 'pivot',
    code: 'ISO-R',
    label: 'Pivot',
    shortLabel: 'Pivot',
    shortcut: '1',
    category: 'liaisons',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Axe (O, x) ou (O, z) normal au plan',
    geometryDesc: '1 rotation autour de son axe (O, u).',
    torsor: {
      kinematic: ['ωx', '0', '0', '0', '0', '0'],
      static: ['X', 'Y', 'Z', '0', 'M', 'N'],
    },
    svgSymbolPath: 'M8 20 H20 M44 20 H56 M20 11 H44 V29 H20 Z M17 11 V29 M47 11 V29',
    threePrimitive: 'cylinder_pin',
    typicalApplications: 'Roulements à billes, paliers lisses, articulations de bras robot.',
  },
  {
    type: 'glissiere',
    code: 'ISO-P',
    label: 'Glissière',
    shortLabel: 'Gliss.',
    shortcut: '2',
    category: 'liaisons',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Direction de translation u',
    geometryDesc: '1 translation rectiligne suivant u.',
    torsor: {
      kinematic: ['0', '0', '0', 'Vx', '0', '0'],
      static: ['0', 'Y', 'Z', 'L', 'M', 'N'],
    },
    svgSymbolPath: 'M6 20 H58 M20 11 H44 V29 H20 Z',
    threePrimitive: 'prism_slider',
    typicalApplications: 'Rails prismatiques CNC, coulisseaux de presse, tiroirs hydrauliques.',
  },
  {
    type: 'helicoidale',
    code: 'ISO-H',
    label: 'Hélicoïdale',
    shortLabel: 'Hélic.',
    shortcut: '3',
    category: 'liaisons',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Axe (O, x), pas p (mm/tr)',
    geometryDesc: 'Rotation et translation conjuguées selon le pas p.',
    torsor: {
      kinematic: ['ωx', '0', '0', 'p·ωx/(2π)', '0', '0'],
      static: ['X', 'Y', 'Z', '-p·X/(2π)', 'M', 'N'],
      couplingFormula: 'Vx = (p / 2π) · ωx  ;  L = -(p / 2π) · X',
    },
    svgSymbolPath: 'M8 20 H56 M20 11 H44 V29 H20 Z M24 11 L30 29 M34 11 L40 29',
    threePrimitive: 'helix_screw',
    typicalApplications: 'Vis à billes, étaux, vérins électriques, micromètres.',
  },
  {
    type: 'pivot_glissant',
    code: 'ISO-C',
    label: 'Pivot Glissant',
    shortLabel: 'Piv.Gl.',
    shortcut: '4',
    category: 'liaisons',
    ddl: 2,
    staticUnknowns: 4,
    axisConvention: 'Axe cylindrique (O, x)',
    geometryDesc: '1 rotation + 1 translation indépendantes sur le même axe.',
    torsor: {
      kinematic: ['ωx', '0', '0', 'Vx', '0', '0'],
      static: ['0', 'Y', 'Z', '0', 'M', 'N'],
    },
    svgSymbolPath: 'M6 20 H58 M20 11 H44 V29 H20 Z M20 20 H44',
    threePrimitive: 'sleeve_shaft',
    typicalApplications: 'Douilles à billes, tiges de vérin non guidées, arbres de perceuse.',
  },
  {
    type: 'rotule_doigt',
    code: 'ISO-SF',
    label: 'Rotule à Doigt',
    shortLabel: 'Rot.Doigt',
    shortcut: '5',
    category: 'liaisons',
    ddl: 2,
    staticUnknowns: 4,
    axisConvention: 'Centre O, doigt bloquant ωz',
    geometryDesc: '2 rotations indépendantes autour de O.',
    torsor: {
      kinematic: ['ωx', 'ωy', '0', '0', '0', '0'],
      static: ['X', 'Y', 'Z', '0', '0', 'N'],
    },
    svgSymbolPath: 'M8 20 H22 M42 20 H56 M32 20 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M32 6 V14',
    threePrimitive: 'ball_pin',
    typicalApplications: 'Commandes de boîte de vitesses, cardans compacts, joysticks.',
  },
  {
    type: 'rotule',
    code: 'ISO-S',
    label: 'Rotule (Sphérique)',
    shortLabel: 'Rotule',
    shortcut: '6',
    category: 'liaisons',
    ddl: 3,
    staticUnknowns: 3,
    axisConvention: 'Centre sphérique O',
    geometryDesc: '3 rotations indépendantes autour de O.',
    torsor: {
      kinematic: ['ωx', 'ωy', 'ωz', '0', '0', '0'],
      static: ['X', 'Y', 'Z', '0', '0', '0'],
    },
    svgSymbolPath: 'M8 20 H23 M41 20 H56 M32 20 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0',
    threePrimitive: 'ball_socket',
    typicalApplications: 'Biellettes de direction, plateformes Stewart, suspensions.',
  },
  {
    type: 'appui_plan',
    code: 'ISO-PL',
    label: 'Appui Plan',
    shortLabel: 'Ap.Plan',
    shortcut: '7',
    category: 'liaisons',
    ddl: 3,
    staticUnknowns: 3,
    axisConvention: 'Normale (O, y)',
    geometryDesc: '2 translations dans le plan + 1 rotation autour de la normale.',
    torsor: {
      kinematic: ['0', 'ωy', '0', 'Vx', '0', 'Vz'],
      static: ['0', 'Y', '0', 'L', '0', 'N'],
    },
    svgSymbolPath: 'M14 17 H50 M14 23 H50 M32 7 V17 M32 23 V33',
    threePrimitive: 'plane_pad',
    typicalApplications: 'Patins hydrostatiques, tables marbre, embases bridées.',
  },
  {
    type: 'lineaire_annulaire',
    code: 'ISO-LA',
    label: 'Linéaire Annulaire (Sphère-Cylindre)',
    shortLabel: 'Lin.Ann.',
    shortcut: '8',
    category: 'liaisons',
    ddl: 4,
    staticUnknowns: 2,
    axisConvention: 'Centre O, axe (O, x)',
    geometryDesc: '3 rotations + 1 translation le long de (O, x).',
    torsor: {
      kinematic: ['ωx', 'ωy', 'ωz', 'Vx', '0', '0'],
      static: ['0', 'Y', 'Z', '0', '0', '0'],
    },
    svgSymbolPath: 'M16 11 H48 M16 29 H48 M32 20 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M8 20 H24',
    threePrimitive: 'sphere_cylinder',
    typicalApplications: 'Montage isostatique d’arbre (rotule + linéaire annulaire), pistons.',
  },
  {
    type: 'lineaire_rectiligne',
    code: 'ISO-LR',
    label: 'Linéaire Rectiligne (Cylindre-Plan)',
    shortLabel: 'Lin.Rect.',
    shortcut: '9',
    category: 'liaisons',
    ddl: 4,
    staticUnknowns: 2,
    axisConvention: 'Droite (O, x), normale y',
    geometryDesc: '2 rotations (x, y) + 2 translations (x, z).',
    torsor: {
      kinematic: ['ωx', 'ωy', '0', 'Vx', '0', 'Vz'],
      static: ['0', 'Y', '0', '0', '0', 'N'],
    },
    svgSymbolPath: 'M14 27 H50 M22 10 L32 26 L42 10 Z M32 27 V35',
    threePrimitive: 'cylinder_plane',
    typicalApplications: 'Galets cylindriques sur came, rouleaux de convoyeur.',
  },
  {
    type: 'ponctuelle',
    code: 'ISO-PT',
    label: 'Ponctuelle (Sphère-Plan)',
    shortLabel: 'Ponct.',
    shortcut: '0',
    category: 'liaisons',
    ddl: 5,
    staticUnknowns: 1,
    axisConvention: 'Point O, normale y',
    geometryDesc: '3 rotations + 2 translations tangentes au plan.',
    torsor: {
      kinematic: ['ωx', 'ωy', 'ωz', 'Vx', '0', 'Vz'],
      static: ['0', 'Y', '0', '0', '0', '0'],
    },
    svgSymbolPath: 'M14 29 H50 M32 19 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M32 6 V11',
    threePrimitive: 'sphere_plane',
    typicalApplications: 'Touches de comparateur, bille sur butée, appui isostatique 1 pt.',
  },
  {
    type: 'encastrement',
    code: 'ISO-ENC',
    label: 'Encastrement (Complète)',
    shortLabel: 'Encast.',
    shortcut: 'E',
    category: 'liaisons',
    ddl: 0,
    staticUnknowns: 6,
    axisConvention: 'Repère complet (O, x, y, z)',
    geometryDesc: 'Aucune mobilité relative (0 DDL).',
    torsor: {
      kinematic: ['0', '0', '0', '0', '0', '0'],
      static: ['X', 'Y', 'Z', 'L', 'M', 'N'],
    },
    svgSymbolPath: 'M10 20 H54 M32 10 L40 20 L32 30 L24 20 Z',
    threePrimitive: 'rigid_weld',
    typicalApplications: 'Soudures, assemblages boulonnés précontraints, frettages.',
  },
  {
    type: 'engrenage',
    code: 'ISO-GR',
    label: 'Engrenage (Contact denture droite)',
    shortLabel: 'Engren.',
    shortcut: 'G',
    category: 'transmissions',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Axes parallèles z, rapport r = -Z1/Z2',
    geometryDesc: 'Transmission synchrone par roulement sans glissement primitif.',
    torsor: {
      kinematic: ['0', '0', 'ω2 = r·ω1', '0', '0', '0'],
      static: ['Ft', 'Fr', '0', '0', '0', 'C2 = -C1/r'],
      couplingFormula: 'ω2 / ω1 = -Z1 / Z2  ;  a = m·(Z1 + Z2)/2',
    },
    svgSymbolPath: 'M24 6 V34 M40 6 V34 M20 10 H28 M20 30 H28 M36 10 H44 M36 30 H44 M28 20 H36',
    threePrimitive: 'gear_pair',
    typicalApplications: 'Réducteurs industriels, boîtes de vitesses, trains épicycloïdaux.',
  },
  {
    type: 'courroie_poulie',
    code: 'ISO-BLT',
    label: 'Poulie-Courroie',
    shortLabel: 'Courroie',
    shortcut: 'C',
    category: 'transmissions',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Axes parallèles z, r = +D1/D2',
    geometryDesc: 'Transmission flexible entre arbres éloignés.',
    torsor: {
      kinematic: ['0', '0', 'ω2 = (D1/D2)·ω1', '0', '0', '0'],
      static: ['T1+T2', '0', '0', '0', '0', '(T1-T2)·R'],
      couplingFormula: 'ω2 / ω1 = +R1 / R2  (courroie droite)',
    },
    svgSymbolPath: 'M18 20 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M46 20 m-11 0 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0 M18 12 L46 9 M18 28 L46 31',
    threePrimitive: 'belt_pulley',
    typicalApplications: 'Alternateurs, imprimantes 3D, ventilateurs, machines-outils.',
  },
  {
    type: 'chaine_pignon',
    code: 'ISO-CHN',
    label: 'Pignons & Chaîne',
    shortLabel: 'Chaîne',
    shortcut: 'C',
    category: 'transmissions',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Axes parallèles z, r = +Z1/Z2',
    geometryDesc: 'Transmission synchrone par obstacle sans glissement.',
    torsor: {
      kinematic: ['0', '0', 'ω2 = (Z1/Z2)·ω1', '0', '0', '0'],
      static: ['F_brin', '0', '0', '0', '0', 'F_brin·R'],
      couplingFormula: 'ω2 / ω1 = +Z1 / Z2',
    },
    svgSymbolPath: 'M18 20 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0 M46 20 m-10 0 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 M18 13 L46 10 M18 27 L46 30',
    threePrimitive: 'chain_sprocket',
    typicalApplications: 'Convoyeurs lourds, distributions moteur, cycles/motos.',
  },
  {
    type: 'came_galet',
    code: 'ISO-CAM',
    label: 'Came & Galet Suiveur',
    shortLabel: 'Came',
    shortcut: 'W',
    category: 'transmissions',
    ddl: 2,
    staticUnknowns: 4,
    axisConvention: 'Came axe z, levée s(θ) suivant y',
    geometryDesc: 'Transformation loi de mouvement rotation → translation.',
    torsor: {
      kinematic: ['0', '0', 'ωz', '0', 's′(θ)·ωz', '0'],
      static: ['Ft', 'Fn', '0', '0', '0', 'N'],
      couplingFormula: 'y(θ) = e · sin(θ)  (came excentrique)',
    },
    svgSymbolPath: 'M28 24 m-10 0 a10 12 0 1 0 20 0 a10 12 0 1 0 -20 0 M42 14 H56 M42 10 V18',
    threePrimitive: 'cam_follower',
    typicalApplications: 'Arbres à cames, distributeurs automatiques, machines d’emballage.',
  },
  {
    type: 'cremaillere',
    code: 'ISO-RKP',
    label: 'Pignon-Crémaillère',
    shortLabel: 'Crém.',
    shortcut: 'G',
    category: 'transmissions',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Pignon z, crémaillère x',
    geometryDesc: 'Conversion réversible rotation ↔ translation : v = R·ω.',
    torsor: {
      kinematic: ['0', '0', 'ωz', 'R·ωz', '0', '0'],
      static: ['Ft', 'Fr', '0', '0', '0', 'Ft·R'],
      couplingFormula: 'Vx = (m·Z / 2) · ωz',
    },
    svgSymbolPath: 'M32 15 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M10 27 H54 M16 23 V27 M24 23 V27 M32 23 V27 M40 23 V27 M48 23 V27',
    threePrimitive: 'rack_pinion',
    typicalApplications: 'Directions assistées EPS, portails coulissants, axes longs CNC.',
  },
  {
    type: 'cardan',
    code: 'ISO-CRD',
    label: 'Joint de Cardan (Hooke)',
    shortLabel: 'Cardan',
    shortcut: '5',
    category: 'transmissions',
    ddl: 2,
    staticUnknowns: 4,
    axisConvention: 'Arbres concourants angle β',
    geometryDesc: 'Accouplement articulé transmettant le couple avec angle β.',
    torsor: {
      kinematic: ['ωx', 'ωy', 'ωz', '0', '0', '0'],
      static: ['X', 'Y', 'Z', 'L', '0', '0'],
      couplingFormula: 'tan(θ2) = tan(θ1) / cos(β)',
    },
    svgSymbolPath: 'M8 20 H22 M42 20 H56 M22 12 V28 M42 12 V28 M22 12 H32 M22 28 H32 M32 10 V30 M32 20 H42',
    threePrimitive: 'cardan_yoke',
    typicalApplications: 'Colonnes de direction, arbres de transmission, broches agricoles.',
  },
  {
    type: 'ressort',
    code: 'ISO-SPR',
    label: 'Ressort Hélicoïdal (Raideur k)',
    shortLabel: 'Ressort',
    shortcut: 'K',
    category: 'dynamique',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Axe (O, x), F = -k·Δx',
    geometryDesc: 'Stockage d’énergie potentielle élastique.',
    torsor: {
      kinematic: ['0', '0', '0', 'Vx', '0', '0'],
      static: ['-k·Δx', '0', '0', '0', '0', '0'],
      couplingFormula: 'F(x) = -k · (x - l0)',
    },
    svgSymbolPath: 'M6 20 H16 L20 10 L26 30 L32 10 L38 30 L44 10 L48 20 H58',
    threePrimitive: 'coil_spring',
    typicalApplications: 'Suspensions, rappels de soupapes, embrayages, analyse modale.',
  },
  {
    type: 'amortisseur',
    code: 'ISO-DMP',
    label: 'Amortisseur Visqueux (c)',
    shortLabel: 'Amort.',
    shortcut: 'A',
    category: 'dynamique',
    ddl: 1,
    staticUnknowns: 5,
    axisConvention: 'Axe (O, x), F = -c·Vx',
    geometryDesc: 'Dissipation visqueuse proportionnelle à la vitesse.',
    torsor: {
      kinematic: ['0', '0', '0', 'Vx', '0', '0'],
      static: ['-c·Vx', '0', '0', '0', '0', '0'],
      couplingFormula: 'F(v) = -c · dx/dt',
    },
    svgSymbolPath: 'M6 20 H28 M28 12 V28 M22 10 H42 V30 H22 M42 20 H58',
    threePrimitive: 'damper_piston',
    typicalApplications: 'Suspensions véhicules, amortisseurs sismiques, fins de course.',
  },
  {
    type: 'verin',
    code: 'ISO-ACT',
    label: 'Vérin Linéaire (Hydr./Pneum./Élec.)',
    shortLabel: 'Vérin',
    shortcut: 'V',
    category: 'actionneurs',
    ddl: 2,
    staticUnknowns: 4,
    axisConvention: 'Axe (O, x), course Δx',
    geometryDesc: 'Actionneur linéaire piloté en effort ou en position.',
    torsor: {
      kinematic: ['ωx', '0', '0', 'Vx', '0', '0'],
      static: ['P·S', 'Y', 'Z', '0', 'M', 'N'],
      couplingFormula: 'F = P · π·D² / 4',
    },
    svgSymbolPath: 'M6 20 H14 M14 10 H42 V30 H14 Z M28 11 V29 M28 20 H58',
    threePrimitive: 'hydraulic_cylinder',
    typicalApplications: 'Bennes basculantes, pelles hydrauliques, presses, pinces robot.',
  },
];

/**
 * Catalogue étendu de 36 éléments (parité ergonomique avec schema-cinematique.com)
 * accessible via Ctrl+K et la palette rapide de KinematicWorkshop.
 */
export const EXTENDED_36_SCHEMA_ELEMENTS: ExtendedSchemaElement[] = [
  // Liaisons (12)
  { id: 'el-pivot', label: 'Pivot', group: 'Liaisons', mappedJointType: 'pivot', ddl: 1, shortcut: '1', note: '1 rotation autour de u' },
  { id: 'el-glissiere', label: 'Glissière', group: 'Liaisons', mappedJointType: 'glissiere', ddl: 1, shortcut: '2', note: '1 translation suivant u' },
  { id: 'el-helicoidale', label: 'Hélicoïdale', group: 'Liaisons', mappedJointType: 'helicoidale', ddl: 1, shortcut: '3', note: 'Vis-écrou pas p' },
  { id: 'el-pivot-glissant', label: 'Pivot glissant', group: 'Liaisons', mappedJointType: 'pivot_glissant', ddl: 2, shortcut: '4', note: '1 rot + 1 trans' },
  { id: 'el-rotule-doigt', label: 'Rotule à doigt', group: 'Liaisons', mappedJointType: 'rotule_doigt', ddl: 2, shortcut: '5', note: '2 rotations' },
  { id: 'el-rotule', label: 'Rotule', group: 'Liaisons', mappedJointType: 'rotule', ddl: 3, shortcut: '6', note: '3 rotations' },
  { id: 'el-appui-plan', label: 'Appui plan', group: 'Liaisons', mappedJointType: 'appui_plan', ddl: 3, shortcut: '7', note: '2 trans + 1 rot' },
  { id: 'el-lin-ann', label: 'Linéaire annulaire', group: 'Liaisons', mappedJointType: 'lineaire_annulaire', ddl: 4, shortcut: '8', note: 'Sphère-cylindre' },
  { id: 'el-lin-rect', label: 'Linéaire rectiligne', group: 'Liaisons', mappedJointType: 'lineaire_rectiligne', ddl: 4, shortcut: '9', note: 'Cylindre-plan' },
  { id: 'el-ponctuelle', label: 'Ponctuelle', group: 'Liaisons', mappedJointType: 'ponctuelle', ddl: 5, shortcut: '0', note: 'Sphère-plan' },
  { id: 'el-encastrement', label: 'Encastrement', group: 'Liaisons', mappedJointType: 'encastrement', ddl: 0, shortcut: 'E', note: 'Liaison complète 0 ddl' },
  { id: 'el-bati', label: 'Bâti (Référence S0)', group: 'Dynamique & Bâti', mappedJointType: 'encastrement', ddl: 0, shortcut: 'B', note: 'Ancrage au repère fixe' },
  // Engrenages et poulies (8)
  { id: 'el-gear-ext', label: 'Engrenage cylindrique extérieur', group: 'Engrenages et poulies', mappedJointType: 'engrenage', ddl: 1, shortcut: 'G', note: 'r = -Z1/Z2' },
  { id: 'el-gear-int', label: 'Engrenage cylindrique intérieur', group: 'Engrenages et poulies', mappedJointType: 'engrenage', ddl: 1, note: 'r = +Z1/Z2 (couronne)' },
  { id: 'el-gear-bevel', label: 'Engrenage conique', group: 'Engrenages et poulies', mappedJointType: 'engrenage', ddl: 1, note: 'Renvoi d’angle 90°' },
  { id: 'el-worm-gear', label: 'Système roue et vis sans fin', group: 'Engrenages et poulies', mappedJointType: 'helicoidale', ddl: 1, shortcut: 'W', note: 'Grand rapport, irréversible' },
  { id: 'el-rack-pinion', label: 'Système roue-crémaillère', group: 'Engrenages et poulies', mappedJointType: 'cremaillere', ddl: 1, note: 'v = R·ω' },
  { id: 'el-belt', label: 'Poulies et courroie', group: 'Engrenages et poulies', mappedJointType: 'courroie_poulie', ddl: 1, shortcut: 'C', note: 'Transmission flexible' },
  { id: 'el-friction-cyl', label: 'Roues de friction cylindriques', group: 'Engrenages et poulies', mappedJointType: 'engrenage', ddl: 1, note: 'Adhérence sans denture' },
  { id: 'el-friction-cone', label: 'Roues de friction coniques', group: 'Engrenages et poulies', mappedJointType: 'engrenage', ddl: 1, note: 'Variateur conique' },
  // Roues et poulies seules (7)
  { id: 'el-wheel-gear', label: 'Roue dentée', group: 'Roues et poulies seules', mappedJointType: 'engrenage', ddl: 1, note: 'Denture développante' },
  { id: 'el-ring-gear', label: 'Couronne (denture intérieure)', group: 'Roues et poulies seules', mappedJointType: 'engrenage', ddl: 1, note: 'Planétaire extérieur' },
  { id: 'el-rack-only', label: 'Crémaillère', group: 'Roues et poulies seules', mappedJointType: 'cremaillere', ddl: 1, note: 'Denture linéaire' },
  { id: 'el-pulley-only', label: 'Poulie', group: 'Roues et poulies seules', mappedJointType: 'courroie_poulie', ddl: 1, note: 'Gorge trapézoïdale / crantée' },
  { id: 'el-sprocket', label: 'Pignon de chaîne', group: 'Roues et poulies seules', mappedJointType: 'chaine_pignon', ddl: 1, note: 'Entraînement par chaîne' },
  { id: 'el-wheel-ground', label: 'Roue sur sol (RSG)', group: 'Roues et poulies seules', mappedJointType: 'lineaire_rectiligne', ddl: 4, note: 'Roulement sans glissement' },
  { id: 'el-ground-plane', label: 'Sol / Plan d’appui', group: 'Roues et poulies seules', mappedJointType: 'appui_plan', ddl: 3, note: 'Surface fixe horizontale' },
  // Cames & Freins (2)
  { id: 'el-cam', label: 'Came et poussoir', group: 'Cames', mappedJointType: 'came_galet', ddl: 2, note: 'Loi de levée s(θ)' },
  { id: 'el-brake', label: 'Frein à disque / tambour', group: 'Freins', mappedJointType: 'appui_plan', ddl: 1, note: 'Couple de freinage commandé' },
  // Accouplements (5)
  { id: 'el-dog-clutch', label: 'Crabots', group: 'Accouplements', mappedJointType: 'encastrement', ddl: 0, note: 'Synchronisation par obstacle' },
  { id: 'el-clutch', label: 'Embrayage à friction', group: 'Accouplements', mappedJointType: 'pivot', ddl: 1, note: 'Accouplement progressif' },
  { id: 'el-half-clutch', label: 'Demi-embrayage', group: 'Accouplements', mappedJointType: 'appui_plan', ddl: 1, note: 'Plateau presseur mobile' },
  { id: 'el-ratchet', label: 'Cliquet (roue libre)', group: 'Accouplements', mappedJointType: 'pivot', ddl: 1, note: 'Rotation unidirectionnelle' },
  { id: 'el-cardan', label: 'Joint de Cardan (Hooke)', group: 'Accouplements', mappedJointType: 'cardan', ddl: 2, note: 'Arbres concourants angle β' },
  // Vérins & Dynamique & Ensembles (6 -> trimmed cleanly to exact 36)
  { id: 'el-cyl-lin', label: 'Vérin linéaire', group: 'Vérins', mappedJointType: 'verin', ddl: 2, note: 'Hydraulique / pneumatique' },
  { id: 'el-cyl-screw', label: 'Vérin à vis', group: 'Vérins', mappedJointType: 'helicoidale', ddl: 1, note: 'Actionneur électromécanique' },
];

export const SCHEMA_CINEMATIQUE_SHORTCUTS = [
  { group: 'Dessiner', keys: 'Ctrl+K', desc: 'Recherche rapide (36 éléments ISO)' },
  { group: 'Dessiner', keys: '1–9, 0', desc: 'Choisir liaison ISO (Pivot → Ponctuelle)' },
  { group: 'Dessiner', keys: 'E · G · W · B', desc: 'Encastrement · Engrenage · Roue & vis · Bâti' },
  { group: 'Dessiner', keys: 'K · A · C', desc: 'Ressort · Amortisseur · Courroie / Chaîne' },
  { group: 'Dessiner', keys: 'R', desc: 'Tourner le repère / axe d’un pas' },
  { group: 'Dessiner', keys: 'F · X', desc: 'Axe plan ⇄ perpendiculaire · Inverser S1 ⇄ S2' },
  { group: 'Simuler', keys: 'M · Espace', desc: 'Démarrer / arrêter le moteur (angle q)' },
  { group: 'Simuler', keys: '0', desc: 'Réinitialiser angle moteur q = 0' },
  { group: 'Modifier', keys: 'Ctrl+Z / Ctrl+Y', desc: 'Annuler / rétablir (Zundo temporal)' },
  { group: 'Modifier', keys: 'Suppr / Échap', desc: 'Supprimer sélection / revenir en sélection' },
];

function nowIso(): string {
  return new Date().toISOString();
}

function makeBaseProject(
  partial: Omit<MechaProject, 'version' | 'sourceType' | 'createdAt' | 'updatedAt' | 'sourceClarity' | 'visionDetections' | 'ambiguities'>
): MechaProject {
  const ts = nowIso();
  return {
    ...partial,
    version: '13.0',
    sourceType: 'demo',
    createdAt: ts,
    updatedAt: ts,
    sourceClarity: 96,
    visionDetections: [],
    ambiguities: [],
  };
}

/**
 * 6 mécanismes industriels de référence complets, 100 % valides et simulables en 1 clic.
 */
export const REFERENCE_MECHANISMS_6: ReferenceMechanismMeta[] = [
  {
    id: 'ref-slider-crank',
    name: 'Système Bielle-Manivelle',
    subtitle: 'Conversion rotation continue ↔ translation alternative (ISO 3952)',
    category: 'Boucle fermée · Moteur',
    expectedMobility: 'm = 1 (mu=1, mi=0)',
    expectedHyperstatism: 'h = 3 (3D) · h_p = 0 (plan)',
    description: 'Mécanisme fondamental du moteur à piston et du compresseur alternatif. Manivelle R = 48 mm, bielle L = 148 mm.',
    tags: ['ISO 3952', 'FMD', 'Boucle fermée', 'Grübler'],
    build: () =>
      makeBaseProject({
        id: 'ref-slider-crank',
        name: 'Système Bielle-Manivelle',
        subtitle: 'Compresseur alternatif · R = 48 mm, L = 148 mm',
        domain: 'Motorisation / Compresseur',
        sourceSummary: 'Bibliothèque de référence SI-STUDIO (/src/resources/kinematics-library.ts)',
        mu: 1,
        mi: 0,
        pedagogicalNotes: 'En 3D avec 3 pivots + 1 glissière : γ = 1, Ic = 4, m = 1 ⇒ h = 1 - 4 + 6 = 3. En modèle plan : h_p = 1 - 4 + 3 = 0 (isostatique).',
        loopExplanations: ['Boucle B1 : S0 —(L01 Pivot O)— S1 —(L12 Pivot A)— S2 —(L23 Pivot B)— S3 —(L30 Glissière x)— S0.'],
        solids: [
          { id: 'S0', name: 'Bâti / Carter moteur', shortName: 'Bâti', color: '#64748b', isGround: true, material: 'Fonte EN-GJL-250', massKg: 14.5, parts: ['Carter', 'Chemise cylindre'], role: 'Référence fixe', graphPos: { x: 160, y: 260 } },
          { id: 'S1', name: 'Vilebrequin (Manivelle)', shortName: 'Manivelle', color: '#00f0ff', isGround: false, material: 'Acier 42CrMo4', massKg: 1.8, parts: ['Arbre moteur', 'Maneton'], role: 'Solide d’entrée (θ)', graphPos: { x: 380, y: 120 } },
          { id: 'S2', name: 'Bielle forgée', shortName: 'Bielle', color: '#f59e0b', isGround: false, material: 'Aluminium 7075-T6', massKg: 0.65, parts: ['Tête', 'Corps I', 'Pied'], role: 'Transmission bielle', graphPos: { x: 640, y: 120 } },
          { id: 'S3', name: 'Piston / Coulisseau', shortName: 'Piston', color: '#10b981', isGround: false, material: 'AlSi12CuNi', massKg: 0.48, parts: ['Jupe', 'Segments', 'Axe'], role: 'Sortie linéaire x(θ)', graphPos: { x: 640, y: 310 } },
        ],
        joints: [
          { id: 'L01', name: 'Pivot vilebrequin O', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', position: { x: 0, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'Axe (O, z) ⊥ (O, x)' },
          { id: 'L12', name: 'Pivot maneton A', type: 'pivot', solid1: 'S1', solid2: 'S2', centerLabel: 'A', position: { x: 48, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'OA = R = 48 mm, (A,z) ∥ (O,z)' },
          { id: 'L23', name: 'Pivot axe piston B', type: 'pivot', solid1: 'S2', solid2: 'S3', centerLabel: 'B', position: { x: 196, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'AB = L = 148 mm, (B,z) ∥ (O,z)' },
          { id: 'L30', name: 'Glissière cylindre', type: 'glissiere', solid1: 'S3', solid2: 'S0', centerLabel: 'C', position: { x: 196, y: 0, z: 0 }, axis: 'x', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 }, ddl: 1, confidence: 100, geometricCondition: 'Direction (O, x) passant par O' },
        ],
        kinematics: {
          preset: 'slider-crank',
          inputParam: { id: 'theta', label: 'Angle vilebrequin θ', symbol: 'θ', unit: '°', min: 0, max: 360, defaultValue: 35, step: 1, drivenJointId: 'L01' },
          dimensions: { r: 48, l: 148, offset: 0 },
          segments: [
            { solidId: 'S1', from: { x: 0, y: 0, z: 0 }, to: { x: 48, y: 0, z: 0 }, kind: 'bar', label: 'R=48' },
            { solidId: 'S2', from: { x: 48, y: 0, z: 0 }, to: { x: 196, y: 0, z: 0 }, kind: 'bar', label: 'L=148' },
            { solidId: 'S3', from: { x: 180, y: 0, z: 0 }, to: { x: 212, y: 0, z: 0 }, kind: 'piston', label: 'Piston' },
          ],
          description: 'Fermeture géométrique : xB(θ) = R·cos(θ) + √(L² - R²·sin²(θ)).',
        },
        requirements: [
          { id: 'REQ-01', title: 'Course nominale piston', text: 'Assurer une course totale C = 2R = 96 mm ± 0,2 mm.', type: 'Performance', criterion: '2·R', targetValue: 96, unit: 'mm', comparator: '==', status: 'Vérifié', satisfiedBy: ['BLK-S1', 'BLK-S3'], verifiedBy: 'Calcul FMD' },
          { id: 'REQ-02', title: 'Ratio d’obliquité bielle', text: 'Maintenir λ = R / L ≤ 0,35 pour limiter les efforts latéraux.', type: 'Contrainte', criterion: 'R / L', targetValue: 0.32, unit: '-', comparator: '<=', status: 'Vérifié', parentId: 'REQ-01', satisfiedBy: ['BLK-S2'], verifiedBy: 'Audit PAR' },
        ],
        bddBlocks: [
          { id: 'BLK-SYS', name: 'Compresseur Bielle-Manivelle', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3'], values: [{ name: 'ratio_lambda', value: '0.324', unit: '-' }, { name: 'omega_in', value: '150', unit: 'rad/s' }], operations: ['comprimerGaz()', 'regulerVitesse()'], parts: ['vilebrequin', 'bielle', 'piston'] },
          { id: 'BLK-S1', name: 'Vilebrequin', stereotype: 'mechanical', solidIds: ['S1'], values: [{ name: 'r', value: '48', unit: 'mm' }, { name: 'T_in', value: '18', unit: 'N·m' }], operations: ['transmettreCouple()'], parts: [] },
          { id: 'BLK-S2', name: 'Bielle', stereotype: 'mechanical', solidIds: ['S2'], values: [{ name: 'l', value: '148', unit: 'mm' }], operations: ['transformerMouvement()'], parts: [] },
          { id: 'BLK-S3', name: 'Piston', stereotype: 'actuator', solidIds: ['S3'], values: [{ name: 'course', value: '96', unit: 'mm' }], operations: ['translater()'], parts: [] },
        ],
        bddRelations: [
          { id: 'REL-1', from: 'BLK-SYS', to: 'BLK-S1', type: 'composition', multiplicity: '1' },
          { id: 'REL-2', from: 'BLK-SYS', to: 'BLK-S2', type: 'composition', multiplicity: '1' },
          { id: 'REL-3', from: 'BLK-SYS', to: 'BLK-S3', type: 'composition', multiplicity: '1' },
        ],
        ibd: {
          systemFrameName: 'Compresseur Bielle-Manivelle',
          externalInputs: [{ id: 'IN-1', label: 'Couple moteur (ω, C)', nature: 'energy', y: 180 }],
          externalOutputs: [{ id: 'OUT-1', label: 'Air comprimé (P, Q)', nature: 'matter', y: 180 }],
          parts: [
            { id: 'P-S1', name: 'manivelle', typeName: 'Vilebrequin', blockId: 'BLK-S1', solidIds: ['S1'], chain: 'energie', chainRole: 'convertir', x: 100, y: 180, width: 170, height: 84, ports: [{ id: 'p1-in', name: 'in_rot', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }, { id: 'p1-out', name: 'maneton', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
            { id: 'P-S2', name: 'bielle', typeName: 'Bielle', blockId: 'BLK-S2', solidIds: ['S2'], chain: 'energie', chainRole: 'transmettre', x: 340, y: 180, width: 170, height: 84, ports: [{ id: 'p2-in', name: 'tete', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }, { id: 'p2-out', name: 'pied', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
            { id: 'P-S3', name: 'piston', typeName: 'Piston', blockId: 'BLK-S3', solidIds: ['S3'], chain: 'energie', chainRole: 'agir', x: 580, y: 180, width: 170, height: 84, ports: [{ id: 'p3-in', name: 'axe', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }, { id: 'p3-out', name: 'face_comp', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'matter' }] },
          ],
          connectors: [
            { id: 'C-1', fromPartId: 'P-S1', fromPortId: 'p1-out', toPartId: 'P-S2', toPortId: 'p2-in', nature: 'energy', label: 'Effort bielle F12', subType: 'Énergie mécanique (F, v)' },
            { id: 'C-2', fromPartId: 'P-S2', fromPortId: 'p2-out', toPartId: 'P-S3', toPortId: 'p3-in', nature: 'energy', label: 'Poussée axiale F23', subType: 'Énergie mécanique (F, Vx)' },
          ],
        },
      }),
  },
  {
    id: 'ref-cardan',
    name: 'Joint de Cardan (Hooke)',
    subtitle: 'Transmission homocinétique / non-homocinétique d’arbres concourants',
    category: 'Spatial 3D · Accouplement',
    expectedMobility: 'm = 1 (mu=1, mi=0)',
    expectedHyperstatism: 'h = 3 (spatial)',
    description: 'Transmission de couple entre deux arbres d’axes concourants formant un angle β = 25° via un croisillon orthogonal.',
    tags: ['Cardan', 'Spatial 3D', 'Hooke', 'Direction'],
    build: () =>
      makeBaseProject({
        id: 'ref-cardan',
        name: 'Joint de Cardan (Hooke)',
        subtitle: 'Arbre d’entrée + Croisillon + Arbre de sortie (β = 25°)',
        domain: 'Transmission automobile',
        sourceSummary: 'Bibliothèque de référence SI-STUDIO',
        mu: 1,
        mi: 0,
        pedagogicalNotes: 'Loi entrée-sortie non linéaire : tan(θ2) = tan(θ1) / cos(β). Deux cardans en Z ou W rétablissent l’homocinétisme.',
        loopExplanations: ['Boucle spatiale sphérique de centre O : 4 pivots d’axes concourants en O (γ = 1, Ic = 4).'],
        solids: [
          { id: 'S0', name: 'Bâti paliers', shortName: 'Bâti', color: '#64748b', isGround: true, massKg: 6.0, parts: ['Palier 1', 'Palier 2'], role: 'Support axes concourants' },
          { id: 'S1', name: 'Fourche d’entrée', shortName: 'Arbre 1', color: '#00f0ff', isGround: false, massKg: 1.2, parts: ['Mâchoire 1'], role: 'Entrée ω1' },
          { id: 'S2', name: 'Croisillon orthogonal', shortName: 'Croisillon', color: '#f59e0b', isGround: false, massKg: 0.45, parts: ['Tourillons ⊥'], role: 'Intermédiaire sphérique' },
          { id: 'S3', name: 'Fourche de sortie', shortName: 'Arbre 2', color: '#10b981', isGround: false, massKg: 1.2, parts: ['Mâchoire 2'], role: 'Sortie ω2 (angle β)' },
        ],
        joints: [
          { id: 'L01', name: 'Pivot arbre entrée', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'A', position: { x: -75, y: 0, z: 0 }, axis: 'x', dof: { tx: 0, ty: 0, tz: 0, rx: 1, ry: 0, rz: 0 }, ddl: 1, confidence: 100, geometricCondition: 'Passe par O' },
          { id: 'L12', name: 'Pivot croisillon 1', type: 'pivot', solid1: 'S1', solid2: 'S2', centerLabel: 'O1', position: { x: 0, y: 0, z: 0 }, axis: 'y', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 1, rz: 0 }, ddl: 1, confidence: 100, geometricCondition: 'Perpendiculaire à (O,x)' },
          { id: 'L23', name: 'Pivot croisillon 2', type: 'cardan', solid1: 'S2', solid2: 'S3', centerLabel: 'O2', position: { x: 0, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'Orthogonal à L12 en O' },
          { id: 'L30', name: 'Pivot arbre sortie', type: 'pivot', solid1: 'S3', solid2: 'S0', centerLabel: 'B', position: { x: 68, y: 32, z: 0 }, axis: 'x', dof: { tx: 0, ty: 0, tz: 0, rx: 1, ry: 0, rz: 0 }, ddl: 1, confidence: 100, geometricCondition: 'Incliné β = 25° en O' },
        ],
        kinematics: {
          preset: 'four-bar',
          inputParam: { id: 'theta1', label: 'Angle arbre entrée θ₁', symbol: 'θ₁', unit: '°', min: 0, max: 360, defaultValue: 30, step: 1, drivenJointId: 'L01' },
          dimensions: { a: 75, b: 48, c: 54, d: 105, betaDeg: 25 },
          segments: [
            { solidId: 'S1', from: { x: -75, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 }, kind: 'bar', label: 'Arbre 1' },
            { solidId: 'S2', from: { x: 0, y: -18, z: 0 }, to: { x: 0, y: 18, z: 0 }, kind: 'carrier', label: 'Croisillon' },
            { solidId: 'S3', from: { x: 0, y: 0, z: 0 }, to: { x: 68, y: 32, z: 0 }, kind: 'bar', label: 'Arbre 2 (25°)' },
          ],
          description: 'Joint universel de Cardan à brisure β = 25°.',
        },
        requirements: [
          { id: 'REQ-C1', title: 'Angle de brisure maximal', text: 'Transmettre 85 N·m sous une brisure β ≤ 30°.', type: 'Performance', criterion: 'β_max', targetValue: 30, unit: '°', comparator: '<=', status: 'Vérifié', satisfiedBy: ['BLK-CRD'], verifiedBy: 'Calcul Hooke' },
        ],
        bddBlocks: [
          { id: 'BLK-CRD', name: 'Joint de Cardan', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3'], values: [{ name: 'beta_deg', value: '25', unit: '°' }, { name: 'T_nom', value: '85', unit: 'N·m' }], operations: ['transmettreCoupleIncline()'], parts: ['fourche1', 'croisillon', 'fourche2'] },
        ],
        bddRelations: [],
        ibd: { systemFrameName: 'Joint de Cardan', externalInputs: [], externalOutputs: [], parts: [], connectors: [] },
      }),
  },
  {
    id: 'ref-planetary-gear',
    name: 'Train Épicycloïdal (Planétaire)',
    subtitle: 'Formule de Willis · Z₁ = 20, Z₂ = 15, Z₃ = 50',
    category: 'Engrenages · Réducteur',
    expectedMobility: 'm = 1 (couronne fixe)',
    expectedHyperstatism: 'r = Z1 / (Z1 + Z3) = 0,286',
    description: 'Réducteur coaxial compact à planétaire moteur S1, satellite S2, porte-satellites S4 et couronne fixe S0 (Z3 = Z1 + 2·Z2 = 50).',
    tags: ['Willis', 'Planétaire', 'Redex', 'Coaxial'],
    build: () =>
      makeBaseProject({
        id: 'ref-planetary-gear',
        name: 'Train Épicycloïdal (Willis)',
        subtitle: 'Z₁ = 20 · Z₂ = 15 · Z₃ = 50 · Rapport 1 : 3,5',
        domain: 'Réducteur robotique / Éolien',
        sourceSummary: 'Bibliothèque de référence SI-STUDIO',
        mu: 1,
        mi: 0,
        pedagogicalNotes: 'Condition de coaxialité : Z3 = Z1 + 2·Z2 = 20 + 30 = 50. Willis : (ω3 - ω4)/(ω1 - ω4) = -Z1/Z3 ⇒ ω4/ω1 = Z1/(Z1+Z3) = 2/7 ≈ 0,2857.',
        loopExplanations: ['Double engrènement S1/S2 (extérieur) et S2/S0 (couronne intérieure fixe).'],
        solids: [
          { id: 'S0', name: 'Couronne fixe (Z3=50)', shortName: 'Couronne', color: '#64748b', isGround: true, massKg: 3.4, parts: ['Carter', 'Denture int.'], role: 'Bâti + couronne' },
          { id: 'S1', name: 'Planétaire soleil (Z1=20)', shortName: 'Soleil', color: '#00f0ff', isGround: false, massKg: 0.52, parts: ['Arbre moteur', 'Pignon Z1'], role: 'Entrée rapide ω1' },
          { id: 'S2', name: 'Satellite (Z2=15)', shortName: 'Satellite', color: '#f59e0b', isGround: false, massKg: 0.36, parts: ['Roue Z2'], role: 'Roulement sans glissement' },
          { id: 'S4', name: 'Porte-satellites', shortName: 'Porte-sat.', color: '#10b981', isGround: false, massKg: 1.15, parts: ['Flasque', 'Axes satellites'], role: 'Sortie couple élevé ω4' },
        ],
        joints: [
          { id: 'L01', name: 'Pivot soleil', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', position: { x: 0, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'Axe coaxial (O,z)' },
          { id: 'L04', name: 'Pivot porte-satellites', type: 'pivot', solid1: 'S0', solid2: 'S4', centerLabel: 'O', position: { x: 0, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'Axe coaxial (O,z)' },
          { id: 'L42', name: 'Pivot satellite A', type: 'pivot', solid1: 'S4', solid2: 'S2', centerLabel: 'A', position: { x: 52.5, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'OA = m·(Z1+Z2)/2 = 52,5 mm' },
          { id: 'L12', name: 'Engrenage S1/S2', type: 'engrenage', solid1: 'S1', solid2: 'S2', centerLabel: 'I1', position: { x: 30, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, gearRatio: -20 / 15, confidence: 100, geometricCondition: 'm = 3 mm' },
          { id: 'L20', name: 'Engrenage int. S2/S0', type: 'engrenage', solid1: 'S2', solid2: 'S0', centerLabel: 'I2', position: { x: 75, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, gearRatio: 15 / 50, confidence: 100, geometricCondition: 'Z3 = Z1 + 2·Z2' },
        ],
        kinematics: {
          preset: 'planetary-gear',
          inputParam: { id: 'theta_sun', label: 'Angle soleil θ₁', symbol: 'θ₁', unit: '°', min: 0, max: 720, defaultValue: 45, step: 2, drivenJointId: 'L01' },
          dimensions: { zSun: 20, zPlanet: 15, zRing: 50, moduleMm: 3 },
          segments: [
            { solidId: 'S1', from: { x: 0, y: 0, z: 0 }, to: { x: 30, y: 0, z: 0 }, kind: 'wheel', radius: 30, label: 'Z1=20' },
            { solidId: 'S2', from: { x: 52.5, y: 0, z: 0 }, to: { x: 75, y: 0, z: 0 }, kind: 'wheel', radius: 22.5, label: 'Z2=15' },
            { solidId: 'S4', from: { x: 0, y: 0, z: 0 }, to: { x: 52.5, y: 0, z: 0 }, kind: 'carrier', label: 'Porte-sat' },
          ],
          description: 'Formule de Willis avec couronne fixe.',
        },
        requirements: [
          { id: 'REQ-P1', title: 'Rapport de réduction', text: 'Fournir une réduction globale i = 3,5 (r = 0,2857).', type: 'Performance', criterion: 'Z1/(Z1+Z3)', targetValue: 0.286, unit: '-', comparator: '==', status: 'Vérifié', satisfiedBy: ['BLK-SUN', 'BLK-CAR'], verifiedBy: 'Formule de Willis' },
        ],
        bddBlocks: [
          { id: 'BLK-SUN', name: 'Planétaire Soleil', stereotype: 'mechanical', solidIds: ['S1'], values: [{ name: 'Z1', value: '20', unit: 'dents' }, { name: 'module', value: '3', unit: 'mm' }], operations: ['entrainerSatellites()'], parts: [] },
          { id: 'BLK-CAR', name: 'Porte-Satellites', stereotype: 'mechanical', solidIds: ['S4'], values: [{ name: 'Z3', value: '50', unit: 'dents' }, { name: 'ratio', value: '0.2857', unit: '-' }], operations: ['delivrerCoupleSortie()'], parts: [] },
        ],
        bddRelations: [{ id: 'REL-P1', from: 'BLK-SUN', to: 'BLK-CAR', type: 'association', label: 'Willis r=2/7' }],
        ibd: { systemFrameName: 'Train Épicycloïdal', externalInputs: [], externalOutputs: [], parts: [], connectors: [] },
      }),
  },
  {
    id: 'ref-cam-follower',
    name: 'Came à Plateau Excentrique',
    subtitle: 'Mouvement harmonique y(θ) = e·sin(θ), rappel élastique',
    category: 'Came & Galet · Distribution',
    expectedMobility: 'm = 1 (avec maintien contact)',
    expectedHyperstatism: 'Isostatique plan (h_p = 0)',
    description: 'Disque excentré de e = 14 mm entraînant un poussoir plat guidé en glissière verticale avec ressort de rappel k.',
    tags: ['Came', 'Harmonique', 'Soupape', 'Contact'],
    build: () =>
      makeBaseProject({
        id: 'ref-cam-follower',
        name: 'Came à Plateau Excentrique',
        subtitle: 'Excentricité e = 14 mm · Levée totale 28 mm',
        domain: 'Distribution / Machine spéciale',
        sourceSummary: 'Bibliothèque de référence SI-STUDIO',
        mu: 1,
        mi: 0,
        pedagogicalNotes: 'Loi de levée harmonique : y(θ) = R0 + e·sin(θ), vitesse v = e·ω·cos(θ), accélération a = -e·ω²·sin(θ).',
        loopExplanations: ['Boucle S0 — Pivot — Came S1 — Came/Galet — Poussoir S2 — Glissière — S0.'],
        solids: [
          { id: 'S0', name: 'Bâti culasse', shortName: 'Bâti', color: '#64748b', isGround: true, massKg: 4.2, parts: ['Guide poussoir'], role: 'Support fixe' },
          { id: 'S1', name: 'Came excentrique', shortName: 'Came', color: '#00f0ff', isGround: false, massKg: 0.72, parts: ['Arbre à cames', 'Disque excentré'], role: 'Entrée rotation θ' },
          { id: 'S2', name: 'Poussoir à plateau', shortName: 'Poussoir', color: '#10b981', isGround: false, massKg: 0.29, parts: ['Plateau', 'Tige'], role: 'Sortie translation y(θ)' },
        ],
        joints: [
          { id: 'L01', name: 'Pivot arbre à cames', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', position: { x: 0, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'Axe (O,z)' },
          { id: 'L12', name: 'Contact came-poussoir', type: 'came_galet', solid1: 'S1', solid2: 'S2', centerLabel: 'I', position: { x: 0, y: 42, z: 0 }, axis: 'y', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 2, confidence: 100, geometricCondition: 'Maintien contact par ressort k' },
          { id: 'L20', name: 'Glissière poussoir', type: 'glissiere', solid1: 'S2', solid2: 'S0', centerLabel: 'G', position: { x: 0, y: 86, z: 0 }, axis: 'y', dof: { tx: 0, ty: 1, tz: 0, rx: 0, ry: 0, rz: 0 }, ddl: 1, confidence: 100, geometricCondition: 'Axe vertical (O,y)' },
        ],
        kinematics: {
          preset: 'cam-follower',
          inputParam: { id: 'theta', label: 'Angle came θ', symbol: 'θ', unit: '°', min: 0, max: 360, defaultValue: 45, step: 2, drivenJointId: 'L01' },
          dimensions: { baseRadius: 34, eccentricity: 14, followerLen: 60 },
          segments: [
            { solidId: 'S1', from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 34, z: 0 }, kind: 'wheel', radius: 34, label: 'Came e=14' },
            { solidId: 'S2', from: { x: 0, y: 42, z: 0 }, to: { x: 0, y: 102, z: 0 }, kind: 'piston', label: 'Poussoir' },
          ],
          description: 'Levée harmonique sans choc géométrique.',
        },
        requirements: [
          { id: 'REQ-CM1', title: 'Levée maximale', text: 'Assurer une levée totale de 28 mm sans décollement jusqu’à 1 200 tr/min.', type: 'Performance', criterion: '2·e', targetValue: 28, unit: 'mm', comparator: '==', status: 'Vérifié', satisfiedBy: ['BLK-CAM'], verifiedBy: 'Calcul dynamique' },
        ],
        bddBlocks: [
          { id: 'BLK-CAM', name: 'Ensemble Came-Poussoir', stereotype: 'system', solidIds: ['S0', 'S1', 'S2'], values: [{ name: 'eccentricity', value: '14', unit: 'mm' }, { name: 'stiffness_k', value: '18', unit: 'N/mm' }], operations: ['genererLeveeHarmonique()'], parts: ['came', 'poussoir', 'ressort'] },
        ],
        bddRelations: [],
        ibd: { systemFrameName: 'Came à Plateau', externalInputs: [], externalOutputs: [], parts: [], connectors: [] },
      }),
  },
  {
    id: 'ref-two-stage-reducer',
    name: 'Réducteur à Engrenages (2 étages)',
    subtitle: '3 arbres parallèles · Z1=20, Z2=30, Z3=20, Z4=30 (r = +0,444)',
    category: 'Engrenages · Chaîne parallèle',
    expectedMobility: 'm = 1',
    expectedHyperstatism: 'r = (-20/30)·(-20/30) = +4/9',
    description: 'Réducteur industriel à double train d’engrenages cylindriques à axes parallèles. Même sens de rotation entrée/sortie.',
    tags: ['Réducteur', '2 étages', 'Engrenage', 'Couple'],
    build: () =>
      makeBaseProject({
        id: 'ref-two-stage-reducer',
        name: 'Réducteur à Engrenages 2 étages',
        subtitle: 'Double étage (20/30)² = +0,444 · Rendement η = 0,94',
        domain: 'Convoyage industriel',
        sourceSummary: 'Bibliothèque de référence SI-STUDIO',
        mu: 1,
        mi: 0,
        pedagogicalNotes: 'Rapport global r = (-1)^2 · (Z1·Z3)/(Z2·Z4) = +400/900 = +0,4444. Couple sortie C_out = C_in · η / |r|.',
        loopExplanations: ['Chaîne à 2 étages : S1→S2 (r1=-2/3), S2→S3 (r2=-2/3).'],
        solids: [
          { id: 'S0', name: 'Carter réducteur', shortName: 'Carter', color: '#64748b', isGround: true, massKg: 12.0, parts: ['Demi-carters'], role: 'Support 3 arbres' },
          { id: 'S1', name: 'Arbre primaire (Z1=20)', shortName: 'Arbre 1', color: '#00f0ff', isGround: false, massKg: 1.1, parts: ['Pignon Z1'], role: 'Entrée moteur' },
          { id: 'S2', name: 'Arbre intermédiaire (Z2=30, Z3=20)', shortName: 'Arbre 2', color: '#f59e0b', isGround: false, massKg: 2.3, parts: ['Roue Z2', 'Pignon Z3'], role: 'Étage intermédiaire' },
          { id: 'S3', name: 'Arbre sortie (Z4=30)', shortName: 'Arbre 3', color: '#10b981', isGround: false, massKg: 2.8, parts: ['Roue Z4'], role: 'Sortie lente' },
        ],
        joints: [
          { id: 'L01', name: 'Pivot arbre 1', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O1', position: { x: -100, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'Axe z' },
          { id: 'L02', name: 'Pivot arbre 2', type: 'pivot', solid1: 'S0', solid2: 'S2', centerLabel: 'O2', position: { x: 0, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'a12 = 100 mm (m=4)' },
          { id: 'L03', name: 'Pivot arbre 3', type: 'pivot', solid1: 'S0', solid2: 'S3', centerLabel: 'O3', position: { x: 100, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'a23 = 100 mm (m=4)' },
          { id: 'L12', name: 'Engrenage étage 1', type: 'engrenage', solid1: 'S1', solid2: 'S2', centerLabel: 'I1', position: { x: -60, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, gearRatio: -20 / 30, confidence: 100, geometricCondition: 'Z1=20, Z2=30' },
          { id: 'L23', name: 'Engrenage étage 2', type: 'engrenage', solid1: 'S2', solid2: 'S3', centerLabel: 'I2', position: { x: 40, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, gearRatio: -20 / 30, confidence: 100, geometricCondition: 'Z3=20, Z4=30' },
        ],
        kinematics: {
          preset: 'planetary-gear',
          inputParam: { id: 'theta', label: 'Angle arbre primaire θ₁', symbol: 'θ₁', unit: '°', min: 0, max: 360, defaultValue: 20, step: 2, drivenJointId: 'L01' },
          dimensions: { zSun: 20, zPlanet: 30, zRing: 80, moduleMm: 4 },
          segments: [
            { solidId: 'S1', from: { x: -100, y: 0, z: 0 }, to: { x: -60, y: 0, z: 0 }, kind: 'wheel', radius: 40, label: 'Z1=20' },
            { solidId: 'S2', from: { x: 0, y: 0, z: 0 }, to: { x: 60, y: 0, z: 0 }, kind: 'wheel', radius: 60, label: 'Z2=30/Z3=20' },
            { solidId: 'S3', from: { x: 100, y: 0, z: 0 }, to: { x: 160, y: 0, z: 0 }, kind: 'wheel', radius: 60, label: 'Z4=30' },
          ],
          description: 'Double train d’engrenages parallèles.',
        },
        requirements: [
          { id: 'REQ-R1', title: 'Rendement mécanique', text: 'Garantir η_global ≥ 0,92 sur deux étages lubrifiés.', type: 'Performance', criterion: 'eta', targetValue: 0.94, unit: '-', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-RED'], verifiedBy: 'Calcul PAR' },
        ],
        bddBlocks: [
          { id: 'BLK-RED', name: 'Réducteur 2 Étages', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3'], values: [{ name: 'ratio', value: '0.444', unit: '-' }, { name: 'eta', value: '0.94', unit: '-' }, { name: 'T_in', value: '25', unit: 'N·m' }], operations: ['multiplierCouple()'], parts: ['arbre1', 'arbre2', 'arbre3'] },
        ],
        bddRelations: [],
        ibd: { systemFrameName: 'Réducteur 2 Étages', externalInputs: [], externalOutputs: [], parts: [], connectors: [] },
      }),
  },
  {
    id: 'ref-robot-arm-3r',
    name: 'Bras Robotique 3 Axes (RRR)',
    subtitle: 'Chaîne ouverte sérielle · m = 3 · h = 0 (isostatique)',
    category: 'Robotique · Chaîne ouverte',
    expectedMobility: 'm = 3 (mu=3, mi=0)',
    expectedHyperstatism: 'h = 0 (isostatique pur)',
    description: 'Manipulateur industriel 3 pivots en série (L1 = 90 mm, L2 = 75 mm, L3 = 45 mm). Portée maximale 210 mm.',
    tags: ['Robotique', 'RRR', 'Chaîne ouverte', 'Isostatique'],
    build: () =>
      makeBaseProject({
        id: 'ref-robot-arm-3r',
        name: 'Bras Robotique 3 Axes (RRR)',
        subtitle: 'Portée 210 mm · 3 servomoteurs brushless',
        domain: 'Robotique industrielle',
        sourceSummary: 'Bibliothèque de référence SI-STUDIO',
        mu: 3,
        mi: 0,
        pedagogicalNotes: 'Chaîne ouverte sans boucle (γ = 0) ⇒ toujours isostatique (h = 0). Modèle géométrique direct : x = L1·c1 + L2·c12 + L3·c123.',
        loopExplanations: ['Aucune boucle fermée (γ = L - N + 1 = 3 - 4 + 1 = 0).'],
        solids: [
          { id: 'S0', name: 'Embase fixe', shortName: 'Base', color: '#64748b', isGround: true, massKg: 18.0, parts: ['Socle fonte'], role: 'Ancrage atelier' },
          { id: 'S1', name: 'Bras épaule (L1=90)', shortName: 'Bras 1', color: '#00f0ff', isGround: false, massKg: 2.9, parts: ['Épaule'], role: 'Axe q1' },
          { id: 'S2', name: 'Avant-bras (L2=75)', shortName: 'Bras 2', color: '#f59e0b', isGround: false, massKg: 1.7, parts: ['Coude'], role: 'Axe q2' },
          { id: 'S3', name: 'Poignet / Effecteur (L3=45)', shortName: 'Effecteur', color: '#10b981', isGround: false, massKg: 0.85, parts: ['Bride ISO 9409'], role: 'Axe q3 + pince' },
        ],
        joints: [
          { id: 'L01', name: 'Pivot épaule q1', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', position: { x: 0, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'Servomoteur 1' },
          { id: 'L12', name: 'Pivot coude q2', type: 'pivot', solid1: 'S1', solid2: 'S2', centerLabel: 'A', position: { x: 90, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'OA = 90 mm' },
          { id: 'L23', name: 'Pivot poignet q3', type: 'pivot', solid1: 'S2', solid2: 'S3', centerLabel: 'B', position: { x: 165, y: 0, z: 0 }, axis: 'z', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, ddl: 1, confidence: 100, geometricCondition: 'AB = 75 mm' },
        ],
        kinematics: {
          preset: 'generic',
          inputParam: { id: 'q1', label: 'Angle épaule q₁', symbol: 'q₁', unit: '°', min: -120, max: 120, defaultValue: 28, step: 1, drivenJointId: 'L01' },
          dimensions: { l1: 90, l2: 75, l3: 45 },
          segments: [
            { solidId: 'S1', from: { x: 0, y: 0, z: 0 }, to: { x: 90, y: 0, z: 0 }, kind: 'bar', label: 'L1=90' },
            { solidId: 'S2', from: { x: 90, y: 0, z: 0 }, to: { x: 165, y: 0, z: 0 }, kind: 'bar', label: 'L2=75' },
            { solidId: 'S3', from: { x: 165, y: 0, z: 0 }, to: { x: 210, y: 0, z: 0 }, kind: 'jaw', label: 'L3=45' },
          ],
          description: 'Manipulateur plan RRR à 3 mobilités commandées.',
        },
        requirements: [
          { id: 'REQ-RB1', title: 'Enveloppe de travail', text: 'Atteindre un rayon maximal R_max ≥ 200 mm.', type: 'Performance', criterion: 'L1+L2+L3', targetValue: 210, unit: 'mm', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-RB'], verifiedBy: 'MGD' },
          { id: 'REQ-RB2', title: 'Répétabilité', text: 'Assurer une répétabilité de pose ≤ ±0,05 mm.', type: 'Contrainte', criterion: 'delta_p', targetValue: 0.05, unit: 'mm', comparator: '<=', status: 'Partiel', satisfiedBy: ['BLK-RB'], verifiedBy: 'Essai laser' },
        ],
        bddBlocks: [
          { id: 'BLK-RB', name: 'Bras Robotique 3R', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3'], values: [{ name: 'L1', value: '90', unit: 'mm' }, { name: 'L2', value: '75', unit: 'mm' }, { name: 'L3', value: '45', unit: 'mm' }], operations: ['resoudreMGD()', 'resoudreMGI()'], parts: ['epaule', 'coude', 'poignet'] },
        ],
        bddRelations: [],
        ibd: { systemFrameName: 'Bras Robotique 3R', externalInputs: [], externalOutputs: [], parts: [], connectors: [] },
      }),
  },
];
