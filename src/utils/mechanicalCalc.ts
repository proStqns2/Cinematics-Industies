import type {
  AxisName,
  DofVector,
  HealthMetrics,
  JointType,
  KinematicJoint,
  MechanicalAnalysis,
  MechaProject,
} from '../types/mecha';

export type JointCategory = 'iso_base' | 'transmission' | 'actionneur';

export interface JointCatalogEntry {
  type: JointType;
  label: string;
  shortLabel: string;
  isoCode: string;
  category?: JointCategory;
  ddl: number;
  inconnuesStatiques: number;
  geometryDesc: string;
  getDof: (axis: AxisName, secondary?: AxisName) => DofVector;
  coupledNote?: string;
}

function normalizeAxis(axis: AxisName): 'x' | 'y' | 'z' {
  if (axis === 'x' || axis === '-x') return 'x';
  if (axis === 'y' || axis === '-y') return 'y';
  return 'z';
}

function pickSecondaryAxis(main: 'x' | 'y' | 'z', secondary?: AxisName): 'x' | 'y' | 'z' {
  if (secondary) {
    const s = normalizeAxis(secondary);
    if (s !== main) return s;
  }
  if (main === 'x') return 'y';
  if (main === 'y') return 'z';
  return 'x';
}

export const JOINT_CATALOG: Record<JointType, JointCatalogEntry> = {
  encastrement: {
    type: 'encastrement',
    label: 'Encastrement (Complète)',
    shortLabel: 'Encast.',
    isoCode: 'ISO-ENC',
    ddl: 0,
    inconnuesStatiques: 6,
    geometryDesc: 'Aucune mobilité relative entre les deux solides.',
    getDof: () => ({ tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 }),
  },
  pivot: {
    type: 'pivot',
    label: 'Pivot',
    shortLabel: 'Pivot',
    isoCode: 'ISO-R',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: '1 rotation autour de son axe (O, u).',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return {
        tx: 0,
        ty: 0,
        tz: 0,
        rx: a === 'x' ? 1 : 0,
        ry: a === 'y' ? 1 : 0,
        rz: a === 'z' ? 1 : 0,
      };
    },
  },
  glissiere: {
    type: 'glissiere',
    label: 'Glissière',
    shortLabel: 'Gliss.',
    isoCode: 'ISO-P',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: '1 translation le long de sa direction u.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return {
        tx: a === 'x' ? 1 : 0,
        ty: a === 'y' ? 1 : 0,
        tz: a === 'z' ? 1 : 0,
        rx: 0,
        ry: 0,
        rz: 0,
      };
    },
  },
  helicoidale: {
    type: 'helicoidale',
    label: 'Hélicoïdale',
    shortLabel: 'Hélic.',
    isoCode: 'ISO-H',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: 'Translation et rotation conjuguées de pas p : v = ±(p / 2π)·ω.',
    coupledNote: 'Relation cinématique : u = (p / 2π)·ω → 1 seul DDL indépendant !',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return {
        tx: a === 'x' ? 1 : 0,
        ty: a === 'y' ? 1 : 0,
        tz: a === 'z' ? 1 : 0,
        rx: a === 'x' ? 1 : 0,
        ry: a === 'y' ? 1 : 0,
        rz: a === 'z' ? 1 : 0,
      };
    },
  },
  pivot_glissant: {
    type: 'pivot_glissant',
    label: 'Pivot Glissant',
    shortLabel: 'Piv. Gliss.',
    isoCode: 'ISO-C',
    ddl: 2,
    inconnuesStatiques: 4,
    geometryDesc: '1 translation et 1 rotation indépendantes d’axe (O, u).',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return {
        tx: a === 'x' ? 1 : 0,
        ty: a === 'y' ? 1 : 0,
        tz: a === 'z' ? 1 : 0,
        rx: a === 'x' ? 1 : 0,
        ry: a === 'y' ? 1 : 0,
        rz: a === 'z' ? 1 : 0,
      };
    },
  },
  rotule: {
    type: 'rotule',
    label: 'Rotule (Sphérique)',
    shortLabel: 'Rotule',
    isoCode: 'ISO-S',
    ddl: 3,
    inconnuesStatiques: 3,
    geometryDesc: '3 rotations indépendantes autour du centre O.',
    getDof: () => ({ tx: 0, ty: 0, tz: 0, rx: 1, ry: 1, rz: 1 }),
  },
  rotule_doigt: {
    type: 'rotule_doigt',
    label: 'Rotule à Doigt',
    shortLabel: 'Rot. Doigt',
    isoCode: 'ISO-Sd',
    ddl: 2,
    inconnuesStatiques: 4,
    geometryDesc: '2 rotations autour de O, rotation bloquée autour de l’axe u.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return {
        tx: 0,
        ty: 0,
        tz: 0,
        rx: a === 'x' ? 0 : 1,
        ry: a === 'y' ? 0 : 1,
        rz: a === 'z' ? 0 : 1,
      };
    },
  },
  appui_plan: {
    type: 'appui_plan',
    label: 'Appui Plan',
    shortLabel: 'App. Plan',
    isoCode: 'ISO-E',
    ddl: 3,
    inconnuesStatiques: 3,
    geometryDesc: '2 translations dans le plan et 1 rotation autour de la normale n.',
    getDof: (axis) => {
      const n = normalizeAxis(axis);
      return {
        tx: n === 'x' ? 0 : 1,
        ty: n === 'y' ? 0 : 1,
        tz: n === 'z' ? 0 : 1,
        rx: n === 'x' ? 1 : 0,
        ry: n === 'y' ? 1 : 0,
        rz: n === 'z' ? 1 : 0,
      };
    },
  },
  lineaire_annulaire: {
    type: 'lineaire_annulaire',
    label: 'Linéaire Annulaire (Sphère-Cylindre)',
    shortLabel: 'Lin. Ann.',
    isoCode: 'ISO-Sc',
    ddl: 4,
    inconnuesStatiques: 2,
    geometryDesc: '3 rotations autour de O et 1 translation d’axe u.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return {
        tx: a === 'x' ? 1 : 0,
        ty: a === 'y' ? 1 : 0,
        tz: a === 'z' ? 1 : 0,
        rx: 1,
        ry: 1,
        rz: 1,
      };
    },
  },
  lineaire_rectiligne: {
    type: 'lineaire_rectiligne',
    label: 'Linéaire Rectiligne (Cylindre-Plan)',
    shortLabel: 'Lin. Rect.',
    isoCode: 'ISO-Cp',
    ddl: 4,
    inconnuesStatiques: 2,
    geometryDesc: 'Contact selon la droite (O, u) et de normale n.',
    getDof: (axis, secondary) => {
      // axis = normal n, secondary = line direction u
      const n = normalizeAxis(axis);
      const u = pickSecondaryAxis(n, secondary);
      return {
        tx: n === 'x' ? 0 : 1,
        ty: n === 'y' ? 0 : 1,
        tz: n === 'z' ? 0 : 1,
        rx: n === 'x' || u === 'x' ? 1 : 0,
        ry: n === 'y' || u === 'y' ? 1 : 0,
        rz: n === 'z' || u === 'z' ? 1 : 0,
      };
    },
  },
  ponctuelle: {
    type: 'ponctuelle',
    label: 'Ponctuelle (Sphère-Plan)',
    shortLabel: 'Ponct.',
    isoCode: 'ISO-Sp',
    ddl: 5,
    inconnuesStatiques: 1,
    geometryDesc: 'Contact ponctuel en O de normale n (1 translation bloquée).',
    getDof: (axis) => {
      const n = normalizeAxis(axis);
      return {
        tx: n === 'x' ? 0 : 1,
        ty: n === 'y' ? 0 : 1,
        tz: n === 'z' ? 0 : 1,
        rx: 1,
        ry: 1,
        rz: 1,
      };
    },
  },
  engrenage: {
    type: 'engrenage',
    label: 'Engrenage (Contact denture droite)',
    shortLabel: 'Engren.',
    isoCode: 'ISO-G',
    category: 'transmission',
    ddl: 4,
    inconnuesStatiques: 2,
    geometryDesc: 'Modélisée localement par une liaison linéaire rectiligne (4 DDL) au point primitif I.',
    coupledNote: 'Condition de roulement sans glissement primitif (Willis) : v(I ∈ S2/S1)·t = 0',
    getDof: (axis, secondary) => {
      const u = normalizeAxis(axis); // tooth width axis, usually z
      const n = pickSecondaryAxis(u, secondary); // line of action normal
      return {
        tx: n === 'x' ? 0 : 1,
        ty: n === 'y' ? 0 : 1,
        tz: n === 'z' ? 0 : 1,
        rx: n === 'x' || u === 'x' ? 1 : 0,
        ry: n === 'y' || u === 'y' ? 1 : 0,
        rz: n === 'z' || u === 'z' ? 1 : 0,
      };
    },
  },
  courroie_poulie: {
    type: 'courroie_poulie',
    label: 'Poulie-Courroie (Transmission flexible)',
    shortLabel: 'Courroie',
    isoCode: 'ISO-BP',
    category: 'transmission',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: 'Couplage synchrone/adhérence entre 2 arbres parallèles : ω₂/ω₁ = +D₁/D₂.',
    coupledNote: 'Même sens de rotation (courroie droite), rapport r = R₁/R₂.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return { tx: 0, ty: 0, tz: 0, rx: a === 'x' ? 1 : 0, ry: a === 'y' ? 1 : 0, rz: a === 'z' ? 1 : 0 };
    },
  },
  chaine_pignon: {
    type: 'chaine_pignon',
    label: 'Pignons & Chaîne (Synchrone)',
    shortLabel: 'Chaîne',
    isoCode: 'ISO-CH',
    category: 'transmission',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: 'Transmission sans glissement par obstacle : ω₂/ω₁ = +Z₁/Z₂.',
    coupledNote: 'Rapport exact Z₁/Z₂, effort de brin tendu élevé, pas de glissement.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return { tx: 0, ty: 0, tz: 0, rx: a === 'x' ? 1 : 0, ry: a === 'y' ? 1 : 0, rz: a === 'z' ? 1 : 0 };
    },
  },
  came_galet: {
    type: 'came_galet',
    label: 'Came & Galet Suiveur',
    shortLabel: 'Came',
    isoCode: 'ISO-CM',
    category: 'transmission',
    ddl: 4,
    inconnuesStatiques: 2,
    geometryDesc: 'Contact profilé convertissant une rotation ω en loi de levée programmée s(θ).',
    coupledNote: 'Contact maintenu par ressort de rappel ou came desmodromique.',
    getDof: (axis) => {
      const n = normalizeAxis(axis);
      return { tx: n === 'x' ? 0 : 1, ty: n === 'y' ? 0 : 1, tz: 0, rx: 1, ry: 1, rz: 1 };
    },
  },
  cremaillere: {
    type: 'cremaillere',
    label: 'Pignon-Crémaillère',
    shortLabel: 'Crémaill.',
    isoCode: 'ISO-RP',
    category: 'transmission',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: 'Transformation réversible rotation ↔ translation : v = R·ω.',
    coupledNote: 'Module m, rayon primitif R = m·Z/2, rendement η ≈ 0.95.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return { tx: a === 'x' ? 1 : 0, ty: a === 'y' ? 1 : 0, tz: 0, rx: 0, ry: 0, rz: 1 };
    },
  },
  cardan: {
    type: 'cardan',
    label: 'Joint de Cardan (Hooke)',
    shortLabel: 'Cardan',
    isoCode: 'ISO-UJ',
    category: 'transmission',
    ddl: 2,
    inconnuesStatiques: 4,
    geometryDesc: 'Accouplement homocinétique double ou simple entre 2 arbres concourants inclinés β.',
    coupledNote: 'tan(θ₂) = tan(θ₁)·cos(β) ; 2 rotations perpendiculaires autorisées.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return { tx: 0, ty: 0, tz: 0, rx: a === 'x' ? 0 : 1, ry: a === 'y' ? 0 : 1, rz: a === 'z' ? 0 : 1 };
    },
  },
  ressort: {
    type: 'ressort',
    label: 'Ressort Hélicoïdal (Raideur k)',
    shortLabel: 'Ressort',
    isoCode: 'ISO-SPR',
    category: 'actionneur',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: 'Liaison élastique axiale linéaire : F = −k·(x − l₀).',
    coupledNote: 'Stockage d’énergie potentielle élastique E_p = ½·k·Δx².',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return { tx: a === 'x' ? 1 : 0, ty: a === 'y' ? 1 : 0, tz: a === 'z' ? 1 : 0, rx: 0, ry: 0, rz: 0 };
    },
  },
  amortisseur: {
    type: 'amortisseur',
    label: 'Amortisseur Visqueux (c)',
    shortLabel: 'Amort.',
    isoCode: 'ISO-DMP',
    category: 'actionneur',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: 'Dissipateur linéaire axial : F = −c·v (puissance dissipée c·v²).',
    coupledNote: 'Combinable en parallèle avec un ressort (suspension Kelvin-Voigt).',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return { tx: a === 'x' ? 1 : 0, ty: a === 'y' ? 1 : 0, tz: a === 'z' ? 1 : 0, rx: 0, ry: 0, rz: 0 };
    },
  },
  verin: {
    type: 'verin',
    label: 'Vérin Linéaire (Hydr./Pneum./Élec.)',
    shortLabel: 'Vérin',
    isoCode: 'ISO-ACT',
    category: 'actionneur',
    ddl: 1,
    inconnuesStatiques: 5,
    geometryDesc: 'Actionneur linéaire motorisé (glissière pilotée) de course λ(t) et effort F = p·S.',
    coupledNote: 'Convertit l’énergie fluide/électrique en translation pilotée 1 DDL.',
    getDof: (axis) => {
      const a = normalizeAxis(axis);
      return { tx: a === 'x' ? 1 : 0, ty: a === 'y' ? 1 : 0, tz: a === 'z' ? 1 : 0, rx: 0, ry: 0, rz: 0 };
    },
  },
};

