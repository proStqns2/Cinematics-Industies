import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { DeveloperAtmosphere } from './DeveloperAtmosphere';

describe('DeveloperAtmosphere — toggle du fond animé (§3.2/Cathédrale)', () => {
  it('quand enabled=false, ne rend AUCUN canvas (fond animé désactivé)', () => {
    const html = renderToStaticMarkup(<DeveloperAtmosphere enabled={false} />);
    expect(html).toBe('');
  });

  it('quand enabled=true (défaut), rend le canvas d’arrière-plan', () => {
    const html = renderToStaticMarkup(<DeveloperAtmosphere />);
    expect(html).toContain('<canvas');
  });
});
