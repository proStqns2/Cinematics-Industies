import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string | null;
}

/**
 * Filet de sécurité (PROMPT TOTAL · Phase 1) : capture toute erreur de rendu
 * pour éviter un écran blanc total. Affiche un repli utilisable avec rechargement.
 * Réel — pas décoratif : un crash d'un panneau ne vide plus toute l'application.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; label?: string },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; label?: string }) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    // Journalisation locale uniquement (aucune donnée envoyée à un tier).
    if (typeof console !== 'undefined') {
      console.error('[ErrorBoundary] crash capturé:', error, info.componentStack);
    }
  }

  handleReload = () => {
    if (typeof window !== 'undefined') window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(8,11,20,0.96)',
          color: '#e2e8f0',
          fontFamily: 'ui-monospace, monospace',
          padding: 24,
        }}
      >
        <div style={{ maxWidth: 520, textAlign: 'center' }}>
          <h2 style={{ color: '#f87171', fontSize: 18, marginBottom: 12 }}>
            Une erreur a interrompu l'atelier
          </h2>
          <p style={{ fontSize: 13, opacity: 0.8, marginBottom: 16 }}>
            {this.state.message
              ? `Détail : ${this.state.message}`
              : 'Erreur inattendue lors du rendu.'}
          </p>
          <button
            onClick={this.handleReload}
            style={{
              background: '#2563eb',
              color: 'white',
              border: 'none',
              borderRadius: 8,
              padding: '10px 18px',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Recharger l'application
          </button>
        </div>
      </div>
    );
  }
}
