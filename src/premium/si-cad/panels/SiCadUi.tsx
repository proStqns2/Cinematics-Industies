/**
 * ============================================================================
 * SI-CAD V15 — SHARED UI ATOMS
 * One visual language for the whole CAD workspace: dense industrial dark
 * surfaces, cyan/emerald accents, monospaced telemetry, zero duplication.
 * ============================================================================
 */

import React from 'react';

export const PANEL =
  'rounded-2xl border border-white/[0.07] bg-[#070d0f]/90 backdrop-blur-xl shadow-[0_18px_44px_-24px_rgba(0,0,0,0.9)]';
export const PANEL_SOFT = 'rounded-xl border border-white/[0.06] bg-black/35';
export const SECTION_TITLE =
  'font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-emerald-300/90';

export function Panel({
  children,
  className = '',
  as: Tag = 'section',
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'aside' | 'div';
}) {
  return <Tag className={`${PANEL} ${className}`}>{children}</Tag>;
}

export function SectionTitle({
  icon,
  children,
  right,
}: {
  icon?: React.ReactNode;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <span className={`inline-flex items-center gap-1.5 ${SECTION_TITLE}`}>
        {icon}
        {children}
      </span>
      {right}
    </div>
  );
}

export type Tone = 'neutral' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose';

const TONE_CHIP: Record<Tone, string> = {
  neutral: 'border-white/12 bg-white/[0.05] text-slate-300',
  cyan: 'border-[#00F0FF]/40 bg-[#00F0FF]/12 text-[#8fe9f6]',
  emerald: 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200',
  amber: 'border-amber-300/40 bg-amber-400/12 text-amber-200',
  violet: 'border-violet-400/40 bg-violet-500/12 text-violet-200',
  rose: 'border-rose-400/40 bg-rose-500/12 text-rose-200',
};

export function Chip({
  tone = 'neutral',
  children,
  title,
  className = '',
}: {
  tone?: Tone;
  children: React.ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] ${TONE_CHIP[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  active = false,
  disabled = false,
  tone = 'neutral',
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  tone?: Tone;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`inline-flex items-center justify-center rounded-lg border px-2 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer ${
        active
          ? TONE_CHIP[tone]
          : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white'
      }`}
    >
      {icon}
    </button>
  );
}

export function ToolButton({
  children,
  onClick,
  active = false,
  disabled = false,
  tone = 'neutral',
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  tone?: Tone;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer ${
        active ? TONE_CHIP[tone] : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

export function NumField({
  label,
  value,
  min,
  max,
  step = 1,
  unit = 'mm',
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  const id = React.useId();
  return (
    <label htmlFor={id} className="block">
      <span className="flex items-center justify-between font-mono text-[8.5px] uppercase tracking-wider text-slate-500">
        {label}
        <span className="text-slate-600">{unit}</span>
      </span>
      <input
        id={id}
        type="number"
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (!Number.isFinite(n)) return;
          const clamped = min !== undefined && n < min ? min : max !== undefined && n > max ? max : n;
          onChange(clamped);
        }}
        className="mt-0.5 w-full rounded-lg border border-white/10 bg-black/60 px-2 py-1 font-mono text-[11px] text-white outline-none transition focus:border-[#00F0FF]/70"
      />
    </label>
  );
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-center justify-between font-mono text-[9px] text-slate-400">
        {label}
        <strong className="text-amber-200">
          {value}
          {unit ? ` ${unit}` : ''}
        </strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 h-1 w-full cursor-pointer accent-amber-400"
      />
    </label>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: Tone;
}) {
  const valueTone: Record<Tone, string> = {
    neutral: 'text-white',
    cyan: 'text-[#7fe3f2]',
    emerald: 'text-emerald-300',
    amber: 'text-amber-200',
    violet: 'text-violet-300',
    rose: 'text-rose-300',
  };
  return (
    <div className={`${PANEL_SOFT} px-3 py-1.5`}>
      <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-slate-500">{label}</div>
      <div className={`font-mono text-[12.5px] font-bold leading-tight ${valueTone[tone]}`}>{value}</div>
      {hint && <div className="font-mono text-[8px] text-slate-600">{hint}</div>}
    </div>
  );
}

export function EmptyHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-white/10 bg-black/25 px-3 py-2 font-mono text-[10px] leading-relaxed text-slate-500">
      {children}
    </p>
  );
}
