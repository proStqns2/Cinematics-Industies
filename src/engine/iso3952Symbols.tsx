import React from 'react';
import type { JointType } from '../types/mecha';

interface IsoSymbolProps {
  type: JointType;
  color1?: string; // solid 1 color
  color2?: string; // solid 2 color
  /** Rotation in degrees in the SVG plane */
  angleDeg?: number;
  /** 'axial' = axis lies in viewing plane; 'end' = axis perpendicular to viewing plane */
  orientation?: 'axial' | 'end';
  scale?: number;
  highlighted?: boolean;
}

/**
 * Renders normalized ISO 3952 mechanical joint symbols as crisp vector SVG <g> elements
 * centered at (0, 0). Supports both axial (side) and end (front/circle) projections.
 */
export const Iso3952Symbol: React.FC<IsoSymbolProps> = ({
  type,
  color1 = '#94A3B8',
  color2 = '#00F5D4',
  angleDeg = 0,
  orientation = 'axial',
  scale = 1,
  highlighted = false,
}) => {
  const sw = highlighted ? 2.6 : 1.9;
  const glowFilter = highlighted ? 'url(#mecha-glow)' : undefined;

  return (
    <g
      transform={`rotate(${angleDeg}) scale(${scale})`}
      filter={glowFilter}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {type === 'encastrement' && (
        <g>
          {/* Triangle + thick welded cross-bar ISO representation */}
          <line x1={-12} y1={0} x2={12} y2={0} stroke={color1} strokeWidth={sw + 0.4} />
          <line x1={0} y1={-11} x2={0} y2={11} stroke={color2} strokeWidth={sw + 0.4} />
          <polygon points="0,-5 6,0 0,5 -6,0" fill={color2} stroke="#070B14" strokeWidth={1} />
          <path d="M-8,-8 L-3,-3 M-8,8 L-3,3" stroke={color1} strokeWidth={1.3} />
        </g>
      )}

      {type === 'pivot' && orientation === 'end' && (
        <g>
          {/* Looking down pivot axis: outer circle (S1) + center dot (S2) */}
          <circle cx={0} cy={0} r={9.5} fill="#070B14" stroke={color1} strokeWidth={sw} />
          <circle cx={0} cy={0} r={3.4} fill={color2} stroke={color2} strokeWidth={1} />
          <line x1={-12.5} y1={0} x2={-9.5} y2={0} stroke={color1} strokeWidth={sw} />
          <line x1={9.5} y1={0} x2={12.5} y2={0} stroke={color1} strokeWidth={sw} />
        </g>
      )}

      {type === 'pivot' && orientation === 'axial' && (
        <g>
          {/* Classic ISO 3952 cylinder with axial stops */}
          <rect
            x={-11}
            y={-6.5}
            width={22}
            height={13}
            rx={1}
            fill="#070B14"
            stroke={color1}
            strokeWidth={sw}
          />
          <line x1={-17} y1={0} x2={17} y2={0} stroke={color2} strokeWidth={sw} />
          {/* Axial thrust stops (arrêts en translation) */}
          <line x1={-14} y1={-9} x2={-14} y2={9} stroke={color2} strokeWidth={sw} />
          <line x1={14} y1={-9} x2={14} y2={9} stroke={color2} strokeWidth={sw} />
        </g>
      )}

      {type === 'glissiere' && orientation === 'end' && (
        <g>
          {/* Square sleeve + diagonal cross (end view) */}
          <rect
            x={-8.5}
            y={-8.5}
            width={17}
            height={17}
            fill="#070B14"
            stroke={color1}
            strokeWidth={sw}
          />
          <line x1={-8.5} y1={-8.5} x2={8.5} y2={8.5} stroke={color2} strokeWidth={1.3} />
          <line x1={-8.5} y1={8.5} x2={8.5} y2={-8.5} stroke={color2} strokeWidth={1.3} />
        </g>
      )}

      {type === 'glissiere' && orientation === 'axial' && (
        <g>
          {/* ISO 3952 prismatic sleeve with internal axial bar (no stops) */}
          <rect
            x={-13}
            y={-7}
            width={26}
            height={14}
            fill="#070B14"
            stroke={color1}
            strokeWidth={sw}
          />
          <line x1={-20} y1={0} x2={20} y2={0} stroke={color2} strokeWidth={sw} />
          {/* Anti-rotation key indicator line inside sleeve */}
          <line x1={-13} y1={-7} x2={13} y2={7} stroke={color1} strokeWidth={1.0} strokeOpacity={0.55} />
        </g>
      )}

      {type === 'helicoidale' && orientation === 'end' && (
        <g>
          <circle cx={0} cy={0} r={9.5} fill="#070B14" stroke={color1} strokeWidth={sw} />
          <path
            d="M-5.5,-3 A6.2,6.2 0 1,1 5.5,3"
            fill="none"
            stroke={color2}
            strokeWidth={1.6}
            strokeDasharray="3 1.5"
          />
          <circle cx={0} cy={0} r={2.8} fill={color2} />
        </g>
      )}

      {type === 'helicoidale' && orientation === 'axial' && (
        <g>
          {/* ISO 3952 screw-nut: sleeve + inclined helix diagonals */}
          <rect
            x={-12}
            y={-7}
            width={24}
            height={14}
            fill="#070B14"
            stroke={color1}
            strokeWidth={sw}
          />
          <line x1={-20} y1={0} x2={20} y2={0} stroke={color2} strokeWidth={sw * 0.95} />
          {/* Thread helices */}
          <path
            d="M-10,-7 L-4,7 M-3,-7 L3,7 M4,-7 L10,7"
            stroke={color2}
            strokeWidth={1.55}
          />
        </g>
      )}

      {type === 'pivot_glissant' && orientation === 'end' && (
        <g>
          <circle cx={0} cy={0} r={9.5} fill="#070B14" stroke={color1} strokeWidth={sw} />
          <circle cx={0} cy={0} r={5.2} fill="none" stroke={color2} strokeWidth={1.4} />
          <circle cx={0} cy={0} r={2} fill={color2} />
        </g>
      )}

      {type === 'pivot_glissant' && orientation === 'axial' && (
        <g>
          {/* ISO 3952 cylinder WITHOUT axial stops */}
          <rect
            x={-12}
            y={-6.5}
            width={24}
            height={13}
            rx={1}
            fill="#070B14"
            stroke={color1}
            strokeWidth={sw}
          />
          <line x1={-20} y1={0} x2={20} y2={0} stroke={color2} strokeWidth={sw} />
        </g>
      )}

      {type === 'rotule' && (
        <g>
          {/* ISO 3952 sphere inside open cup arc */}
          <path
            d="M-7.5,-7.8 A10.8,10.8 0 1,0 7.5,-7.8"
            fill="none"
            stroke={color1}
            strokeWidth={sw + 0.2}
          />
          <circle cx={0} cy={0} r={6.5} fill="#070B14" stroke={color2} strokeWidth={sw} />
          <circle cx={0} cy={0} r={2} fill={color2} />
        </g>
      )}

      {type === 'rotule_doigt' && (
        <g>
          <path
            d="M-7.5,-7.8 A10.8,10.8 0 1,0 7.5,-7.8"
            fill="none"
            stroke={color1}
            strokeWidth={sw + 0.2}
          />
          <circle cx={0} cy={0} r={6.2} fill="#070B14" stroke={color2} strokeWidth={sw} />
          {/* Anti-rotation finger pin */}
          <line x1={6} y1={0} x2={13} y2={0} stroke={color2} strokeWidth={sw + 0.4} />
        </g>
      )}

      {type === 'appui_plan' && (
        <g>
          {/* Two parallel facing planes */}
          <line x1={-15} y1={-3} x2={15} y2={-3} stroke={color1} strokeWidth={sw} />
          <line x1={-15} y1={3} x2={15} y2={3} stroke={color2} strokeWidth={sw} />
          <line x1={0} y1={-3} x2={0} y2={-11} stroke={color1} strokeWidth={sw} />
          <line x1={0} y1={3} x2={0} y2={11} stroke={color2} strokeWidth={sw} />
        </g>
      )}

      {type === 'lineaire_annulaire' && (
        <g>
          {/* Sphere inside cylindrical parallel rails */}
          <line x1={-14} y1={-7.5} x2={14} y2={-7.5} stroke={color1} strokeWidth={sw} />
          <line x1={-14} y1={7.5} x2={14} y2={7.5} stroke={color1} strokeWidth={sw} />
          <circle cx={0} cy={0} r={5.8} fill="#070B14" stroke={color2} strokeWidth={sw} />
        </g>
      )}

      {type === 'lineaire_rectiligne' && (
        <g>
          {/* Wedge/cylinder line contacting plane */}
          <line x1={-14} y1={5.5} x2={14} y2={5.5} stroke={color1} strokeWidth={sw} />
          <line x1={0} y1={5.5} x2={0} y2={12} stroke={color1} strokeWidth={sw} />
          <polygon
            points="-9,-6 9,-6 6,4.5 -6,4.5"
            fill="#070B14"
            stroke={color2}
            strokeWidth={sw}
          />
          <line x1={0} y1={-6} x2={0} y2={-12} stroke={color2} strokeWidth={sw} />
        </g>
      )}

      {type === 'ponctuelle' && (
        <g>
          {/* Sphere tangent to plane */}
          <line x1={-14} y1={6} x2={14} y2={6} stroke={color1} strokeWidth={sw} />
          <line x1={0} y1={6} x2={0} y2={12} stroke={color1} strokeWidth={sw} />
          <circle cx={0} cy={-1} r={6} fill="#070B14" stroke={color2} strokeWidth={sw} />
          <circle cx={0} cy={5.5} r={1.8} fill="#F59E0B" />
        </g>
      )}

      {type === 'engrenage' && (
        <g>
          {/* ISO 3952 pitch tangent symbol (double opposing arcs / arrows) */}
          <line x1={-12} y1={0} x2={12} y2={0} stroke="#F59E0B" strokeWidth={1.3} strokeDasharray="3 2" />
          <path d="M-8,-8 L0,-1 L8,-8" fill="none" stroke={color1} strokeWidth={sw} />
          <path d="M-8,8 L0,1 L8,8" fill="none" stroke={color2} strokeWidth={sw} />
          <circle cx={0} cy={0} r={2.5} fill="#F59E0B" />
        </g>
      )}
    </g>
  );
};

/** Standalone preview SVG box used in Joint Inspector cards and tooltips */
export const IsoSymbolBadge: React.FC<{
  type: JointType;
  color1?: string;
  color2?: string;
  size?: number;
  orientation?: 'axial' | 'end';
}> = ({ type, color1 = '#94A3B8', color2 = '#00F5D4', size = 48, orientation = 'axial' }) => (
  <svg
    width={size}
    height={size}
    viewBox="-24 -18 48 36"
    className="shrink-0 overflow-visible"
    aria-label={`Symbole ISO 3952 ${type}`}
  >
    <Iso3952Symbol type={type} color1={color1} color2={color2} orientation={orientation} scale={0.95} />
  </svg>
);
