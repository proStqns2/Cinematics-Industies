import type {
  ComputationalMechanicsReport,
  HealthMetrics,
  MechanicalAnalysis,
  MechaProject,
  SysMLAuditReport,
} from '../types/mecha';
import { JOINT_CATALOG } from '../utils/mechanicalCalc';
import { computeComputationalMechanics } from './computationalMechanics';
import { runSysMLQualityAudit } from './sysmlAuditor';
import { downloadBlob, slugify } from './exportEngine';

/* ============================================================================
 * 1. STRUCTURED PARAMETRIC CAD / SIMULATION JSON SPEC (mecha-cad/v2)
 * ========================================================================== */
export function generateStructuredCadJson(
  project: MechaProject,
  analysis: MechanicalAnalysis,
  comp?: ComputationalMechanicsReport
): string {
  const cm = comp ?? computeComputationalMechanics(project);
  const spec = {
    schema: 'mecha-core/cad-scene/v2',
    generatedAt: new Date().toISOString(),
    units: { length: 'mm', angle: 'deg', mass: 'kg', force: 'N', time: 's' },
    coordinateSystem: { handedness: 'right-handed', up: '+y', planarNormal: '+z' },
    metadata: {
      id: project.id,
      name: project.name,
      subtitle: project.subtitle,
      domain: project.domain,
      preset: project.kinematics.preset,
      detectedPattern: cm.detectedPattern,
    },
    parameters: {
      input: project.kinematics.inputParam,
      dimensions: project.kinematics.dimensions,
      bddValues: Object.fromEntries(
        project.bddBlocks.flatMap((b) =>
          b.values.map((v) => [`${b.id}.${v.name}`, { value: v.value, unit: v.unit }])
        )
      ),
    },
    topology: {
      N: analysis.N,
      L: analysis.L,
      gamma: analysis.gamma,
      Ic: analysis.Ic,
      mu: analysis.mu,
      mi: analysis.mi,
      h_spatial: analysis.h,
      h_planar: analysis.hPlanar,
      jacobianRankSpatial: cm.jacobian.rankSpatial,
      jacobianRankPlanar: cm.jacobian.rankPlanar,
      closedLoops: cm.closedLoops.map((l) => ({
        id: l.id,
        pattern: l.pattern,
        solids: l.solidIds,
        joints: l.jointIds,
        h_local: l.hLoopSpatial,
      })),
      openChains: cm.openChains,
    },
    bodies: project.solids.map((s) => ({
      id: s.id,
      name: s.name,
      fixed: s.isGround,
      material: s.material ?? 'Acier S235',
      massKg: s.massKg ?? null,
      colorHex: s.color,
      parts: s.parts,
      frameOrigin: { x: 0, y: 0, z: 0 },
    })),
    joints: cm.dofMatrix.map((row) => ({
      id: row.jointId,
      isoCode: JOINT_CATALOG[row.type].isoCode,
      type: row.type,
      bodyA: row.solid1,
      bodyB: row.solid2,
      anchorLabel: row.centerLabel,
      anchor: row.point,
      axis: row.axisVec,
      dofMask: [
        row.dof.tx,
        row.dof.ty,
        row.dof.tz,
        row.dof.rx,
        row.dof.ry,
        row.dof.rz,
      ],
      ddl: row.ddl,
      staticUnknowns: row.staticUnknowns,
      coupled: row.coupled,
    })),
    segments: project.kinematics.segments,
  };
  return JSON.stringify(spec, null, 2);
}

/* ============================================================================
 * 2. STANDALONE PYTHON SCIENTIFIC SCRIPT (numpy + matplotlib)
 * ========================================================================== */
