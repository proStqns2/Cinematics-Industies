export type RuntimeStatus = 'ready' | 'initializing' | 'unavailable' | 'failed' | 'disabled' | 'running' | 'paused' | 'busy';
export type CapabilityLevel = 'editor' | 'syntax' | 'compile' | 'execute' | 'scene' | 'debug' | 'export';

export interface RuntimeDescriptor {
  id: string;
  languageId: string;
  displayName: string;
  version: string;
  status: RuntimeStatus;
  capabilities: CapabilityLevel[];
  platforms: string[];
  maxExecutionMs: number;
  maxSourceBytes: number;
  isolation: string;
  lastHealthCheck?: number;
  detail?: string;
}

export class RuntimeRegistry {
  private readonly runtimes = new Map<string, RuntimeDescriptor>();

  register(descriptor: RuntimeDescriptor): void {
    if (!descriptor.id.trim() || this.runtimes.has(descriptor.id)) throw new Error(`Runtime already registered or invalid: ${descriptor.id}`);
    this.runtimes.set(descriptor.id, { ...descriptor, capabilities: [...descriptor.capabilities], platforms: [...descriptor.platforms] });
  }

  update(id: string, update: Partial<RuntimeDescriptor>): RuntimeDescriptor {
    const current = this.runtimes.get(id);
    if (!current) throw new Error(`Unknown runtime: ${id}`);
    const next = { ...current, ...update, id: current.id };
    this.runtimes.set(id, next);
    return { ...next };
  }

  get(id: string): RuntimeDescriptor | undefined {
    const runtime = this.runtimes.get(id);
    return runtime ? { ...runtime, capabilities: [...runtime.capabilities], platforms: [...runtime.platforms] } : undefined;
  }

  list(): RuntimeDescriptor[] { return [...this.runtimes.values()].map((item) => ({ ...item, capabilities: [...item.capabilities], platforms: [...item.platforms] })); }
}
