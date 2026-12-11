import { z } from 'zod';

export const MecaScanResultSchema = z.object({
  solids: z.array(z.object({
    id: z.string(),
    label: z.string(),
    color: z.string(),
  })),
  joints: z.array(z.object({
    id: z.string(),
    type: z.enum(['pivot', 'glissiere', 'helicoidale', 'appui_plan', 'rotule', 'engrenage', 'came']),
    solid1: z.string(),
    solid2: z.string(),
    x: z.number(),
    y: z.number(),
  })),
  engine: z.literal('deterministic'),
});

export type MecaScanResult = z.infer<typeof MecaScanResultSchema>;

export function scanMecaDescription(description: string): MecaScanResult {
  const text = description.toLowerCase();
  const piston = /piston|coulisseau|glissière|glissiere/.test(text);
  const gear = /engrenage|denture|gear|pignon/.test(text);
  const crank = /bielle|manivelle|quadrilatère|four bar/.test(text);
  const joints: MecaScanResult['joints'] = [];
  joints.push({ id: 'L0', type: 'pivot', solid1: 'S0', solid2: 'S1', x: 170, y: 320 });
  if (crank) joints.push({ id: 'L1', type: 'pivot', solid1: 'S1', solid2: 'S2', x: 360, y: 260 });
  if (piston) joints.push({ id: 'L2', type: 'glissiere', solid1: 'S2', solid2: 'S3', x: 560, y: 320 });
  if (gear) joints.push({ id: 'L3', type: 'engrenage', solid1: 'S1', solid2: 'S3', x: 430, y: 210 });
  return MecaScanResultSchema.parse({
    solids: [
      { id: 'S0', label: 'Solide proposé 0', color: '#64748b' },
      { id: 'S1', label: 'Solide proposé 1', color: '#38bdf8' },
      ...(crank ? [{ id: 'S2', label: 'Solide proposé 2', color: '#f59e0b' }] : []),
      ...(piston ? [{ id: 'S3', label: 'Solide proposé 3', color: '#10b981' }] : []),
    ],
    joints,
    engine: 'deterministic',
  });
}
