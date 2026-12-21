/**
 * Preuve (Règle 1 : zéro faux) que les ancres de guidage `data-guide-id`
 * référencées par le registre sont RÉELLEMENT posées dans le code source.
 * On lit les fichiers composants et on vérifie la présence littérale de
 * l'attribut — aucune ancre n'est déclarée sans bouton correspondant.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GUIDE_ANCHORS, getWiredAnchors } from '../src/engine/guideAnchors.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

test('les ancres « câblé » correspondent à un data-guide-id réel dans le DOM', () => {
  const sources = {
    'guide-lamp-doom': readFileSync(`${root}src/components/TopNavHeader.tsx`, 'utf8'),
    'guide-spark-generate': readFileSync(`${root}src/spark/SiSparkPromptWorkbench.tsx`, 'utf8'),
  };
  for (const anchor of getWiredAnchors()) {
    const src = sources[anchor.id];
    assert.ok(src, `source manquante pour l'ancre ${anchor.id}`);
    assert.ok(
      src.includes(`data-guide-id="${anchor.id}"`),
      `L'ancre ${anchor.id} (${anchor.label}) n'est pas posée dans le composant.`,
    );
  }
});

test('aucune ancre fictive : toute entrée « câblé » est présente dans le registre', () => {
  const wired = getWiredAnchors();
  assert.ok(wired.length >= 2, 'au moins 2 ancres câblées attendues');
  for (const a of wired) {
    assert.ok(GUIDE_ANCHORS.includes(a), 'ancre câblée absente du registre');
  }
});
