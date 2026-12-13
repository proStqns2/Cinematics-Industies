/**
 * SI-Studio V6 — Pure Mechanical, SysML & System Design Server Kernel
 * Shared across Express 5 (`src/server/expressServer.mjs`), Vercel Serverless (`api/v1/index.mjs`),
 * and automated Node.js verification suites.
 */

export const ISO_20_JOINTS = [
  { type: 'encastrement', label: 'Encastrement', ddl: 0, ns: 6, category: 'elementary', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 } },
  { type: 'pivot', label: 'Pivot', ddl: 1, ns: 5, category: 'elementary', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 } },
  { type: 'glissiere', label: 'Glissière', ddl: 1, ns: 5, category: 'elementary', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 } },
  { type: 'helicoidale', label: 'Hélicoïdale', ddl: 1, ns: 5, category: 'elementary', dof: { tx: 1, ty: 0, tz: 0, rx: 1, ry: 0, rz: 0 }, coupled: true },
  { type: 'pivot_glissant', label: 'Pivot glissant', ddl: 2, ns: 4, category: 'elementary', dof: { tx: 1, ty: 0, tz: 0, rx: 1, ry: 0, rz: 0 } },
  { type: 'rotule', label: 'Rotule (sphérique)', ddl: 3, ns: 3, category: 'elementary', dof: { tx: 0, ty: 0, tz: 0, rx: 1, ry: 1, rz: 1 } },
  { type: 'rotule_doigt', label: 'Rotule à doigt', ddl: 2, ns: 4, category: 'elementary', dof: { tx: 0, ty: 0, tz: 0, rx: 1, ry: 1, rz: 0 } },
  { type: 'appui_plan', label: 'Appui plan', ddl: 3, ns: 3, category: 'elementary', dof: { tx: 1, ty: 1, tz: 0, rx: 0, ry: 0, rz: 1 } },
  { type: 'lineaire_annulaire', label: 'Linéaire annulaire', ddl: 4, ns: 2, category: 'elementary', dof: { tx: 1, ty: 0, tz: 0, rx: 1, ry: 1, rz: 1 } },
  { type: 'lineaire_rectiligne', label: 'Linéaire rectiligne', ddl: 4, ns: 2, category: 'elementary', dof: { tx: 1, ty: 1, tz: 0, rx: 1, ry: 0, rz: 1 } },
  { type: 'ponctuelle', label: 'Ponctuelle (sphère/plan)', ddl: 5, ns: 1, category: 'elementary', dof: { tx: 1, ty: 1, tz: 0, rx: 1, ry: 1, rz: 1 } },
  { type: 'engrenage', label: 'Engrenage', ddl: 1, ns: 5, category: 'transmission', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, coupled: true },
  { type: 'courroie_poulie', label: 'Courroie-poulie', ddl: 1, ns: 5, category: 'transmission', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, coupled: true },
  { type: 'chaine_pignon', label: 'Chaîne-pignon', ddl: 1, ns: 5, category: 'transmission', dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, coupled: true },
  { type: 'came_galet', label: 'Came-galet', ddl: 2, ns: 4, category: 'transmission', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 } },
  { type: 'cremaillere', label: 'Pignon-crémaillère', ddl: 1, ns: 5, category: 'transmission', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 }, coupled: true },
  { type: 'cardan', label: 'Joint de Cardan', ddl: 2, ns: 4, category: 'transmission', dof: { tx: 0, ty: 0, tz: 0, rx: 1, ry: 1, rz: 0 } },
  { type: 'ressort', label: 'Ressort (élastique)', ddl: 1, ns: 5, category: 'actuator', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 } },
  { type: 'amortisseur', label: 'Amortisseur visqueux', ddl: 1, ns: 5, category: 'actuator', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 } },
  { type: 'verin', label: 'Vérin linéaire', ddl: 1, ns: 5, category: 'actuator', dof: { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 } },
];

