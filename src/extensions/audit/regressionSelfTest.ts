import type { MechaProject } from '../../types/mecha';
import {
  analyzeMechanismTopology,
  ISO_3952_SPECS,
  runFourBarKinematicSweep,
  transportTorsorToPoint,
} from '../../liaisons/advancedJointEngine';
import {
  buildAndAnalyzeKinematicMatrix,
  solvePlanetaryWillis,
  solveScrewNutMechanism,
  solveSliderCrankSweep,
} from '../../liaisons/multiChainSolver';
import {
  buildUnifiedSysmlPackage,
  computeSysmlDashboardMetrics,
} from '../../sysml/sysmlModelAdapter';
import {
  SI_SPARK_AGENTS,
} from '../../spark/siSparkAgents';
import {
  classifyEngineeringTask,
  diffPromptLines,
} from '../../spark/agentExecutionPipeline';
import { runMonteCarloFourBarCore } from '../../workers/simulation.worker';
import {
  SlidingWindowRateLimiter,
  redactSecrets,
} from '../../server/rateLimiter';

/* ============================================================================
 * SI-STUDIO — SUITE D'AUTO-TESTS SCIENTIFIQUES & INTÉGRITÉ (V5 §13)
 * Exécutable en < 25 ms directement dans le navigateur (Modale Diagnostic)
 * ou en intégration continue Node/Vite SSR.
 * ========================================================================== */

export interface SelfTestCheck {
  id: string;
  domain: 'ISO 3952' | 'Solveurs' | 'SysML' | 'SI-SPARK' | 'Sécurité';
  label: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export interface SelfTestSuiteReport {
  executedAt: string;
  total: number;
  passed: number;
  failed: number;
  totalDurationMs: number;
  checks: SelfTestCheck[];
}

function runCheck(
  id: string,
  domain: SelfTestCheck['domain'],
  label: string,
  fn: () => { ok: boolean; detail: string }
): SelfTestCheck {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = fn();
    const dt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      id,
      domain,
      label,
      passed: res.ok,
      detail: res.detail,
      durationMs: Number(dt.toFixed(2)),
    };
  } catch (err) {
    const dt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      id,
      domain,
      label,
      passed: false,
      detail: err instanceof Error ? err.message : String(err),
      durationMs: Number(dt.toFixed(2)),
    };
  }
}

/**
 * Exécute 12 vérifications de non-régression déterministes sur le projet actif
 * et sur les moteurs numériques de SI-Studio.
 */