export function generatePythonSimScript(
  project: MechaProject,
  analysis: MechanicalAnalysis,
  comp?: ComputationalMechanicsReport
): string {
  const cm = comp ?? computeComputationalMechanics(project);
  const safeTitle = project.name.replace(/"/g, '\\"');
  const dims = cm.closure.parameters;

  const solverSnippet =
    cm.closure.kind === 'four-bar'
      ? `
# === Fermeture géométrique exacte : Quadrilatère Articulé (4R) ===
a = ${dims.a ?? 46.0}   # Manivelle OA (mm)
b = ${dims.b ?? 135.0}  # Bielle / Coupleur AB (mm)
c = ${dims.c ?? 96.0}   # Balancier DB (mm)
d = ${dims.d ?? 150.0}  # Entraxe bâti OD (mm)

def solve_pose(theta_deg: float):
    th = np.deg2rad(theta_deg)
    A = np.array([a * np.cos(th), a * np.sin(th)])
    D = np.array([d, 0.0])
    vec = D - A
    dist = np.linalg.norm(vec)
    clamped = np.clip(dist, abs(b - c) + 1e-3, b + c - 1e-3)
    proj = (b**2 - c**2 + clamped**2) / (2 * clamped)
    h_tri = np.sqrt(max(0.0, b**2 - proj**2))
    u = vec / max(dist, 1e-6)
    n = np.array([-u[1], u[0]])
    B = A + proj * u + h_tri * n
    M = 0.5 * (A + B) + 0.28 * b * np.array([-(B[1]-A[1])/b, (B[0]-A[0])/b])
    return np.array([0.0, 0.0]), A, B, D, M

thetas = np.linspace(0, 360, 181)
traj_M = np.array([solve_pose(t)[4] for t in thetas])
`
      : cm.closure.kind === 'slider-crank'
      ? `
# === Fermeture géométrique exacte : Bielle-Manivelle (3R+1P) ===
R = ${dims.R ?? 42.0}   # Rayon manivelle OA (mm)
L = ${dims.L ?? 140.0}  # Entraxe bielle AB (mm)
lam = R / L

def solve_pose(theta_deg: float, omega1: float = 20.0):
    th = np.deg2rad(theta_deg)
    A = np.array([R * np.cos(th), R * np.sin(th)])
    cos_b = np.sqrt(max(1e-6, 1.0 - (lam * np.sin(th))**2))
    xB = R * np.cos(th) + L * cos_b
    vB = -R * omega1 * (np.sin(th) + lam * np.sin(2*th) / (2 * cos_b))
    return np.array([0.0, 0.0]), A, np.array([xB, 0.0]), vB

thetas = np.linspace(0, 360, 181)
xB_curve = np.array([solve_pose(t)[2][0] for t in thetas])
vB_curve = np.array([solve_pose(t)[3] / 1000.0 for t in thetas])
`
      : cm.closure.kind === 'planetary-gear'
      ? `
# === Train Épicycloïdal Type I — Formule de Willis ===
Z1 = ${dims.Z1 ?? 20}  # Solaire (entrée)
Z2 = ${dims.Z2 ?? 20}  # Satellite(s)
Z0 = ${dims.Z0 ?? 60}  # Couronne fixe
r_willis = Z1 / (Z1 + Z0)
print(f"Rapport de Willis r = omega_3/omega_1 = {r_willis:.4f} (1:{1/r_willis:.2f})")
print(f"Condition entraxe Z0 == Z1 + 2*Z2 : {Z0 == Z1 + 2*Z2}")
print(f"Condition montage k=3 ((Z1+Z0)/3 entier) : {(Z1+Z0)%3 == 0} ({(Z1+Z0)/3:.2f})")
`
      : `
# === Balayage paramétrique générique ===
q_vals = np.linspace(${project.kinematics.inputParam.min}, ${project.kinematics.inputParam.max}, 121)
print(f"Paramètre d'entrée : ${project.kinematics.inputParam.label} [{q_vals[0]} .. {q_vals[-1]} ${project.kinematics.inputParam.unit}]")
`;

  const plotSnippet =
    cm.closure.kind === 'four-bar'
      ? `
if __name__ == "__main__":
    plt.figure(figsize=(8, 4.8))
    O, A, B, D, M = solve_pose(45)
    plt.plot([O[0], A[0], B[0], D[0]], [O[1], A[1], B[1], D[1]], "-o", lw=2.5, label="Pose θ=45°")
    plt.plot(traj_M[:, 0], traj_M[:, 1], "--", lw=1.4, label="Courbe de coupleur M")
    plt.axis("equal"); plt.grid(True, alpha=0.3); plt.legend()
    plt.title("${safeTitle} — Fermeture 4R")
    plt.xlabel("x (mm)"); plt.ylabel("y (mm)")
    plt.tight_layout(); plt.show()
`
      : cm.closure.kind === 'slider-crank'
      ? `
if __name__ == "__main__":
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(8, 5.2), sharex=True)
    ax1.plot(thetas, xB_curve, color="#00bfa5", lw=2)
    ax1.set_ylabel("Position x_B (mm)"); ax1.grid(True, alpha=0.3)
    ax1.set_title("${safeTitle} — Loi entrée-sortie exacte")
    ax2.plot(thetas, vB_curve, color="#f43f5e", lw=2)
    ax2.set_ylabel("Vitesse v_B (m/s)"); ax2.set_xlabel("Angle manivelle θ (°)"); ax2.grid(True, alpha=0.3)
    plt.tight_layout(); plt.show()
`
      : `
if __name__ == "__main__":
    xs = [j["pos"][0] for j in JOINTS]
    ys = [j["pos"][1] for j in JOINTS]
    plt.figure(figsize=(7.5, 4.5))
    plt.scatter(xs, ys, s=90, c="#00bfa5", zorder=5)
    for j in JOINTS:
        plt.annotate(f"{j['id']} ({j['type']})", (j["pos"][0]+3, j["pos"][1]+3), fontsize=8)
    plt.axis("equal"); plt.grid(True, alpha=0.3)
    plt.title("${safeTitle} — Centres de liaisons ISO 3952")
    plt.xlabel("x (mm)"); plt.ylabel("y (mm)")
    plt.tight_layout(); plt.show()
`;

  return `#!/usr/bin/env python3
"""
MECHA-CORE // SysML Studio — Script de Calcul Cinématique & Rang Jacobien
Système : ${safeTitle}
Norme   : ISO 3952 / CPGE Sciences de l'Ingénieur
Dépendances : pip install numpy matplotlib
"""
import numpy as np
import matplotlib.pyplot as plt

SOLIDS = [
${project.solids.map((s) => `    {"id": "${s.id}", "name": "${s.name.replace(/"/g, '\\"')}", "fixed": ${s.isGround ? 'True' : 'False'}, "mass_kg": ${s.massKg ?? 'None'}},`).join('\n')}
]

