import { z } from 'zod';

export const MecaScanResultSchema = z.object({
  solids: z.array(z.object({
    id: z.string(),
    label: z.string(),
    color: z.string(),
    confidence: z.number().min(0).max(1),
  })),
  joints: z.array(z.object({
    id: z.string(),
    type: z.enum(['pivot', 'glissiere', 'helicoidale', 'appui_plan', 'rotule', 'engrenage', 'came']),
    solid1: z.string(),
    solid2: z.string(),
    x: z.number(),
    y: z.number(),
    confidence: z.number().min(0).max(1),
  })),
  mobility: z.object({ N: z.number(), L: z.number(), gamma: z.number(), mu: z.number(), mi: z.number(), h: z.number() }),
  engine: z.enum(['deterministic', 'hf-vision']),
});

export type MecaScanResult = z.infer<typeof MecaScanResultSchema>;

export function scanMecaDescription(description: string): MecaScanResult {
  const text = description.toLowerCase();
  const piston = /piston|coulisseau|glissière|glissiere/.test(text);
  const gear = /engrenage|denture|gear|pignon/.test(text);
  const crank = /bielle|manivelle|quadrilatère|four bar/.test(text);
  const joints: MecaScanResult['joints'] = [];
  joints.push({ id: 'L0', type: 'pivot', solid1: 'S0', solid2: 'S1', x: 170, y: 320, confidence: 0.94 });
  if (crank) joints.push({ id: 'L1', type: 'pivot', solid1: 'S1', solid2: 'S2', x: 360, y: 260, confidence: 0.91 });
  if (piston) joints.push({ id: 'L2', type: 'glissiere', solid1: 'S2', solid2: 'S3', x: 560, y: 320, confidence: 0.89 });
  if (gear) joints.push({ id: 'L3', type: 'engrenage', solid1: 'S1', solid2: 'S3', x: 430, y: 210, confidence: 0.86 });
  const N = new Set(joints.flatMap((joint) => [joint.solid1, joint.solid2])).size;
  const L = joints.length;
  const gamma = Math.max(0, L - N + 1);
  return MecaScanResultSchema.parse({
    solids: [
      { id: 'S0', label: 'Bâti fixe', color: '#64748b', confidence: 0.98 },
      { id: 'S1', label: 'Arbre d’entrée', color: '#38bdf8', confidence: 0.93 },
      ...(crank ? [{ id: 'S2', label: 'Bielle / intermédiaire', color: '#f59e0b', confidence: 0.89 }] : []),
      ...(piston ? [{ id: 'S3', label: 'Piston / sortie', color: '#10b981', confidence: 0.87 }] : []),
    ],
    joints,
    mobility: { N, L, gamma, mu: 1, mi: 0, h: 1 - (N > 0 ? 1 : 0) + 6 * gamma },
    engine: 'deterministic',
  });
}
