import type { MechaProject } from '../types/mecha';
import {
  alignMaskToAxis,
  analyzeMechanismTopology,
  ISO_3952_SPECS,
} from './advancedJointEngine';

/* ============================================================================
 * 1. SOLVEUR BIELLE-MANIVELLE (R-R-R-P) AVEC DÉPORT e — EXACT + NEWTON-RAPHSON
 * ========================================================================== */

export interface SliderCrankSample {
  thetaDeg: number;
  converged: boolean;
  betaDeg: number; // angle d'obliquité bielle
  xMm: number; // position piston depuis PMB/O
  vMS: number; // vitesse piston (m/s)
  aMS2: number; // accélération piston (m/s²)
  omegaBielleRadS: number;
  normalForceRatio: number; // |tan(beta)| (effort normal / effort axial)
  rodForceRatio: number; // 1 / |cos(beta)|
  residualMm: number;
}

export interface SliderCrankReport {
  validGeometry: boolean;
  lambdaRatio: number; // R / L
  offsetRatio: number; // |e| / L
  strokeMm: number;
  xMinMm: number;
  xMaxMm: number;
  maxBetaDeg: number;
  peakVelocityMS: number;
  peakAccelMS2: number;
  quickReturnRatio: number; // > 1 si déport e != 0
  samples: SliderCrankSample[];
  latexLaw: string;
  csvText: string;
}

/**
 * Résout la fermeture géométrique, cinématique (vitesse) et accélération
 * d'un système bielle-manivelle déporté :
 *   R·cos(θ) + L·cos(β) - x = 0
 *   R·sin(θ) - L·sin(β) - e = 0
 * avec raffinement itératif de Newton-Raphson et dérivées exactes.
 */
