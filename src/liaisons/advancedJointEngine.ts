import { lusolve } from 'mathjs';
import type { JointType, MechaProject, Vec3 } from '../types/mecha';

/* ============================================================================
 * SI-STUDIO — MOTEUR AVANCÉ DES LIAISONS ISO 3952 & CINÉMATIQUE DES SOLIDES
 * - Modélisation 6-DDL (Tx, Ty, Tz, Rx, Ry, Rz) + torseurs cinématique & statique
 * - Transport de torseur en un point quelconque P (Babinet / Varignon)
 * - Analyse topologique complète (n, p, c, γ = p - n + c, cycles BFS, m, h)
 * - Détection d'hyperstatisme, sur-contraintes géométriques & singularités
 * - Solveur Newton-Raphson (position, vitesse ω, accélération α) sur boucle 4R
 * ========================================================================== */

export interface DofMask6 {
  Tx: 0 | 1;
  Ty: 0 | 1;
  Tz: 0 | 1;
  Rx: 0 | 1;
  Ry: 0 | 1;
  Rz: 0 | 1;
}

export interface JointIsoSpec {
  type: JointType;
  label: string;
  isoCode: string;
  defaultAxis: 'x' | 'y' | 'z';
  dof: number;
  staticUnknowns: number;
  maskLocalZ: DofMask6;
  kinematicVec: { omega: [string, string, string]; vel: [string, string, string] };
  staticVec: { force: [string, string, string]; moment: [string, string, string] };
  geometricInvariant: string;
  industrialExample: string;
}

