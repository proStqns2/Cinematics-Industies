import React, { useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import { Box, Cpu, Layers3 } from 'lucide-react';
import type { ThreeEvent } from '@react-three/fiber';
import {
  buildFcBox,
  buildFcCylinder,
  buildFcSphere,
  buildFcCone,
  buildFcTorus,
  buildFcPrism,
  buildFcWedge,
} from '../../premium/si-cad/cadGeometryBuilder';

/* Atelier technique inspiré de FreeCAD (src/Mod/Part) — moteur géométrique SI-CAD.
 * Chaque primitive porte les paramètres canoniques FreeCAD (Box L/W/H, Cylindre
 * Radius/Height/Angle, Sphère Radius/Angle, Cône Radius1/Radius2/Height, Tore
 * Radius1/Radius2/Angle, Prisme Polygon/Circumradius/Height, Coin). */

type FCPrimitive =
  | 'fc_box'
  | 'fc_cylinder'
  | 'fc_sphere'
  | 'fc_cone'
  | 'fc_torus'
  | 'fc_prism'
  | 'fc_wedge';

interface ParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  freecadName: string;
}

interface PrimitiveSpec {
  kind: FCPrimitive;
  label: string;
  freecad: string;
  defaults: Record<string, number>;
  params: ParamSpec[];
}

const PRIMITIVES: PrimitiveSpec[] = [
  {
    kind: 'fc_box',
    label: 'Parallélépipède',
    freecad: 'Part::Box (Length, Width, Height)',
    defaults: { width: 60, height: 40, depth: 30 },
    params: [
      { key: 'width', label: 'Longueur', min: 5, max: 160, step: 1, freecadName: 'Length' },
      { key: 'depth', label: 'Largeur', min: 5, max: 160, step: 1, freecadName: 'Width' },
      { key: 'height', label: 'Hauteur', min: 5, max: 160, step: 1, freecadName: 'Height' },
    ],
  },
  {
    kind: 'fc_cylinder',
    label: 'Cylindre',
    freecad: 'Part::Cylinder (Radius, Height, Angle)',
    defaults: { radius: 22, height: 70, angleDeg: 360 },
    params: [
      { key: 'radius', label: 'Rayon', min: 2, max: 80, step: 1, freecadName: 'Radius' },
      { key: 'height', label: 'Hauteur', min: 5, max: 160, step: 1, freecadName: 'Height' },
      { key: 'angleDeg', label: 'Balayage', min: 10, max: 360, step: 5, freecadName: 'Angle' },
    ],
  },
  {
    kind: 'fc_sphere',
    label: 'Sphère',
    freecad: 'Part::Sphere (Radius, Angle3)',
    defaults: { radius: 30, angleDeg: 360 },
    params: [
      { key: 'radius', label: 'Rayon', min: 5, max: 90, step: 1, freecadName: 'Radius' },
      { key: 'angleDeg', label: 'Balayage', min: 20, max: 360, step: 5, freecadName: 'Angle3' },
    ],
  },
  {
    kind: 'fc_cone',
    label: 'Cône / Tronc',
    freecad: 'Part::Cone (Radius1, Radius2, Height, Angle)',
    defaults: { radius: 30, radius2: 6, height: 60, angleDeg: 360 },
    params: [
      { key: 'radius', label: 'Rayon bas', min: 2, max: 90, step: 1, freecadName: 'Radius1' },
      { key: 'radius2', label: 'Rayon haut', min: 0, max: 90, step: 1, freecadName: 'Radius2' },
      { key: 'height', label: 'Hauteur', min: 5, max: 160, step: 1, freecadName: 'Height' },
      { key: 'angleDeg', label: 'Balayage', min: 10, max: 360, step: 5, freecadName: 'Angle' },
    ],
  },
  {
    kind: 'fc_torus',
    label: 'Tore',
    freecad: 'Part::Torus (Radius1, Radius2, Angle3)',
    defaults: { radius: 32, radius2: 12, angleDeg: 360 },
    params: [
      { key: 'radius', label: 'Rayon anneau', min: 5, max: 90, step: 1, freecadName: 'Radius1' },
      { key: 'radius2', label: 'Rayon tube', min: 2, max: 50, step: 1, freecadName: 'Radius2' },
      { key: 'angleDeg', label: 'Balayage', min: 20, max: 360, step: 5, freecadName: 'Angle3' },
    ],
  },
  {
    kind: 'fc_prism',
    label: 'Prisme N',
    freecad: 'Part::Prism (Polygon, Circumradius, Height)',
    defaults: { teeth: 6, radius: 26, height: 50 },
    params: [
      { key: 'teeth', label: 'Sommets', min: 3, max: 16, step: 1, freecadName: 'Polygon' },
      { key: 'radius', label: 'Rayon circonscrit', min: 5, max: 80, step: 1, freecadName: 'Circumradius' },
      { key: 'height', label: 'Hauteur', min: 5, max: 160, step: 1, freecadName: 'Height' },
    ],
  },
  {
    kind: 'fc_wedge',
    label: 'Coin',
    freecad: 'Part::Wedge (approximation prisme triangulaire)',
    defaults: { width: 60, height: 40, depth: 30 },
    params: [
      { key: 'width', label: 'X', min: 5, max: 160, step: 1, freecadName: 'X' },
      { key: 'height', label: 'Y', min: 5, max: 160, step: 1, freecadName: 'Y' },
      { key: 'depth', label: 'Z', min: 5, max: 160, step: 1, freecadName: 'Z' },
    ],
  },
];