export const JOINT_TYPE_LIST = Object.values(JOINT_CATALOG);

export function buildJointWithType(
  joint: KinematicJoint,
  newType: JointType,
  newAxis?: AxisName
): KinematicJoint {
  const entry = JOINT_CATALOG[newType];
  const axis = newAxis ?? joint.axis;
  const dof = entry.getDof(axis, joint.secondaryAxis);
  return {
    ...joint,
    type: newType,
    axis,
    dof,
    ddl: entry.ddl,
    name: `${entry.shortLabel} (${joint.centerLabel}, ${axisToUnicode(axis)})`,
  };
}

export function axisToUnicode(axis: AxisName): string {
  switch (axis) {
    case 'x': return 'x⃗';
    case 'y': return 'y⃗';
    case 'z': return 'z⃗';
    case '-x': return '-x⃗';
    case '-y': return '-y⃗';
    case '-z': return '-z⃗';
  }
}

export function axisToLatex(axis: AxisName): string {
  switch (axis) {
    case 'x': return '\\vec{x}';
    case 'y': return '\\vec{y}';
    case 'z': return '\\vec{z}';
    case '-x': return '-\\vec{x}';
    case '-y': return '-\\vec{y}';
    case '-z': return '-\\vec{z}';
  }
}

/** Generate clean CPGE kinematic torsor LaTeX: { V(S2/S1) } = { ωx vx ; ωy vy ; ωz vz }_P,(x,y,z) */
export function buildKinematicTorsorLatex(joint: KinematicJoint): string {
  const s1 = joint.solid1.replace(/^S(\d+)$/, 'S_{$1}');
  const s2 = joint.solid2.replace(/^S(\d+)$/, 'S_{$1}');
  const pt = joint.centerLabel || 'O';
  const a = normalizeAxis(joint.axis);

  if (joint.type === 'helicoidale') {
    const k = 'k';
    const pLabel = joint.pitchMm ? `\\frac{${joint.pitchMm}}{2\\pi}` : k;
    const wx = a === 'x' ? `\\omega_x` : '0';
    const wy = a === 'y' ? `\\omega_y` : '0';
    const wz = a === 'z' ? `\\omega_z` : '0';
    const vx = a === 'x' ? `${pLabel}\\omega_x` : '0';
    const vy = a === 'y' ? `${pLabel}\\omega_y` : '0';
    const vz = a === 'z' ? `${pLabel}\\omega_z` : '0';
    return `\\{\\mathcal{V}(${s2}/${s1})\\} = \\left\\{\\begin{matrix} ${wx} & ${vx} \\\\ ${wy} & ${vy} \\\\ ${wz} & ${vz} \\end{matrix}\\right\\}_{${pt},(\\vec{x},\\vec{y},\\vec{z})}`;
  }

  const wx = joint.dof.rx ? '\\omega_x' : '0';
  const wy = joint.dof.ry ? '\\omega_y' : '0';
  const wz = joint.dof.rz ? '\\omega_z' : '0';
  const vx = joint.dof.tx ? 'v_x' : '0';
  const vy = joint.dof.ty ? 'v_y' : '0';
  const vz = joint.dof.tz ? 'v_z' : '0';

  return `\\{\\mathcal{V}(${s2}/${s1})\\} = \\left\\{\\begin{matrix} ${wx} & ${vx} \\\\ ${wy} & ${vy} \\\\ ${wz} & ${vz} \\end{matrix}\\right\\}_{${pt},(\\vec{x},\\vec{y},\\vec{z})}`;
}

