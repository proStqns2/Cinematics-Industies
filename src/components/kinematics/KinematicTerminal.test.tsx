import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { KinematicTerminal } from './KinematicTerminal';

describe('KinematicTerminal (§3.3 UI) — montage branché sur le pont réel', () => {
  it('monte et affiche la mobilité réelle du modèle initial (quatreBarresPlan ⇒ m=1)', () => {
    const html = renderToStaticMarkup(<KinematicTerminal />);
    expect(html).toContain('Terminal cinématique');
    // quatreBarresPlan : 4 solides, 4 liaisons, mobilité réelle m = 1 (Grübler plan)
    expect(html).toContain('solides 4');
    expect(html).toContain('liaisons 4');
    expect(html).toContain('m = 1');
    expect(html).toContain('[DEMIOS]'); // exemple de tag agent visible
  });
});
