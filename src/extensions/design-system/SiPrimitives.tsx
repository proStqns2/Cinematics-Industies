import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Info,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';

/* ============================================================================
 * SI-STUDIO DESIGN SYSTEM V5 — REUSABLE UI PRIMITIVES & ERROR BOUNDARY
 * Palette : #101318 / #181D25 / #202733 / #293341 · #36C5DF · #F08A32
 * ========================================================================== */

export type SiTone = 'neutral' | 'cyan' | 'orange' | 'success' | 'warning' | 'error';
export type SiButtonVariant = 'primary' | 'secondary' | 'spark' | 'ghost' | 'danger' | 'cathedral';
export type SiSize = 'xs' | 'sm' | 'md';

const TONE_BADGE_MAP: Record<SiTone, string> = {
  neutral: 'border-[#a3afbf]/25 bg-[#202733] text-[#f0f3f7]',
  cyan: 'border-[#36C5DF]/40 bg-[#36C5DF]/12 text-[#8fe4f3]',
  orange: 'border-[#F08A32]/45 bg-[#F08A32]/14 text-[#f8c18b]',
  success: 'border-[#42C98B]/40 bg-[#42C98B]/14 text-[#8ce8bd]',
  warning: 'border-[#F2C15C]/45 bg-[#F2C15C]/14 text-[#f9dfa0]',
  error: 'border-[#EF6464]/45 bg-[#EF6464]/14 text-[#f7a8a8]',
};

const TONE_DOT_MAP: Record<SiTone, string> = {
  neutral: 'bg-[#A3AFBF]',
  cyan: 'bg-[#36C5DF]',
  orange: 'bg-[#F08A32]',
  success: 'bg-[#42C98B]',
  warning: 'bg-[#F2C15C]',
  error: 'bg-[#EF6464]',
};

const BTN_VARIANT_MAP: Record<SiButtonVariant, string> = {
  primary:
    'bg-[#36C5DF] text-[#101318] font-semibold hover:bg-[#52d1e8] border border-[#36C5DF]/80',
  spark:
    'bg-[#F08A32] text-[#101318] font-semibold hover:bg-[#f59c4f] border border-[#F08A32]/80',
  secondary:
    'bg-[#202733] text-[#F0F3F7] hover:bg-[#293341] border border-[#a3afbf]/22',
  ghost:
    'bg-transparent text-[#A3AFBF] hover:text-[#F0F3F7] hover:bg-[#202733]/75 border border-transparent',
  danger:
    'bg-[#EF6464]/14 text-[#f7a8a8] hover:bg-[#EF6464]/24 border border-[#EF6464]/40',
  cathedral:
    'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#1a1206] font-semibold hover:from-[#FBBF24] hover:to-[#FCD34D] border border-[#F59E0B]/70',
};

const BTN_SIZE_MAP: Record<SiSize, string> = {
  xs: 'px-2 py-1 text-[10.5px] rounded-lg gap-1',
  sm: 'px-2.5 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'px-3.5 py-2 text-xs rounded-xl gap-2',
};

/* ── Button ──────────────────────────────────────────────────────────────── */
export interface SiButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: SiButtonVariant;
  size?: SiSize;
  loading?: boolean;
  icon?: ReactNode;
}

export const SiButton = React.memo<SiButtonProps>(
  ({
    variant = 'secondary',
    size = 'sm',
    loading = false,
    icon,
    children,
    className = '',
    disabled,
    type = 'button',
    ...rest
  }) => (
    <button
      type={type}
      disabled={disabled || loading}
      className={`si-focus-ring inline-flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${BTN_VARIANT_MAP[variant]} ${BTN_SIZE_MAP[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" /> : icon}
      {children}
    </button>
  )
);
SiButton.displayName = 'SiButton';

/* ── Badge ───────────────────────────────────────────────────────────────── */
export const SiBadge = React.memo<{
  tone?: SiTone;
  dot?: boolean;
  pulse?: boolean;
  children: ReactNode;
  className?: string;
  title?: string;
}>(({ tone = 'neutral', dot = false, pulse = false, children, className = '', title }) => (
  <span
    title={title}
    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-tight ${TONE_BADGE_MAP[tone]} ${className}`}
  >
    {dot && (
      <span
        className={`h-1.5 w-1.5 rounded-full shrink-0 ${TONE_DOT_MAP[tone]} ${
          pulse ? 'animate-pulse' : ''
        }`}
      />
    )}
    {children}
  </span>
));
SiBadge.displayName = 'SiBadge';

