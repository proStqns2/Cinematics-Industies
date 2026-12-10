import React, { useEffect, useMemo, useRef, useState } from 'react';
import Matter from 'matter-js';
import * as THREE from 'three';
import cytoscape from 'cytoscape';
import { select as d3Select } from 'd3-selection';
import { zoom as d3Zoom, zoomIdentity } from 'd3-zoom';
import {
  Flame,
  Box,
  Share2,
  Calculator,
  ShieldCheck,
  FileCode2,
  RotateCcw,
  Plus,
  Zap,
  Copy,
  Download,
  Check,
  Sparkles,
  Play,
  Pause,
  AlertTriangle,
  CheckCircle2,
  ZoomIn,
  Layers,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type { NewtonFourBarResult } from '../../types/liveWorkers';
import type { LiveAndWorkersController } from '../../hooks/useLiveAndWorkers';
import { solveKinematics } from '../../engine/kinematicEngine';
import { workerPool } from '../../services/workerPool';
import {
  SAMPLE_GEMINI_VALID_JSON,
  generateValidatedMechaWithGenAI,
  validateGeminiProjectJson,
} from '../../schemas/geminiProjectSchema';
import {
  TEXT_DIAGRAM_OPTIONS,
  buildTextDiagram,
  type TextDiagramKind,
} from '../../engine/diagramTextExport';
import { MathFormula } from '../../utils/mathLatex';

type ArenaTab = 'matter' | 'three' | 'graph' | 'math' | 'zod' | 'export';

interface TechPlaygroundArenaProps {
  project: MechaProject;
  geminiConfig: GeminiConfig;
  controller: LiveAndWorkersController;
  onOpenApiModal: () => void;
  onNotify: (msg: string) => void;
}

const ARENA_TABS: Array<{
  id: ArenaTab;
  label: string;
  tech: string;
  mascot: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'matter', label: 'Crash-Test 2D', tech: 'Matter.js', mascot: '/agents/agent-simulateur.png', Icon: Flame },
  { id: 'three', label: 'Vue 3D Live', tech: 'Three.js', mascot: '/agents/agent-cinematique.png', Icon: Box },
  { id: 'graph', label: 'Graphe & Zoom', tech: 'Cytoscape + D3', mascot: '/agents/agent-liaisons.png', Icon: Share2 },
  { id: 'math', label: 'Newton-Raphson', tech: 'math.js + KaTeX', mascot: '/agents/agent-liaisons.png', Icon: Calculator },
  { id: 'zod', label: 'Détective JSON', tech: 'Zod + @google/genai', mascot: '/agents/agent-auditeur.png', Icon: ShieldCheck },
  { id: 'export', label: 'Exports Code', tech: 'Mermaid · PlantUML · Next.js', mascot: '/agents/agent-architecte.png', Icon: FileCode2 },
];