export function solveSliderCrankSweep(params: {
  radiusRMm: number;
  rodLengthLMm: number;
  offsetEMm?: number;
  omegaRadS: number;
  alphaRadS2?: number;
  steps?: number;
}): SliderCrankReport {
  const {
    radiusRMm: R,
    rodLengthLMm: L,
    offsetEMm: e = 0,
    omegaRadS: w,
    alphaRadS2: alpha = 0,
    steps = 72,
  } = params;

  const validGeometry = R > 0 && L > R + Math.abs(e) + 1e-6;
  const lambdaRatio = L > 1e-6 ? Number((R / L).toFixed(4)) : 0;
  const offsetRatio = L > 1e-6 ? Number((Math.abs(e) / L).toFixed(4)) : 0;

  if (!validGeometry) {
    return {
      validGeometry: false,
      lambdaRatio,
      offsetRatio,
      strokeMm: 0,
      xMinMm: 0,
      xMaxMm: 0,
      maxBetaDeg: 0,
      peakVelocityMS: 0,
      peakAccelMS2: 0,
      quickReturnRatio: 1,
      samples: [],
      latexLaw: `\\text{Géométrie impossible : exige } L > R + |e| \\; (${L}\\,\\text{mm} \\le ${R + Math.abs(e)}\\,\\text{mm})`,
      csvText: 'theta_deg,error\n0,INVALID_GEOMETRY',
    };
  }

  const samples: SliderCrankSample[] = [];
  let xMin = Infinity;
  let xMax = -Infinity;
  let maxBeta = 0;
  let peakV = 0;
  let peakA = 0;
  let thetaTdc = 0;
  let thetaBdc = 180;

  let prevBeta = Math.asin(Math.max(-0.999, Math.min(0.999, -e / L)));
  let prevX = R + L * Math.cos(prevBeta);

  for (let i = 0; i <= steps; i++) {
    const thetaDeg = (i / steps) * 360;
    const th = (thetaDeg * Math.PI) / 180;

    // Newton-Raphson sur (x, beta)
    let x = prevX;
    let beta = prevBeta;
    let converged = false;
    let res = 0;

    for (let k = 0; k < 20; k++) {
      const f1 = R * Math.cos(th) + L * Math.cos(beta) - x;
      const f2 = R * Math.sin(th) - L * Math.sin(beta) - e;
      res = Math.hypot(f1, f2);
      if (res < 1e-9) {
        converged = true;
        break;
      }
      // Jacobienne :
      // df1/dx = -1, df1/dbeta = -L*sin(beta)
      // df2/dx =  0, df2/dbeta = -L*cos(beta)
      const cb = Math.cos(beta);
      if (Math.abs(cb) < 1e-8) break;
      const dBeta = f2 / (L * cb);
      const dX = f1 - L * Math.sin(beta) * dBeta;
      beta += dBeta;
      x += dX;
    }

    if (converged) {
      prevBeta = beta;
      prevX = x;
    }

    const cb = Math.cos(beta);
    const sb = Math.sin(beta);
    const betaDeg = (beta * 180) / Math.PI;

    // Vitesse (dérivée 1ère en m/s) :
    // R*w*cos(th) - L*wb*cos(beta) = 0  => wb = (R*w*cos(th)) / (L*cos(beta))
    // v = -R*w*sin(th) - L*wb*sin(beta)
    const Rm = R / 1000;
    const Lm = L / 1000;
    const wb = Math.abs(cb) > 1e-6 ? (Rm * w * Math.cos(th)) / (Lm * cb) : 0;
    const vMS = -Rm * w * Math.sin(th) - Lm * wb * sb;

    // Accélération (dérivée 2nde en m/s²) :
    const ab =
      Math.abs(cb) > 1e-6
        ? (Rm * (alpha * Math.cos(th) - w * w * Math.sin(th)) + Lm * wb * wb * sb) / (Lm * cb)
        : 0;
    const aMS2 =
      -Rm * (alpha * Math.sin(th) + w * w * Math.cos(th)) -
      Lm * (ab * sb + wb * wb * cb);

    if (x < xMin) {
      xMin = x;
      thetaBdc = thetaDeg;
    }
    if (x > xMax) {
      xMax = x;
      thetaTdc = thetaDeg;
    }
    if (Math.abs(betaDeg) > maxBeta) maxBeta = Math.abs(betaDeg);
    if (Math.abs(vMS) > peakV) peakV = Math.abs(vMS);
    if (Math.abs(aMS2) > peakA) peakA = Math.abs(aMS2);

    samples.push({
      thetaDeg: Number(thetaDeg.toFixed(2)),
      converged,
      betaDeg: Number(betaDeg.toFixed(3)),
      xMm: Number(x.toFixed(3)),
      vMS: Number(vMS.toFixed(4)),
      aMS2: Number(aMS2.toFixed(3)),
      omegaBielleRadS: Number(wb.toFixed(4)),
      normalForceRatio: Math.abs(cb) > 1e-6 ? Number(Math.abs(sb / cb).toFixed(4)) : 99,
      rodForceRatio: Math.abs(cb) > 1e-6 ? Number((1 / Math.abs(cb)).toFixed(4)) : 99,
      residualMm: Number(res.toExponential(2)),
    });
  }

  // Rapport retour rapide dû au déport e
  const fwdAngle = ((thetaBdc - thetaTdc) + 360) % 360 || 180;
  const revAngle = 360 - fwdAngle || 180;
  const quickReturnRatio = Number(
    (Math.max(fwdAngle, revAngle) / Math.min(fwdAngle, revAngle)).toFixed(3)
  );

  const csvRows = [
    'theta_deg,x_mm,beta_deg,v_m_s,a_m_s2,omega_bielle_rad_s,normal_ratio,rod_ratio,residual_mm',
    ...samples.map(
      (s) =>
        `${s.thetaDeg},${s.xMm},${s.betaDeg},${s.vMS},${s.aMS2},${s.omegaBielleRadS},${s.normalForceRatio},${s.rodForceRatio},${s.residualMm}`
    ),
  ];

  const latexLaw = `x(\\theta) = R\\cos\\theta + \\sqrt{L^2 - (R\\sin\\theta - e)^2}, \\quad \\lambda = \\frac{R}{L} = ${lambdaRatio.toFixed(3)}, \\quad C_{\\text{utile}} = ${(xMax - xMin).toFixed(2)}\\,\\text{mm}`;

  return {
    validGeometry: true,
    lambdaRatio,
    offsetRatio,
    strokeMm: Number((xMax - xMin).toFixed(3)),
    xMinMm: Number(xMin.toFixed(3)),
    xMaxMm: Number(xMax.toFixed(3)),
    maxBetaDeg: Number(maxBeta.toFixed(2)),
    peakVelocityMS: Number(peakV.toFixed(4)),
    peakAccelMS2: Number(peakA.toFixed(2)),
    quickReturnRatio,
    samples,
    latexLaw,
    csvText: csvRows.join('\n'),
  };
}