export function runIntegritySelfTestSuite(project: MechaProject): SelfTestSuiteReport {
  const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const checks: SelfTestCheck[] = [
    runCheck('iso-catalog', 'ISO 3952', 'Catalogue des 12 liaisons normalisées ISO 3952', () => {
      const count = Object.keys(ISO_3952_SPECS).length;
      const pivotOk = ISO_3952_SPECS.pivot?.dof === 1;
      const rotuleOk = ISO_3952_SPECS.rotule?.dof === 3;
      const encOk = ISO_3952_SPECS.encastrement?.dof === 0;
      return {
        ok: count === 12 && pivotOk && rotuleOk && encOk,
        detail: `${count} liaisons (pivot=1, rotule=3, encastrement=0 DDL).`,
      };
    }),

    runCheck('varignon-3d', 'ISO 3952', 'Transport de torseur 3D (Varignon / Babinet)', () => {
      // M_P = M_O + PO ^ R : O=(0,0,0), P=(2,0,0) → PO=(-2,0,0), R=(0,10,0) → PO^R=(0,0,-20)
      const res = transportTorsorToPoint({
        label: 'Test Varignon',
        symbol: 'T',
        originO: { x: 0, y: 0, z: 0 },
        targetP: { x: 2, y: 0, z: 0 },
        resultant: { x: 0, y: 10, z: 0 },
        momentAtO: { x: 0, y: 0, z: 0 },
        unitR: 'N',
        unitM: 'N·m',
      });
      const { x: mx, y: my, z: mz } = res.momentAtP;
      const ok = Math.abs(mz - -20) < 1e-6 && Math.abs(mx) < 1e-6;
      return {
        ok,
        detail: `M_P = (${mx.toFixed(2)}, ${my.toFixed(2)}, ${mz.toFixed(2)}) N·m (attendu 0, 0, -20).`,
      };
    }),

    runCheck('topo-active', 'ISO 3952', 'Formule cyclomatique & hyperstatisme projet actif', () => {
      const topo = analyzeMechanismTopology(project);
      const expectedGamma = topo.p - topo.n + topo.c;
      const expectedH = topo.m - topo.IcSpatial + 6 * topo.gamma;
      const ok = topo.gamma === expectedGamma && topo.hSpatial === expectedH;
      return {
        ok,
        detail: `n=${topo.n}, p=${topo.p}, c=${topo.c}, γ=${topo.gamma}, Ic=${topo.IcSpatial}, h=${topo.hSpatial}.`,
      };
    }),

    runCheck('gauss-rank', 'Solveurs', 'Élimination de Gauss-Jordan rang (6γ × Ic)', () => {
      const rep = buildAndAnalyzeKinematicMatrix(project);
      const ok = Number.isInteger(rep.rankSpatial) && rep.rankSpatial <= Math.min(rep.rows, rep.cols);
      return {
        ok,
        detail: `Matrice ${rep.rows}×${rep.cols}, rang r_c=${rep.rankSpatial}, h(rang)=${rep.hyperstatismFromRank}.`,
      };
    }),

    runCheck('four-bar-nr', 'Solveurs', 'Fermeture géométrique Newton-Raphson 4R (convergence)', () => {
      const rep = runFourBarKinematicSweep({
        l0: 120,
        l1: 40,
        l2: 110,
        l3: 90,
        omega2RadS: 10,
        steps: 36,
      });
      const convCount = rep.samples.filter((s) => s.converged).length;
      const maxIter = Math.max(...rep.samples.map((s) => s.iterations));
      const ok = rep.isGrashof && rep.samples.length >= 36 && convCount === rep.samples.length;
      return {
        ok,
        detail: `Grashof=${rep.isGrashof}, ${convCount}/${rep.samples.length} convergés (max ${maxIter} itér.).`,
      };
    }),

    runCheck('slider-crank', 'Solveurs', 'Cinématique Bielle-Manivelle déportée', () => {
      const rep = solveSliderCrankSweep({
        radiusRMm: 40,
        rodLengthLMm: 140,
        offsetEMm: 0,
        omegaRadS: 100,
        steps: 36,
      });
      const ok = Math.abs(rep.strokeMm - 80) < 0.5 && rep.samples.length >= 36;
      return {
        ok,
        detail: `Course=${rep.strokeMm.toFixed(2)} mm (attendu 80 mm), λ=${rep.lambdaRatio.toFixed(3)}.`,
      };
    }),

    runCheck('screw-willis', 'Solveurs', 'Vis-Écrou (irréversibilité) & Train épicycloïdal Willis', () => {
      const sn = solveScrewNutMechanism({
        pitchMm: 4,
        meanDiameterMm: 24,
        frictionCoeff: 0.15,
        threadHalfAngleDeg: 15,
        axialForceN: 2000,
        omegaRpm: 300,
      });
      const w = solvePlanetaryWillis({ zSun: 24, zPlanet: 18, zRing: 60, nPlanets: 3 });
      const ok = sn.isIrreversible && w.mountingConditionOk && w.assemblyConditionOk;
      return {
        ok,
        detail: `Vis η=${(sn.directEfficiency * 100).toFixed(1)}% (irrév=${sn.isIrreversible}), Willis Z4=Z1+2Z2 OK.`,
      };
    }),

    runCheck('monte-carlo', 'Solveurs', 'Dispersion Monte-Carlo 4R (±0.2 mm, 120 tirages)', () => {
      const mc = runMonteCarloFourBarCore({
        l0: 120,
        l1: 40,
        l2: 110,
        l3: 90,
        toleranceMm: 0.2,
        trials: 120,
        seed: 42,
      });
      const ok = mc.trials === 120 && mc.grashofPassRatePct === 100 && mc.minTransmissionP05Deg > 15;
      return {
        ok,
        detail: `Grashof ${mc.grashofPassRatePct}%, μ_P05=${mc.minTransmissionP05Deg}° en ${mc.durationMs} ms.`,
      };
    }),

    runCheck('sysml-zod', 'SysML', 'Contrat unifié UnifiedSysmlPackageSchema (Zod v4)', () => {
      const { pkg, zodOk, issues } = buildUnifiedSysmlPackage(project);
      const metrics = computeSysmlDashboardMetrics(project);
      return {
        ok: zodOk && pkg.schemaVersion === 'si-studio-sysml-1.6',
        detail: zodOk
          ? `Valide · ${metrics.reqCount} REQ, ${metrics.blockCount} BDD, couverture ${metrics.coveragePct}%.`
          : `${issues.length} erreur(s) Zod.`,
      };
    }),

    runCheck('spark-12-agents', 'SI-SPARK', 'Registre des 12 Agents IA & auto-classification', () => {
      const ids = new Set(SI_SPARK_AGENTS.map((a) => a.id));
      const c1 = classifyEngineeringTask('Y a-t-il un risque de collision ou interférence ?');
      const c2 = classifyEngineeringTask('Explique moi les étapes CPGE pour calculer le PFS');
      const ok =
        SI_SPARK_AGENTS.length === 12 &&
        ids.has('collisions') &&
        ids.has('tuteur') &&
        c1.recommendedAgentId === 'collisions' &&
        c2.recommendedAgentId === 'tuteur';
      return {
        ok,
        detail: `${SI_SPARK_AGENTS.length} agents · routage: collisions=${c1.recommendedAgentId}, tuteur=${c2.recommendedAgentId}.`,
      };
    }),

    runCheck('prompt-diff', 'SI-SPARK', 'Comparateur diff des versions de prompts agents', () => {
      const rows = diffPromptLines('Ligne A\nLigne B', 'Ligne A\nLigne C');
      const ok =
        rows.some((r) => r.kind === 'removed' && r.text === 'Ligne B') &&
        rows.some((r) => r.kind === 'added' && r.text === 'Ligne C');
      return { ok, detail: `${rows.length} ligne(s) de diff analysées.` };
    }),

    runCheck('security-rl', 'Sécurité', 'Rate limiter glissant (429) & masquage de secrets', () => {
      const rl = new SlidingWindowRateLimiter({ windowMs: 10_000, maxRequests: 2 });
      const d1 = rl.check('ip-test', 1000);
      const d2 = rl.check('ip-test', 1100);
      const d3 = rl.check('ip-test', 1200);
      const sampleKey = ['AIza', 'SyDummyKey1234567890123456'].join('');
      const redacted = redactSecrets(`key=${sampleKey} auth=Bearer secret_tok_99`);
      const ok =
        d1.allowed &&
        d2.allowed &&
        !d3.allowed &&
        !redacted.includes(sampleKey) &&
        !redacted.includes('secret_tok_99');
      return {
        ok,
        detail: `Quota 2/2 OK, 3e bloqué (retryAfter=${d3.retryAfterSec}s), secrets masqués.`,
      };
    }),
  ];

  const passed = checks.filter((c) => c.passed).length;
  const totalDurationMs = Number(
    ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - tStart).toFixed(2)
  );

  return {
    executedAt: new Date().toISOString(),
    total: checks.length,
    passed,
    failed: checks.length - passed,
    totalDurationMs,
    checks,
  };
}