# Matrice des mobilités : dof = [Tx, Ty, Tz, Rx, Ry, Rz]
JOINTS = [
${cm.dofMatrix
  .map(
    (r) =>
      `    {"id": "${r.jointId}", "type": "${r.type}", "s1": "${r.solid1}", "s2": "${r.solid2}", "pos": [${r.point.x}, ${r.point.y}, ${r.point.z}], "axis": [${r.axisVec.x}, ${r.axisVec.y}, ${r.axisVec.z}], "dof": [${r.dof.tx},${r.dof.ty},${r.dof.tz},${r.dof.rx},${r.dof.ry},${r.dof.rz}], "ddl": ${r.ddl}},`
  )
  .join('\n')}
]

# Bilan topologique global
N = len(SOLIDS)
L = len(JOINTS)
c = ${analysis.connectedComponents}
gamma = L - N + c
Ic = sum(j["ddl"] for j in JOINTS)
mu, mi = ${analysis.mu}, ${analysis.mi}
m = mu + mi
h_spatial = m - Ic + 6 * gamma

print("=== BILAN CINÉMATIQUE MECHA-CORE ===")
print(f"N={N}, L={L}, gamma={gamma}, Ic={Ic}, m={m} (mu={mu}, mi={mi}) => h = {h_spatial}")
print(f"Rang jacobien Plücker (référence Studio) : r_c = ${cm.jacobian.rankSpatial} / ${cm.jacobian.equationsSpatial}")
${solverSnippet}
${plotSnippet}`;
}

/* ============================================================================
 * 3. PARAMETRIC ANIMATED OPENSCAD SCRIPT (.scad)
 * ========================================================================== */
export function generateOpenScadScript(
  project: MechaProject,
  comp?: ComputationalMechanicsReport
): string {
  const cm = comp ?? computeComputationalMechanics(project);
  const dims = cm.closure.parameters;

  const colorMap = new Map(project.solids.map((s) => [s.id, s.color]));
  const hexToRgb = (hex: string) => {
    const clean = hex.replace('#', '');
    const n = parseInt(clean.length === 6 ? clean : '00F5D4', 16);
    return `[${(((n >> 16) & 255) / 255).toFixed(2)}, ${(((n >> 8) & 255) / 255).toFixed(2)}, ${((n & 255) / 255).toFixed(2)}]`;
  };

  const specificBody =
    cm.closure.kind === 'four-bar'
      ? `// Quadrilatère articulé paramétrique (activer Vue -> Animer dans OpenSCAD)