/* ============================================================================
 * 2. SYSTÈME VIS-ÉCROU / HÉLICOÏDAL — RENDEMENTS DIRECT/INVERSE & IRRÉVERSIBILITÉ
 * ========================================================================== */

export interface ScrewNutResult {
  helixAngleDeg: number; // alpha = atan(p / (pi * d_m))
  frictionAngleDeg: number; // phi' = atan(f / cos(theta_flanc / 2))
  effectiveFriction: number;
  directEfficiency: number; // eta_d = tan(alpha) / tan(alpha + phi')
  inverseEfficiency: number; // eta_i = tan(alpha - phi') / tan(alpha) (0 si irréversible)
  isIrreversible: boolean; // alpha <= phi'
  raisingTorqueNm: number; // C_m = F * r_m * tan(alpha + phi')
  loweringTorqueNm: number; // C_d = F * r_m * tan(phi' - alpha) (frein si > 0)
  linearSpeedMmS: number;
  curve: Array<{ alphaDeg: number; etaDirect: number; etaInverse: number }>;
  latexSummary: string;
}

export function solveScrewNutMechanism(params: {
  pitchMm: number; // pas p
  meanDiameterMm: number; // diamètre moyen d_m
  frictionCoeff: number; // f
  threadHalfAngleDeg?: number; // 0° carré, 15° trapézoïdal (ISO 30°), 30° métrique (ISO 60°)
  axialForceN: number;
  omegaRpm: number;
}): ScrewNutResult {
  const {
    pitchMm: p,
    meanDiameterMm: dm,
    frictionCoeff: f,
    threadHalfAngleDeg = 15,
    axialForceN: F,
    omegaRpm,
  } = params;

  const tanAlpha = dm > 1e-6 ? p / (Math.PI * dm) : 0;
  const alpha = Math.atan(tanAlpha);
  const cosHalf = Math.max(0.2, Math.cos((threadHalfAngleDeg * Math.PI) / 180));
  const fEff = f / cosHalf;
  const phi = Math.atan(fEff);

  const isIrreversible = alpha <= phi;
  const etaDirect =
    alpha + phi < Math.PI / 2 - 1e-4
      ? Math.max(0, Math.min(1, tanAlpha / Math.tan(alpha + phi)))
      : 0;
  const etaInverse = isIrreversible
    ? 0
    : Math.max(0, Math.min(1, Math.tan(alpha - phi) / tanAlpha));

  const rmMeters = dm / 2000;
  const raisingTorqueNm = F * rmMeters * Math.tan(Math.min(Math.PI / 2 - 0.01, alpha + phi));
  const loweringTorqueNm = F * rmMeters * Math.tan(phi - alpha);
  const linearSpeedMmS = (omegaRpm / 60) * p;

  const curve: Array<{ alphaDeg: number; etaDirect: number; etaInverse: number }> = [];
  for (let deg = 1; deg <= 60; deg += 2) {
    const aRad = (deg * Math.PI) / 180;
    const ed =
      aRad + phi < Math.PI / 2 - 0.01 ? Math.tan(aRad) / Math.tan(aRad + phi) : 0;
    const ei = aRad > phi ? Math.tan(aRad - phi) / Math.tan(aRad) : 0;
    curve.push({
      alphaDeg: deg,
      etaDirect: Number(Math.max(0, Math.min(1, ed)).toFixed(4)),
      etaInverse: Number(Math.max(0, Math.min(1, ei)).toFixed(4)),
    });
  }

  const alphaDeg = (alpha * 180) / Math.PI;
  const phiDeg = (phi * 180) / Math.PI;

  const latexSummary = `\\alpha = ${alphaDeg.toFixed(2)}^\\circ, \\; \\varphi' = ${phiDeg.toFixed(2)}^\\circ, \\; \\eta_d = ${(etaDirect * 100).toFixed(1)}\\,\\%, \\; C_m = ${raisingTorqueNm.toFixed(3)}\\,\\text{N}\\cdot\\text{m}`;

  return {
    helixAngleDeg: Number(alphaDeg.toFixed(2)),
    frictionAngleDeg: Number(phiDeg.toFixed(2)),
    effectiveFriction: Number(fEff.toFixed(4)),
    directEfficiency: Number(etaDirect.toFixed(4)),
    inverseEfficiency: Number(etaInverse.toFixed(4)),
    isIrreversible,
    raisingTorqueNm: Number(raisingTorqueNm.toFixed(4)),
    loweringTorqueNm: Number(loweringTorqueNm.toFixed(4)),
    linearSpeedMmS: Number(linearSpeedMmS.toFixed(3)),
    curve,
    latexSummary,
  };
}