/** Generate dual static torsor LaTeX (assuming ideal frictionless joint) */
export function buildStaticTorsorLatex(joint: KinematicJoint): string {
  const s1 = joint.solid1.replace(/^S(\d+)$/, 'S_{$1}');
  const s2 = joint.solid2.replace(/^S(\d+)$/, 'S_{$1}');
  const pt = joint.centerLabel || 'O';
  const a = normalizeAxis(joint.axis);

  if (joint.type === 'helicoidale') {
    const pLabel = joint.pitchMm ? `\\frac{${joint.pitchMm}}{2\\pi}` : 'k';
    const fx = a === 'x' ? 'X' : 'X';
    const fy = 'Y';
    const fz = 'Z';
    const lx = a === 'x' ? `-${pLabel}X` : 'L';
    const my = a === 'y' ? `-${pLabel}Y` : 'M';
    const nz = a === 'z' ? `-${pLabel}Z` : 'N';
    return `\\{\\mathcal{T}(${s1}\\to ${s2})\\} = \\left\\{\\begin{matrix} ${fx} & ${lx} \\\\ ${fy} & ${my} \\\\ ${fz} & ${nz} \\end{matrix}\\right\\}_{${pt},(\\vec{x},\\vec{y},\\vec{z})}`;
  }

  const fx = joint.dof.tx ? '0' : 'X';
  const fy = joint.dof.ty ? '0' : 'Y';
  const fz = joint.dof.tz ? '0' : 'Z';
  const lx = joint.dof.rx ? '0' : 'L';
  const my = joint.dof.ry ? '0' : 'M';
  const nz = joint.dof.rz ? '0' : 'N';

  return `\\{\\mathcal{T}(${s1}\\to ${s2})\\} = \\left\\{\\begin{matrix} ${fx} & ${lx} \\\\ ${fy} & ${my} \\\\ ${fz} & ${nz} \\end{matrix}\\right\\}_{${pt},(\\vec{x},\\vec{y},\\vec{z})}`;
}

