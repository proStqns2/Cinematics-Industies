/**
 * ============================================================================
 * SI-STUDIO V13 — RAPIER 3D WASM PHYSICS ADAPTER + ANALYTICAL FALLBACK
 * Lazy-loads `@dimforge/rapier3d-compat` Wasm so the initial bundle stays slim
 * while providing real 3D rigid-body impulse & contact simulation.
 * ============================================================================
 */

import { CAD_MATERIALS, type CadFeaturePart } from '../model/siCadSchema';

export interface RigidBodyState3D {
  id: string;
  position: [number, number, number];
  velocity: [number, number, number];
  halfExtents: [number, number, number];
  massKg: number;
  fixed: boolean;
  colliding: boolean;
}

export interface PhysicsStepTelemetry {
  engine: 'rapier-wasm' | 'analytical-3d-fallback';
  simTimeSec: number;
  activeContacts: number;
  kineticEnergyJ: number;
  potentialEnergyJ: number;
  note: string;
}

type RapierModule = typeof import('@dimforge/rapier3d-compat');
type RapierWorld = InstanceType<RapierModule['World']>;
type RapierRigidBody = ReturnType<RapierWorld['createRigidBody']>;

let cachedRapier: RapierModule | null = null;
let rapierInitPromise: Promise<RapierModule | null> | null = null;

/**
 * Dynamically initializes `@dimforge/rapier3d-compat` Wasm once per session.
 * Never throws; returns `null` if Wasm cannot initialize in the current runtime.
 */
export async function ensureRapierWasm(): Promise<RapierModule | null> {
  if (cachedRapier) return cachedRapier;
  if (rapierInitPromise) return rapierInitPromise;
  rapierInitPromise = (async () => {
    try {
      const mod = await import('@dimforge/rapier3d-compat');
      const rapier = (mod.default ?? mod) as unknown as RapierModule;
      if (typeof rapier.init === 'function') {
        await rapier.init();
      }
      cachedRapier = rapier;
      return rapier;
    } catch {
      return null;
    }
  })();
  return rapierInitPromise;
}

function estimateHalfExtents(p: CadFeaturePart): [number, number, number] {
  const { width, height, depth, radius, teeth, moduleMm } = p.dimensions;
  switch (p.kind) {
    case 'cylinder_shaft':
    case 'tube_bore':
    case 'flange_ring':
    case 'revolve_pulley':
    case 'cone_taper':
      return [Math.max(1, radius), Math.max(1, height / 2), Math.max(1, radius)];
    case 'spur_gear': {
      const r = Math.max(8, (teeth * moduleMm) / 2 + moduleMm);
      return [r, Math.max(1, height / 2), r];
    }
    case 'torus_seal': {
      const tr = Math.max(2, depth * 0.3);
      return [radius + tr, tr, radius + tr];
    }
    default:
      return [Math.max(1, width / 2), Math.max(1, height / 2), Math.max(1, depth / 2)];
  }
}

export class SiCadPhysicsEngine {
  private bodies = new Map<string, RigidBodyState3D>();
  private lastParts: CadFeaturePart[] = [];
  private simTime = 0;
  private contacts = 0;
  private readonly gravityMmS2 = -9810; // -9.81 m/s² scaled to mm
  private readonly restitution = 0.28;
  private readonly damping = 0.985;

  // Real Rapier3D Wasm world (in SI meters: 1 unit = 1 m = 1000 mm)
  private rapier: RapierModule | null = cachedRapier;
  private world: RapierWorld | null = null;
  private rapierBodies = new Map<string, RapierRigidBody>();
  private rapierBootTriggered = false;

  /** Explicit async initializer (optional — also auto-warmed on first resetFromParts) */
  async initWasm(): Promise<boolean> {
    const r = await ensureRapierWasm();
    if (!r) return false;
    this.rapier = r;
    if (this.lastParts.length > 0 && !this.world) {
      this.rebuildRapierWorld();
    }
    return true;
  }