a = ${dims.a ?? 46};   // Manivelle (S1)
b = ${dims.b ?? 135};  // Coupleur (S2)
c = ${dims.c ?? 96};   // Balancier (S3)
d = ${dims.d ?? 150};  // Bâti (S0)
theta = $t * 360;

Ax = a * cos(theta); Ay = a * sin(theta);
dx = d - Ax; dy = -Ay;
dist = norm([dx, dy]);
proj = (b*b - c*c + dist*dist) / (2 * dist);
h_tri = sqrt(max(0, b*b - proj*proj));
Bx = Ax + proj*dx/dist - h_tri*dy/dist;
By = Ay + proj*dy/dist + h_tri*dx/dist;

color(${hexToRgb(colorMap.get('S0') ?? '#64748B')}) {
  link_bar([0,0,0], [d,0,0], 10, 6);
  translate([0,0,-4]) cylinder(h=16, r=7, $fn=32);
  translate([d,0,-4]) cylinder(h=16, r=7, $fn=32);
}
color(${hexToRgb(colorMap.get('S1') ?? '#00F5D4')}) link_bar([0,0,10], [Ax,Ay,10], 10, 6);
color(${hexToRgb(colorMap.get('S2') ?? '#F59E0B')}) link_bar([Ax,Ay,18], [Bx,By,18], 9, 6);
color(${hexToRgb(colorMap.get('S3') ?? '#F43F5E')}) link_bar([d,0,10], [Bx,By,10], 10, 6);
`
      : cm.closure.kind === 'slider-crank'
      ? `// Bielle-Manivelle paramétrique animée ($t : 0..1)
R = ${dims.R ?? 42};
L = ${dims.L ?? 140};
theta = $t * 360;
Ax = R * cos(theta); Ay = R * sin(theta);
Bx = Ax + sqrt(max(1, L*L - Ay*Ay));

color(${hexToRgb(colorMap.get('S0') ?? '#64748B')}) {
  translate([L-R-30, -24, -6]) cube([2*R+95, 6, 12]);
  translate([L-R-30,  18, -6]) cube([2*R+95, 6, 12]);
  cylinder(h=18, r=8, center=true, $fn=32);
}
color(${hexToRgb(colorMap.get('S1') ?? '#00F5D4')}) link_bar([0,0,6], [Ax,Ay,6], 11, 6);
color(${hexToRgb(colorMap.get('S2') ?? '#F59E0B')}) link_bar([Ax,Ay,14], [Bx,0,14], 9, 6);
color(${hexToRgb(colorMap.get('S3') ?? '#F43F5E')}) translate([Bx-18, -14, -4]) cube([36, 28, 22]);
`
      : `// Géométrie 3D générée depuis les classes d'équivalence et centres de liaisons ISO 3952
${project.joints
  .map(
    (j) =>
      `// ${j.id} : ${JOINT_CATALOG[j.type].label} (${j.solid1}/${j.solid2})\ncolor(${hexToRgb(colorMap.get(j.solid2) ?? '#00F5D4')}) translate([${j.position.x}, ${j.position.y}, ${j.position.z}]) cylinder(h=16, r=6, center=true, $fn=28);`
  )
  .join('\n')}

