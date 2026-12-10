import { memo, type ReactNode } from 'react';
import './pro-workstation-shell.css';

export type ProWorkstationKind = 'cad' | 'sysml-advanced';

interface ProWorkstationShellProps {
  workstation: ProWorkstationKind;
  className?: string;
  children: ReactNode;
}

/** Shared visual and accessibility boundary for the precision engineering workbenches. */
export const ProWorkstationShell = memo(function ProWorkstationShell({
  workstation,
  className = '',
  children,
}: ProWorkstationShellProps) {
  return (
    <div className={`pro-workstation-shell ${className}`} data-pro-workstation={workstation}>
      {children}
    </div>
  );
});