export const ISO_3952_SPECS: Record<JointType, JointIsoSpec> = {
  encastrement: {
    type: 'encastrement',
    label: 'Encastrement (Complète)',
    isoCode: 'ISO-E',
    defaultAxis: 'z',
    dof: 0,
    staticUnknowns: 6,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 0, Rx: 0, Ry: 0, Rz: 0 },
    kinematicVec: { omega: ['0', '0', '0'], vel: ['0', '0', '0'] },
    staticVec: { force: ['X', 'Y', 'Z'], moment: ['L', 'M', 'N'] },
    geometricInvariant: 'Tout point de l’espace',
    industrialExample: 'Brides boulonnées, soudure, frettage',
  },
  pivot: {
    type: 'pivot',
    label: 'Pivot',
    isoCode: 'ISO-R',
    defaultAxis: 'z',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 0, Rx: 0, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['0', '0', '\\omega_z'], vel: ['0', '0', '0'] },
    staticVec: { force: ['X', 'Y', 'Z'], moment: ['L', 'M', '0'] },
    geometricInvariant: 'Axe (O, z) invariant',
    industrialExample: 'Paire de roulements à billes, charnière',
  },
  glissiere: {
    type: 'glissiere',
    label: 'Glissière',
    isoCode: 'ISO-P',
    defaultAxis: 'x',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 1, Rx: 0, Ry: 0, Rz: 0 },
    kinematicVec: { omega: ['0', '0', '0'], vel: ['0', '0', 'v_z'] },
    staticVec: { force: ['X', 'Y', '0'], moment: ['L', 'M', 'N'] },
    geometricInvariant: 'Direction de translation u',
    industrialExample: 'Rail prismatique CNC, queue d’aronde',
  },
  helicoidale: {
    type: 'helicoidale',
    label: 'Hélicoïdale',
    isoCode: 'ISO-H',
    defaultAxis: 'x',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 1, Rx: 0, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['0', '0', '\\omega_z'], vel: ['0', '0', '\\frac{p}{2\\pi}\\omega_z'] },
    staticVec: { force: ['X', 'Y', 'Z'], moment: ['L', 'M', '-\\frac{p}{2\\pi}Z'] },
    geometricInvariant: 'Axe (O, u) et pas p (mm/tr)',
    industrialExample: 'Vis-écrou à billes, étau, vérin électrique',
  },
  pivot_glissant: {
    type: 'pivot_glissant',
    label: 'Pivot Glissant',
    isoCode: 'ISO-C',
    defaultAxis: 'z',
    dof: 2,
    staticUnknowns: 4,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 1, Rx: 0, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['0', '0', '\\omega_z'], vel: ['0', '0', 'v_z'] },
    staticVec: { force: ['X', 'Y', '0'], moment: ['L', 'M', '0'] },
    geometricInvariant: 'Axe cylindrique (O, u)',
    industrialExample: 'Tige de vérin + palier lisse long',
  },
  rotule: {
    type: 'rotule',
    label: 'Rotule (Sphérique)',
    isoCode: 'ISO-S',
    defaultAxis: 'z',
    dof: 3,
    staticUnknowns: 3,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 0, Rx: 1, Ry: 1, Rz: 1 },
    kinematicVec: { omega: ['\\omega_x', '\\omega_y', '\\omega_z'], vel: ['0', '0', '0'] },
    staticVec: { force: ['X', 'Y', 'Z'], moment: ['0', '0', '0'] },
    geometricInvariant: 'Centre sphérique O',
    industrialExample: 'Biellette de direction, embout à rotule',
  },
  rotule_doigt: {
    type: 'rotule_doigt',
    label: 'Rotule à Doigt',
    isoCode: 'ISO-SD',
    defaultAxis: 'z',
    dof: 2,
    staticUnknowns: 4,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 0, Rx: 1, Ry: 1, Rz: 0 },
    kinematicVec: { omega: ['\\omega_x', '\\omega_y', '0'], vel: ['0', '0', '0'] },
    staticVec: { force: ['X', 'Y', 'Z'], moment: ['0', '0', 'N'] },
    geometricInvariant: 'Centre O + doigt anti-rotation',
    industrialExample: 'Joint de Cardan, manette joystick',
  },
  appui_plan: {
    type: 'appui_plan',
    label: 'Appui Plan',
    isoCode: 'ISO-AP',
    defaultAxis: 'z',
    dof: 3,
    staticUnknowns: 3,
    maskLocalZ: { Tx: 1, Ty: 1, Tz: 0, Rx: 0, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['0', '0', '\\omega_z'], vel: ['v_x', 'v_y', '0'] },
    staticVec: { force: ['0', '0', 'Z'], moment: ['L', 'M', '0'] },
    geometricInvariant: 'Normale n au plan de contact',
    industrialExample: 'Marbre de métrologie, patin plan',
  },
  lineaire_annulaire: {
    type: 'lineaire_annulaire',
    label: 'Linéaire Annulaire (Sphère-Cylindre)',
    isoCode: 'ISO-LA',
    defaultAxis: 'x',
    dof: 4,
    staticUnknowns: 2,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 1, Rx: 1, Ry: 1, Rz: 1 },
    kinematicVec: { omega: ['\\omega_x', '\\omega_y', '\\omega_z'], vel: ['0', '0', 'v_z'] },
    staticVec: { force: ['X', 'Y', '0'], moment: ['0', '0', '0'] },
    geometricInvariant: 'Centre O + direction axe u',
    industrialExample: 'Montage isostatique à 1 rotule + 1 rotule libre axialement',
  },
  lineaire_rectiligne: {
    type: 'lineaire_rectiligne',
    label: 'Linéaire Rectiligne (Cylindre-Plan)',
    isoCode: 'ISO-LR',
    defaultAxis: 'z',
    dof: 4,
    staticUnknowns: 2,
    maskLocalZ: { Tx: 1, Ty: 1, Tz: 0, Rx: 1, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['\\omega_x', '0', '\\omega_z'], vel: ['v_x', 'v_y', '0'] },
    staticVec: { force: ['0', '0', 'Z'], moment: ['0', 'M', '0'] },
    geometricInvariant: 'Droite de contact (O, x) et normale z',
    industrialExample: 'Rouleau cylindrique sur piste plane',
  },
  ponctuelle: {
    type: 'ponctuelle',
    label: 'Ponctuelle (Sphère-Plan)',
    isoCode: 'ISO-SP',
    defaultAxis: 'z',
    dof: 5,
    staticUnknowns: 1,
    maskLocalZ: { Tx: 1, Ty: 1, Tz: 0, Rx: 1, Ry: 1, Rz: 1 },
    kinematicVec: { omega: ['\\omega_x', '\\omega_y', '\\omega_z'], vel: ['v_x', 'v_y', '0'] },
    staticVec: { force: ['0', '0', 'Z'], moment: ['0', '0', '0'] },
    geometricInvariant: 'Point O et normale n',
    industrialExample: 'Contact came / galet sphérique, touche de comparateur',
  },
  engrenage: {
    type: 'engrenage',
    label: 'Engrenage (Contact Denture)',
    isoCode: 'ISO-G',
    defaultAxis: 'z',
    dof: 4,
    staticUnknowns: 2,
    maskLocalZ: { Tx: 0, Ty: 1, Tz: 1, Rx: 1, Ry: 1, Rz: 1 },
    kinematicVec: { omega: ['\\omega_x', '\\omega_y', '\\omega_z'], vel: ['0', 'v_t', 'v_z'] },
    staticVec: { force: ['F_t', 'F_r', '0'], moment: ['0', '0', '0'] },
    geometricInvariant: 'Point primitif I et angle de pression α = 20°',
    industrialExample: 'Train d’engrenages droits ou réducteur épicycloïdal',
  },
  courroie_poulie: {
    type: 'courroie_poulie',
    label: 'Poulie-Courroie',
    isoCode: 'ISO-BP',
    defaultAxis: 'z',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 0, Rx: 0, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['0', '0', '\\omega_2 = r\\omega_1'], vel: ['0', '0', '0'] },
    staticVec: { force: ['T+t', 'Y', 'Z'], moment: ['L', 'M', '(T-t)R'] },
    geometricInvariant: 'Entraxe a et diamètres primitifs D₁, D₂',
    industrialExample: 'Alternateur automobile, broche de perceuse, convoyeur',
  },
  chaine_pignon: {
    type: 'chaine_pignon',
    label: 'Pignons & Chaîne',
    isoCode: 'ISO-CH',
    defaultAxis: 'z',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 0, Rx: 0, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['0', '0', '\\omega_2 = (Z_1/Z_2)\\omega_1'], vel: ['0', '0', '0'] },
    staticVec: { force: ['F_t', 'Y', 'Z'], moment: ['L', 'M', 'C_m'] },
    geometricInvariant: 'Pas de chaîne p et nombres de dents Z₁, Z₂',
    industrialExample: 'Transmission moto/vélo, convoyeur industriel lourd',
  },
  came_galet: {
    type: 'came_galet',
    label: 'Came & Galet Suiveur',
    isoCode: 'ISO-CM',
    defaultAxis: 'y',
    dof: 4,
    staticUnknowns: 2,
    maskLocalZ: { Tx: 1, Ty: 1, Tz: 0, Rx: 1, Ry: 1, Rz: 1 },
    kinematicVec: { omega: ['\\omega_x', '\\omega_y', '\\omega_z'], vel: ['v_x', 's\'(\\theta)\\omega', '0'] },
    staticVec: { force: ['0', '0', 'N'], moment: ['0', '0', '0'] },
    geometricInvariant: 'Profil polaire R(θ) et normale n au point de contact',
    industrialExample: 'Arbre à cames moteur, machine textile, presse automatique',
  },
  cremaillere: {
    type: 'cremaillere',
    label: 'Pignon-Crémaillère',
    isoCode: 'ISO-RP',
    defaultAxis: 'x',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 1, Ty: 0, Tz: 0, Rx: 0, Ry: 0, Rz: 1 },
    kinematicVec: { omega: ['0', '0', '\\omega_z'], vel: ['R\\omega_z', '0', '0'] },
    staticVec: { force: ['F_t', 'F_r', 'Z'], moment: ['L', 'M', 'C=RF_t'] },
    geometricInvariant: 'Rayon primitif R = m·Z/2 et direction x',
    industrialExample: 'Direction automobile, portail coulissant, axe CNC',
  },
  cardan: {
    type: 'cardan',
    label: 'Joint de Cardan (Hooke)',
    isoCode: 'ISO-UJ',
    defaultAxis: 'x',
    dof: 2,
    staticUnknowns: 4,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 0, Rx: 1, Ry: 1, Rz: 0 },
    kinematicVec: { omega: ['\\omega_x', '\\omega_y', '0'], vel: ['0', '0', '0'] },
    staticVec: { force: ['X', 'Y', 'Z'], moment: ['0', '0', 'C_t'] },
    geometricInvariant: 'Centre du croisillon O et angle de brisure β',
    industrialExample: 'Arbre de transmission véhicule, colonne de direction',
  },
  ressort: {
    type: 'ressort',
    label: 'Ressort Hélicoïdal',
    isoCode: 'ISO-SPR',
    defaultAxis: 'x',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 1, Rx: 0, Ry: 0, Rz: 0 },
    kinematicVec: { omega: ['0', '0', '0'], vel: ['0', '0', '\\dot{x}'] },
    staticVec: { force: ['0', '0', '-k(x-l_0)'], moment: ['0', '0', '0'] },
    geometricInvariant: 'Axe d’action u, raideur k (N/mm), longueur libre l₀',
    industrialExample: 'Suspension MacPherson, rappel de soupape, embrayage',
  },
  amortisseur: {
    type: 'amortisseur',
    label: 'Amortisseur Visqueux',
    isoCode: 'ISO-DMP',
    defaultAxis: 'x',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 1, Rx: 0, Ry: 0, Rz: 0 },
    kinematicVec: { omega: ['0', '0', '0'], vel: ['0', '0', '\\dot{x}'] },
    staticVec: { force: ['0', '0', '-c\\dot{x}'], moment: ['0', '0', '0'] },
    geometricInvariant: 'Axe d’action u, coefficient visqueux c (N·s/m)',
    industrialExample: 'Amortisseur hydraulique, ferme-porte, train d’atterrissage',
  },
  verin: {
    type: 'verin',
    label: 'Vérin Linéaire Piloté',
    isoCode: 'ISO-ACT',
    defaultAxis: 'x',
    dof: 1,
    staticUnknowns: 5,
    maskLocalZ: { Tx: 0, Ty: 0, Tz: 1, Rx: 0, Ry: 0, Rz: 0 },
    kinematicVec: { omega: ['0', '0', '0'], vel: ['0', '0', '\\dot{\\lambda}(t)'] },
    staticVec: { force: ['X', 'Y', 'p\\cdot S'], moment: ['L', 'M', 'N'] },
    geometricInvariant: 'Axe de tige u, alésage D, course utile C',
    industrialExample: 'Bras de pelleteuse, presse hydraulique, gouverne avion',
  },
};