${project.kinematics.segments
  .map(
    (seg) =>
      `color(${hexToRgb(colorMap.get(seg.solidId) ?? '#94A3B8')}) link_bar([${seg.from.x},${seg.from.y},${seg.from.z}], [${seg.to.x},${seg.to.y},${seg.to.z}], 8, 5);`
  )
  .join('\n')}`;

  return `// =========================================================================
// MECHA-CORE // SysML Studio — Modèle Paramétrique OpenSCAD
// Système : ${project.name}
// Unités  : millimètres (mm)
// =========================================================================

module link_bar(p1, p2, width=10, thick=6) {
  hull() {
    translate(p1) cylinder(h=thick, r=width/2, center=true, $fn=28);
    translate(p2) cylinder(h=thick, r=width/2, center=true, $fn=28);
  }
}

${specificBody}
`;
}

/* ============================================================================
 * 4. THREE.JS SCENE SPEC (ES Module ready-to-run)
 * ========================================================================== */
export function generateThreeJsSceneSpec(project: MechaProject): string {
  const solidsJson = JSON.stringify(
    project.solids.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      isGround: s.isGround,
    })),
    null,
    2
  );
  const jointsJson = JSON.stringify(
    project.joints.map((j) => ({
      id: j.id,
      type: j.type,
      s1: j.solid1,
      s2: j.solid2,
      pos: [j.position.x, j.position.y, j.position.z],
      axis: j.axis,
      ddl: j.ddl,
    })),
    null,
    2
  );

  return `// MECHA-CORE // SysML Studio — Three.js Scene Builder (${project.name})
// Usage : import * as THREE from 'three'; const group = buildMechaScene(THREE);
export const MECHA_SCENE_SPEC = {
  name: ${JSON.stringify(project.name)},
  preset: ${JSON.stringify(project.kinematics.preset)},
  inputParam: ${JSON.stringify(project.kinematics.inputParam)},
  solids: ${solidsJson},
  joints: ${jointsJson},
};