export const JOINT_DDL_MAP = Object.fromEntries(ISO_20_JOINTS.map((j) => [j.type, j.ddl]));

/** CPGE count: Ns = Σ(dimension - ddl), Es = dimension(N-1), h = m + Ns - Es = m - Ic + dimension·γ. */
export function computeHyperstatism(input) {
  const N = Math.max(1, Number(input.N ?? 2));
  const joints = Array.isArray(input.joints) ? input.joints : [];
  const L = Math.max(0, Number(input.L ?? joints.length));
  const mu = Math.max(0, Number(input.mu ?? 1));
  const mi = Math.max(0, Number(input.mi ?? 0));
  const m = mu + mi;
  const mode = input.mode === 'planar' ? 'planar' : 'spatial';
  const dimFactor = mode === 'planar' ? 3 : 6;

  const Ic = joints.length
    ? joints.reduce((acc, j) => {
        const d =
          typeof j.ddl === 'number' && Number.isFinite(j.ddl)
            ? j.ddl
            : JOINT_DDL_MAP[j.type] ?? 1;
        return acc + Math.max(0, Math.min(6, d));
      }, 0)
    : Number(input.Ic ?? L);

  const Ns = joints.length
    ? joints.reduce((acc, j) => {
        const d =
          typeof j.ddl === 'number' && Number.isFinite(j.ddl)
            ? j.ddl
            : JOINT_DDL_MAP[j.type] ?? 1;
        return acc + Math.max(0, dimFactor - Math.min(dimFactor, d));
      }, 0)
    : Math.max(0, L * dimFactor - Ic);

  const gamma = Math.max(0, L - N + 1);
  const Es = dimFactor * Math.max(0, N - 1);
  const h = m + Ns - Es;

  let status = 'isostatique';
  if (m === 0 && h >= 0) status = 'bloque';
  else if (h < 0) status = 'hypostatique';
  else if (h === 0) status = 'isostatique';
  else if (h <= 3) status = 'hyperstatique_modere';
  else status = 'hyperstatique_critique';

  const chainType =
    gamma === 0
      ? 'chaine_ouverte'
      : gamma === 1
      ? 'chaine_fermee_simple'
      : 'chaine_complexe';

  return {
    N,
    L,
    mu,
    mi,
    m,
    mode,
    dimFactor,
    gamma,
    Ic,
    Ns,
    Es,
    h,
    status,
    chainType,
    formula: `h = m + Ns - Es = m - Ic + ${dimFactor}γ = ${m} + ${Ns} - ${Es} = ${h}`,
    recommendation:
      h === 0
        ? 'Mécanisme isostatique optimal : montage sans contrainte géométrique parasite.'
        : h > 0
        ? `Mécanisme hyperstatique d'ordre ${h} : libérer ${h} degré(s) (ex. remplacer une pivot par rotule ou linéaire annulaire) ou resserrer les tolérances ISO.`
        : `Hypostatisme détecté (h=${h}) : ajouter des liaisons ou augmenter la mobilité interne mi.`,
  };
}