/* ── StatusDot ───────────────────────────────────────────────────────────── */
export const SiStatusDot: React.FC<{ tone: SiTone; label?: string; pulse?: boolean }> = ({
  tone,
  label,
  pulse = false,
}) => (
  <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-[#A3AFBF]">
    <span
      className={`h-2 w-2 rounded-full ${TONE_DOT_MAP[tone]} ${pulse ? 'animate-pulse' : ''}`}
    />
    {label && <span>{label}</span>}
  </span>
);

/* ── Surface Card ────────────────────────────────────────────────────────── */
export const SiCard: React.FC<{
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  elevated?: boolean;
  accentTop?: boolean;
  children: ReactNode;
  className?: string;
}> = ({
  title,
  subtitle,
  action,
  elevated = false,
  accentTop = false,
  children,
  className = '',
}) => (
  <section
    className={`overflow-hidden rounded-xl ${
      elevated ? 'si-surface-elevated' : 'si-surface'
    } ${accentTop ? 'si-hairline-top' : ''} ${className}`}
  >
    {(title || subtitle || action) && (
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#a3afbf]/14 px-4 py-3">
        <div className="min-w-0">
          {title && (
            <h3 className="truncate font-display text-sm font-semibold tracking-tight text-[#F0F3F7]">
              {title}
            </h3>
          )}
          {subtitle && (
            <p className="truncate text-[11px] text-[#A3AFBF]">{subtitle}</p>
          )}
        </div>
        {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
      </header>
    )}
    <div className="p-4">{children}</div>
  </section>
);

/* ── KPI Tile ────────────────────────────────────────────────────────────── */
export const SiKpiTile = React.memo<{
  label: string;
  value: string | number;
  hint?: string;
  tone?: SiTone;
  icon?: ReactNode;
  onClick?: () => void;
}>(({ label, value, hint, tone = 'neutral', icon, onClick }) => {
  const accentText: Record<SiTone, string> = {
    neutral: 'text-[#F0F3F7]',
    cyan: 'text-[#36C5DF]',
    orange: 'text-[#F08A32]',
    success: 'text-[#42C98B]',
    warning: 'text-[#F2C15C]',
    error: 'text-[#EF6464]',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`flex flex-col justify-between rounded-xl border border-[#a3afbf]/16 bg-[#181D25] px-3.5 py-3 text-left transition-colors ${
        onClick ? 'cursor-pointer hover:border-[#36C5DF]/45 hover:bg-[#202733]' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-[#A3AFBF]">
          {label}
        </span>
        {icon && <span className={`${accentText[tone]} opacity-85`}>{icon}</span>}
      </div>
      <div className={`mt-1.5 font-display text-xl font-bold tracking-tight ${accentText[tone]}`}>
        {value}
      </div>
      {hint && <div className="mt-0.5 truncate font-mono text-[10px] text-[#707d90]">{hint}</div>}
    </Tag>
  );
});
SiKpiTile.displayName = 'SiKpiTile';

/* ── Tooltip (pure CSS, zero layout shift) ───────────────────────────────── */
export const SiTooltip: React.FC<{ content: string; children: ReactNode }> = ({
  content,
  children,
}) => (
  <span className="group/tip relative inline-flex items-center">
    {children}
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border border-[#a3afbf]/25 bg-[#101318] px-2 py-1 font-mono text-[10px] text-[#F0F3F7] opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100"
    >
      {content}
    </span>
  </span>
);

/* ── Accessible Modal ────────────────────────────────────────────────────── */
export const SiModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidthClass = 'max-w-2xl', children }) => {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090c11]/80 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[88vh] overflow-hidden rounded-2xl border border-[#a3afbf]/25 bg-[#181D25] shadow-2xl flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#a3afbf]/16 px-5 py-3.5">
          <div>
            <h2 className="font-display text-base font-bold text-[#F0F3F7]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#A3AFBF]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="rounded-lg border border-[#a3afbf]/20 bg-[#202733] p-1 text-[#A3AFBF] hover:text-[#F0F3F7] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

/* ── Loading / Suspense Fallback for Lazy-Loaded Workshops ───────────────── */
export const WorkshopLoadingFallback: React.FC<{ label?: string }> = ({
  label = 'Chargement de l’atelier SI-Studio…',
}) => (
  <div className="flex h-full min-h-[320px] w-full flex-col items-center justify-center gap-4 bg-[#101318] p-8">
    <div className="flex items-center gap-2.5 rounded-xl border border-[#36C5DF]/30 bg-[#181D25] px-4 py-2.5">
      <Loader2 className="h-4 w-4 animate-spin text-[#36C5DF]" />
      <span className="font-mono text-xs font-medium text-[#F0F3F7]">{label}</span>
    </div>
    <div className="grid w-full max-w-xl grid-cols-3 gap-3">
      <div className="si-skeleton h-16 rounded-xl" />
      <div className="si-skeleton h-16 rounded-xl" />
      <div className="si-skeleton h-16 rounded-xl" />
    </div>
    <div className="si-skeleton h-32 w-full max-w-xl rounded-xl" />
  </div>
);

/* ── Empty State ─────────────────────────────────────────────────────────── */
export const SiEmptyState: React.FC<{
  title: string;
  description: string;
  action?: ReactNode;
}> = ({ title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#a3afbf]/25 bg-[#181D25]/60 px-6 py-10 text-center">
    <Inbox className="h-7 w-7 text-[#707d90]" />
    <h4 className="mt-2.5 font-display text-sm font-semibold text-[#F0F3F7]">{title}</h4>
    <p className="mt-1 max-w-md text-xs text-[#A3AFBF]">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/* ── Inline Alert / Error State ──────────────────────────────────────────── */
export const SiAlertBanner: React.FC<{
  tone: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
  action?: ReactNode;
}> = ({ tone, title, detail, action }) => {
  const icon =
    tone === 'success' ? (
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#42C98B]" />
    ) : tone === 'warning' ? (
      <AlertTriangle className="h-4 w-4 shrink-0 text-[#F2C15C]" />
    ) : tone === 'error' ? (
      <AlertOctagon className="h-4 w-4 shrink-0 text-[#EF6464]" />
    ) : (
      <Info className="h-4 w-4 shrink-0 text-[#36C5DF]" />
    );
  const styleMap = {
    info: 'border-[#36C5DF]/35 bg-[#36C5DF]/10 text-[#F0F3F7]',
    success: 'border-[#42C98B]/35 bg-[#42C98B]/10 text-[#F0F3F7]',
    warning: 'border-[#F2C15C]/40 bg-[#F2C15C]/10 text-[#F0F3F7]',
    error: 'border-[#EF6464]/40 bg-[#EF6464]/10 text-[#F0F3F7]',
  };
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${styleMap[tone]}`}>
      <div className="flex items-start gap-2.5 min-w-0">
        <span className="mt-0.5">{icon}</span>
        <div className="min-w-0">
          <div className="font-semibold">{title}</div>
          {detail && <div className="mt-0.5 text-[11px] text-[#A3AFBF]">{detail}</div>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

/* ── Production React Error Boundary ─────────────────────────────────────── */
interface ErrorBoundaryProps {
  workshopName: string;
  resetKey?: string;
  onResetToHome?: () => void;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  componentStack: string;
}

/**
 * Isole toute erreur runtime d'un atelier (Three.js, PDF.js, SVG, JSON corrompu…)
 * afin d'empêcher un écran blanc global sur SI-Studio.
 */
export class WorkshopErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    componentStack: '',
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Erreur inattendue dans le module.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({ componentStack: info.componentStack || '' });
    console.error(`[SI-Studio ErrorBoundary:${this.props.workshopName}]`, error);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', componentStack: '' });
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', componentStack: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex h-full min-h-[360px] w-full items-center justify-center bg-[#101318] p-6">
        <div className="w-full max-w-lg rounded-2xl border border-[#EF6464]/45 bg-[#181D25] p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#EF6464]/40 bg-[#EF6464]/12 text-[#EF6464]">
              <AlertOctagon className="h-5 w-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#EF6464]">
                Isolation d’erreur · {this.props.workshopName}
              </div>
              <h2 className="font-display text-base font-bold text-[#F0F3F7]">
                L’atelier a rencontré une anomalie runtime
              </h2>
            </div>
          </div>

          <p className="mt-3 rounded-lg border border-[#a3afbf]/16 bg-[#101318] px-3 py-2 font-mono text-[11px] text-[#f7a8a8]">
            {this.state.errorMessage}
          </p>
          <p className="mt-2 text-xs text-[#A3AFBF]">
            Vos données de projet et les autres ateliers <strong>SI-Studio</strong> sont préservés.
            Vous pouvez recharger cet atelier ou revenir à l’accueil.
          </p>

          {this.state.componentStack && (
            <details className="mt-3 rounded-lg border border-[#a3afbf]/14 bg-[#101318] px-3 py-2">
              <summary className="cursor-pointer font-mono text-[10px] text-[#A3AFBF]">
                Détails de la pile React
              </summary>
              <pre className="mt-1.5 max-h-32 overflow-auto font-mono text-[9.5px] text-[#707d90]">
                {this.state.componentStack.trim()}
              </pre>
            </details>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SiButton
              variant="primary"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={this.handleRetry}
            >
              Recharger l’atelier
            </SiButton>
            {this.props.onResetToHome && (
              <SiButton variant="secondary" size="sm" onClick={this.props.onResetToHome}>
                Retour à l’accueil
              </SiButton>
            )}
          </div>
        </div>
      </div>
    );
  }
}
