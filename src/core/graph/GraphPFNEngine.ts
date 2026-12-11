import { z } from 'zod';

export const GraphPFNGraphSchema = z.object({
  nodes: z.array(z.object({ id: z.string(), label: z.string().optional(), kind: z.string().optional() })),
  edges: z.array(z.object({ source: z.string(), target: z.string(), kind: z.string().optional() })),
  features: z.record(z.string(), z.array(z.number())).optional(),
});

export type GraphPFNGraph = z.infer<typeof GraphPFNGraphSchema>;

export function analyzeGraphPFN(input: GraphPFNGraph) {
  const graph = GraphPFNGraphSchema.parse(input);
  const degree = new Map(graph.nodes.map((node) => [node.id, 0]));
  const propagation = new Map(graph.nodes.map((node) => [node.id, 0]));
  for (const edge of graph.edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  let changed = true;
  for (let round = 0; round < 3 && changed; round += 1) {
    changed = false;
    for (const edge of graph.edges) {
      const sourceScore = degree.get(edge.source) ?? 0;
      const targetScore = degree.get(edge.target) ?? 0;
      if ((propagation.get(edge.target) ?? 0) < sourceScore) {
        propagation.set(edge.target, sourceScore);
        changed = true;
      }
      if ((propagation.get(edge.source) ?? 0) < targetScore) {
        propagation.set(edge.source, targetScore);
        changed = true;
      }
    }
  }
  const maxDegree = Math.max(1, ...degree.values());
  const maxProp = Math.max(1, ...propagation.values());
  return graph.nodes.map((node) => {
    const centrality = (degree.get(node.id) ?? 0) / maxDegree;
    const impact = (propagation.get(node.id) ?? 0) / maxProp;
    const criticality = Math.round((centrality * 0.55 + impact * 0.45) * 100) / 100;
    return { id: node.id, label: node.label ?? node.id, kind: node.kind, centrality, impact, criticality };
  });
}