function buildGeometry(kind: FCPrimitive, p: Record<string, number>) {
  switch (kind) {
    case 'fc_box':
      return buildFcBox(p.width, p.height, p.depth);
    case 'fc_cylinder':
      return buildFcCylinder(p.radius, p.height, p.angleDeg);
    case 'fc_sphere':
      return buildFcSphere(p.radius, p.angleDeg);
    case 'fc_cone':
      return buildFcCone(p.radius, p.radius2, p.height, p.angleDeg);
    case 'fc_torus':
      return buildFcTorus(p.radius, p.radius2, p.angleDeg);
    case 'fc_prism':
      return buildFcPrism(p.teeth, p.radius, p.height);
    case 'fc_wedge':
      return buildFcWedge(p.width, p.height, p.depth);
  }
}

function PrimitiveMesh({ geometry }: { geometry: import('three').BufferGeometry }) {
  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
  };
  return (
    <mesh geometry={geometry} castShadow receiveShadow onPointerOver={onOver}>
      <meshStandardMaterial color="#38bdf8" metalness={0.55} roughness={0.32} />
    </mesh>
  );
}

export const FreeCadTechWorkshop: React.FC = () => {
  const [selected, setSelected] = useState<FCPrimitive>('fc_cylinder');
  const spec = PRIMITIVES.find((p) => p.kind === selected)!;
  const [params, setParams] = useState<Record<string, number>>(spec.defaults);

  // Synchronise les defaults quand on change de primitive.
  useEffect(() => {
    setParams(spec.defaults);
  }, [selected, spec.defaults]);

  const geometry = useMemo(() => buildGeometry(selected, params), [selected, params]);

  // Libère la géométrie précédente pour éviter les fuites mémoire WebGL.
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <main className="flex min-h-full flex-col gap-3 text-white" aria-label="Atelier technique FreeCAD">
      <header className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/[.09] bg-[#15171b] px-4 py-3 shadow-lg sm:px-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-300/[.08] text-cyan-200">
          <Layers3 size={19} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-white">Atelier technique · Primitives FreeCAD</div>
          <p className="mt-0.5 text-xs text-white/45">
            Générateurs portés depuis <code className="text-cyan-200/80">src/Mod/Part</code> de FreeCAD, rendus via le
            moteur géométrique SI-CAD (react-three-fiber).
          </p>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[260px_1fr]">
        <aside className="flex flex-col gap-2 overflow-y-auto rounded-2xl border border-white/[.08] bg-[#15171b] p-3">
          <div className="text-[10px] uppercase tracking-[0.18em] text-white/40">Primitives</div>
          <div className="grid grid-cols-2 gap-1.5">
            {PRIMITIVES.map((p) => (
              <button
                key={p.kind}
                type="button"
                onClick={() => setSelected(p.kind)}
                className={`rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition ${
                  selected === p.kind
                    ? 'border-cyan-300/60 bg-cyan-400/15 text-cyan-100'
                    : 'border-white/10 bg-white/[.03] text-white/70 hover:border-cyan-300/30'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="mt-2 text-[10px] uppercase tracking-[0.18em] text-white/40">Paramètres</div>
          {spec.params.map((param) => (
            <label key={param.key} className="block">
              <div className="flex items-center justify-between text-[11px] text-white/70">
                <span>{param.label}</span>
                <span className="font-mono text-cyan-200/80">
                  {params[param.key]?.toFixed(param.step < 1 ? 2 : 0)}
                  <span className="ml-1 text-white/35">{param.freecadName}</span>
                </span>
              </div>
              <input
                type="range"
                min={param.min}
                max={param.max}
                step={param.step}
                value={params[param.key] ?? 0}
                onChange={(e) =>
                  setParams((prev) => ({ ...prev, [param.key]: Number(e.target.value) }))
                }
                className="mt-1 w-full accent-cyan-300"
              />
            </label>
          ))}
          <div className="mt-1 flex items-center gap-1.5 rounded-lg bg-black/30 px-2 py-1.5 text-[10px] text-white/50">
            <Cpu size={12} /> {spec.freecad}
          </div>
        </aside>

        <section className="relative min-h-[420px] overflow-hidden rounded-2xl border border-white/[.08] bg-[#0b0e12]">
          <Canvas shadows camera={{ position: [90, 70, 120], fov: 45 }} dpr={[1, 2]}>
            <color attach="background" args={['#0b0e12']} />
            <ambientLight intensity={0.45} />
            <hemisphereLight args={['#cfe8ff', '#0b1220', 0.6]} />
            <directionalLight position={[60, 90, 40]} intensity={1.1} castShadow />
            <directionalLight position={[-50, 30, -30]} intensity={0.4} color="#7dd3fc" />
            <Grid args={[400, 400]} cellColor="#1e293b" sectionColor="#334155" infiniteGrid fadeDistance={320} />
            <group position={[0, 0, 0]}>
              <PrimitiveMesh geometry={geometry} />
            </group>
            <OrbitControls enablePan dampingFactor={0.1} minDistance={40} maxDistance={400} />
          </Canvas>
          <div className="pointer-events-none absolute bottom-2 left-3 flex items-center gap-1.5 text-[10px] text-white/40">
            <Box size={12} /> Glissez pour orbiter · molette pour zoomer
          </div>
        </section>
      </div>
    </main>
  );
};