/* ============================================================================
 * 3. TRAIN ÉPICYCLOÏDAL — FORMULE DE WILLIS (6 CONFIGURATIONS COMPLÈTES)
 * ========================================================================== */

export interface WillisConfigRow {
  id: string;
  fixedElement: 'Couronne (4)' | 'Planétaire (1)' | 'Porte-satellites (PS)';
  inputElement: string;
  outputElement: string;
  formula: string;
  ratioOutOverIn: number; // omega_out / omega_in
  torqueGainIdeal: number; // C_out / C_in
  mode: 'Réducteur' | 'Multiplicateur' | 'Inverseur';
}

export interface PlanetaryWillisReport {
  zSun: number;
  zPlanet: number;
  zRing: number;
  mountingConditionOk: boolean; // Z4 = Z1 + 2*Z2
  assemblyConditionOk: boolean; // (Z1 + Z4) % nPlanets === 0
  baseReasonLambda: number; // lambda = -Z1 / Z4
  nPlanets: number;
  configs: WillisConfigRow[];
  latexWillis: string;
}

export function solvePlanetaryWillis(params: {
  zSun: number; // Z1
  zPlanet: number; // Z2
  zRing: number; // Z4
  nPlanets?: number;
}): PlanetaryWillisReport {
  const { zSun: z1, zPlanet: z2, zRing: z4, nPlanets = 3 } = params;
  const mountingConditionOk = z4 === z1 + 2 * z2;
  const assemblyConditionOk = nPlanets > 0 && (z1 + z4) % nPlanets === 0;
  const lam = z4 > 0 ? -z1 / z4 : 0; // (w4 - wPS) / (w1 - wPS) = -Z1 / Z4

  const classify = (r: number): WillisConfigRow['mode'] =>
    r < 0 ? 'Inverseur' : Math.abs(r) < 1 ? 'Réducteur' : 'Multiplicateur';

  const makeRow = (
    id: string,
    fixedElement: WillisConfigRow['fixedElement'],
    inputElement: string,
    outputElement: string,
    formula: string,
    r: number
  ): WillisConfigRow => ({
    id,
    fixedElement,
    inputElement,
    outputElement,
    formula,
    ratioOutOverIn: Number(r.toFixed(4)),
    torqueGainIdeal: Math.abs(r) > 1e-6 ? Number((1 / r).toFixed(3)) : 0,
    mode: classify(r),
  });

  const configs: WillisConfigRow[] = [
    makeRow('W1', 'Couronne (4)', 'Planétaire (1)', 'Porte-satellites (PS)', 'Z₁ / (Z₁ + Z₄)', z1 / (z1 + z4)),
    makeRow('W2', 'Couronne (4)', 'Porte-satellites (PS)', 'Planétaire (1)', '(Z₁ + Z₄) / Z₁', (z1 + z4) / z1),
    makeRow('W3', 'Planétaire (1)', 'Couronne (4)', 'Porte-satellites (PS)', 'Z₄ / (Z₁ + Z₄)', z4 / (z1 + z4)),
    makeRow('W4', 'Planétaire (1)', 'Porte-satellites (PS)', 'Couronne (4)', '(Z₁ + Z₄) / Z₄', (z1 + z4) / z4),
    makeRow('W5', 'Porte-satellites (PS)', 'Planétaire (1)', 'Couronne (4)', '-Z₁ / Z₄ (λ)', lam),
    makeRow('W6', 'Porte-satellites (PS)', 'Couronne (4)', 'Planétaire (1)', '-Z₄ / Z₁ (1/λ)', z1 > 0 ? -z4 / z1 : 0),
  ];

  const latexWillis = `\\frac{\\omega_4 - \\omega_{\\text{PS}}}{\\omega_1 - \\omega_{\\text{PS}}} = \\lambda = -\\frac{Z_1}{Z_4} = -\\frac{${z1}}{${z4}} = ${lam.toFixed(4)}`;

  return {
    zSun: z1,
    zPlanet: z2,
    zRing: z4,
    mountingConditionOk,
    assemblyConditionOk,
    baseReasonLambda: Number(lam.toFixed(4)),
    nPlanets,
    configs,
    latexWillis,
  };
}

