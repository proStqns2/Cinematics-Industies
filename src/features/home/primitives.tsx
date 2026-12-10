import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

export function SurfaceCard({
  className = '',
  ...props
}: HTMLAttributes<HTMLElement>) {
  return (
    <article
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-7 hover:border-cyan-400/40 motion-reduce:transition-none ${className}`}
      {...props}
    />
  );
}

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'quiet';
  icon?: ReactNode;
  trailing?: ReactNode;
}

export function ActionButton({
  variant = 'secondary',
  icon,
  trailing,
  className = '',
  children,
  ...props
}: ActionButtonProps) {
  const variants = {
    primary: 'border-transparent bg-[var(--accent-cyan)] text-slate-950 hover:bg-cyan-300 focus-visible:ring-cyan-300',
    secondary: 'border-[var(--accent-gold)]/50 bg-[var(--surface-elevated)] text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800 focus-visible:ring-cyan-400',
    quiet: 'border-transparent bg-transparent text-slate-300 hover:bg-white/5 hover:text-white focus-visible:ring-cyan-400',
  };
  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-void)] motion-reduce:transform-none motion-reduce:transition-none disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    >
      {icon}
      {children}
      {trailing}
    </button>
  );
}

interface SectionHeaderProps {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
  headingId?: string;
}

export function SectionHeader({ eyebrow, title, description, action, headingId }: SectionHeaderProps) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-cyan)]">{eyebrow}</p>
        <h2 id={headingId} className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">{title}</h2>
        {description && <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300">{description}</p>}
      </div>
      {action}
    </div>
  );
}
