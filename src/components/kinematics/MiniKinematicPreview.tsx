import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { MechaProject } from '../../types/mecha';
import {
  buildGearToothPoints,
  getJointSymbolProjection,
  projectPoint,
  solveKinematics,
  type ProjectionView,
} from '../../engine/kinematicEngine';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';

interface MiniKinematicPreviewProps {
  project: MechaProject;
  width?: number;
  height?: number;
  animate?: boolean;
  speed?: number;
  view?: ProjectionView;
  showLabels?: boolean;
  showVectors?: boolean;
  showTrajectories?: boolean;
  controlledVal?: number;
  className?: string;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

export const MiniKinematicPreview: React.FC<MiniKinematicPreviewProps> = ({
  project,
  width = 480,
  height = 270,
  animate = true,
  speed = 0.85,
  view = 'xy',
  showLabels = false,
  showVectors = false,
  showTrajectories = true,
  controlledVal,
  className = '',
  svgRef,
}) => {
  const inputDef = project.kinematics.inputParam;
  const [val, setVal] = useState(inputDef.defaultValue);
  const dirRef = useRef<1 | -1>(1);
  const filterId = useMemo(
    () => `mk-glow-${project.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${Math.round(width)}`,
    [project.id, width]
  );

  useEffect(() => {
    setVal(project.kinematics.inputParam.defaultValue);
    dirRef.current = 1;
  }, [project.id, project.kinematics.inputParam.defaultValue]);

  useEffect(() => {
    if (!animate || controlledVal !== undefined) return;
    let raf = 0;
    let last = performance.now();
    const isPeriodic =
      inputDef.unit === '°' && (inputDef.max - inputDef.min) >= 359;
    const range = Math.max(1, inputDef.max - inputDef.min);
    const rate = isPeriodic ? 48 * speed : (range / 4.5) * speed;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setVal((prev) => {
        if (isPeriodic) {
          let next = prev + rate * dt;
          if (next > inputDef.max) next = inputDef.min + ((next - inputDef.min) % range);
          return next;
        }
        let next = prev + dirRef.current * rate * dt;
        if (next >= inputDef.max) {
          next = inputDef.max;
          dirRef.current = -1;
        } else if (next <= inputDef.min) {
          next = inputDef.min;
          dirRef.current = 1;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate, controlledVal, inputDef.min, inputDef.max, inputDef.unit, speed]);

  const activeVal = controlledVal !== undefined ? controlledVal : val;
  const snap = useMemo(() => solveKinematics(project, activeVal), [project, activeVal]);

  const colorMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of project.solids) m.set(s.id, s.color);
    return m;
  }, [project.solids]);

  const scale = useMemo(() => {
    const rad = Math.max(68, snap.worldBounds.radius);
    return (Math.min(width, height) * 0.43) / rad;
  }, [width, height, snap.worldBounds.radius]);

  const camera = useMemo(
    () => ({ yawDeg: -28, pitchDeg: 22, scale, panX: 0, panY: 0 }),
    [scale]
  );

  const proj = (pt: { x: number; y: number; z: number }) =>
    projectPoint(pt, view, camera, snap.worldBounds, { w: width, h: height });

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      className={`h-full w-full select-none ${className}`}
    >
      <defs>
        <filter id="mecha-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={filterId} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <pattern id={`${filterId}-grid`} width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(0,245,212,0.065)" strokeWidth="0.7" />
        </pattern>
      </defs>

      <rect width={width} height={height} fill="#050912" />
      <rect width={width} height={height} fill={`url(#${filterId}-grid)`} />

      {/* Trajectories */}
      {showTrajectories &&
        snap.trajectories.map((tr) => {
          if (tr.points.length < 2) return null;
          const pts = tr.points.map((p) => {
            const sp = proj(p);
            return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
          });
          return (
            <polyline
              key={tr.id}
              points={pts.join(' ')}
              fill="none"
              stroke={tr.color}
              strokeWidth="1.2"
              strokeDasharray="4 4"
              strokeOpacity="0.45"
            />
          );
        })}

      {/* Gears */}
      {snap.gears.map((g) => {
        const col = colorMap.get(g.solidId) ?? '#00F5D4';
        const toothPts = buildGearToothPoints(g.center, g.radius, g.teeth, g.angleRad, g.internal);
        const ptsStr = toothPts
          .map((p) => {
            const sp = proj(p);
            return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
          })
          .join(' ');
        const c = proj(g.center);
        return (
          <g key={g.id}>
            <polygon
              points={ptsStr}
              fill={g.internal ? 'none' : col}
              fillOpacity={g.internal ? 0 : 0.14}
              stroke={col}
              strokeWidth={g.internal ? 1.8 : 1.5}
              strokeLinejoin="round"
            />
            <circle
              cx={c.x}
              cy={c.y}
              r={Math.max(4, g.radius * scale)}
              fill="none"
              stroke={col}
              strokeWidth="0.7"
              strokeDasharray="3 3"
              opacity={0.45}
            />
          </g>
        );
      })}

      {/* Polygons */}
      {snap.polygons.map((poly) => {
        const col = colorMap.get(poly.solidId) ?? '#94A3B8';
        const ptsStr = poly.points
          .map((p) => {
            const sp = proj(p);
            return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={poly.id}
            points={ptsStr}
            fill={col}
            fillOpacity={poly.fillOpacity ?? 0.2}
            stroke={col}
            strokeWidth={poly.strokeWidth ?? 1.8}
            strokeDasharray={poly.dashed ? '4 3' : undefined}
            strokeLinejoin="round"
          />
        );
      })}

      {/* Segments (with subtle metallic double highlight on thick bars) */}
      {snap.segments.map((seg) => {
        const col = colorMap.get(seg.solidId) ?? '#94A3B8';
        const p1 = proj(seg.p1);
        const p2 = proj(seg.p2);
        const isThick = seg.kind === 'thick';
        const sw = Math.max(
          0.9,
          (seg.width ?? (seg.kind === 'dashed' ? 1 : seg.kind === 'rail' ? 1.5 : 2.6)) *
            Math.max(0.62, Math.min(1.15, scale * 0.6))
        );
        return (
          <g key={seg.id}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={col}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeDasharray={seg.kind === 'dashed' ? '5 4' : undefined}
              strokeOpacity={seg.kind === 'dashed' ? 0.36 : seg.kind === 'rail' ? 0.65 : 0.95}
            />
            {isThick && sw >= 2.6 && (
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="#ffffff"
                strokeWidth={Math.max(0.6, sw * 0.22)}
                strokeLinecap="round"
                strokeOpacity="0.28"
              />
            )}
          </g>
        );
      })}

      {/* Ground hatches */}
      {snap.groundSupports.map((gs, idx) => {
        const p = proj(gs.pos);
        return (
          <g key={idx} transform={`translate(${p.x}, ${p.y}) rotate(${gs.angleDeg})`} opacity="0.65">
            <line x1="-10" y1="0" x2="10" y2="0" stroke="#64748B" strokeWidth="1.5" />
            {[-8, -3, 2, 7].map((x) => (
              <line key={x} x1={x} y1="0" x2={x - 4} y2="6" stroke="#64748B" strokeWidth="1" />
            ))}
          </g>
        );
      })}

      {/* ISO 3952 Joint Symbols */}
      {snap.joints.map((j) => {
        const p = proj(j.pos);
        const c1 = colorMap.get(j.solid1) ?? '#94A3B8';
        const c2 = colorMap.get(j.solid2) ?? '#00F5D4';
        const { angleDeg, orientation } = getJointSymbolProjection(j.axisVec, view, camera);
        const symScale = Math.max(0.44, Math.min(0.86, width / 560));
        const dx = j.labelOffset?.dx ?? 0;
        const dy = j.labelOffset?.dy ?? -16;
        return (
          <g key={j.id} transform={`translate(${p.x}, ${p.y})`}>
            <Iso3952Symbol
              type={j.type}
              color1={c1}
              color2={c2}
              angleDeg={angleDeg}
              orientation={orientation}
              scale={symScale}
            />
            {showLabels && (
              <text
                x={dx * 0.8}
                y={dy * 0.8}
                textAnchor="middle"
                fontSize={Math.max(8, Math.min(10.5, width / 54))}
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                fill="#E2E8F0"
                className="svg-label-halo"
              >
                {j.label}
              </text>
            )}
          </g>
        );
      })}

      {/* Optional Velocity / Force Vectors */}
      {showVectors &&
        snap.vectors.map((v) => {
          const o = proj(v.origin);
          const tip = proj({
            x: v.origin.x + v.dir.x,
            y: v.origin.y + v.dir.y,
            z: v.origin.z + v.dir.z,
          });
          const len = Math.hypot(tip.x - o.x, tip.y - o.y);
          if (len < 4) return null;
          const col = v.kind === 'velocity' ? '#10B981' : '#F43F5E';
          const ang = Math.atan2(tip.y - o.y, tip.x - o.x);
          const ah = 6;
          return (
            <g key={v.id}>
              <line x1={o.x} y1={o.y} x2={tip.x} y2={tip.y} stroke={col} strokeWidth="1.8" />
              <polygon
                points={`${tip.x},${tip.y} ${tip.x - ah * Math.cos(ang - 0.45)},${tip.y - ah * Math.sin(ang - 0.45)} ${tip.x - ah * Math.cos(ang + 0.45)},${tip.y - ah * Math.sin(ang + 0.45)}`}
                fill={col}
              />
              {showLabels && (
                <text
                  x={tip.x + (v.labelOffset?.dx ?? 0) * 0.6}
                  y={tip.y + (v.labelOffset?.dy ?? -8) * 0.6}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                  fill={col}
                  className="svg-label-halo"
                >
                  {v.label}
                </text>
              )}
            </g>
          );
        })}
    </svg>
  );
};