  private rebuildRapierWorld(): void {
    const R = this.rapier;
    if (!R) return;
    try {
      if (this.world && typeof this.world.free === 'function') {
        this.world.free();
      }
      this.rapierBodies.clear();
      const world = new R.World({ x: 0, y: -9.81, z: 0 });
      // Static ground plane at y = 0 (thick slab underneath in meters)
      const groundDesc = R.ColliderDesc.cuboid(50, 0.05, 50)
        .setTranslation(0, -0.05, 0)
        .setRestitution(this.restitution)
        .setFriction(0.65);
      world.createCollider(groundDesc);

      for (const b of this.bodies.values()) {
        const rbDesc = b.fixed
          ? R.RigidBodyDesc.fixed()
          : R.RigidBodyDesc.dynamic().setLinearDamping(0.35).setAngularDamping(0.45);
        rbDesc.setTranslation(b.position[0] / 1000, b.position[1] / 1000, b.position[2] / 1000);
        const rb = world.createRigidBody(rbDesc);
        const colDesc = R.ColliderDesc.cuboid(
          Math.max(0.002, b.halfExtents[0] / 1000),
          Math.max(0.002, b.halfExtents[1] / 1000),
          Math.max(0.002, b.halfExtents[2] / 1000)
        )
          .setMass(b.massKg)
          .setRestitution(this.restitution)
          .setFriction(0.55);
        world.createCollider(colDesc, rb);
        this.rapierBodies.set(b.id, rb);
      }
      this.world = world;
    } catch {
      this.world = null;
      this.rapierBodies.clear();
    }
  }

  resetFromParts(parts: CadFeaturePart[]): void {
    this.lastParts = parts;
    this.bodies.clear();
    this.simTime = 0;
    this.contacts = 0;
    for (const p of parts) {
      if (p.suppressed || !p.visible) continue;
      const he = estimateHalfExtents(p);
      const mat = CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061;
      const volMm3 = he[0] * 2 * he[1] * 2 * he[2] * 2;
      const massKg = Math.max(0.02, volMm3 * 1e-9 * mat.densityKgM3);
      this.bodies.set(p.id, {
        id: p.id,
        position: [p.position[0], p.position[1], p.position[2]],
        velocity: [0, 0, 0],
        halfExtents: he,
        massKg,
        fixed: p.locked,
        colliding: false,
      });
    }

    if (this.rapier) {
      this.rebuildRapierWorld();
    } else if (!this.rapierBootTriggered && typeof window !== 'undefined') {
      this.rapierBootTriggered = true;
      void this.initWasm();
    }
  }

  step(dtSec: number): Map<string, [number, number, number]> {
    const dt = Math.min(0.033, Math.max(0.002, dtSec));
    this.simTime += dt;
    this.contacts = 0;

    // ── Path A : Real @dimforge/rapier3d-compat Wasm World ──
    if (this.world && this.rapierBodies.size > 0) {
      try {
        this.world.timestep = dt;
        this.world.step();
        const out = new Map<string, [number, number, number]>();
        for (const [id, rb] of this.rapierBodies.entries()) {
          const t = rb.translation();
          const v = rb.linvel();
          const b = this.bodies.get(id);
          const posMm: [number, number, number] = [t.x * 1000, t.y * 1000, t.z * 1000];
          if (b) {
            b.position = posMm;
            b.velocity = [v.x * 1000, v.y * 1000, v.z * 1000];
            b.colliding = posMm[1] <= b.halfExtents[1] + 0.8;
            if (b.colliding) this.contacts += 1;
          }
          out.set(id, posMm);
        }
        return out;
      } catch {
        this.world = null;
      }
    }

    // ── Path B : Deterministic 3D rigid-body fallback (while Wasm boots or headless) ──
    const list = Array.from(this.bodies.values());
    for (const b of list) {
      b.colliding = false;
      if (b.fixed) continue;
      b.velocity[1] += this.gravityMmS2 * dt * 0.14;
      b.velocity[0] *= this.damping;
      b.velocity[1] *= this.damping;
      b.velocity[2] *= this.damping;

      b.position[0] += b.velocity[0] * dt;
      b.position[1] += b.velocity[1] * dt;
      b.position[2] += b.velocity[2] * dt;

      const minY = b.halfExtents[1];
      if (b.position[1] < minY) {
        b.position[1] = minY;
        if (b.velocity[1] < 0) {
          b.velocity[1] = Math.abs(b.velocity[1]) < 8 ? 0 : -b.velocity[1] * this.restitution;
        }
        b.velocity[0] *= 0.88;
        b.velocity[2] *= 0.88;
        this.contacts += 1;
      }
    }

    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.fixed && b.fixed) continue;
        const dx = b.position[0] - a.position[0];
        const dy = b.position[1] - a.position[1];
        const dz = b.position[2] - a.position[2];
        const ox = a.halfExtents[0] + b.halfExtents[0] - Math.abs(dx);
        const oy = a.halfExtents[1] + b.halfExtents[1] - Math.abs(dy);
        const oz = a.halfExtents[2] + b.halfExtents[2] - Math.abs(dz);
        if (ox <= 0 || oy <= 0 || oz <= 0) continue;

