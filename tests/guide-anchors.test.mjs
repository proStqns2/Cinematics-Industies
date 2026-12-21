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

const SOURCE_BY_ANCHOR = {
  'guide-lamp-doom': 'src/components/TopNavHeader.tsx',
  'guide-spark-generate': 'src/spark/SiSparkPromptWorkbench.tsx',
  'guide-cinematique-add-link': 'src/components/kinematics/ParametricModelerPanel.tsx',
  'guide-sicad-export': 'src/apps/si-cad/SICadApp.tsx',
  'guide-sysml-add': 'src/components/system-design/SystemDesignCanvas.tsx',
  'guide-ide-run': 'src/premium/ide-pro-3d/IdePro3DStudio.tsx',
};

test('les ancres « câblé » correspondent à un data-guide-id réel dans le DOM', () => {
  for (const anchor of getWiredAnchors()) {
    const rel = SOURCE_BY_ANCHOR[anchor.id];
    assert.ok(rel, `fichier source non référencé pour l'ancre ${anchor.id}`);
    const src = readFileSync(`${root}${rel}`, 'utf8');
    assert.ok(
      src.includes(`data-guide-id="${anchor.id}"`),
      `L'ancre ${anchor.id} (${anchor.label}) n'est pas posée dans ${rel}.`,
    );
  }
});

test('aucune ancre fictive : toute entrée « câblé » est présente dans le registre et le DOM', () => {
  const wired = getWiredAnchors();
  assert.ok(wired.length >= 6, 'au moins 6 ancres câblées attendues');
  for (const a of wired) {
    assert.ok(GUIDE_ANCHORS.includes(a), 'ancre câblée absente du registre');
    assert.ok(SOURCE_BY_ANCHOR[a.id], 'ancre câblée sans fichier source de preuve');
  }
});
