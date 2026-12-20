import React, { useCallback, useRef } from 'react';
import './idePro3DDock.css';

export type GizmoMode = 'translate' | 'rotate' | 'scale';
export type GizmoAxis = 'x' | 'y' | 'z';

export interface GizmoDragPayload {
  axis: GizmoAxis;
  deltaPx: number;
  phase: 'start' | 'move' | 'end';
}

interface BlenderTransformGizmoProps {
  mode: GizmoMode;
  /** Diameter of the gizmo in px. */
  size?: number;
  onDrag: (payload: GizmoDragPayload) => void;
  className?: string;
}

const AXES: { axis: GizmoAxis; color: string; end: [number, number] }[] = [
  { axis: 'x', color: '#ff5b6e', end: [44, 50] },
  { axis: 'y', color: '#5bff8f', end: [50, 8] },
  { axis: 'z', color: '#5b9bff', end: [20, 72] },
];

function axisDelta(axis: GizmoAxis, dx: number, dy: number): number {
  // Screen-space approximation of dragging along a world axis (UI/UX port only).
  switch (axis) {
    case 'x':
      return dx;
    case 'y':
      return -dy;
    case 'z':
      return (dx - dy) * 0.7;
  }
}

export const BlenderTransformGizmo: React.FC<BlenderTransformGizmoProps> = ({
  mode,
  size = 100,
  onDrag,
  className = '',
}) => {
  const startRef = useRef<{ x: number; y: number; axis: GizmoAxis } | null>(null);
  const c = size / 2;

  const handleDown = useCallback(
    (axis: GizmoAxis) => (e: React.PointerEvent<SVGGElement>) => {
      e.stopPropagation();
      e.preventDefault();
      (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
      startRef.current = { x: e.clientX, y: e.clientY, axis };
      onDrag({ axis, deltaPx: 0, phase: 'start' });
    },
    [onDrag]
  );

  const handleMove = useCallback(
    (e: React.PointerEvent<SVGGElement>) => {
      const s = startRef.current;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      onDrag({ axis: s.axis, deltaPx: axisDelta(s.axis, dx, dy), phase: 'move' });
    },
    [onDrag]
  );

  const handleUp = useCallback(
    (e: React.PointerEvent<SVGGElement>) => {
      const s = startRef.current;
      if (!s) return;
      if ((e.currentTarget as SVGGElement).hasPointerCapture(e.pointerId)) {
        (e.currentTarget as SVGGElement).releasePointerCapture(e.pointerId);
      }
      startRef.current = null;
      onDrag({ axis: s.axis, deltaPx: 0, phase: 'end' });
    },
    [onDrag]
  );

  return (
    <svg
      className={`ide-gizmo-widget ${className}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="group"
      aria-label={`Gizmo de transformation — mode ${mode}`}
    >
      {AXES.map(({ axis, color, end }) => {
        const key = `${axis}-${mode}`;
        if (mode === 'rotate') {
          // Ring handles around the center for rotation.
          const r = 28 + (axis === 'x' ? 0 : axis === 'y' ? 6 : 12);
          return (
            <g
              key={key}
              className="ide-gizmo-handle"
              onPointerDown={handleDown(axis)}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
            >
              <circle
                cx={c}
                cy={c}
                r={r}
                fill="none"
                stroke={color}
                strokeWidth={2.4}
                strokeDasharray={axis === 'y' ? '6 5' : undefined}
                opacity={0.95}
              />
            </g>
          );
        }
        return (
          <g key={key}>
            <line
              className="ide-gizmo-axis-line"
              x1={c}
              y1={c}
              x2={end[0]}
              y2={end[1]}
              stroke={color}
              strokeWidth={2.6}
              strokeLinecap="round"
            />
            <g
              className="ide-gizmo-handle"
              onPointerDown={handleDown(axis)}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
            >
              {mode === 'translate' ? (
                <polygon
                  points={arrowPoints(end[0], end[1], axis)}
                  fill={color}
                  stroke="#05080c"
                  strokeWidth={0.8}
                />
              ) : (
                <rect
                  x={end[0] - 5}
                  y={end[1] - 5}
                  width={10}
                  height={10}
                  rx={1.6}
                  fill={color}
                  stroke="#05080c"
                  strokeWidth={0.8}
                />
              )}
            </g>
          </g>
        );
      })}
      <circle cx={c} cy={c} r={3.4} fill="#ffffff" stroke="#05080c" strokeWidth={1} />
    </svg>
  );
};

function arrowPoints(x: number, y: number, axis: GizmoAxis): string {
  const s = 6;
  if (axis === 'y') {
    // arrow points up (toward smaller y)
    return `${x},${y - s} ${x - s},${y + s} ${x + s},${y + s}`;
  }
  if (axis === 'x') {
    return `${x + s},${y} ${x - s},${y - s} ${x - s},${y + s}`;
  }
  // z: diagonal
  return `${x + s},${y - s} ${x - s},${y + s} ${x + s * 0.2},${y + s * 1.1}`;
}