function countConnectedComponents(solidIds: string[], joints: KinematicJoint[]): number {
  if (solidIds.length === 0) return 0;
  const adj = new Map<string, Set<string>>();
  for (const id of solidIds) adj.set(id, new Set());
  for (const j of joints) {
    if (!adj.has(j.solid1)) adj.set(j.solid1, new Set());
    if (!adj.has(j.solid2)) adj.set(j.solid2, new Set());
    adj.get(j.solid1)!.add(j.solid2);
    adj.get(j.solid2)!.add(j.solid1);
  }
  const visited = new Set<string>();
  let count = 0;
  for (const id of adj.keys()) {
    if (!visited.has(id)) {
      count++;
      const queue = [id];
      visited.add(id);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const nxt of adj.get(cur) || []) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            queue.push(nxt);
          }
        }
      }
    }
  }
  return count;
}

/** Exact CPGE spatial & planar mobility / hyperstatism calculation */
export function computeMechanicalAnalysis(project: MechaProject): MechanicalAnalysis {
  const N = project.solids.length;
  const L = project.joints.length;
  const connectedComponents = countConnectedComponents(
    project.solids.map((s) => s.id),
    project.joints
  );
  const gamma = Math.max(0, L - N + connectedComponents);
  const Ic = project.joints.reduce((sum, j) => sum + j.ddl, 0);
  // CPGE spatial count: h = m + Ns - Es, with Ns = Σ(6 - ddl)
  // and Es = 6(N-c). This is algebraically identical to m - Ic + 6γ.
  const Ns = project.joints.reduce((sum, j) => sum + (6 - j.ddl), 0);
  const Es = 6 * Math.max(0, N - connectedComponents);

  // Planar projection DOF in (x, y) plane: tx, ty, rz
  const IcPlanar = project.joints.reduce((sum, j) => {
    if (j.type === 'helicoidale') return sum + 1;
    if (j.type === 'engrenage') return sum + 2; // planar contact point (1 normal blocked)
    return sum + j.dof.tx + j.dof.ty + j.dof.rz;
  }, 0);

  const mu = project.mu;
  const mi = project.mi;
  const m = mu + mi;

  // Spatial hyperstatism: h = m + Ns - Es = m - Ic + 6γ.
  // Keep both forms visible in the result for an auditable equation balance.
  const h = m + Ns - Es;
  if (h !== m - Ic + 6 * gamma) {
    throw new Error('Incohérence interne du bilan spatial de contraintes (Ns/Es vs Ic/γ).');
  }
  // Planar estimate: h_plan = mu - Ic_planar + 3γ
  const hPlanar = mu - IcPlanar + 3 * gamma;

  const chainType: MechanicalAnalysis['chainType'] =
    gamma === 0
      ? 'chaine_ouverte'
      : gamma === 1
      ? 'chaine_fermee_simple'
      : 'chaine_complexe';

  let status: MechanicalAnalysis['status'] = 'isostatique';
  if (mu <= 0 && N > 1) {
    status = 'bloque';
  } else if (h === 0) {
    status = 'isostatique';
  } else if (h < 0) {
    status = 'hypostatique';
  } else if (h <= 2) {
    status = 'hyperstatique_modere';
  } else {
    status = 'hyperstatique_critique';
  }

  let pedagogicalSummary = '';
  if (status === 'bloque') {
    pedagogicalSummary =
      'Alerte blocage cinématique : mobilité utile m_u = 0. Le mécanisme se comporte comme une structure rigide immobile.';
  } else if (status === 'isostatique') {
    pedagogicalSummary = gamma === 0
      ? `Comptage structural de chaîne ouverte : h = 0 et m = ${m}. Ce bilan ne prouve ni la géométrie du montage, ni l’absence de grippage ; une validation cinématique dédiée reste nécessaire.`
      : `Modèle spatial strictement ISOSTATIQUE (h = 0). Les ${6 * gamma} équations scalaires de fermeture cinématique et les ${Ic} inconnues cinématiques assurent un montage sans contrainte géométrique parasite ni risque de grippage.`;
  } else if (status === 'hypostatique') {
    pedagogicalSummary = `Attention : h = ${h} < 0 indique probablement des mobilités internes (m_i) ou utiles (m_u) non encore comptabilisées (car h ≥ 0 physiquement pour un modèle cohérent : il manque ${Math.abs(h)} mobilité(s) dans m).`;
  } else if (status === 'hyperstatique_modere') {
    pedagogicalSummary = `Système modérément HYPERSTATIQUE d’ordre h = ${h}. Il impose ${h} condition(s) géométrique(s) d’usinage/montage (coaxialité, parallélisme ou entr’axe) mais apporte un gain de rigidité.`;
  } else {
    pedagogicalSummary = `Système fortement HYPERSTATIQUE d’ordre h = ${h}. Le bureau des méthodes devra maîtriser ${h} tolérances géométriques strictes (ou introduire des rotules / liaisons linéaires pour relaxer les contraintes).`;
  }

  return {
    N,
    L,
    connectedComponents,
    gamma,
    Ic,
    Ns,
    Es,
    IcPlanar,
    mu,
    mi,
    m,
    h,
    hPlanar,
    status,
    chainType,
    pedagogicalSummary,
    loopExplanations: project.loopExplanations || [],
  };
}

