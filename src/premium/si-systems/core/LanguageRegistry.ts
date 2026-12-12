import type { CapabilityLevel } from './RuntimeRegistry';

export interface LanguageDescriptor {
  id: string;
  displayName: string;
  extensions: string[];
  editor: 'monaco' | 'native';
  runtimeId?: string;
  capabilities: CapabilityLevel[];
  description: string;
}

export class LanguageRegistry {
  private readonly languages = new Map<string, LanguageDescriptor>();
  register(language: LanguageDescriptor): void {
    if (!language.id.trim() || this.languages.has(language.id)) throw new Error(`Language already registered or invalid: ${language.id}`);
    this.languages.set(language.id, { ...language, extensions: [...language.extensions], capabilities: [...language.capabilities] });
  }
  get(id: string): LanguageDescriptor | undefined {
    const value = this.languages.get(id);
    return value ? { ...value, extensions: [...value.extensions], capabilities: [...value.capabilities] } : undefined;
  }
  list(): LanguageDescriptor[] { return [...this.languages.keys()].map((id) => this.get(id)!); }
}
