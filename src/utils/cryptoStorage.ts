import type { GeminiConfig, MechaProject } from '../types/mecha';

const KEY_STORAGE = 'mecha_core_gemini_vault_v1';
const CONFIG_STORAGE = 'mecha_core_gemini_cfg_v1';
const PROJECT_STORAGE = 'mecha_core_saved_project_v1';
const SALT_STORAGE = 'mecha_core_vault_salt_v1';

const DEFAULT_CONFIG: Omit<GeminiConfig, 'apiKey'> = {
  surface: 'auto',
  customBaseUrl: '',
  model: 'gemini-2.5-flash',
  mode: 'flash',
  temperature: 0.25,
  maxRetries: 2,
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getOrCreateSalt(): Uint8Array {
  const existing = localStorage.getItem(SALT_STORAGE);
  if (existing) {
    try {
      return base64ToBytes(existing);
    } catch {
      // regenerate below
    }
  }
  const salt = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(salt);
  } else {
    for (let i = 0; i < 16; i++) salt[i] = Math.floor(Math.random() * 256);
  }
  localStorage.setItem(SALT_STORAGE, bytesToBase64(salt));
  return salt;
}

async function deriveVaultKey(): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const originSeed = `${window.location.origin}::MECHA-CORE-SYSML-V1::${navigator.language}`;
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(originSeed),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    const salt = getOrCreateSalt();
    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations: 35000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

export async function saveEncryptedApiKey(apiKey: string): Promise<'aes-gcm' | 'fallback'> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    localStorage.removeItem(KEY_STORAGE);
    return 'aes-gcm';
  }
  const vaultKey = await deriveVaultKey();
  if (vaultKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = new TextEncoder();
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      vaultKey,
      enc.encode(trimmed)
    );
    const payload = JSON.stringify({
      alg: 'AES-GCM',
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(ciphertext)),
    });
    localStorage.setItem(KEY_STORAGE, payload);
    return 'aes-gcm';
  }
  // Graceful fallback for non-secure HTTP origins where subtle crypto is disabled
  const obfuscated = btoa(unescape(encodeURIComponent(trimmed)));
  localStorage.setItem(KEY_STORAGE, JSON.stringify({ alg: 'b64', ct: obfuscated }));
  return 'fallback';
}

export async function loadEncryptedApiKey(): Promise<string> {
  // Also allow optional Vite local env var during local dev (never committed)
  const envKey = (import.meta.env?.VITE_GEMINI_API_KEY as string | undefined) || '';
  const raw = localStorage.getItem(KEY_STORAGE);
  if (!raw) return envKey.trim();
  try {
    const parsed = JSON.parse(raw) as { alg: string; iv?: string; ct: string };
    if (parsed.alg === 'AES-GCM' && parsed.iv) {
      const vaultKey = await deriveVaultKey();
      if (!vaultKey) return envKey.trim();
      const iv = base64ToBytes(parsed.iv);
      const ct = base64ToBytes(parsed.ct);
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
        vaultKey,
        ct.buffer as ArrayBuffer
      );
      return new TextDecoder().decode(plain).trim();
    }
    if (parsed.alg === 'b64') {
      return decodeURIComponent(escape(atob(parsed.ct))).trim();
    }
  } catch {
    return envKey.trim();
  }
  return envKey.trim();
}

export function purgeStoredApiKey(): void {
  localStorage.removeItem(KEY_STORAGE);
  localStorage.removeItem(SALT_STORAGE);
  const meta = loadGeminiConfigMeta();
  saveGeminiConfigMeta({
    ...meta,
    lastTestOk: undefined,
    lastTestedAt: undefined,
    resolvedSurface: undefined,
  });
}

export function saveGeminiConfigMeta(cfg: Omit<GeminiConfig, 'apiKey'>): void {
  localStorage.setItem(CONFIG_STORAGE, JSON.stringify(cfg));
}

export function loadGeminiConfigMeta(): Omit<GeminiConfig, 'apiKey'> {
  const raw = localStorage.getItem(CONFIG_STORAGE);
  if (!raw) return { ...DEFAULT_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<Omit<GeminiConfig, 'apiKey'>>;
    const migratedModel =
      !parsed.model || parsed.model === 'gemini-3.8-flash' ? DEFAULT_CONFIG.model : parsed.model;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      model: migratedModel,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function loadFullGeminiConfig(): Promise<GeminiConfig> {
  const [apiKey, meta] = await Promise.all([
    loadEncryptedApiKey(),
    Promise.resolve(loadGeminiConfigMeta()),
  ]);
  return { ...meta, apiKey };
}

export function saveProjectSnapshot(project: MechaProject): void {
  try {
    localStorage.setItem(PROJECT_STORAGE, JSON.stringify(project));
  } catch {
    // Ignore quota overflow silently
  }
}

export function loadProjectSnapshot(): MechaProject | null {
  const raw = localStorage.getItem(PROJECT_STORAGE);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MechaProject;
    if (parsed && parsed.id && Array.isArray(parsed.solids) && Array.isArray(parsed.joints)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearProjectSnapshot(): void {
  localStorage.removeItem(PROJECT_STORAGE);
}

export function isWebCryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && typeof crypto.subtle !== 'undefined';
}