/** Computes animated HUD Mechanical Health & AI Confidence gauge */
export function computeHealthMetrics(
  project: MechaProject,
  analysis: MechanicalAnalysis
): HealthMetrics {
  const sourceClarity = Math.max(0, Math.min(100, Math.round(project.sourceClarity)));

  // Kinematic coherence: penalize unresolved critical ambiguities, disconnected solids, or negative h
  const avgJointConf =
    project.joints.length > 0
      ? project.joints.reduce((s, j) => s + j.confidence, 0) / project.joints.length
      : 70;
  const openCritical = project.ambiguities.filter(
    (a) => !a.resolved && a.severity === 'critical'
  ).length;
  const openWarn = project.ambiguities.filter(
    (a) => !a.resolved && a.severity === 'warning'
  ).length;
  const disconnectedPenalty = (analysis.connectedComponents - 1) * 18;
  const negHPenalty = analysis.h < 0 ? Math.min(35, Math.abs(analysis.h) * 10) : 0;
  const kinematicCoherence = Math.max(
    18,
    Math.min(
      100,
      Math.round(avgJointConf - openCritical * 14 - openWarn * 4 - disconnectedPenalty - negHPenalty)
    )
  );

  // Isostatic score
  let isostaticScore = 100;
  if (analysis.status === 'bloque') isostaticScore = 20;
  else if (analysis.status === 'isostatique') isostaticScore = 98;
  else if (analysis.status === 'hyperstatique_modere') isostaticScore = 84 - (analysis.h - 1) * 6;
  else if (analysis.status === 'hyperstatique_critique')
    isostaticScore = Math.max(46, 72 - (analysis.h - 3) * 5);
  else if (analysis.status === 'hypostatique') isostaticScore = 52;

  // SysML traceability: % of requirements with satisfiedBy + verifiedBy + valid BDD target
  const blockIds = new Set(project.bddBlocks.map((b) => b.id));
  const totalReq = project.requirements.length;
  const tracedReq = project.requirements.filter(
    (r) => r.satisfiedBy.some((id) => blockIds.has(id)) && r.verifiedBy.trim().length > 0
  ).length;
  const verifiedReq = project.requirements.filter((r) => r.status === 'Vérifié').length;
  const sysmlTraceability =
    totalReq === 0
      ? 0
      : Math.round((tracedReq / totalReq) * 75 + (verifiedReq / totalReq) * 25);

  const overall = Math.round(
    sourceClarity * 0.22 +
      kinematicCoherence * 0.3 +
      isostaticScore * 0.24 +
      sysmlTraceability * 0.24
  );

  let verdict = 'Nominal — Validé Bureau d’Études';
  if (overall >= 90) verdict = 'Excellence — Prêt pour Jury TIPE';
  else if (overall >= 78) verdict = 'Nominal — Cohérence Certifiée';
  else if (overall >= 62) verdict = 'Vigilance — Hypothèses à Confirmer';
  else verdict = 'Critique — Audit Cinématique Requis';

  return {
    overall,
    sourceClarity,
    kinematicCoherence,
    isostaticScore,
    sysmlTraceability,
    verdict,
  };
}

