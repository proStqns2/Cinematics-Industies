import React from 'react';
import type { LucideIcon } from 'lucide-react';

type WorkspaceKind = 'spark' | 'sysml' | 'architecture';

export interface WorkspaceCommandMetric {
  label: string;
  value: string | number;
}

interface WorkspaceCommandHeaderProps {
  kind: WorkspaceKind;
  Icon: LucideIcon;
  index: string;
  eyebrow: string;
  title: string;
  description: string;
  status?: string;
  metrics?: WorkspaceCommandMetric[];
  children?: React.ReactNode;
}

/** Shared structure, intentionally distinct workspace color/interaction identities. */
export const WorkspaceCommandHeader: React.FC<WorkspaceCommandHeaderProps> = ({
  kind,
  Icon,
  index,
  eyebrow,
  title,
  description,
  status,
  metrics = [],
  children,
}) => (
  <header className={`eng-command-header eng-command-header--${kind}`}>
    <div className="eng-command-identity">
      <div className="eng-command-index" aria-hidden="true">{index}</div>
      <div className="eng-command-mark" aria-hidden="true"><Icon /></div>
      <div className="eng-command-copy">
        <div className="eng-command-eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </div>
    <div className="eng-command-trailing">
      {status && <span className="eng-command-status"><span />{status}</span>}
      {metrics.length > 0 && (
        <div className="eng-command-metrics" aria-label="Résumé du modèle">
          {metrics.map((metric) => (
            <div className="eng-command-metric" key={metric.label}>
              <span>{metric.label}</span><strong>{metric.value}</strong>
            </div>
          ))}
        </div>
      )}
      {children && <div className="eng-command-actions">{children}</div>}
    </div>
  </header>
);