export const TechPlaygroundArena: React.FC<TechPlaygroundArenaProps> = ({
  project,
  geminiConfig,
  controller,
  onOpenApiModal,
  onNotify,
}) => {
  const [tab, setTab] = useState<ArenaTab>('matter');

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar with cute cropped pixel-art mascots */}
      <div className="rounded-3xl border border-emerald-400/30 bg-[#050e18]/86 p-3.5 shadow-[0_0_40px_-16px_rgba(0,245,212,0.35)] backdrop-blur-xl">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-300" />
            <span className="font-display text-sm font-bold text-white">
              Arcade Ingénierie — Stack Complète Interactive
            </span>
          </div>
          <div className="flex flex-wrap gap-1 font-mono text-[9px]">
            {[
              '@google/genai',
              'Zod',
              'Comlink',
              'Yjs',
              'pdfjs-dist',
              'math.js',
              'Matter.js',
              'Three.js',
              'KaTeX',
              'D3.js',
              'Cytoscape.js',
              'Mermaid / PlantUML',
            ].map((b) => (
              <span
                key={b}
                className="rounded-md border border-emerald-400/25 bg-emerald-950/50 px-1.5 py-0.5 text-emerald-200"
              >
                ✓ {b}
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {ARENA_TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`group flex items-center gap-2 rounded-2xl border p-2 text-left transition ${
                  active
                    ? 'border-emerald-400/80 bg-gradient-to-r from-emerald-500/20 via-[#00F5D4]/15 to-sky-500/15 text-white shadow-[0_0_22px_-6px_rgba(52,245,132,0.55)]'
                    : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                <img
                  src={t.mascot}
                  alt={t.label}
                  className={`h-9 w-9 shrink-0 rounded-lg object-cover ${
                    active ? 'agent-working-bounce' : 'group-hover:scale-105 transition'
                  }`}
                />
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-bold">{t.label}</div>
                  <div className="truncate font-mono text-[8.5px] text-emerald-300/90">{t.tech}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'matter' && (
        <MatterPhysicsPlayground
          project={project}
          onLog={(msg) => controller.pushLiveLog('physics', msg, 'simulateur')}
          onNotify={onNotify}
        />
      )}
      {tab === 'three' && <ThreeMechanismViewer project={project} />}
      {tab === 'graph' && <CytoscapeAndD3Lab project={project} />}
      {tab === 'math' && <MathNewtonSolverLab project={project} />}
      {tab === 'zod' && (
        <ZodGenAiSandbox
          geminiConfig={geminiConfig}
          onOpenApiModal={onOpenApiModal}
          onLog={(msg) => controller.pushLiveLog('gemini', msg, 'auditeur')}
          onNotify={onNotify}
        />
      )}
      {tab === 'export' && <DiagramExportPanel project={project} onNotify={onNotify} />}
    </div>
  );
};

/* ============================================================================
 * 1. MATTER.JS 2D RIGID-BODY PHYSICS ARENA
 * ========================================================================== */
const MatterPhysicsPlayground: React.FC<{
  project: MechaProject;
  onLog: (m: string) => void;
  onNotify: (m: string) => void;
}> = ({ project, onLog, onNotify }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Matter.Engine | null>(null);
  const [gravityY, setGravityY] = useState(1.0);
  const [bodyCount, setBodyCount] = useState(0);
  const [kineticEnergy, setKineticEnergy] = useState(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const populateMechanismBodies = (engine: Matter.Engine) => {
    const world = engine.world;
    Matter.Composite.clear(world, false);

    const W = 820;
    const H = 370;
    const walls = [
      Matter.Bodies.rectangle(W / 2, H + 20, W + 40, 44, { isStatic: true, render: { fillStyle: '#1e293b' }, label: 'Sol' }),
      Matter.Bodies.rectangle(-20, H / 2, 44, H + 40, { isStatic: true, label: 'Mur G' }),
      Matter.Bodies.rectangle(W + 20, H / 2, 44, H + 40, { isStatic: true, label: 'Mur D' }),
      Matter.Bodies.rectangle(W / 2, -20, W + 40, 44, { isStatic: true, label: 'Plafond' }),
    ];
    // Add two fun angled mechanical bumpers (butées élastiques)
    const bumperL = Matter.Bodies.rectangle(195, 290, 125, 14, { isStatic: true, angle: 0.32, restitution: 0.92, label: 'Butée G' });
    const bumperR = Matter.Bodies.rectangle(625, 290, 125, 14, { isStatic: true, angle: -0.32, restitution: 0.92, label: 'Butée D' });
    Matter.Composite.add(world, [...walls, bumperL, bumperR]);

    // Convert user's active mechanism solids into hinged rigid bodies!
    const created: Matter.Body[] = [];
    const nonGround = project.solids.filter((s) => !s.isGround);
    const list = nonGround.length > 0 ? nonGround : project.solids;
    const startX = W / 2 - ((list.length - 1) * 75) / 2;

    list.forEach((solid, idx) => {
      const x = startX + idx * 78;
      const y = 115 + (idx % 2) * 32;
      const b = Matter.Bodies.rectangle(x, y, 76, 22, {
        restitution: 0.65,
        friction: 0.12,
        frictionAir: 0.008,
        density: Math.max(0.001, (solid.massKg ?? 0.8) * 0.002),
        label: solid.id,
        plugin: { color: solid.color || '#00F5D4', shortName: solid.shortName || solid.id },
      });
      created.push(b);
      Matter.Composite.add(world, b);
    });

    // Anchor first solid like a physical pivot on the frame & link chain with pin constraints
    if (created.length > 0) {
      const anchor = Matter.Constraint.create({
        pointA: { x: created[0].position.x - 34, y: 95 },
        bodyB: created[0],
        pointB: { x: -34, y: 0 },
        stiffness: 0.95,
        length: 0,
      });
      Matter.Composite.add(world, anchor);
      for (let i = 0; i < created.length - 1; i++) {
        const pin = Matter.Constraint.create({
          bodyA: created[i],
          pointA: { x: 34, y: 0 },
          bodyB: created[i + 1],
          pointB: { x: -34, y: 0 },
          stiffness: 0.9,
          length: 4,
        });
        Matter.Composite.add(world, pin);
      }
      // Give an initial joyful rotational kick
      Matter.Body.setVelocity(created[created.length - 1], { x: 5.5, y: -3.2 });
    }

    // Add 3 playful rolling gears
    for (let g = 0; g < 3; g++) {
      const gear = Matter.Bodies.polygon(240 + g * 170, 58, 8, 17, {
        restitution: 0.82,
        friction: 0.08,
        label: `Z${g + 1}`,
        plugin: { color: g === 1 ? '#fbbf24' : '#34f584', isGear: true },
      });
      Matter.Composite.add(world, gear);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const engine = Matter.Engine.create({ gravity: { x: 0, y: gravityY, scale: 0.001 } });
    engineRef.current = engine;
    populateMechanismBodies(engine);

    let raf = 0;
    let frame = 0;
    const renderLoop = () => {
      if (!pausedRef.current) {
        Matter.Engine.update(engine, 1000 / 60);
      }
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      // Subtle blueprint grid
      ctx.fillStyle = '#050b14';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(0,245,212,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = 0; y < H; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }

      // Constraints (ISO pivot pins)
      for (const c of engine.world.constraints) {
        const ax = c.bodyA ? c.bodyA.position.x + (c.pointA?.x ?? 0) : (c.pointA?.x ?? 0);
        const ay = c.bodyA ? c.bodyA.position.y + (c.pointA?.y ?? 0) : (c.pointA?.y ?? 0);
        const bx = c.bodyB ? c.bodyB.position.x + (c.pointB?.x ?? 0) : (c.pointB?.x ?? 0);
        const by = c.bodyB ? c.bodyB.position.y + (c.pointB?.y ?? 0) : (c.pointB?.y ?? 0);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath(); ctx.arc(ax, ay, 4.5, 0, Math.PI * 2); ctx.fill();
      }

      // Bodies
      let ke = 0;
      const bodies = engine.world.bodies;
      for (const b of bodies) {
        if (!b.isStatic) {
          ke += 0.5 * b.mass * (b.velocity.x ** 2 + b.velocity.y ** 2);
        }
        const meta = (b.plugin ?? {}) as { color?: string; shortName?: string; isGear?: boolean };
        ctx.beginPath();
        b.vertices.forEach((v, i) => {
          if (i === 0) ctx.moveTo(v.x, v.y);
          else ctx.lineTo(v.x, v.y);
        });
        ctx.closePath();
        if (b.isStatic) {
          ctx.fillStyle = 'rgba(51, 65, 85, 0.85)';
          ctx.strokeStyle = '#34f584';
          ctx.lineWidth = 1.4;
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = `${meta.color || '#00F5D4'}33`;
          ctx.strokeStyle = meta.color || '#00F5D4';
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();

          if (meta.isGear) {
            ctx.beginPath();
            ctx.arc(b.position.x, b.position.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#050b14';
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.save();
            ctx.translate(b.position.x, b.position.y);
            ctx.rotate(b.angle);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(b.label, 0, 0);
            ctx.restore();
          }
        }
      }

      frame++;
      if (frame % 10 === 0) {
        setBodyCount(bodies.filter((b) => !b.isStatic).length);
        setKineticEnergy(Number(ke.toFixed(1)));
      }
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);
    return () => {
      cancelAnimationFrame(raf);
      Matter.Engine.clear(engine);
    };
  }, [project.id, project.solids.length]);

  useEffect(() => {
    if (engineRef.current) engineRef.current.gravity.y = gravityY;
  }, [gravityY]);

  const spawnGearAt = (x: number, y: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const palette = ['#00F5D4', '#34f584', '#fbbf24', '#38bdf8', '#f472b6', '#a78bfa'];
    const color = palette[Math.floor(Math.random() * palette.length)];
    const r = 12 + Math.random() * 11;
    const sides = Math.random() > 0.35 ? 8 : 6;
    const b = Matter.Bodies.polygon(x, y, sides, r, {
      restitution: 0.86,
      friction: 0.06,
      label: 'Z',
      plugin: { color, isGear: true },
    });
    Matter.Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.28);
    Matter.Composite.add(engine.world, b);
  };

  const triggerGearRain = () => {
    for (let i = 0; i < 8; i++) {
      spawnGearAt(140 + Math.random() * 540, 26 + Math.random() * 45);
    }
    onLog(`Pluie de 8 pignons lancée dans Matter.js sur « ${project.name} ».`);
  };

  const triggerCrashTest = () => {
    const engine = engineRef.current;
    if (!engine) return;
    for (const b of engine.world.bodies) {
      if (b.isStatic) continue;
      Matter.Body.setVelocity(b, {
        x: (Math.random() - 0.5) * 20,
        y: -8 - Math.random() * 10,
      });
    }
    onLog('Impulsion Crash-Test 2D appliquée à tous les solides !');
    onNotify('💥 Crash-Test Matter.js exécuté !');
  };

  return (
    <div className="rounded-3xl border border-rose-400/30 bg-[#060f1d]/88 p-4 backdrop-blur-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <img src="/agents/agent-simulateur.png" alt="Simulateur" className="h-9 w-9 rounded-lg object-cover" />
          <div>
            <h3 className="text-sm font-bold text-white">
              Arène Dynamique 2D · <span className="text-rose-300">Matter.js</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Cliquez n’importe où dans le canvas pour lâcher un pignon ! Vos solides ({project.solids.length}) sont articulés avec contacts &amp; butées élastiques.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-[#00F5D4]">
            {bodyCount} corps · E_c = {kineticEnergy} J
          </span>
          <label className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-300">
            g={gravityY.toFixed(1)}
            <input
              type="range"
              min={-0.6}
              max={2.2}
              step={0.1}
              value={gravityY}
              onChange={(e) => setGravityY(Number(e.target.value))}
              className="w-16 accent-rose-400"
            />
          </label>
          <button
            type="button"
            onClick={triggerGearRain}
            className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 font-bold text-emerald-200 hover:bg-emerald-500/25"
          >
            <Plus className="h-3.5 w-3.5" /> Pluie Pignons
          </button>
          <button
            type="button"
            onClick={triggerCrashTest}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-rose-500 to-amber-400 px-2.5 py-1 font-bold text-slate-950 hover:brightness-110"
          >
            <Zap className="h-3.5 w-3.5" /> Crash-Test !
          </button>
          <button
            type="button"
            onClick={() => setPaused((v) => !v)}
            className="rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-slate-200 hover:text-white"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => engineRef.current && populateMechanismBodies(engineRef.current)}
            className="rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-slate-200 hover:text-white"
            title="Réinitialiser la scène"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={820}
        height={370}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * e.currentTarget.width;
          const y = ((e.clientY - rect.top) / rect.height) * e.currentTarget.height;
          spawnGearAt(x, y);
        }}
        className="w-full cursor-crosshair rounded-2xl border border-slate-800 shadow-inner"
      />
    </div>
  );
};

/* ============================================================================
 * 2. THREE.JS INTERACTIVE 3D MECHANISM & COORDINATE FRAMES VIEWER
 * ========================================================================== */
const ThreeMechanismViewer: React.FC<{ project: MechaProject }> = ({ project }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [wireframe, setWireframe] = useState(false);
  const [doomLighting, setDoomLighting] = useState(true);
  const [animateMotion, setAnimateMotion] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  const optsRef = useRef({ wireframe, doomLighting, animateMotion });
  optsRef.current = { wireframe, doomLighting, animateMotion };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError('WebGL indisponible dans ce navigateur.');
      return;
    }

    const W = host.clientWidth || 780;
    const H = 370;
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, W / H, 0.1, 2000);

    // Coordinate Axes + Grid + Arcane floor ring
    const grid = new THREE.GridHelper(320, 16, 0x34f584, 0x1e293b);
    grid.position.y = -75;
    scene.add(grid);
    const axes = new THREE.AxesHelper(110);
    scene.add(axes);

    const ringGeo = new THREE.RingGeometry(118, 124, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x34f584,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.28,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -74.5;
    scene.add(ring);

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    const keyLight = new THREE.PointLight(0x34f584, 18000, 900);
    keyLight.position.set(120, 140, 140);
    const rimLight = new THREE.PointLight(0xfbbf24, 12000, 900);
    rimLight.position.set(-140, 90, -100);
    scene.add(ambient, keyLight, rimLight);

    const mechGroup = new THREE.Group();
    scene.add(mechGroup);

    const solidColor = new Map(project.solids.map((s) => [s.id, s.color || '#00F5D4']));
    const jointMeshes: Array<{ id: string; mesh: THREE.Mesh; axisArrow: THREE.Mesh }> = [];
    const linkMeshes: THREE.Mesh[] = [];

    const snap0 = solveKinematics(project, project.kinematics.inputParam.defaultValue);
    for (const j of snap0.joints) {
      const geo =
        j.type === 'rotule' || j.type === 'ponctuelle'
          ? new THREE.SphereGeometry(8.5, 18, 18)
          : j.type === 'glissiere'
            ? new THREE.BoxGeometry(18, 11, 11)
            : new THREE.CylinderGeometry(6.5, 6.5, 18, 18);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(j.type === 'pivot' ? '#00F5D4' : j.type === 'glissiere' ? '#fbbf24' : '#38bdf8'),
        emissive: new THREE.Color('#0a2f2a'),
        metalness: 0.45,
        roughness: 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      if (j.type === 'pivot' || j.type === 'helicoidale') mesh.rotation.x = Math.PI / 2;

      const axGeo = new THREE.CylinderGeometry(1.1, 1.1, 34, 8);
      const axMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 });
      const axisArrow = new THREE.Mesh(axGeo, axMat);
      axisArrow.rotation.x = Math.PI / 2;
      mesh.add(axisArrow);

      mechGroup.add(mesh);
      jointMeshes.push({ id: j.id, mesh, axisArrow });
    }

    // Build cylinder connectors for segments
    const segCount = Math.max(snap0.segments.length, Math.max(0, snap0.joints.length - 1));
    for (let i = 0; i < segCount; i++) {
      const sid = snap0.segments[i]?.solidId;
      const col = (sid && solidColor.get(sid)) || '#34f584';
      const geo = new THREE.CylinderGeometry(3.6, 3.6, 1, 12);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(col),
        metalness: 0.5,
        roughness: 0.3,
      });
      const m = new THREE.Mesh(geo, mat);
      mechGroup.add(m);
      linkMeshes.push(m);
    }

    // Simple smooth orbit via pointer drag
    let yaw = 0.55;
    let pitch = 0.34;
    let dist = 290;
    let dragging = false;
    let px = 0;
    let py = 0;
    const onDown = (e: PointerEvent) => { dragging = true; px = e.clientX; py = e.clientY; };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      yaw -= (e.clientX - px) * 0.008;
      pitch = Math.max(-1.1, Math.min(1.2, pitch + (e.clientY - py) * 0.007));
      px = e.clientX;
      py = e.clientY;
    };
    const onUp = () => { dragging = false; };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      dist = Math.max(120, Math.min(540, dist + e.deltaY * 0.25));
    };
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const { min, max } = project.kinematics.inputParam;
    const span = max === min ? 360 : max - min;
    let t = 0;
    let raf = 0;
    const upVec = new THREE.Vector3(0, 1, 0);

    const animate = () => {
      const { wireframe: wf, doomLighting: dl, animateMotion: am } = optsRef.current;
      if (am) t += 0.012;
      keyLight.color.setHex(dl ? 0x34f584 : 0x38bdf8);
      rimLight.color.setHex(dl ? 0xfbbf24 : 0xa78bfa);
      ring.rotation.z += 0.004;

      const u = 0.5 * (1 - Math.cos(t));
      const q = min + u * span;
      const snap = solveKinematics(project, q);
      const jById = new Map(snap.joints.map((j) => [j.id, j]));

      for (const jm of jointMeshes) {
        const j = jById.get(jm.id);
        if (j) jm.mesh.position.set(j.pos.x, j.pos.y, j.pos.z);
        (jm.mesh.material as THREE.MeshStandardMaterial).wireframe = wf;
      }

      const pairs: Array<{ from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number } }> =
        snap.segments.length > 0
          ? snap.segments.map((s) => ({ from: s.p1, to: s.p2 }))
          : snap.joints.slice(0, -1).map((j, i) => ({ from: j.pos, to: snap.joints[i + 1].pos }));

      linkMeshes.forEach((lm, idx) => {
        const pair = pairs[idx];
        (lm.material as THREE.MeshStandardMaterial).wireframe = wf;
        if (!pair) { lm.visible = false; return; }
        const a = new THREE.Vector3(pair.from.x, pair.from.y, pair.from.z);
        const b = new THREE.Vector3(pair.to.x, pair.to.y, pair.to.z);
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        if (len < 0.5) { lm.visible = false; return; }
        lm.visible = true;
        lm.position.copy(a).addScaledVector(dir, 0.5);
        lm.scale.set(1, len, 1);
        lm.quaternion.setFromUnitVectors(upVec, dir.normalize());
      });

      if (!dragging && am) yaw += 0.002;
      camera.position.set(
        Math.cos(pitch) * Math.sin(yaw) * dist,
        Math.sin(pitch) * dist + 10,
        Math.cos(pitch) * Math.cos(yaw) * dist
      );
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, [project]);

  return (
    <div className="rounded-3xl border border-emerald-400/30 bg-[#060f1d]/88 p-4 backdrop-blur-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <img src="/agents/agent-cinematique.png" alt="Cinématique" className="h-9 w-9 rounded-lg object-cover" />
          <div>
            <h3 className="text-sm font-bold text-white">
              Scène 3D Interactive des Solides &amp; Repères · <span className="text-[#00F5D4]">Three.js</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Glissez pour orbiter, molette pour zoomer. Repère XYZ (R/V/B) + anneau runique + liaisons ISO animées en direct.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setAnimateMotion((v) => !v)}
            className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 font-semibold text-white hover:border-[#00F5D4]"
          >
            {animateMotion ? '⏸ Pause' : '▶ Animer'}
          </button>
          <button
            type="button"
            onClick={() => setDoomLighting((v) => !v)}
            className={`rounded-xl border px-2.5 py-1 font-semibold ${
              doomLighting
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-sky-400/50 bg-sky-500/15 text-sky-200'
            }`}
          >
            {doomLighting ? '✨ Éclairage Doom' : '💠 Éclairage Studio'}
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`rounded-xl border px-2.5 py-1 font-semibold ${
              wireframe
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            Fil de fer
          </button>
        </div>
      </div>

      {webglError ? (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-950/30 p-8 text-center text-xs text-amber-200">
          {webglError}
        </div>
      ) : (
        <div
          ref={hostRef}
          className="h-[370px] w-full cursor-grab overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-[#040c14] to-[#02060c] active:cursor-grabbing"
        />
      )}
    </div>
  );
};

/* ============================================================================
 * 3. CYTOSCAPE.JS INTERACTIVE GRAPH + D3-ZOOM BLUEPRINT SCHEMATIC
 * ========================================================================== */
const CytoscapeAndD3Lab: React.FC<{ project: MechaProject }> = ({ project }) => {
  const cyHostRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const d3SvgRef = useRef<SVGSVGElement>(null);
  const d3GroupRef = useRef<SVGGElement>(null);
  const [graphMode, setGraphMode] = useState<'joints' | 'ibd'>('joints');
  const [layoutName, setLayoutName] = useState<'cose' | 'circle' | 'breadthfirst' | 'grid'>('cose');
  const [selectedInfo, setSelectedInfo] = useState<string>('Cliquez un nœud ou une arête pour l’inspecter.');
  const [zoomK, setZoomK] = useState(1);

  useEffect(() => {
    if (typeof window === 'undefined' || !cyHostRef.current) return;
    const elements: cytoscape.ElementDefinition[] = [];

    if (graphMode === 'joints') {
      for (const s of project.solids) {
        elements.push({
          data: {
            id: s.id,
            label: `${s.id}\n${s.shortName || s.name}`,
            color: s.isGround ? '#334155' : s.color || '#00F5D4',
            info: `Solide ${s.id} — ${s.name} (${s.material || 'Matériau std'}, ${s.isGround ? 'Bâti R₀' : 'Mobile'})`,
          },
        });
      }
      for (const j of project.joints) {
        elements.push({
          data: {
            id: j.id,
            source: j.solid1,
            target: j.solid2,
            label: `${j.id} · ${j.type} (${j.ddl} ddl)`,
            info: `Liaison ${j.id} (${j.centerLabel}) : ${j.type} axe ${j.axis}, ${j.ddl} DDL entre ${j.solid1} et ${j.solid2}`,
          },
        });
      }
    } else {
      for (const p of project.ibd.parts) {
        elements.push({
          data: {
            id: p.id,
            label: `${p.name}\n[${p.chainRole}]`,
            color: p.chain === 'energie' ? '#fbbf24' : '#38bdf8',
            info: `Part IBD ${p.name} : ${p.typeName} (${p.chain} · ${p.chainRole})`,
          },
        });
      }
      for (const c of project.ibd.connectors) {
        elements.push({
          data: {
            id: c.id,
            source: c.fromPartId,
            target: c.toPartId,
            label: `${c.nature.toUpperCase()} · ${c.label}`,
            info: `Connecteur ${c.label} (${c.nature}) — ${c.subType}`,
          },
        });
      }
    }

    const cy = cytoscape({
      container: cyHostRef.current,
      elements,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'text-wrap': 'wrap',
            'text-valign': 'center',
            'text-halign': 'center',
            'font-size': '10px',
            'font-weight': 'bold',
            color: '#f8fafc',
            'background-color': '#0b182a',
            'border-width': 2.5,
            'border-color': 'data(color)',
            width: 68,
            height: 44,
            shape: 'round-rectangle',
          },
        },
        {
          selector: 'edge',
          style: {
            label: 'data(label)',
            'font-size': '8.5px',
            color: '#a7f3d0',
            'text-background-color': '#050c16',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            'curve-style': 'bezier',
            width: 2.2,
            'line-color': '#38bdf8',
            'target-arrow-color': '#38bdf8',
            'target-arrow-shape': graphMode === 'ibd' ? 'triangle' : 'none',
          },
        },
        {
          selector: ':selected',
          style: { 'border-color': '#fbbf24', 'line-color': '#fbbf24', width: 3.5 },
        },
      ],
      layout: { name: layoutName, padding: 28, animate: true },
    });

    cy.on('tap', 'node, edge', (ev) => {
      setSelectedInfo(String(ev.target.data('info') || ''));
    });
    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [project, graphMode, layoutName]);

  // D3-Zoom SVG schematic panel
  const zoomBehaviorRef = useRef<ReturnType<typeof d3Zoom<SVGSVGElement, unknown>> | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !d3SvgRef.current || !d3GroupRef.current) return;
    const svg = d3Select(d3SvgRef.current);
    const g = d3Select(d3GroupRef.current);
    const zb = d3Zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.4, 4.5])
      .on('zoom', (event) => {
        g.attr('transform', event.transform.toString());
        setZoomK(Number(event.transform.k.toFixed(2)));
      });
    zoomBehaviorRef.current = zb;
    svg.call(zb);
    svg.call(zb.transform, zoomIdentity.translate(185, 145).scale(0.95));
  }, [project.id]);

  const snap = useMemo(
    () => solveKinematics(project, project.kinematics.inputParam.defaultValue),
    [project]
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Cytoscape Interactive Graph */}
      <div className="rounded-3xl border border-sky-400/30 bg-[#060f1d]/88 p-4 backdrop-blur-xl lg:col-span-7">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-sky-300" />
            <h3 className="text-xs font-bold text-white">
              Graphe Nodal Interactif · <span className="text-sky-300">Cytoscape.js</span>
            </h3>
          </div>
          <div className="flex flex-wrap gap-1 text-[10px]">
            <button
              type="button"
              onClick={() => setGraphMode('joints')}
              className={`rounded-lg px-2 py-1 font-bold ${
                graphMode === 'joints' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900 text-slate-300'
              }`}
            >
              Liaisons
            </button>
            <button
              type="button"
              onClick={() => setGraphMode('ibd')}
              className={`rounded-lg px-2 py-1 font-bold ${
                graphMode === 'ibd' ? 'bg-emerald-400 text-slate-950' : 'bg-slate-900 text-slate-300'
              }`}
            >
              SysML IBD
            </button>
            <select
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value as typeof layoutName)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-cyan-200"
            >
              <option value="cose">Force (CoSE)</option>
              <option value="circle">Cercle</option>
              <option value="breadthfirst">Hiérarchique</option>
              <option value="grid">Grille</option>
            </select>
          </div>
        </div>
        <div
          ref={cyHostRef}
          className="h-[300px] w-full rounded-2xl border border-slate-800 bg-[#040a14]"
        />
        <div className="mt-2 rounded-xl bg-slate-950/80 px-3 py-1.5 font-mono text-[10px] text-cyan-200">
          {selectedInfo}
        </div>
      </div>

      {/* D3-Zoom SVG Blueprint */}
      <div className="rounded-3xl border border-cyan-400/30 bg-[#060f1d]/88 p-4 backdrop-blur-xl lg:col-span-5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ZoomIn className="h-4 w-4 text-[#00F5D4]" />
            <h3 className="text-xs font-bold text-white">
              Plan SVG · <span className="text-[#00F5D4]">D3.js Zoom/Pan</span>
            </h3>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px]">
            <span className="text-emerald-300">{zoomK}×</span>
            <button
              type="button"
              onClick={() => {
                if (d3SvgRef.current && zoomBehaviorRef.current) {
                  d3Select(d3SvgRef.current).call(
                    zoomBehaviorRef.current.transform,
                    zoomIdentity.translate(185, 145).scale(0.95)
                  );
                }
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300 hover:text-white"
            >
              Reset
            </button>
          </div>
        </div>
        <svg
          ref={d3SvgRef}
          viewBox="0 0 370 300"
          className="h-[300px] w-full cursor-move rounded-2xl border border-slate-800 bg-[#040b14]"
        >
          <g ref={d3GroupRef}>
            <line x1="-300" y1="0" x2="300" y2="0" stroke="rgba(148,163,184,0.2)" strokeDasharray="4 4" />
            <line x1="0" y1="-300" x2="0" y2="300" stroke="rgba(148,163,184,0.2)" strokeDasharray="4 4" />
            {snap.segments.map((s, idx) => {
              const col = project.solids.find((so) => so.id === s.solidId)?.color || '#00F5D4';
              return (
                <line
                  key={idx}
                  x1={s.p1.x}
                  y1={-s.p1.y}
                  x2={s.p2.x}
                  y2={-s.p2.y}
                  stroke={col}
                  strokeWidth={3.2}
                  strokeLinecap="round"
                />
              );
            })}
            {snap.joints.map((j) => (
              <g key={j.id} transform={`translate(${j.pos.x}, ${-j.pos.y})`}>
                <circle r={6.5} fill="#071222" stroke="#fbbf24" strokeWidth={2} />
                <text y={-10} textAnchor="middle" fill="#e2e8f0" fontSize={9} fontFamily="monospace">
                  {j.label || j.id}
                </text>
              </g>
            ))}
          </g>
        </svg>
        <div className="mt-2 font-mono text-[10px] text-slate-400">
          Molette = zoom (0.4× → 4.5×) · Glisser = panoramique vectoriel fluide d3-zoom.
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. MATH.JS + NEWTON-RAPHSON CLOSED-LOOP SOLVER + KATEX
 * ========================================================================== */
const MathNewtonSolverLab: React.FC<{ project: MechaProject }> = ({ project }) => {
  const [l0, setL0] = useState(140);
  const [l1, setL1] = useState(50);
  const [l2, setL2] = useState(125);
  const [l3, setL3] = useState(95);
  const [theta2, setTheta2] = useState(42);
  const [nrRes, setNrRes] = useState<NewtonFourBarResult | null>(null);

  const [expr, setExpr] = useState('det([[2, -1, 0], [-1, 2, -1], [0, -1, 2]])');
  const [exprOut, setExprOut] = useState<{ ok: boolean; formatted: string; latex?: string; error?: string } | null>(
    null
  );

  useEffect(() => {
    void workerPool
      .solveFourBarNewton({ l0, l1, l2, l3, theta2Deg: theta2 })
      .then(setNrRes);
  }, [l0, l1, l2, l3, theta2]);

  const runExpr = async (candidate?: string) => {
    const target = candidate ?? expr;
    const scope = {
      N: project.solids.length,
      L: project.joints.length,
      l0,
      l1,
      l2,
      l3,
      theta2,
    };
    const r = await workerPool.evaluateMath(target, scope);
    setExprOut(r);
  };

  useEffect(() => {
    void runExpr(expr);
  }, []);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Newton-Raphson 4-bar loop closure */}
      <div className="space-y-3 rounded-3xl border border-cyan-400/30 bg-[#060f1d]/88 p-5 backdrop-blur-xl lg:col-span-7">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              Solveur Newton-Raphson (Chaîne fermée 4R) · <span className="text-[#00F5D4]">math.js + Worker</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Résolution off-thread du système non-linéaire + rapports de vitesses <code className="text-cyan-300">ω₃/ω₂</code>, <code className="text-cyan-300">ω₄/ω₂</code> par décomposition LU.
            </p>
          </div>
          {nrRes && (
            <span
              className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold ${
                nrRes.converged
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50'
                  : 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50'
              }`}
            >
              {nrRes.converged ? `✓ ${nrRes.iterations} itér.` : 'Non convergé'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 font-mono text-[10px]">
          {[
            ['L₀ (bâti)', l0, 60, 240, setL0],
            ['L₁ (maniv.)', l1, 15, 110, setL1],
            ['L₂ (bielle)', l2, 40, 220, setL2],
            ['L₃ (balanc.)', l3, 40, 200, setL3],
            ['θ₂ (°)', theta2, 0, 360, setTheta2],
          ].map(([lbl, val, min, max, setter]) => (
            <label key={lbl as string} className="rounded-xl border border-slate-800 bg-slate-950/80 p-2 text-slate-300">
              <div className="flex justify-between">
                <span>{lbl as string}</span>
                <strong className="text-[#00F5D4]">{val as number}</strong>
              </div>
              <input
                type="range"
                min={min as number}
                max={max as number}
                value={val as number}
                onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#00F5D4]"
              />
            </label>
          ))}
        </div>

        {nrRes && (
          <>
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/90 p-3 text-center">
              <MathFormula latex={nrRes.equationLatex} displayMode />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono text-[10px]">
              <div className="rounded-xl bg-slate-950/85 p-2 text-center">
                <div className="text-slate-400">θ₃</div>
                <div className="text-sm font-bold text-[#00F5D4]">{nrRes.theta3Deg}°</div>
              </div>
              <div className="rounded-xl bg-slate-950/85 p-2 text-center">
                <div className="text-slate-400">θ₄</div>
                <div className="text-sm font-bold text-amber-300">{nrRes.theta4Deg}°</div>
              </div>
              <div className="rounded-xl bg-slate-950/85 p-2 text-center">
                <div className="text-slate-400">ω₃ / ω₂</div>
                <div className="text-sm font-bold text-sky-300">{nrRes.omega3Ratio}</div>
              </div>
              <div className="rounded-xl bg-slate-950/85 p-2 text-center">
                <div className="text-slate-400">ω₄ / ω₂</div>
                <div className="text-sm font-bold text-violet-300">{nrRes.omega4Ratio}</div>
              </div>
              <div className="rounded-xl bg-slate-950/85 p-2 text-center">
                <div className="text-slate-400">Angle trans. μ</div>
                <div className="text-sm font-bold text-emerald-300">{nrRes.transmissionAngleDeg}°</div>
              </div>
            </div>

            <div className="max-h-[120px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75 font-mono text-[10px]">
              <table className="w-full text-left">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-2.5 py-1">Itér</th>
                    <th className="px-2.5 py-1">Résidu ||F||</th>
                    <th className="px-2.5 py-1">θ₃ (°)</th>
                    <th className="px-2.5 py-1">θ₄ (°)</th>
                  </tr>
                </thead>
                <tbody>
                  {nrRes.history.map((h) => (
                    <tr key={h.iter} className="border-b border-slate-900 text-slate-200">
                      <td className="px-2.5 py-0.5 text-cyan-300">#{h.iter}</td>
                      <td className="px-2.5 py-0.5 text-emerald-300">{h.residual}</td>
                      <td className="px-2.5 py-0.5">{h.theta3Deg}</td>
                      <td className="px-2.5 py-0.5">{h.theta4Deg}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Interactive math.js Matrix & Vector Console */}
      <div className="space-y-3 rounded-3xl border border-violet-400/30 bg-[#060f1d]/88 p-5 backdrop-blur-xl lg:col-span-5">
        <h3 className="text-sm font-bold text-white">
          Console Matricielle · <span className="text-violet-300">math.js + KaTeX</span>
        </h3>
        <p className="text-[11px] text-slate-400">
          Variables injectées : <code className="text-cyan-300">N={project.solids.length}, L={project.joints.length}, l0, l1, l2, l3, theta2</code>.
        </p>
        <div className="flex flex-wrap gap-1">
          {[
            'det([[2, -1, 0], [-1, 2, -1], [0, -1, 2]])',
            'cross([0, 0, 12], [0.05, 0.08, 0])',
            'inv([[4, 1], [2, 3]])',
            'sqrt(l1^2 + l2^2 - 2*l1*l2*cos(theta2 deg))',
            'L - N + 1',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setExpr(preset);
                void runExpr(preset);
              }}
              className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-0.5 font-mono text-[9px] text-slate-300 hover:border-violet-400 hover:text-white"
            >
              {preset.slice(0, 26)}{preset.length > 26 ? '…' : ''}
            </button>
          ))}
        </div>
        <textarea
          rows={3}
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 font-mono text-xs text-cyan-200 focus:border-violet-400 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void runExpr()}
          className="w-full rounded-xl bg-gradient-to-r from-violet-500 to-sky-400 px-3 py-2 text-xs font-bold text-slate-950 hover:brightness-110"
        >
          Évaluer dans kinematics.worker.ts
        </button>

        {exprOut && (
          <div
            className={`rounded-2xl border p-3 font-mono text-xs ${
              exprOut.ok
                ? 'border-emerald-400/40 bg-emerald-950/30 text-emerald-200'
                : 'border-rose-400/40 bg-rose-950/30 text-rose-200'
            }`}
          >
            {exprOut.ok ? (
              <div className="space-y-2">
                <div className="text-[10px] uppercase text-emerald-400">Résultat :</div>
                <div className="break-all text-sm font-bold text-white">{exprOut.formatted}</div>
                {exprOut.latex && (
                  <div className="overflow-x-auto border-t border-emerald-500/20 pt-2">
                    <MathFormula latex={exprOut.latex} />
                  </div>
                )}
              </div>
            ) : (
              <div>Erreur : {exprOut.error}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. ZOD + @GOOGLE/GENAI DETECTIVE SANDBOX
 * ========================================================================== */
const ZodGenAiSandbox: React.FC<{
  geminiConfig: GeminiConfig;
  onOpenApiModal: () => void;
  onLog: (m: string) => void;
  onNotify: (m: string) => void;
}> = ({ geminiConfig, onOpenApiModal, onLog, onNotify }) => {
  const [jsonText, setJsonText] = useState(SAMPLE_GEMINI_VALID_JSON);
  const [aiPrompt, setAiPrompt] = useState('Mécanisme bielle-manivelle compact pour compresseur pneumatique');
  const [loadingAi, setLoadingAi] = useState(false);

  const report = useMemo(() => validateGeminiProjectJson(jsonText), [jsonText]);

  const injectBug = () => {
    setJsonText(
      JSON.stringify(
        {
          name: 'OK',
          solids: [
            { id: 'BAD_ID', name: 'A', color: 'vert', isGround: false, role: 'x' },
          ],
          joints: [
            { id: 'L01', name: 'Pivot cassé', type: 'pivot', solid1: 'S0', solid2: 'S0', centerLabel: 'O', position: { x: 0, y: 0, z: 0 }, axis: 'z' },
          ],
        },
        null,
        2
      )
    );
    onLog('Test négatif Zod injecté : l’Auditeur SysML vérifie les erreurs.');
  };

  const handleCallSdk = async () => {
    if (!geminiConfig.apiKey.trim()) {
      onOpenApiModal();
      return;
    }
    setLoadingAi(true);
    try {
      const { rawText, validation, modelUsed } = await generateValidatedMechaWithGenAI({
        apiKey: geminiConfig.apiKey.trim(),
        model: geminiConfig.model,
        prompt: aiPrompt,
      });
      setJsonText(rawText);
      onLog(
        `Appel @google/genai (${modelUsed}) terminé — validation Zod : ${validation.ok ? 'OK ✓' : `${validation.issues.length} erreur(s)`}.`
      );
      onNotify(
        validation.ok
          ? `JSON Gemini validé 100 % par Zod (${validation.stats.solids}S · ${validation.stats.joints}L) !`
          : `JSON reçu mais ${validation.issues.length} point(s) signalés par Zod.`
      );
    } catch (err) {
      onNotify(`Erreur @google/genai : ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="space-y-3 rounded-3xl border border-violet-400/30 bg-[#060f1d]/88 p-4 backdrop-blur-xl lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-white">
            Sortie JSON structurée · <span className="text-violet-300">@google/genai + Zod</span>
          </h3>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <button
              type="button"
              onClick={() => setJsonText(SAMPLE_GEMINI_VALID_JSON)}
              className="rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2 py-1 font-bold text-emerald-200"
            >
              Exemple valide ✓
            </button>
            <button
              type="button"
              onClick={injectBug}
              className="rounded-lg border border-rose-400/45 bg-rose-500/15 px-2 py-1 font-bold text-rose-200"
            >
              Injecter erreurs ✗
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            className="min-w-[200px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-violet-400 focus:outline-none"
          />
          <button
            type="button"
            disabled={loadingAi}
            onClick={() => void handleCallSdk()}
            className="rounded-xl bg-gradient-to-r from-fuchsia-500 to-violet-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-60"
          >
            {loadingAi
              ? 'Appel Gemini…'
              : geminiConfig.apiKey.trim()
                ? 'Générer via @google/genai'
                : '🔑 Connecter clé Gemini'}
          </button>
        </div>

        <textarea
          rows={14}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          spellCheck={false}
          className="w-full rounded-2xl border border-slate-800 bg-[#030812] p-3 font-mono text-[11px] leading-relaxed text-cyan-100 focus:border-violet-400 focus:outline-none"
        />
      </div>

      {/* Cute Detective Auditeur Robot Verdict */}
      <div className="flex flex-col justify-between rounded-3xl border border-violet-400/35 bg-[#060f1d]/88 p-5 backdrop-blur-xl lg:col-span-5">
        <div>
          <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
            <img
              src="/agents/agent-auditeur.png"
              alt="Auditeur SysML"
              className={`h-16 w-24 rounded-xl object-contain ${report.ok ? 'agent-idle-float' : 'agent-working-bounce'}`}
            />
            <div>
              <div className="flex items-center gap-1.5">
                {report.ok ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-xs font-extrabold text-emerald-300 ring-1 ring-emerald-400/50">
                    <CheckCircle2 className="h-3.5 w-3.5" /> ZOD OK ✓
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 font-mono text-xs font-extrabold text-rose-300 ring-1 ring-rose-400/50">
                    <AlertTriangle className="h-3.5 w-3.5" /> ZOD KO ({report.issues.length})
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-300">
                {report.ok
                  ? 'Le schéma JSON Gemini est 100 % conforme et prêt à entrer dans l’éditeur ISO 3952.'
                  : 'Injection bloquée ! Corrigez les champs détectés ci-dessous.'}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-1.5 text-center font-mono text-[10px]">
            <div className="rounded-xl bg-slate-950/80 p-2">
              <div className="text-slate-500">Solides</div>
              <div className="text-sm font-bold text-[#00F5D4]">{report.stats.solids}</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 p-2">
              <div className="text-slate-500">Liaisons</div>
              <div className="text-sm font-bold text-amber-300">{report.stats.joints}</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 p-2">
              <div className="text-slate-500">REQ</div>
              <div className="text-sm font-bold text-violet-300">{report.stats.requirements}</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 p-2">
              <div className="text-slate-500">BDD</div>
              <div className="text-sm font-bold text-emerald-300">{report.stats.bddBlocks}</div>
            </div>
          </div>

          <div className="mt-3 max-h-[210px] space-y-1.5 overflow-y-auto pr-0.5">
            {report.ok ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 font-mono text-[10px] text-emerald-200">
                ✓ Format S0..Sn vérifié · ✓ Bâti fixe présent · ✓ Liaisons solid1≠solid2 · ✓ Références croisées valides · ✓ Coordonnées finies
              </div>
            ) : (
              report.issues.map((iss, i) => (
                <div
                  key={`${iss.path}-${i}`}
                  className="rounded-xl border border-rose-500/35 bg-rose-950/25 px-3 py-2 font-mono text-[10px]"
                >
                  <div className="font-bold text-rose-300">{iss.path}</div>
                  <div className="text-slate-200">{iss.message}</div>
                </div>
              ))
            )}
          </div>
        </div>
        <div className="mt-3 font-mono text-[9px] text-slate-500">
          Module : <code>src/schemas/geminiProjectSchema.ts</code> · Vérifié à {report.stats.checkedAt}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. MERMAID.JS / PLANTUML / MARKDOWN + NEXT.JS APP ROUTER EXPORTER
 * ========================================================================== */
const DiagramExportPanel: React.FC<{
  project: MechaProject;
  onNotify: (m: string) => void;
}> = ({ project, onNotify }) => {
  const [kind, setKind] = useState<TextDiagramKind>('mermaid_joints');
  const [copied, setCopied] = useState(false);

  const meta = TEXT_DIAGRAM_OPTIONS.find((o) => o.id === kind) ?? TEXT_DIAGRAM_OPTIONS[0];
  const output = useMemo(() => buildTextDiagram(project, kind), [project, kind]);

  const handleCopy = () => {
    try {
      void navigator.clipboard.writeText(output);
      setCopied(true);
      onNotify(`${meta.engine} (${meta.label}) copié dans le presse-papiers !`);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id}-${kind}.${meta.ext}`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Fichier ${project.id}-${kind}.${meta.ext} téléchargé !`);
  };

  return (
    <div className="rounded-3xl border border-emerald-400/30 bg-[#060f1d]/88 p-5 backdrop-blur-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <img src="/agents/agent-architecte.png" alt="Architecte SysML" className="h-9 w-9 rounded-lg object-cover" />
          <div>
            <h3 className="text-sm font-bold text-white">
              Export Textuel · <span className="text-emerald-300">Mermaid.js · PlantUML · Markdown/LaTeX · Next.js App Router</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Généré instantanément depuis votre projet actif « {project.name} » pour rapports, wikis GitHub, Overleaf ou déploiement Next.js.
            </p>
          </div>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
            Copier
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-emerald-400 to-[#00F5D4] px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" /> .{meta.ext}
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {TEXT_DIAGRAM_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setKind(opt.id)}
            className={`rounded-xl border px-2.5 py-1 text-[10.5px] font-semibold transition ${
              kind === opt.id
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                : 'border-slate-800 bg-slate-950/75 text-slate-400 hover:border-slate-600 hover:text-white'
            }`}
          >
            <span className="font-mono text-[8.5px] opacity-75">{opt.engine}:</span> {opt.label}
          </button>
        ))}
      </div>

      <pre className="max-h-[340px] overflow-auto rounded-2xl border border-slate-800 bg-[#030812] p-4 font-mono text-[11px] leading-relaxed text-emerald-100">
        {output}
      </pre>
    </div>
  );
};