export function buildMechaScene(THREE) {
  const root = new THREE.Group();
  root.name = MECHA_SCENE_SPEC.name;

  const solidGroups = new Map();
  for (const s of MECHA_SCENE_SPEC.solids) {
    const g = new THREE.Group();
    g.name = s.id;
    g.userData = s;
    solidGroups.set(s.id, g);
    root.add(g);
  }

  // Instantiate joint bushings (ISO 3952 anchor markers)
  const pinGeo = new THREE.CylinderGeometry(4.5, 4.5, 16, 24);
  for (const j of MECHA_SCENE_SPEC.joints) {
    const solidMeta = MECHA_SCENE_SPEC.solids.find((s) => s.id === j.s2);
    const mat = new THREE.MeshStandardMaterial({
      color: solidMeta?.color || '#00F5D4',
      metalness: 0.55,
      roughness: 0.28,
    });
    const mesh = new THREE.Mesh(pinGeo, mat);
    mesh.name = j.id;
    mesh.position.set(j.pos[0], j.pos[1], j.pos[2]);
    if (j.axis.includes('z')) mesh.rotation.x = Math.PI / 2;
    if (j.axis.includes('x')) mesh.rotation.z = Math.PI / 2;
    (solidGroups.get(j.s1) || root).add(mesh);
  }

  // Connect adjacent joints belonging to the same solid with wireframe bars
  for (const s of MECHA_SCENE_SPEC.solids) {
    const pts = MECHA_SCENE_SPEC.joints
      .filter((j) => j.s1 === s.id || j.s2 === s.id)
      .map((j) => new THREE.Vector3(...j.pos));
    for (let i = 0; i < pts.length - 1; i++) {
      const dir = new THREE.Vector3().subVectors(pts[i + 1], pts[i]);
      const len = dir.length();
      if (len < 1) continue;
      const barGeo = new THREE.CylinderGeometry(2.6, 2.6, len, 14);
      const barMat = new THREE.MeshStandardMaterial({ color: s.color, emissive: s.color, emissiveIntensity: 0.12 });
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.copy(pts[i]).addScaledVector(dir, 0.5);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      solidGroups.get(s.id).add(bar);
    }
  }
  return root;
}
`;
}

/* ============================================================================
 * 5. FICHE SYNTHÈSE TIPE / SCIENCES DE L'INGÉNIEUR (CPGE ORAL & DOSSIER)
 * ========================================================================== */
export interface TipeSynthesis {
  title: string;
  subtitle: string;
  problematique: string;
  enjeux: string[];
  modelisationPoints: string[];
  sysmlPoints: string[];
  limites: string[];
  perspectives: string[];
  juryQA: Array<{ question: string; answer: string }>;
  markdown: string;
}

export function generateTipeSynthesis(
  project: MechaProject,
  analysis: MechanicalAnalysis,
  health: HealthMetrics,
  comp?: ComputationalMechanicsReport,
  audit?: SysMLAuditReport
): TipeSynthesis {
  const cm = comp ?? computeComputationalMechanics(project);
  const qc = audit ?? runSysMLQualityAudit(project);
  const rootReq = project.requirements[0];
  const openAmbs = project.ambiguities.filter((a) => !a.resolved);
  const infoCount = project.ibd.parts.filter((p) => p.chain === 'information').length;
  const energyCount = project.ibd.parts.filter((p) => p.chain === 'energie').length;

  const problematique = rootReq
    ? `Comment concevoir, modéliser et maîtriser géométriquement le mécanisme « ${project.name} » afin de garantir son exigence principale (« ${rootReq.title} » : ${rootReq.criterion}) tout en limitant les surcontraintes de montage (h = ${analysis.h}) ?`
    : `Comment optimiser la chaîne cinématique et l’architecture mécatronique de « ${project.name} » pour concilier précision, rendement et fabricabilité ?`;

  const enjeux = [
    `Domaine applicatif : ${project.domain} (${project.subtitle}).`,
    `Cahier des charges quantifié : ${project.requirements.length} exigences SysML (${project.requirements.filter((r) => r.status === 'Vérifié').length} vérifiées, ${project.requirements.filter((r) => r.status === 'Non conforme').length} non conforme(s)).`,
    `Critère clé d’entrée : ${project.kinematics.inputParam.label} (${project.kinematics.inputParam.min} à ${project.kinematics.inputParam.max} ${project.kinematics.inputParam.unit}).`,
    `Indice de maturité / confiance numérique global : ${health.overall}/100 (${health.verdict}).`,
  ];

  const modelisationPoints = [
    `Décomposition en N = ${analysis.N} classes d'équivalence cinématique (bâti S₀ inclus) reliées par L = ${analysis.L} liaisons normalisées ISO 3952.`,
    `Topologie : γ = L − N + ${analysis.connectedComponents} = ${analysis.gamma} boucle(s) indépendante(s), ${cm.openChains.length} chaîne(s) ouverte(s), schéma détecté : ${cm.closure.label}.`,
    `Mobilités : m_u = ${analysis.mu} (utile), m_i = ${analysis.mi} (interne) ⇒ m = ${analysis.m} ; somme des inconnues cinématiques I_c = ${analysis.Ic}.`,
    `Degré d’hyperstatisme spatial : h = m − I_c + 6γ = ${analysis.h} (projection plane : h_plan = ${analysis.hPlanar}).`,
    `Vérification numérique par rang de la matrice des visseurs de Plücker : r_c = ${cm.jacobian.rankSpatial}/${cm.jacobian.equationsSpatial} ⇒ h_num = ${cm.jacobian.computedHSpatial}.`,
    ...(cm.closure.grashofClass ? [`Loi de Grashof : ${cm.closure.grashofClass}.`] : []),
  ];

  const sysmlPoints = [
    `Vue « req » : ${qc.metrics.reqSatisfied}/${qc.metrics.reqTotal} exigences reliées à un bloc BDD («satisfy»), ${qc.metrics.reqVerified}/${qc.metrics.reqTotal} dotées d’un critère de vérification («verify»).`,
    `Vue « bdd » : ${project.bddBlocks.length} blocs structurés et ${project.bddRelations.length} relations (composition/agrégation) synchronisés avec les solides Sᵢ.`,
    `Vue « ibd » : séparation stricte Chaîne d’Information (${infoCount} parts) / Chaîne d’Énergie (${energyCount} parts), ${project.ibd.connectors.length} flux typés Matière / Énergie / Information.`,
    `Contrôle Qualité SysML : score ${qc.score}/100 — statut ${qc.status} (${qc.errorCount} erreur(s), ${qc.warningCount} alerte(s)).`,
  ];

  const limites = [
    'Hypothèse des solides indéformables : les flexions sous charge maximale et déformations thermiques sont négligées.',
    'Liaisons supposées parfaites (sans jeu radial/axial, sans frottement sec de Coulomb ni usure).',
    ...(analysis.h > 0
      ? [`Modèle hyperstatique d'ordre h = ${analysis.h} : la statique analytique seule ne suffit pas à déterminer les ${analysis.h} inconnues redondantes sans modèle élastique (RDM/MEF).`]
      : ['Modèle isostatique (h = 0) : sensible au jeu si des rotules réelles remplacent des paliers longs sans précharge.']),
    ...openAmbs.map((a) => `Ambiguïté ouverte (${a.id}) : ${a.title}.`),
  ];

  const perspectives = [
    ...(cm.redundantJoints.length > 0
      ? cm.redundantJoints.slice(0, 2).map((r) => `Optimisation topologique (${r.jointId}) : ${r.suggestion}`)
      : ['Étude dynamique complète (PFD / énergétique) incluant matrices d’inertie et rendement des liaisons.']),
    'Validation expérimentale par suivi vidéo 2D (Tracker optique NCC / Kåsa) et comparaison des écarts modèle ↔ réel.',
    'Export vers Python/OpenSCAD pour calcul par éléments finis (MEF) et tolérancement GPS ISO 8015.',
  ];

  const juryQA: Array<{ question: string; answer: string }> = [
    {
      question: `Pourquoi trouvez-vous h = ${analysis.h} en spatial contre h_plan = ${analysis.hPlanar} en plan ?`,
      answer: `En 3D, chaque boucle fermée impose 6 équations scalaires de fermeture (6γ = ${6 * analysis.gamma}), contre 3 en hypothèse plane (3γ = ${3 * analysis.gamma}). Les écarts proviennent des blocages hors-plan (parallélisme d'axes, coaxialité, translation selon z⃗) qui deviennent redondants dès que plusieurs liaisons partagent le même plan.`,
    },
    {
      question: `Quelles sont les conséquences industrielles de cet hyperstatisme (coût vs rigidité) ?`,
      answer:
        analysis.h === 0
          ? 'Un mécanisme isostatique (h = 0) s’assemble sans contrainte parasite avec des tolérances géométriques économiques, mais sa rigidité et sa capacité de charge sont généralement moindres qu’une architecture hyperstatique.'
          : `Un ordre h = ${analysis.h} impose ${analysis.h} spécifications géométriques serrées (GPS) augmentant le coût d'usinage, en contrepartie d'une meilleure rigidité et d'un meilleur guidage sous effort.`,
    },
    {
      question: 'Comment justifiez-vous la différence entre le modèle cinématique et la réalité physique ?',
      answer:
        'Le modèle numérique sert à prédire la loi entrée-sortie et le bilan des actions transmissibles. Les écarts mesurés (suivi de trajectoire vidéo 2D, effort sur banc) s’expliquent par les jeux fonctionnels, le frottement sec/visqueux et l’élasticité des liaisons.',
    },
  ];

  const markdown = `# Fiche Synthèse TIPE / Sciences de l'Ingénieur — ${project.name}

> **MECHA-CORE // SysML Studio** · ${project.subtitle} · ${new Date().toLocaleDateString('fr-FR')}  
> **Score Santé :** ${health.overall}/100 · **QC SysML :** ${qc.score}/100 (${qc.status}) · **Bilan :** $h = ${analysis.h}$ ($\\gamma = ${analysis.gamma}$)

---

## 1. Problématique & Enjeux
**Problématique retenue :**  
> ${problematique}

${enjeux.map((e) => `- ${e}`).join('\n')}

## 2. Modélisation Cinématique & Équations
${modelisationPoints.map((m) => `- ${m}`).join('\n')}

### Équations de fermeture
${cm.closure.equationsLatex.map((eq) => `$$${eq}$$`).join('\n')}

## 3. Architecture Système SysML
${sysmlPoints.map((s) => `- ${s}`).join('\n')}

## 4. Limites du Modèle & Perspectives d'Optimisation
### Limites identifiées
${limites.map((l) => `- ${l}`).join('\n')}

### Perspectives & Démarche d'optimisation
${perspectives.map((p) => `- ${p}`).join('\n')}

## 5. Préparation Oral — Questions Types du Jury
${juryQA.map((qa, i) => `**Q${i + 1}. ${qa.question}**  \n*Réponse :* ${qa.answer}\n`).join('\n')}
`;

  return {
    title: project.name,
    subtitle: project.subtitle,
    problematique,
    enjeux,
    modelisationPoints,
    sysmlPoints,
    limites,
    perspectives,
    juryQA,
    markdown,
  };
}

