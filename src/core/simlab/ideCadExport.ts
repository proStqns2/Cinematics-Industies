import { createBlankCadScene, createCadObject, CadSceneSchema } from '../../apps/si-cad/model.ts';
import type { CadFeaturePart } from '../../premium/si-cad/siCadSchema';

/** Convert actual triangulated IDE geometry to SI-CAD's validated native scene format. */
export function idePartsToNativeCadScene(parts: CadFeaturePart[], documentName: string) {
  const scene = createBlankCadScene(`IDE Pro 3D · ${documentName.replace(/[^\p{L}\p{N}._-]/gu, '-')}`);
  scene.objects = parts.flatMap((part) => {
    const positions = part.csgData?.positions;
    if (!positions || positions.length < 9 || positions.length % 9 !== 0) return [];
    const object = createCadObject('mesh', part.name);
    object.meshPositions = [...positions];
    object.transform.position = [...part.position];
    object.transform.rotation = [...part.rotationDeg];
    if (part.customColor && /^#[0-9a-f]{6}$/i.test(part.customColor)) object.color = part.customColor;
    object.materialId = 'al-6061';
    object.densityKgM3 = 2700;
    return [object];
  });
  if (!scene.objects.length) throw new Error('Aucun mesh triangulé valide à exporter.');
  return CadSceneSchema.parse(scene);
}
