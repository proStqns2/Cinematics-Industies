export type SparkProvider =
  | 'google'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'deepseek'
  | 'mistral'
  | 'custom';

export interface SparkKeyEntry {
  id: string;
  provider: SparkProvider;
  label: string;
  model: string;
  key: string;
  endpoint?: string;
  active: boolean;
  status: 'unknown' | 'active' | 'invalid' | 'quota';
  latencyMs?: number;
  testedAt?: number;
}

const VAULT_KEY = 'si_spark_multi_key_vault_v1';
const WRAPPING_KEY = 'si_spark_aes_gcm_key_v1';

function b64(bytes: Uint8Array): string {
  let text = '';
  bytes.forEach((value) => { text += String.fromCharCode(value); });
  return btoa(text);
}

function fromB64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function getWrappingKey(): Promise<CryptoKey> {
  const raw = window.localStorage.getItem(WRAPPING_KEY);
  if (raw) {
    return window.crypto.subtle.importKey('raw', toArrayBuffer(fromB64(raw)), 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  const key = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const exported = await window.crypto.subtle.exportKey('raw', key);
  window.localStorage.setItem(WRAPPING_KEY, b64(new Uint8Array(exported)));
  return key;
}

export async function loadSparkKeyVault(): Promise<SparkKeyEntry[]> {
  if (!window.crypto?.subtle) return [];
  try {
    const raw = window.localStorage.getItem(VAULT_KEY);
    if (!raw) return [];
    const packed = JSON.parse(raw) as { iv: string; data: string };
    const key = await getWrappingKey();
    const plain = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(fromB64(packed.iv)) },
      key,
      toArrayBuffer(fromB64(packed.data)),
    );
    return JSON.parse(new TextDecoder().decode(plain)) as SparkKeyEntry[];
  } catch {
    return [];
  }
}

export async function saveSparkKeyVault(entries: SparkKeyEntry[]): Promise<void> {
  const key = await getWrappingKey();
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(entries));
  const encrypted = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: toArrayBuffer(iv) }, key, toArrayBuffer(plain));
  window.localStorage.setItem(VAULT_KEY, JSON.stringify({ iv: b64(iv), data: b64(new Uint8Array(encrypted)) }));
}

export function activeSparkKeys(entries: SparkKeyEntry[]): SparkKeyEntry[] {
  return entries.filter((entry) => entry.active && entry.key.trim().length > 0);
}

export async function testSparkKey(entry: SparkKeyEntry): Promise<SparkKeyEntry> {
  const started = performance.now();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Provider-Keys': JSON.stringify([{ provider: entry.provider, key: entry.key, model: entry.model }]),
  };
  try {
    const response = await fetch('/api/v1/spark/execute', {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Reply with: OK' }], model: entry.model, maxTokens: 8 }),
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    if (response.status === 401 || response.status === 403) {
      return { ...entry, status: 'invalid', latencyMs, testedAt: Date.now() };
    }
    if (response.status === 429 || response.status === 402) {
      return { ...entry, status: 'quota', latencyMs, testedAt: Date.now() };
    }
    if (!response.ok) return { ...entry, status: 'unknown', latencyMs, testedAt: Date.now() };
    return { ...entry, status: 'active', latencyMs, testedAt: Date.now() };
  } catch {
    return { ...entry, status: 'invalid', latencyMs: Math.max(1, Math.round(performance.now() - started)), testedAt: Date.now() };
  }
}
