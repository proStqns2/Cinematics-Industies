import { z } from 'zod';

export const SparkArtifactSchema = z.object({
  title: z.string(),
  kind: z.enum(['cinematics', 'sysml', 'cad3d', 'csharp']),
  payload: z.record(z.string(), z.unknown()),
});

export type SparkArtifact = z.infer<typeof SparkArtifactSchema>;

export function parseSparkArtifacts(text: string): SparkArtifact[] {
  const matches = text.matchAll(/\[([^\]]+)\]\s*```(?:json)?\s*([\s\S]*?)```/gi);
  const artifacts: SparkArtifact[] = [];
  for (const match of matches) {
    try {
      const label = match[1].toLowerCase();
      const kind = label.includes('cinématique') || label.includes('3952')
        ? 'cinematics'
        : label.includes('sysml')
          ? 'sysml'
          : label.includes('3d') && label.includes('cad')
            ? 'cad3d'
            : 'csharp';
      const payload = JSON.parse(match[2]);
      const parsed = SparkArtifactSchema.safeParse({ title: match[1], kind, payload });
      if (parsed.success) artifacts.push(parsed.data);
    } catch {
      // Invalid blocks are ignored; the conversation text remains usable.
    }
  }
  return artifacts;
}