        a.colliding = true;
        b.colliding = true;
        this.contacts += 1;

        const invA = a.fixed ? 0 : 1 / a.massKg;
        const invB = b.fixed ? 0 : 1 / b.massKg;
        const invSum = invA + invB;
        if (invSum === 0) continue;

        let axis: 0 | 1 | 2 = 1;
        let overlap = oy;
        let dir = dy >= 0 ? 1 : -1;
        if (ox < oy && ox < oz) {
          axis = 0;
          overlap = ox;
          dir = dx >= 0 ? 1 : -1;
        } else if (oz < oy && oz < ox) {
          axis = 2;
          overlap = oz;
          dir = dz >= 0 ? 1 : -1;
        }

        const corr = overlap * 0.85;
        a.position[axis] -= dir * corr * (invA / invSum);
        b.position[axis] += dir * corr * (invB / invSum);

        const rv = (b.velocity[axis] - a.velocity[axis]) * dir;
        if (rv < 0) {
          const jImp = (-(1 + this.restitution) * rv) / invSum;
          a.velocity[axis] -= dir * jImp * invA;
          b.velocity[axis] += dir * jImp * invB;
        }
      }
    }

    const out = new Map<string, [number, number, number]>();
    for (const b of list) {
      out.set(b.id, [b.position[0], b.position[1], b.position[2]]);
    }
    return out;
  }

  dispose(): void {
    if (this.world && typeof this.world.free === 'function') {
      try {
        this.world.free();
      } catch {
        // ignore double free
      }
    }
    this.world = null;
    this.rapierBodies.clear();
  }

  getTelemetry(): PhysicsStepTelemetry {
    let ke = 0;
    let pe = 0;
    for (const b of this.bodies.values()) {
      const vx = b.velocity[0] / 1000;
      const vy = b.velocity[1] / 1000;
      const vz = b.velocity[2] / 1000;
      ke += 0.5 * b.massKg * (vx * vx + vy * vy + vz * vz);
      pe += b.massKg * 9.81 * Math.max(0, b.position[1] / 1000);
    }
    const usingWasm = Boolean(this.world && this.rapier);
    return {
      engine: usingWasm ? 'rapier-wasm' : 'analytical-3d-fallback',
      simTimeSec: Number(this.simTime.toFixed(2)),
      activeContacts: this.contacts,
      kineticEnergyJ: Number(ke.toFixed(4)),
      potentialEnergyJ: Number(pe.toFixed(4)),
      note: usingWasm
        ? 'Rapier3D Wasm (@dimforge/rapier3d-compat) actif — 60 Hz SI'
        : 'Solveur rigide 3D analytique actif (initialisation Rapier3D Wasm en cours)',
    };
  }
}