/** Exact closed-loop 4-bar / slider-crank kinematic solver (Freudenstein + Newton-Raphson refinement) */
export function solveKinematicLoop(input) {
  const kind = input.kind === 'slider_crank' ? 'slider_crank' : 'four_bar';
  const thetaDeg = Number(input.thetaDeg ?? 35);
  const th = (thetaDeg * Math.PI) / 180;

  if (kind === 'slider_crank') {
    const r = Math.max(1, Number(input.r ?? 40));
    const l = Math.max(r + 1, Number(input.l ?? 130));
    const e = Number(input.e ?? 0);
    const omega = Number(input.omega ?? 1);
    const sinBeta = (r * Math.sin(th) - e) / l;
    if (Math.abs(sinBeta) > 1) {
      return { ok: false, kind, error: 'Configuration géométrique hors domaine (|sin β| > 1).' };
    }
    const beta = Math.asin(sinBeta);
    const cosBeta = Math.cos(beta);
    const xPiston = r * Math.cos(th) + l * cosBeta;
    const vPiston = -r * omega * (Math.sin(th) + (r * Math.sin(th) * Math.cos(th)) / (l * cosBeta));
    return {
      ok: true,
      kind,
      thetaDeg,
      betaDeg: Number(((beta * 180) / Math.PI).toFixed(4)),
      xPiston: Number(xPiston.toFixed(4)),
      vPiston: Number(vPiston.toFixed(4)),
      residual: Number(Math.abs(r * Math.sin(th) - l * Math.sin(beta) - e).toExponential(3)),
    };
  }

  // Planar 4-bar: a (ground), b (crank), c (coupler), d (rocker)
  const a = Math.max(1, Number(input.a ?? 140));
  const b = Math.max(1, Number(input.b ?? 50));
  const c = Math.max(1, Number(input.c ?? 130));
  const d = Math.max(1, Number(input.d ?? 95));
  const branch = input.branch === -1 ? -1 : 1;

  const bx = b * Math.cos(th);
  const by = b * Math.sin(th);
  const dx = a - bx;
  const dy = -by;
  const dist = Math.hypot(dx, dy);

  if (dist > c + d || dist < Math.abs(c - d) || dist < 1e-9) {
    return {
      ok: false,
      kind,
      thetaDeg,
      error: `Fermeture impossible à θ=${thetaDeg}° (distance BD=${dist.toFixed(2)}, plage [${Math.abs(c - d).toFixed(2)}, ${(c + d).toFixed(2)}]).`,
    };
  }

  const baseAngle = Math.atan2(dy, dx);
  const cosAlpha = Math.max(-1, Math.min(1, (c * c + dist * dist - d * d) / (2 * c * dist)));
  let phi = baseAngle + branch * Math.acos(cosAlpha);
  let psi = Math.atan2(by + c * Math.sin(phi), bx + c * Math.cos(phi) - a);

  // 5-iteration 2D Newton-Raphson polish for machine-precision loop closure
  let iterations = 0;
  let residual = 0;
  for (let i = 0; i < 6; i++) {
    iterations = i + 1;
    const f1 = bx + c * Math.cos(phi) - a - d * Math.cos(psi);
    const f2 = by + c * Math.sin(phi) - d * Math.sin(psi);
    residual = Math.hypot(f1, f2);
    if (residual < 1e-11) break;
    const j11 = -c * Math.sin(phi);
    const j12 = d * Math.sin(psi);
    const j21 = c * Math.cos(phi);
    const j22 = -d * Math.cos(psi);
    const det = j11 * j22 - j12 * j21;
    if (Math.abs(det) < 1e-12) break;
    phi -= (j22 * f1 - j12 * f2) / det;
    psi -= (-j21 * f1 + j11 * f2) / det;
  }

  const transmissionCos = Math.max(-1, Math.min(1, (c * c + d * d - dist * dist) / (2 * c * d)));
  const transmissionAngleDeg = (Math.acos(transmissionCos) * 180) / Math.PI;

  const lengths = [a, b, c, d].sort((u, v) => u - v);
  const grashof = lengths[0] + lengths[3] <= lengths[1] + lengths[2];

  return {
    ok: true,
    kind,
    thetaDeg,
    phiDeg: Number(((phi * 180) / Math.PI).toFixed(4)),
    psiDeg: Number(((psi * 180) / Math.PI).toFixed(4)),
    transmissionAngleDeg: Number(transmissionAngleDeg.toFixed(3)),
    grashof,
    iterations,
    residual: Number(residual.toExponential(3)),
    points: {
      O: { x: 0, y: 0 },
      A: { x: Number(bx.toFixed(3)), y: Number(by.toFixed(3)) },
      B: { x: Number((bx + c * Math.cos(phi)).toFixed(3)), y: Number((by + c * Math.sin(phi)).toFixed(3)) },
      C: { x: a, y: 0 },
    },
  };
}

