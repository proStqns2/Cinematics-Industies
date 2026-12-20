import type { CSSProperties } from 'react';

/**
 * Applique une image de fond plein écran + voile sombre (lisibilité) sur la
 * racine d'une page. L'image reste visible et claire, le voile garantit le
 * contraste WCAG du texte par-dessus. Aucun élément DOM supplémentaire.
 */
export function pageBackground(src: string): CSSProperties {
  return {
    backgroundImage: `linear-gradient(115deg, rgba(2,6,12,0.66) 0%, rgba(2,6,12,0.40) 42%, rgba(2,6,12,0.28) 70%, rgba(2,6,12,0.58) 100%), url(${src})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  };
}