export const SOLID_PALETTE = [
  '#64748B', // S0 Bâti
  '#00F5D4', // S1 Cyan
  '#F59E0B', // S2 Ambre
  '#F43F5E', // S3 Magenta
  '#A78BFA', // S4 Violet
  '#10B981', // S5 Émeraude
  '#38BDF8', // S6 Bleu Ciel
  '#FB923C', // S7 Orange
];

export interface CreateJointInput {
  id: string;
  name?: string;
  type: JointType;
  solid1: string;
  solid2: string;
  centerLabel: string;
  position?: { x: number; y: number; z: number };
  center?: { x: number; y: number; z: number };
  axis: AxisName;
  secondaryAxis?: AxisName;
  pitchMm?: number;
  gearRatio?: number;
  isAssumed?: boolean;
  confidence?: number;
  geometricCondition?: string;
  notes?: string;
}

/** Factory helper generating a normalized KinematicJoint with computed DOF & DDL. */
export function createJoint(input: CreateJointInput): KinematicJoint {
  const meta = JOINT_CATALOG[input.type] ?? JOINT_CATALOG.pivot;
  const dof = meta.getDof(input.axis, input.secondaryAxis);
  const pos = input.position ?? input.center ?? { x: 0, y: 0, z: 0 };
  return {
    id: input.id,
    name: input.name ?? `${meta.shortLabel} ${input.solid1}/${input.solid2}`,
    type: meta.type,
    solid1: input.solid1,
    solid2: input.solid2,
    centerLabel: input.centerLabel,
    position: { x: pos.x, y: pos.y, z: pos.z },
    axis: input.axis,
    secondaryAxis: input.secondaryAxis,
    dof,
    ddl: meta.ddl,
    pitchMm: input.pitchMm,
    gearRatio: input.gearRatio,
    isAssumed: input.isAssumed,
    confidence: input.confidence ?? 96,
    geometricCondition: input.geometricCondition ?? meta.geometryDesc,
    notes: input.notes,
  };
}