/** 3D Torsor transport (Varignon / Babinet): M_P = M_A + PA ∧ R */
export function computeVarignonTransport(input) {
  const A = input.A ?? [0, 0, 0];
  const P = input.P ?? [0, 0, 0];
  const R = input.R ?? [0, 0, 0];
  const Ma = input.Ma ?? [0, 0, 0];
  const scale = input.units === 'mm' ? 0.001 : 1;
  const pa = [(A[0] - P[0]) * scale, (A[1] - P[1]) * scale, (A[2] - P[2]) * scale];
  const cross = [
    pa[1] * R[2] - pa[2] * R[1],
    pa[2] * R[0] - pa[0] * R[2],
    pa[0] * R[1] - pa[1] * R[0],
  ];
  const Mp = [Ma[0] + cross[0], Ma[1] + cross[1], Ma[2] + cross[2]];
  const automoment = R[0] * Ma[0] + R[1] * Ma[1] + R[2] * Ma[2];
  const normR2 = R[0] * R[0] + R[1] * R[1] + R[2] * R[2];
  return {
    paMeters: pa.map((v) => Number(v.toFixed(6))),
    Mp: Mp.map((v) => Number(v.toFixed(4))),
    normR: Number(Math.sqrt(normR2).toFixed(4)),
    normMp: Number(Math.hypot(...Mp).toFixed(4)),
    automoment: Number(automoment.toFixed(4)),
    pitchMeters: normR2 > 1e-12 ? Number((automoment / normR2).toFixed(6)) : 0,
  };
}

/** Validates a 7-diagram SysML bundle (REQ, BDD, IBD, STM, SEQ, UC, ACT) */
export function validateSysmlBundle(bundle) {
  const b = bundle && typeof bundle === 'object' ? bundle : {};
  const checks = [];
  const reqs = Array.isArray(b.requirements) ? b.requirements : [];
  const bdd = Array.isArray(b.bddBlocks) ? b.bddBlocks : [];
  const ibd = Array.isArray(b.ibdFlows) ? b.ibdFlows : [];
  const stmStates = Array.isArray(b.stm?.states) ? b.stm.states : [];
  const stmTrans = Array.isArray(b.stm?.transitions) ? b.stm.transitions : [];
  const seqLives = Array.isArray(b.seq?.lifelines) ? b.seq.lifelines : [];
  const seqMsgs = Array.isArray(b.seq?.messages) ? b.seq.messages : [];
  const ucActors = Array.isArray(b.uc?.actors) ? b.uc.actors : [];
  const ucCases = Array.isArray(b.uc?.useCases) ? b.uc.useCases : [];
  const actNodes = Array.isArray(b.act?.nodes) ? b.act.nodes : [];

  const add = (diagram, severity, message) => checks.push({ diagram, severity, message });

  if (reqs.length === 0) add('req', 'error', 'Aucune exigence REQ définie.');
  else add('req', 'ok', `${reqs.length} exigence(s) présente(s).`);

  const unlinkedReqs = reqs.filter((r) => !Array.isArray(r.satisfiedBy) || r.satisfiedBy.length === 0);
  if (unlinkedReqs.length > 0) {
    add('req', 'warn', `${unlinkedReqs.length} exigence(s) sans lien satisfy vers un bloc BDD.`);
  }

  if (bdd.length < 2) add('bdd', 'warn', 'Au moins 2 blocs BDD recommandés (Système + sous-système).');
  else add('bdd', 'ok', `${bdd.length} bloc(s) BDD hiérarchisés.`);

  if (ibd.length === 0) add('ibd', 'warn', 'Aucun flux MEI (Matière/Énergie/Info) défini en IBD.');
  else add('ibd', 'ok', `${ibd.length} flux interne(s) IBD.`);

  if (stmStates.length === 0) add('stm', 'info', 'Diagramme états-transitions STM vide.');
  else if (stmTrans.length === 0) add('stm', 'warn', 'STM contient des états sans transitions.');
  else add('stm', 'ok', `STM complet : ${stmStates.length} états / ${stmTrans.length} transitions.`);

  if (seqLives.length > 0 && seqMsgs.length > 0) {
    add('seq', 'ok', `SEQ valide : ${seqLives.length} lignes de vie / ${seqMsgs.length} messages.`);
  } else {
    add('seq', 'info', 'Diagramme de séquence SEQ optionnel ou incomplet.');
  }

  if (ucActors.length > 0 && ucCases.length > 0) {
    add('uc', 'ok', `UC valide : ${ucActors.length} acteur(s) / ${ucCases.length} cas d'utilisation.`);
  } else {
    add('uc', 'info', 'Diagramme UC optionnel ou incomplet.');
  }

  if (actNodes.length >= 2) add('act', 'ok', `ACT valide : ${actNodes.length} nœuds d'activité.`);
  else add('act', 'info', 'Diagramme d’activité ACT optionnel ou incomplet.');

  const errors = checks.filter((c) => c.severity === 'error').length;
  const warns = checks.filter((c) => c.severity === 'warn').length;
  const covered = ['req', 'bdd', 'ibd', 'stm', 'seq', 'uc', 'act'].filter((d) =>
    checks.some((c) => c.diagram === d && c.severity === 'ok')
  ).length;
  const score = Math.max(0, Math.min(100, Math.round((covered / 7) * 100 - errors * 18 - warns * 6)));

  return {
    valid: errors === 0,
    score,
    coveredDiagrams: covered,
    totalDiagrams: 7,
    errors,
    warnings: warns,
    checks,
  };
}