/* ============================================================================
 * 4. MATRICE CINÉMATIQUE GLOBALE (6γ × Ic) & RANG EXACT DE GAUSS-JORDAN
 * ========================================================================== */

export interface KinematicRankReport {
  rows: number; // 6 * gamma (spatial)
  cols: number; // Ic (inconnues cinématiques des liaisons dans les cycles)
  rankSpatial: number; // r_c par Gauss-Jordan à pivot partiel
  mobilityFromRank: number; // m = Ic_total - r_c
  hyperstatismFromRank: number; // h = 6 * gamma - r_c
  planarRows: number; // 3 * gamma
  planarCols: number; // Ic_planar
  rankPlanar: number;
  mobilityPlanarFromRank: number;
  hyperstatismPlanarFromRank: number;
  gamma: number;
  gammaConnected: number; // p - n + 1
  columnLabels: string[];
  previewMatrix: number[][]; // sous-matrice max 12×12 pour inspection visuelle
  pivotColumns: number[];
  redundantEquationIndices: number[];
  latexRank: string;
}

/**
 * Calcule le rang exact numérique d'une matrice réelle M×N par élimination
 * de Gauss-Jordan à pivot partiel (tolérance relative adaptative).
 */
export function computeMatrixRankGauss(
  matrix: number[][],
  tolerance = 1e-8
): { rank: number; pivotCols: number[]; zeroRowIndices: number[] } {
  const m = matrix.length;
  const n = m > 0 ? matrix[0].length : 0;
  if (m === 0 || n === 0) {
    return { rank: 0, pivotCols: [], zeroRowIndices: [] };
  }

  const A = matrix.map((row) => row.slice());
  let maxAbs = 0;
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      const v = Math.abs(A[i][j]);
      if (v > maxAbs) maxAbs = v;
    }
  }
  const eps = Math.max(tolerance, maxAbs * 1e-10);

  let pivotRow = 0;
  const pivotCols: number[] = [];

  for (let col = 0; col < n && pivotRow < m; col++) {
    let bestRow = pivotRow;
    let bestVal = Math.abs(A[pivotRow][col]);
    for (let r = pivotRow + 1; r < m; r++) {
      const v = Math.abs(A[r][col]);
      if (v > bestVal) {
        bestVal = v;
        bestRow = r;
      }
    }
    if (bestVal <= eps) continue;

    if (bestRow !== pivotRow) {
      const tmp = A[pivotRow];
      A[pivotRow] = A[bestRow];
      A[bestRow] = tmp;
    }

    const piv = A[pivotRow][col];
    for (let j = col; j < n; j++) A[pivotRow][j] /= piv;

    for (let r = 0; r < m; r++) {
      if (r === pivotRow) continue;
      const factor = A[r][col];
      if (Math.abs(factor) <= eps) continue;
      for (let j = col; j < n; j++) {
        A[r][j] -= factor * A[pivotRow][j];
      }
    }

    pivotCols.push(col);
    pivotRow++;
  }

  const zeroRowIndices: number[] = [];
  for (let r = pivotRow; r < m; r++) {
    zeroRowIndices.push(r);
  }

  return { rank: pivotCols.length, pivotCols, zeroRowIndices };
}

