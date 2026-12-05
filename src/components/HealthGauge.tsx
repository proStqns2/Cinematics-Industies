import React from 'react';

interface HealthGaugeProps {
  score: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}

export const HealthGauge: React.FC<HealthGaugeProps> = ({
  score,
  size = 38,
  strokeWidth = 3.5,
  label,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const r = (size - strokeWidth * 2) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);

  const color =
    clamped >= 85
      ? '#10B981'
      : clamped >= 68
      ? '#00F5D4'
      : clamped >= 50
      ? '#F59E0B'
      : '#F43F5E';

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(148, 163, 184, 0.16)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{
            transition: 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.3s ease',
            filter: `drop-shadow(0 0 6px ${color}80)`,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className="font-mono font-bold"
          style={{ fontSize: size >= 70 ? '1.15rem' : '0.68rem', color }}
        >
          {clamped}
        </span>
        {label && (
          <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
            {label}
          </span>
        )}
      </div>
    </div>
  );
};