/**
 * Permute un masque local d'axe Z vers l'axe principal déclaré ('x' | 'y' | 'z').
 */
export function alignMaskToAxis(maskZ: DofMask6, axis: 'x' | 'y' | 'z'): DofMask6 {
  if (axis === 'z') return { ...maskZ };
  if (axis === 'x') {
    return {
      Tx: maskZ.Tz,
      Ty: maskZ.Tx,
      Tz: maskZ.Ty,
      Rx: maskZ.Rz,
      Ry: maskZ.Rx,
      Rz: maskZ.Ry,
    };
  }
  return {
    Tx: maskZ.Ty,
    Ty: maskZ.Tz,
    Tz: maskZ.Tx,
    Rx: maskZ.Ry,
    Ry: maskZ.Rz,
    Rz: maskZ.Rx,
  };
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export interface TransportedTorsorResult {
  originO: Vec3;
  targetP: Vec3;
  vectorPO: Vec3;
  resultant: Vec3;
  momentAtO: Vec3;
  momentAtP: Vec3;
  comomentScalar: number;
  pitchScalar: number | null;
  latex: string;
}

/**
 * Transporte un torseur numérique { R ; M_O } du point O vers le point P :
 *   M_P = M_O + PO ∧ R    (avec PO = O - P, convention SI/CPGE standard).
 * Calcule aussi l'automoment (R · M_O) et le pas de l'axe central.
 */
export function transportTorsorToPoint(params: {
  label: string;
  symbol: 'V' | 'T';
  originO: Vec3;
  targetP: Vec3;
  resultant: Vec3;
  momentAtO: Vec3;
  unitR: string;
  unitM: string;
}): TransportedTorsorResult {
  const { label, symbol, originO, targetP, resultant, momentAtO, unitR, unitM } = params;
  // PO = O - P
  const vectorPO: Vec3 = {
    x: originO.x - targetP.x,
    y: originO.y - targetP.y,
    z: originO.z - targetP.z,
  };
  const poCrossR = cross3(vectorPO, resultant);
  const momentAtP: Vec3 = {
    x: Number((momentAtO.x + poCrossR.x).toFixed(4)),
    y: Number((momentAtO.y + poCrossR.y).toFixed(4)),
    z: Number((momentAtO.z + poCrossR.z).toFixed(4)),
  };
  const comomentScalar = Number(
    (resultant.x * momentAtO.x + resultant.y * momentAtO.y + resultant.z * momentAtO.z).toFixed(4)
  );
  const normR2 = resultant.x ** 2 + resultant.y ** 2 + resultant.z ** 2;
  const pitchScalar = normR2 > 1e-9 ? Number((comomentScalar / normR2).toFixed(4)) : null;

  const f = (n: number) => (Math.abs(n) < 1e-6 ? '0' : n.toFixed(2));
  const latex = `\\{\\mathcal{${symbol}}_{${label}}\\} = \\begin{Bmatrix} ${f(resultant.x)} & ${f(momentAtP.x)} \\\\ ${f(resultant.y)} & ${f(momentAtP.y)} \\\\ ${f(resultant.z)} & ${f(momentAtP.z)} \\end{Bmatrix}_{P\\,(\\text{${unitR}},\\,\\text{${unitM}})}`;

  return {
    originO,
    targetP,
    vectorPO,
    resultant,
    momentAtO,
    momentAtP,
    comomentScalar,
    pitchScalar,
    latex,
  };
}

/**
 * Produit les expressions LaTeX des torseurs cinématique & statique d'une liaison ISO 3952.
 */
export function buildDualTorsorsLatex(
  type: JointType,
  solidA: string,
  solidB: string,
  pointLabel: string,
  axis: 'x' | 'y' | 'z'
): { kinematicLatex: string; staticLatex: string; comomentNote: string } {
  const spec = ISO_3952_SPECS[type] ?? ISO_3952_SPECS.pivot;
  const perm = <T,>(v: [T, T, T]): [T, T, T] => {
    if (axis === 'z') return v;
    if (axis === 'x') return [v[2], v[0], v[1]];
    return [v[1], v[2], v[0]];
  };
  const om = perm(spec.kinematicVec.omega);
  const vl = perm(spec.kinematicVec.vel);
  const fr = perm(spec.staticVec.force);
  const mo = perm(spec.staticVec.moment);

  const kinematicLatex = `\\{\\mathcal{V}(${solidB}/${solidA})\\}_{${pointLabel}} = \\begin{Bmatrix} ${om[0]} & ${vl[0]} \\\\ ${om[1]} & ${vl[1]} \\\\ ${om[2]} & ${vl[2]} \\end{Bmatrix}_{\\mathcal{R}}`;
  const staticLatex = `\\{\\mathcal{T}(${solidA}\\to ${solidB})\\}_{${pointLabel}} = \\begin{Bmatrix} ${fr[0]} & ${mo[0]} \\\\ ${fr[1]} & ${mo[1]} \\\\ ${fr[2]} & ${mo[2]} \\end{Bmatrix}_{\\mathcal{R}}`;
  return {
    kinematicLatex,
    staticLatex,
    comomentNote: `Liaison parfaite (sans frottement) : P(${solidA}→${solidB}) = {V} ⊗ {T} = 0  (${spec.dof} DDL + ${spec.staticUnknowns} inconnues = 6)`,
  };
}

export interface TopologyAlert {
  severity: 'info' | 'warning' | 'critical';
  code: string;
  title: string;
  message: string;
  recommendation: string;
}

export interface DetailedTopologyAnalysis {
  n: number; // solides
  p: number; // liaisons
  c: number; // composantes connexes
  gamma: number; // nombre cyclomatique p - n + c
  IcSpatial: number; // somme des DDL
  NsStatic: number; // somme des inconnues statiques (6p - Ic)
  IcPlanar: number;
  mu: number; // mobilité utile estimée
  mi: number; // mobilité interne estimée
  m: number; // mobilité totale mu + mi
  hSpatial: number; // h = m - Ic + 6γ
  hPlanar: number; // h_p = m - Ic_p + 3γ
  eqStatiqueCount: number; // 6*(n-1)
  eqCinematiqueCount: number; // 6*γ
  chainCategory: 'ouverte' | 'fermee_simple' | 'boucles_multiples' | 'disjointe';
  cycles: string[][];
  openBranchSolids: string[];
  jointRows: Array<{
    id: string;
    name: string;
    type: JointType;
    isoCode: string;
    solid1: string;
    solid2: string;
    pointLabel: string;
    axis: 'x' | 'y' | 'z';
    dof: number;
    staticUnknowns: number;
    mask: DofMask6;
    inCycle: boolean;
  }>;
  alerts: TopologyAlert[];
  formulasLatex: {
    cyclomatic: string;
    hyperstatismSpatial: string;
    hyperstatismPlanar: string;
    staticCheck: string;
  };
}

/**
 * Analyse topologique & hyperstatique approfondie d'un mécanisme `MechaProject`.
 */
export function analyzeMechanismTopology(project: MechaProject): DetailedTopologyAnalysis {
  const n = project.solids.length;
  const p = project.joints.length;

  const adj = new Map<string, Array<{ to: string; jointId: string }>>();
  for (const s of project.solids) adj.set(s.id, []);
  for (const j of project.joints) {
    if (!adj.has(j.solid1)) adj.set(j.solid1, []);
    if (!adj.has(j.solid2)) adj.set(j.solid2, []);
    adj.get(j.solid1)!.push({ to: j.solid2, jointId: j.id });
    adj.get(j.solid2)!.push({ to: j.solid1, jointId: j.id });
  }

  // BFS spanning forest -> composantes connexes + cycles fondamentaux
  const visited = new Set<string>();
  const parentNode = new Map<string, string | null>();
  const parentEdge = new Map<string, string | null>();
  const depth = new Map<string, number>();
  const treeEdges = new Set<string>();
  let c = 0;

  for (const s of project.solids) {
    if (visited.has(s.id)) continue;
    c++;
    const queue = [s.id];
    visited.add(s.id);
    parentNode.set(s.id, null);
    parentEdge.set(s.id, null);
    depth.set(s.id, 0);
    while (queue.length > 0) {
      const u = queue.shift()!;
      for (const edge of adj.get(u) ?? []) {
        if (!visited.has(edge.to)) {
          visited.add(edge.to);
          parentNode.set(edge.to, u);
          parentEdge.set(edge.to, edge.jointId);
          depth.set(edge.to, (depth.get(u) ?? 0) + 1);
          treeEdges.add(edge.jointId);
          queue.push(edge.to);
        }
      }
    }
  }
  c = Math.max(1, c);
  const gamma = Math.max(0, p - n + c);

  // Reconstruction des cycles fondamentaux pour chaque arête corde (non-arbre)
  const cycles: string[][] = [];
  const cycleJointIds = new Set<string>();
  for (const j of project.joints) {
    if (treeEdges.has(j.id)) continue;
    cycleJointIds.add(j.id);
    const pathA: string[] = [];
    const pathB: string[] = [];
    let a: string | null = j.solid1;
    let b: string | null = j.solid2;
    while (a && b && a !== b) {
      const da = depth.get(a) ?? 0;
      const db = depth.get(b) ?? 0;
      if (da >= db) {
        pathA.push(a);
        const pe = parentEdge.get(a);
        if (pe) cycleJointIds.add(pe);
        a = parentNode.get(a) ?? null;
      } else {
        pathB.push(b);
        const pe = parentEdge.get(b);
        if (pe) cycleJointIds.add(pe);
        b = parentNode.get(b) ?? null;
      }
    }
    if (a) {
      cycles.push([...pathA, a, ...pathB.reverse(), j.solid1]);
    }
  }

  let IcSpatial = 0;
  let IcPlanar = 0;
  let rotulePairs = 0;
  const jointRows = project.joints.map((j) => {
    const spec = ISO_3952_SPECS[j.type] ?? ISO_3952_SPECS.pivot;
    const axisKey: 'x' | 'y' | 'z' = j.axis === 'x' || j.axis === 'y' ? j.axis : 'z';
    const dof = Number.isFinite(j.ddl) ? j.ddl : spec.dof;
    const staticUnknowns = Math.max(0, 6 - dof);
    const mask = alignMaskToAxis(spec.maskLocalZ, axisKey);
    IcSpatial += dof;
    // DDL dans le plan (O, x, y) : Tx, Ty, Rz
    const planarDof = Math.min(3, mask.Tx + mask.Ty + mask.Rz || (dof > 0 ? 1 : 0));
    IcPlanar += planarDof;
    if (j.type === 'rotule') rotulePairs++;
    return {
      id: j.id,
      name: j.name,
      type: j.type,
      isoCode: spec.isoCode,
      solid1: j.solid1,
      solid2: j.solid2,
      pointLabel: j.centerLabel || j.id,
      axis: axisKey,
      dof,
      staticUnknowns,
      mask,
      inCycle: cycleJointIds.has(j.id),
    };
  });

  const NsStatic = 6 * p - IcSpatial;
  const openBranchSolids = project.solids
    .filter((s) => (adj.get(s.id)?.length ?? 0) <= 1 && !s.isGround)
    .map((s) => s.id);

  // Mobilités utile & interne estimées
  const mi = rotulePairs >= 2 ? 1 : 0; // ex. bielle rotulée sur ses 2 extrémités
  const rawPlanarM = IcPlanar - 3 * gamma;
  const mu = gamma === 0 ? Math.max(1, IcSpatial) : Math.max(1, rawPlanarM > 0 ? rawPlanarM : 1);
  const m = mu + mi;

  const hSpatial = m - IcSpatial + 6 * gamma;
  const hPlanar = m - IcPlanar + 3 * gamma;

  const chainCategory: DetailedTopologyAnalysis['chainCategory'] =
    c > 1
      ? 'disjointe'
      : gamma === 0
        ? 'ouverte'
        : gamma === 1
          ? 'fermee_simple'
          : 'boucles_multiples';

  const alerts: TopologyAlert[] = [];

  if (c > 1) {
    alerts.push({
      severity: 'critical',
      code: 'DISCONNECTED_GRAPH',
      title: `Graphe non connexe (${c} composantes)`,
      message: 'Au moins un solide est isolé et n’est relié par aucune liaison au bâti S0.',
      recommendation: 'Ajoutez une liaison normalisée entre les solides isolés et le reste du mécanisme.',
    });
  }
  if (!project.solids.some((s) => s.isGround)) {
    alerts.push({
      severity: 'critical',
      code: 'NO_GROUND',
      title: 'Aucun bâti fixe (S0) déclaré',
      message: 'Le repère galiléen R₀ doit être porté par un solide de référence fixe.',
      recommendation: 'Marquez S0 comme bâti fixe (isGround = true).',
    });
  }
  if (hSpatial > 3) {
    alerts.push({
      severity: 'warning',
      code: 'HIGH_HYPERSTATISM_3D',
      title: `Hyperstatisme spatial élevé (h = ${hSpatial})`,
      message: `Le modèle 3D présente ${hSpatial} contraintes géométriques de montage (parallélisme/coaxialité/planéité d’axes).`,
      recommendation:
        'Pour rendre la boucle isostatique (h = 0), remplacez une liaison pivot/glissière redondante par une rotule (3 DDL) ou une linéaire annulaire (4 DDL).',
    });
  } else if (hSpatial > 0) {
    alerts.push({
      severity: 'info',
      code: 'MODERATE_HYPERSTATISM_3D',
      title: `Hyperstatisme spatial modéré (h = ${hSpatial})`,
      message: `Courant pour les mécanismes plans à liaisons pivots parallèles (h_plan = ${hPlanar}).`,
      recommendation: 'Spécifiez les tolérances géométriques ISO GPS (parallélisme des axes de rotation).',
    });
  } else if (hSpatial === 0) {
    alerts.push({
      severity: 'info',
      code: 'ISOSTATIC_3D',
      title: 'Mécanisme parfaitement isostatique en 3D (h = 0)',
      message: 'Les efforts de liaison sont entièrement déterminables par le PFS seul, sans contrainte de montage.',
      recommendation: 'Excellent choix d’architecture pour minimiser l’usure et les coûts d’usinage.',
    });
  }
  if (hPlanar < 0 || (gamma > 0 && IcPlanar < 3 * gamma)) {
    alerts.push({
      severity: 'critical',
      code: 'OVERCONSTRAINED_PLANAR',
      title: `Risque de blocage / sur-contrainte plane (I_c,plan = ${IcPlanar} < 3γ = ${3 * gamma})`,
      message: 'Le bilan de Grübler plan indique une structure potentiellement rigide ou bloquée.',
      recommendation: 'Vérifiez le nombre de degrés de liberté dans le plan (O,x,y) ou libérez une translation/rotation.',
    });
  }
  if (mi > 0) {
    alerts.push({
      severity: 'info',
      code: 'INTERNAL_MOBILITY',
      title: `Mobilité interne détectée (mᵢ = ${mi})`,
      message: 'Présence d’une paire de rotules autorisant une rotation propre de la bielle autour de son axe.',
      recommendation: 'Pensez à distinguer mᵤ (utile) et mᵢ (interne) dans le calcul m = mᵤ + mᵢ.',
    });
  }

  return {
    n,
    p,
    c,
    gamma,
    IcSpatial,
    NsStatic,
    IcPlanar,
    mu,
    mi,
    m,
    hSpatial,
    hPlanar,
    eqStatiqueCount: 6 * Math.max(0, n - 1),
    eqCinematiqueCount: 6 * gamma,
    chainCategory,
    cycles,
    openBranchSolids,
    jointRows,
    alerts,
    formulasLatex: {
      cyclomatic: `\\gamma = p - n + c = ${p} - ${n} + ${c} = ${gamma}`,
      hyperstatismSpatial: `h = m - I_c + 6\\gamma = ${m} - ${IcSpatial} + 6(${gamma}) = ${hSpatial}`,
      hyperstatismPlanar: `h_{\\text{plan}} = m - I_{c,\\text{plan}} + 3\\gamma = ${m} - ${IcPlanar} + 3(${gamma}) = ${hPlanar}`,
      staticCheck: `h = N_s - E_s + m = ${NsStatic} - ${6 * Math.max(0, n - 1)} + ${m} = ${NsStatic - 6 * Math.max(0, n - 1) + m}`,
    },
  };
}

/* ============================================================================
 * SOLVEUR CINÉMATIQUE NUMÉRIQUE COMPLET (POSITION + VITESSE + ACCÉLÉRATION)
 * Fermeture géométrique 4R par Newton-Raphson (math.js lusolve)
 * ========================================================================== */

export interface FourBarDynamicSample {
  theta2Deg: number;
  converged: boolean;
  iterations: number;
  theta3Deg: number;
  theta4Deg: number;
  omega3RadS: number;
  omega4RadS: number;
  alpha3RadS2: number;
  alpha4RadS2: number;
  transmissionAngleDeg: number;
  jacobianDet: number;
  nearSingularity: boolean;
}

export interface FourBarSweepReport {
  samples: FourBarDynamicSample[];
  grashofClass: string;
  isGrashof: boolean;
  minTransmissionDeg: number;
  maxTransmissionDeg: number;
  maxOmega4RadS: number;
  maxAlpha4RadS2: number;
  singularityAnglesDeg: number[];
  csvText: string;
}

function solve2x2(
  J: [[number, number], [number, number]],
  rhs: [number, number]
): [number, number] | null {
  const det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
  if (Math.abs(det) < 1e-10) return null;
  try {
    const sol = lusolve(J, [[rhs[0]], [rhs[1]]]) as unknown as number[][];
    const x0 = Number(sol[0]?.[0] ?? 0);
    const x1 = Number(sol[1]?.[0] ?? 0);
    if (!Number.isFinite(x0) || !Number.isFinite(x1)) return null;
    return [x0, x1];
  } catch {
    return [
      (rhs[0] * J[1][1] - rhs[1] * J[0][1]) / det,
      (J[0][0] * rhs[1] - J[1][0] * rhs[0]) / det,
    ];
  }
}

/**
 * Balaye l'angle moteur θ₂ ∈ [0°, 360°] et résout à chaque pas :
 *  1) Position (θ₃, θ₄) par Newton-Raphson vectoriel
 *  2) Vitesse (ω₃, ω₄) via J · [ω₃, ω₄]ᵀ = b_vel
 *  3) Accélération (α₃, α₄) via J · [α₃, α₄]ᵀ = b_acc
 *  4) Détection des singularités (|det(J)| faible ou μ < 20° / > 160°).
 */
export function runFourBarKinematicSweep(params: {
  l0: number;
  l1: number;
  l2: number;
  l3: number;
  omega2RadS: number;
  alpha2RadS2?: number;
  steps?: number;
}): FourBarSweepReport {
  const { l0, l1, l2, l3, omega2RadS, alpha2RadS2 = 0, steps = 72 } = params;
  const sorted = [l0, l1, l2, l3].sort((a, b) => a - b);
  const s = sorted[0];
  const l = sorted[3];
  const p = sorted[1];
  const q = sorted[2];
  const isGrashof = s + l <= p + q;
  const grashofClass =
    Math.abs(s + l - (p + q)) < 1e-6
      ? 'Point de changement (Grashof limite : s + l = p + q)'
      : isGrashof
        ? s === l1
          ? 'Manivelle-Balancier (Grashof : L₁ plus petite)'
          : s === l0
            ? 'Double Manivelle (Grashof : bâti L₀ plus petit)'
            : 'Double Balancier (Grashof)'
        : 'Non-Grashof (s + l > p + q : triple balancier)';

  const samples: FourBarDynamicSample[] = [];
  let prevT3 = 0.45;
  let prevT4 = 1.65;
  let minMu = 180;
  let maxMu = 0;
  let maxW4 = 0;
  let maxA4 = 0;
  const singularityAnglesDeg: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const theta2Deg = (i / steps) * 360;
    const t2 = (theta2Deg * Math.PI) / 180;
    let t3 = prevT3;
    let t4 = prevT4;
    let converged = false;
    let iter = 0;
    let det = 0;

    for (let k = 1; k <= 25; k++) {
      iter = k;
      const fx = l1 * Math.cos(t2) + l2 * Math.cos(t3) - l3 * Math.cos(t4) - l0;
      const fy = l1 * Math.sin(t2) + l2 * Math.sin(t3) - l3 * Math.sin(t4);
      const res = Math.hypot(fx, fy);
      if (res < 1e-9) {
        converged = true;
        break;
      }
      const J: [[number, number], [number, number]] = [
        [-l2 * Math.sin(t3), l3 * Math.sin(t4)],
        [l2 * Math.cos(t3), -l3 * Math.cos(t4)],
      ];
      det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
      const delta = solve2x2(J, [-fx, -fy]);
      if (!delta) break;
      t3 += delta[0];
      t4 += delta[1];
    }

    const Jfin: [[number, number], [number, number]] = [
      [-l2 * Math.sin(t3), l3 * Math.sin(t4)],
      [l2 * Math.cos(t3), -l3 * Math.cos(t4)],
    ];
    det = Jfin[0][0] * Jfin[1][1] - Jfin[0][1] * Jfin[1][0];

    let w3 = 0;
    let w4 = 0;
    let a3 = 0;
    let a4 = 0;
    if (converged) {
      prevT3 = t3;
      prevT4 = t4;
      // Vitesse : J * [w3, w4] = [l1*w2*sin(t2), -l1*w2*cos(t2)]
      const vel = solve2x2(Jfin, [l1 * omega2RadS * Math.sin(t2), -l1 * omega2RadS * Math.cos(t2)]);
      if (vel) {
        w3 = vel[0];
        w4 = vel[1];
      }
      // Accélération :
      // -l2*a3*sin(t3) + l3*a4*sin(t4) = l1*a2*sin(t2) + l1*w2^2*cos(t2) + l2*w3^2*cos(t3) - l3*w4^2*cos(t4)
      //  l2*a3*cos(t3) - l3*a4*cos(t4) = -l1*a2*cos(t2) + l1*w2^2*sin(t2) + l2*w3^2*sin(t3) - l3*w4^2*sin(t4)
      const bx =
        l1 * alpha2RadS2 * Math.sin(t2) +
        l1 * omega2RadS ** 2 * Math.cos(t2) +
        l2 * w3 ** 2 * Math.cos(t3) -
        l3 * w4 ** 2 * Math.cos(t4);
      const by =
        -l1 * alpha2RadS2 * Math.cos(t2) +
        l1 * omega2RadS ** 2 * Math.sin(t2) +
        l2 * w3 ** 2 * Math.sin(t3) -
        l3 * w4 ** 2 * Math.sin(t4);
      const acc = solve2x2(Jfin, [bx, by]);
      if (acc) {
        a3 = acc[0];
        a4 = acc[1];
      }
    }

    const dSq = l0 ** 2 + l1 ** 2 - 2 * l0 * l1 * Math.cos(t2);
    const cosMu = Math.max(-1, Math.min(1, (l2 ** 2 + l3 ** 2 - dSq) / (2 * l2 * l3)));
    const muDeg = (Math.acos(cosMu) * 180) / Math.PI;
    const nearSingularity = !converged || Math.abs(det) < l2 * l3 * 0.14 || muDeg < 22 || muDeg > 158;

    if (converged) {
      minMu = Math.min(minMu, muDeg);
      maxMu = Math.max(maxMu, muDeg);
      maxW4 = Math.max(maxW4, Math.abs(w4));
      maxA4 = Math.max(maxA4, Math.abs(a4));
    }
    if (nearSingularity && i < steps) {
      singularityAnglesDeg.push(Number(theta2Deg.toFixed(1)));
    }

    samples.push({
      theta2Deg: Number(theta2Deg.toFixed(1)),
      converged,
      iterations: iter,
      theta3Deg: Number(((t3 * 180) / Math.PI).toFixed(2)),
      theta4Deg: Number(((t4 * 180) / Math.PI).toFixed(2)),
      omega3RadS: Number(w3.toFixed(3)),
      omega4RadS: Number(w4.toFixed(3)),
      alpha3RadS2: Number(a3.toFixed(2)),
      alpha4RadS2: Number(a4.toFixed(2)),
      transmissionAngleDeg: Number(muDeg.toFixed(2)),
      jacobianDet: Number(det.toFixed(1)),
      nearSingularity,
    });
  }

  const csvLines = [
    'theta2_deg,converged,theta3_deg,theta4_deg,omega3_rads,omega4_rads,alpha3_rads2,alpha4_rads2,mu_deg,det_J,singularity',
    ...samples.map(
      (pt) =>
        `${pt.theta2Deg},${pt.converged ? 1 : 0},${pt.theta3Deg},${pt.theta4Deg},${pt.omega3RadS},${pt.omega4RadS},${pt.alpha3RadS2},${pt.alpha4RadS2},${pt.transmissionAngleDeg},${pt.jacobianDet},${pt.nearSingularity ? 1 : 0}`
    ),
  ];

  return {
    samples,
    grashofClass,
    isGrashof,
    minTransmissionDeg: minMu === 180 ? 0 : Number(minMu.toFixed(2)),
    maxTransmissionDeg: Number(maxMu.toFixed(2)),
    maxOmega4RadS: Number(maxW4.toFixed(3)),
    maxAlpha4RadS2: Number(maxA4.toFixed(2)),
    singularityAnglesDeg,
    csvText: csvLines.join('\n'),
  };
}
