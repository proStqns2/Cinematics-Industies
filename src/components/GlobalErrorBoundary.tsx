import React from 'react';

// P1 · Error boundary global (COR-115)
// Capture toute exception de rendu non gérée et affiche un repli gracieux
// au lieu d'un écran blanc. Journalise l'erreur (hygiène console / R1).

interface GlobalErrorBoundaryProps {
  children: React.ReactNode;
}

interface GlobalErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class GlobalErrorBoundary extends React.Component<
  GlobalErrorBoundaryProps,
  GlobalErrorBoundaryState
> {
  constructor(props: GlobalErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): GlobalErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // R1 : rendre l'erreur visible plutôt que de planter silencieusement.
    console.error('[SI-STUDIO GlobalErrorBoundary]', error, info);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-[100dvh] w-screen flex-col items-center justify-center gap-4 bg-[#050810] p-8 text-center text-slate-200">
          <h1 className="text-lg font-semibold text-rose-300">
            SI-STUDIO a rencontré une erreur inattendue
          </h1>
          <p className="max-w-md text-sm text-slate-400">
            Une exception non gérée a été isolée. Aucune donnée locale n'a été envoyée.
            Rechargez pour réessayer.
          </p>
          {this.state.error && (
            <pre className="max-w-lg overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-left font-mono text-[11px] text-slate-500">
              {this.state.error.message}
            </pre>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="rounded-lg border border-cyan-500/50 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-[#00F5D4] hover:bg-cyan-500/20"
          >
            Recharger l'atelier
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default GlobalErrorBoundary;
