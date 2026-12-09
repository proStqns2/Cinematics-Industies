import { z } from 'zod';

/** Zod-v4 validated event contract for cross-workshop engineering mutations. */
export const EngineeringChangeSchema = z.object({
  projectId: z.string().min(1).max(160),
  revision: z.number().int().nonnegative(),
  domains: z.array(z.enum(['kinematics', 'sysml', 'systemDesign', 'siCad', 'ide3d'])).min(1).max(5),
  changedIds: z.array(z.string().min(1).max(160)).max(500).default([]),
  reason: z.string().max(500).default(''),
  timestamp: z.string().datetime().default(() => new Date().toISOString()),
});
export type EngineeringChange = z.infer<typeof EngineeringChangeSchema>;
export type EngineeringChangeListener = (event: EngineeringChange) => void;

const MAX_DEPENDENTS = 2048;
const MAX_HISTORY = 256;

/**
 * Small synchronous domain bus: emits only validated change envelopes and computes
 * downstream dirty sets without coupling workshop stores or triggering global UI renders.
 */
export function createEngineeringEventBus() {
  const listeners = new Set<EngineeringChangeListener>();
  const dependencies = new Map<string, Set<string>>();
  const history: EngineeringChange[] = [];

  return {
    subscribe(listener: EngineeringChangeListener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(input: z.input<typeof EngineeringChangeSchema>) {
      const parsed = EngineeringChangeSchema.safeParse(input);
      if (!parsed.success) return { ok: false as const, error: parsed.error };
      const event = parsed.data;
      history.push(event);
      if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
      for (const listener of [...listeners]) {
        try { listener(event); } catch { /* observers cannot break a committed model edit */ }
      }
      return { ok: true as const, event };
    },
    registerDependency(sourceId: string, dependentId: string) {
      if (!sourceId || !dependentId || sourceId === dependentId || dependencies.size >= MAX_DEPENDENTS) return false;
      let next = dependencies.get(sourceId);
      if (!next) dependencies.set(sourceId, (next = new Set()));
      next.add(dependentId);
      return true;
    },
    invalidateFrom(sourceIds: string[]) {
      const dirty = new Set<string>();
      const queue = [...sourceIds];
      while (queue.length) {
        const current = queue.shift()!;
        if (dirty.has(current)) continue;
        dirty.add(current);
        for (const dependent of dependencies.get(current) ?? []) {
          if (!dirty.has(dependent)) queue.push(dependent);
        }
      }
      return dirty;
    },
    history() { return [...history]; },
    clearHistory() { history.length = 0; },
  };
}

export const engineeringEventBus = createEngineeringEventBus();
engineeringEventBus.registerDependency('kinematics', 'sysml');
engineeringEventBus.registerDependency('kinematics', 'siCad');
engineeringEventBus.registerDependency('siCad', 'kinematics');
engineeringEventBus.registerDependency('siCad', 'sysml');
engineeringEventBus.registerDependency('ide3d', 'siCad');
engineeringEventBus.registerDependency('ide3d', 'kinematics');
engineeringEventBus.registerDependency('systemDesign', 'sysml');

export function publishEngineeringChange(change: z.input<typeof EngineeringChangeSchema>) {
  return engineeringEventBus.publish(change);
}