/** Open a crisp 2-page A4 printable TIPE oral synthesis sheet */
export function openPrintableTipeSheet(tipe: TipeSynthesis, project: MechaProject): void {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Fiche TIPE — ${esc(tipe.title)}</title>
<style>
  body { font-family: 'Inter', -apple-system, sans-serif; color: #0f172a; margin: 22px 30px; font-size: 12px; line-height: 1.48; }
  header { border-bottom: 3px solid #0d9488; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; }
  .tag { font-family: monospace; font-size: 10px; letter-spacing: 0.14em; color: #0d9488; text-transform: uppercase; font-weight: 700; }
  h1 { margin: 2px 0; font-size: 20px; }
  .prob { background: #f0fdfa; border-left: 4px solid #0d9488; padding: 10px 14px; font-style: italic; font-size: 12.5px; margin-bottom: 14px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; background: #f8fafc; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #0f172a; margin: 0 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  ul { margin: 0; padding-left: 16px; }
  li { margin-bottom: 4px; }
  .qa { margin-top: 14px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; }
  .qa strong { color: #0f766e; }
  footer { margin-top: 18px; font-size: 9.5px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #cbd5e1; padding-top: 6px; }
  @media print { body { margin: 10mm; } }
</style>
</head>
<body>
  <header>
    <div>
      <div class="tag">Fiche Synthèse TIPE · Sciences Industrielles de l'Ingénieur (CPGE)</div>
      <h1>${esc(tipe.title)}</h1>
      <div style="color:#475569">${esc(tipe.subtitle)}</div>
    </div>
    <div style="font-family:monospace;font-size:10px;text-align:right">
      <div>MECHA-CORE // SysML Studio</div>
      <div>${new Date().toLocaleDateString('fr-FR')}</div>
    </div>
  </header>

  <div class="prob"><strong>Problématique :</strong> ${esc(tipe.problematique)}</div>

  <div class="grid">
    <div class="card">
      <h2>1. Enjeux & Cahier des charges</h2>
      <ul>${tipe.enjeux.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </div>
    <div class="card">
      <h2>2. Modélisation Cinématique</h2>
      <ul>${tipe.modelisationPoints.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </div>
    <div class="card">
      <h2>3. Architecture Système SysML</h2>
      <ul>${tipe.sysmlPoints.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </div>
    <div class="card">
      <h2>4. Limites & Perspectives</h2>
      <ul>${[...tipe.limites, ...tipe.perspectives].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </div>
  </div>

  <div class="qa">
    <h2>5. Préparation Oral — Questions Types du Jury</h2>
    ${tipe.juryQA.map((q, i) => `<p><strong>Q${i + 1}. ${esc(q.question)}</strong><br/>${esc(q.answer)}</p>`).join('')}
  </div>

  <footer>
    <span>Problématique → Cinématique ISO 3952 → SysML v1.6 → Limites & Écarts</span>
    <span>Source : ${esc(project.sourceSummary)}</span>
  </footer>
  <script>window.onload = () => setTimeout(() => window.print(), 220);</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=960,height=740');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  } else {
    downloadBlob(html, `${slugify(project.name)}_fiche_tipe.html`, 'text/html;charset=utf-8');
  }
}