/**
 * Construit la matrice de fermeture cinématique spatiale (6γ × Ic) et plane (3γ × Ic_p)
 * d'un `MechaProject` à partir des torseurs unitaires transportés à l'origine O(0,0,0) :
 *   Pour une rotation unitaire u au point A : colonne = [u_x, u_y, u_z, (A ∧ u)_x, (A ∧ u)_y, (A ∧ u)_z]^T
 *   Pour une translation unitaire u         : colonne = [0, 0, 0, u_x, u_y, u_z]^T
 * puis en extrait le rang exact r_c via `computeMatrixRankGauss`.
 */
export function buildAndAnalyzeKinematicMatrix(project: MechaProject): KinematicRankReport {
  const topo = analyzeMechanismTopology(project);
  const gamma = topo.gamma;
  const gammaConnected = Math.max(0, project.joints.length - project.solids.length + 1);

  interface TwistCol {
    jointId: string;
    label: string;
    vec6: [number, number, number, number, number, number];
    isPlanar: boolean;
    vec3: [number, number, number]; // [omega_z, v_x, v_y]
  }

  const allCols: TwistCol[] = [];
  const scaleM = 0.01; // 100 px ≈ 1 m pour un conditionnement numérique propre

  for (const j of project.joints) {
    const spec = ISO_3952_SPECS[j.type];
    const axis = j.axis === 'x' || j.axis === 'y' || j.axis === 'z' ? j.axis : 'z';
    const mask = alignMaskToAxis(spec.maskLocalZ, axis);
    const ax = (j.position?.x ?? 0) * scaleM;
    const ay = (j.position?.y ?? 0) * scaleM;
    const az = 0;

    // Rotations unitaires (omega, OA ^ omega) => note V(O) = V(A) + OA ^ omega
    if (mask.Rx) {
      // u = (1,0,0) => A ^ u = (0, az, -ay)
      allCols.push({
        jointId: j.id,
        label: `${j.id}:ωx`,
        vec6: [1, 0, 0, 0, az, -ay],
        isPlanar: false,
        vec3: [0, 0, 0],
      });
    }
    if (mask.Ry) {
      // u = (0,1,0) => A ^ u = (-az, 0, ax)
      allCols.push({
        jointId: j.id,
        label: `${j.id}:ωy`,
        vec6: [0, 1, 0, -az, 0, ax],
        isPlanar: false,
        vec3: [0, 0, 0],
      });
    }
    if (mask.Rz) {
      // u = (0,0,1) => A ^ u = (ay, -ax, 0)
      allCols.push({
        jointId: j.id,
        label: `${j.id}:ωz`,
        vec6: [0, 0, 1, ay, -ax, 0],
        isPlanar: true,
        vec3: [1, ay, -ax],
      });
    }
    // Translations unitaires
    if (mask.Tx) {
      allCols.push({
        jointId: j.id,
        label: `${j.id}:vx`,
        vec6: [0, 0, 0, 1, 0, 0],
        isPlanar: true,
        vec3: [0, 1, 0],
      });
    }
    if (mask.Ty) {
      allCols.push({
        jointId: j.id,
        label: `${j.id}:vy`,
        vec6: [0, 0, 0, 0, 1, 0],
        isPlanar: true,
        vec3: [0, 0, 1],
      });
    }
    if (mask.Tz) {
      allCols.push({
        jointId: j.id,
        label: `${j.id}:vz`,
        vec6: [0, 0, 0, 0, 0, 1],
        isPlanar: false,
        vec3: [0, 0, 0],
      });
    }
  }

  const cyclesToUse = topo.cycles.slice(0, Math.max(gamma, 0));
  const numCycles = cyclesToUse.length;
  const rows = numCycles * 6;
  const cols = allCols.length;
  const spatialMat: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(0));

  const planarCols = allCols.filter((c) => c.isPlanar);
  const planarRows = numCycles * 3;
  const planarMat: number[][] = Array.from({ length: planarRows }, () =>
    new Array(planarCols.length).fill(0)
  );

  const jointById = new Map(project.joints.map((j) => [j.id, j]));

  for (let ci = 0; ci < numCycles; ci++) {
    const cycleSolids = cyclesToUse[ci];
    const edgeSign = new Map<string, number>();

    for (let k = 0; k < cycleSolids.length; k++) {
      const sA = cycleSolids[k];
      const sB = cycleSolids[(k + 1) % cycleSolids.length];
      for (const j of project.joints) {
        if (edgeSign.has(j.id)) continue;
        if (j.solid1 === sA && j.solid2 === sB) {
          edgeSign.set(j.id, 1);
          break;
        }
        if (j.solid1 === sB && j.solid2 === sA) {
          edgeSign.set(j.id, -1);
          break;
        }
      }
    }

    // Fallback si un cycle est référencé par IDs de liaison ou arêtes parallèles
    if (edgeSign.size === 0) {
      for (const j of project.joints) {
        if (cycleSolids.includes(j.solid1) && cycleSolids.includes(j.solid2)) {
          edgeSign.set(j.id, 1);
        }
      }
    }

    for (let jCol = 0; jCol < cols; jCol++) {
      const tc = allCols[jCol];
      const sign = edgeSign.get(tc.jointId) ?? 0;
      if (sign === 0 || !jointById.has(tc.jointId)) continue;
      for (let r = 0; r < 6; r++) {
        spatialMat[ci * 6 + r][jCol] = Number((sign * tc.vec6[r]).toFixed(4));
      }
    }

    for (let pCol = 0; pCol < planarCols.length; pCol++) {
      const tc = planarCols[pCol];
      const sign = edgeSign.get(tc.jointId) ?? 0;
      if (sign === 0) continue;
      for (let r = 0; r < 3; r++) {
        planarMat[ci * 3 + r][pCol] = Number((sign * tc.vec3[r]).toFixed(4));
      }
    }
  }

  const gaussSpatial = computeMatrixRankGauss(spatialMat);
  const gaussPlanar = computeMatrixRankGauss(planarMat);

  const mobilityFromRank = Math.max(0, cols - gaussSpatial.rank);
  const hyperstatismFromRank = Math.max(0, rows - gaussSpatial.rank);
  const mobilityPlanarFromRank = Math.max(0, planarCols.length - gaussPlanar.rank);
  const hyperstatismPlanarFromRank = Math.max(0, planarRows - gaussPlanar.rank);

  const previewMatrix = spatialMat.slice(0, 12).map((row) => row.slice(0, 12));

  const latexRank = `r_c = \\operatorname{rg}(M_{${rows}\\times ${cols}}) = ${gaussSpatial.rank} \\;\\Rightarrow\\; m = I_c - r_c = ${mobilityFromRank}, \\quad h = 6\\gamma - r_c = ${hyperstatismFromRank}`;

  return {
    rows,
    cols,
    rankSpatial: gaussSpatial.rank,
    mobilityFromRank,
    hyperstatismFromRank,
    planarRows,
    planarCols: planarCols.length,
    rankPlanar: gaussPlanar.rank,
    mobilityPlanarFromRank,
    hyperstatismPlanarFromRank,
    gamma,
    gammaConnected,
    columnLabels: allCols.map((c) => c.label),
    previewMatrix,
    pivotColumns: gaussSpatial.pivotCols,
    redundantEquationIndices: gaussSpatial.zeroRowIndices,
    latexRank,
  };
}