/** Audits an IT System Design architecture for SPOF, caching, async buffering & reliability */
export function auditSystemDesign(bp) {
  const nodes = Array.isArray(bp?.nodes) ? bp.nodes : [];
  const edges = Array.isArray(bp?.edges) ? bp.edges : [];
  const findings = [];
  const spofIds = [];

  for (const n of nodes) {
    const replicas = Number(n.replicas ?? 1);
    const kind = String(n.kind ?? '');
    if (replicas <= 1 && !['client', 'cdn', 'monitoring', 'auth'].includes(kind)) {
      spofIds.push(n.id);
    }
  }
  if (spofIds.length > 0) {
    findings.push({
      level: 'warn',
      code: 'SPOF',
      message: `${spofIds.length} nœud(s) à 1 seule réplique (risque de panne unique) : ${spofIds.slice(0, 6).join(', ')}.`,
    });
  }
  const kinds = new Set(nodes.map((n) => String(n.kind ?? '')));
  if (!kinds.has('cache')) {
    findings.push({ level: 'info', code: 'NO_CACHE', message: 'Aucun cache distribué (Redis/Memcached) détecté pour absorber les lectures chaudes.' });
  }
  if (!kinds.has('queue') && nodes.length >= 5) {
    findings.push({ level: 'info', code: 'NO_QUEUE', message: 'Aucun bus asynchrone (Kafka/SQS/RabbitMQ) pour découpler les pics de charge.' });
  }
  if (!kinds.has('monitoring')) {
    findings.push({ level: 'info', code: 'NO_OBS', message: 'Ajoutez une brique Observabilité (Prometheus/Grafana/OTel) pour le suivi SLO.' });
  }

  const baseAvail = spofIds.length === 0 && nodes.length > 0 ? 99.99 : Math.max(99.0, 99.95 - spofIds.length * 0.12);
  const estLatencyMs = Math.round(
    14 + Math.max(1, edges.length) * 3.8 - (kinds.has('cache') ? 10 : 0) - (kinds.has('cdn') ? 8 : 0)
  );

  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    spofIds,
    estimatedAvailabilityPct: Number(baseAvail.toFixed(2)),
    estimatedP95LatencyMs: Math.max(6, estLatencyMs),
    score: Math.max(25, Math.min(100, 96 - spofIds.length * 7 - findings.filter((f) => f.level === 'info').length * 4)),
    findings,
  };
}
