export type SystemsEventMap = object;
type Listener<T> = (event: T) => void;

/** Small synchronous event bus; listener failures never interrupt core mutations. */
export class EventBus<Events extends SystemsEventMap> {
  private readonly listeners = new Map<keyof Events, Set<Listener<never>>>();

  on<K extends keyof Events>(type: K, listener: Listener<Events[K]>): () => void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    bucket.add(listener as Listener<never>);
    return () => this.off(type, listener);
  }

  off<K extends keyof Events>(type: K, listener: Listener<Events[K]>): void {
    const bucket = this.listeners.get(type);
    bucket?.delete(listener as Listener<never>);
    if (bucket?.size === 0) this.listeners.delete(type);
  }

  emit<K extends keyof Events>(type: K, event: Events[K]): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      try { (listener as Listener<Events[K]>)(event); } catch (error) { console.error('[SI-Systems] event listener failed', error); }
    }
  }

  clear(): void { this.listeners.clear(); }
}
