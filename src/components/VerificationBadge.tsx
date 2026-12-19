import React from 'react';

// P1 · Traitement 'bientôt' / 'Non vérifié' (R4) — COR-113
// Affiche un badge explicite pour toute fonctionnalité non terminée ou non vérifiée,
// à la place de tout résultat simulé. Optionnellement lié à une issue Linear.

export type VerificationStatus = 'unverified' | 'soon' | 'demo' | 'verified';

interface VerificationBadgeProps {
  status?: VerificationStatus;
  label?: string;
  linearIssue?: string; // ex: 'COR-111'
}

const STYLES: Record<VerificationStatus, { text: string; className: string }> = {
  unverified: {
    text: 'Non vérifié',
    className: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  },
  soon: {
    text: 'Bientôt',
    className: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
  },
  demo: {
    text: 'Démo',
    className: 'border-fuchsia-500/50 bg-fuchsia-500/10 text-fuchsia-300',
  },
  verified: {
    text: 'Vérifié',
    className: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  },
};

export const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  status = 'unverified',
  label,
  linearIssue,
}) => {
  const s = STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${s.className}`}
      title={linearIssue ? `Suivi Linear : ${linearIssue}` : undefined}
    >
      {label ?? s.text}
      {linearIssue && <span className="opacity-70">· {linearIssue}</span>}
    </span>
  );
};

export default VerificationBadge;
