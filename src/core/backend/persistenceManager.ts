/**
 * ============================================================================
 * SI-STUDIO CORE — OFFLINE-FIRST PERSISTENCE, SUPABASE & AES-GCM VAULT (ÉTAPE 1)
 * Développement de RYAD YAZIDI
 *
 * Bridges:
 *  1. IndexedDB (`idb-keyval`) for instant zero-blocking offline snapshots,
 *     local version checkpoints, and an offline Cloud sync queue (with safe
 *     in-memory fallback in non-browser / SSR / private-mode runtimes).
 *  2. Supabase Cloud (`src/engine/supabaseWorkspace.ts`) preserving 100% of the
 *     existing multi-workspace schema & RLS policies.
 *  3. Web Crypto API AES-GCM encrypted API Key Vault (`src/utils/cryptoStorage.ts`).
 * ========================================================================== */

import { del as idbDel, get as idbGet, keys as idbKeys, set as idbSet } from 'idb-keyval';
import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type { SIProjectState } from '../store/siProjectSchema';
import {
  createVersionSnapshot,
  fetchUserProfile,
  getInitialSession,
  listMyWorkspaces,
  listProjectVersions,
  listWorkspaceProjects,
  saveCloudProject,
  type CloudProjectRow,
  type CloudVersionRow,
  type CloudWorkspace,
  type UserProfile,
} from '../../engine/supabaseWorkspace';
import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  loadEncryptedApiKey,
  loadGeminiConfigMeta,
  purgeStoredApiKey,
  saveEncryptedApiKey,
  saveGeminiConfigMeta,
} from '../../utils/cryptoStorage';
import {
  ARDUINO_PROJECT_STORAGE_PREFIX,
  parseArduinoStudioProject,
  validateArduinoStudioProject,
  type ArduinoProjectSummary,
  type ArduinoStudioProject,
} from '../../arduino/arduinoProjectModel';

/* ── Storage Keys & Types ───────────────────────────────────────────────── */

const SNAPSHOT_PREFIX = 'si_studio:v12:snap:';
const CHECKPOINT_PREFIX = 'si_studio:v12:ckpt:';
const SYNC_QUEUE_KEY = 'si_studio:v12:pending_sync_queue';
const LAST_ACTIVE_KEY = 'si_studio:v12:last_active_project_id';

export interface LocalProjectSnapshot {
  projectId: string;
  name: string;
  domain: string;
  savedAt: string;
  solidsCount: number;
  jointsCount: number;
  requirementsCount: number;
  mechaProject: MechaProject;
  siState: SIProjectState;
  backend: 'indexeddb' | 'memory';
}

export interface LocalVersionCheckpoint {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  mechaProject: MechaProject;
  siState: SIProjectState;
}

export interface PendingCloudSyncItem {
  id: string;
  projectId: string;
  workspaceId: string;
  userId: string;
  isSpark: boolean;
  enqueuedAt: string;
  mechaProject: MechaProject;
  attempts: number;
  lastError?: string;
}

export interface VaultDiagnostics {
  hasKey: boolean;
  algorithm: 'AES-GCM-256' | 'fallback-b64' | 'none';
  maskedPrefix: string;
  model: string;
  mode: GeminiConfig['mode'];
  surface: GeminiConfig['surface'];
  subtleCryptoAvailable: boolean;
}

export interface SaveHybridResult {
  localOk: boolean;
  localBackend: 'indexeddb' | 'memory';
  cloudStatus: 'synced' | 'queued-offline' | 'skipped-unauthenticated' | 'error';
  cloudRowId?: string;
  savedAt: string;
  message: string;
}

/* ── Safe IndexedDB Wrapper with Automatic Memory Fallback ──────────────── */

const memoryFallback = new Map<string, unknown>();

function canUseIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  if (!canUseIndexedDb()) return memoryFallback.get(key) as T | undefined;
  try {
    return await idbGet<T>(key);
  } catch {
    return memoryFallback.get(key) as T | undefined;
  }
}

async function kvSet(key: string, value: unknown): Promise<'indexeddb' | 'memory'> {
  memoryFallback.set(key, value);
  if (!canUseIndexedDb()) return 'memory';
  try {
    await idbSet(key, value);
    return 'indexeddb';
  } catch {
    return 'memory';
  }
}

async function kvDel(key: string): Promise<void> {
  memoryFallback.delete(key);
  if (!canUseIndexedDb()) return;
  try {
    await idbDel(key);
  } catch {
    // ignore private mode errors
  }
}

async function kvKeys(): Promise<string[]> {
  if (!canUseIndexedDb()) return Array.from(memoryFallback.keys());
  try {
    const raw = await idbKeys();
    return raw.map((k) => String(k));
  } catch {
    return Array.from(memoryFallback.keys());
  }
}

/* ── Arduino Studio uses the existing IndexedDB-first persistence layer ── */
export async function saveArduinoStudioProject(input: unknown): Promise<{ project: ArduinoStudioProject; backend: 'indexeddb' | 'memory' }> {
  const project = parseArduinoStudioProject(input);
  const backend = await kvSet(`${ARDUINO_PROJECT_STORAGE_PREFIX}${project.id}`, project);
  return { project, backend };
}

export async function loadArduinoStudioProject(projectId: string): Promise<ArduinoStudioProject | null> {
  const stored = await kvGet<unknown>(`${ARDUINO_PROJECT_STORAGE_PREFIX}${projectId}`);
  if (stored === undefined) return null;
  return parseArduinoStudioProject(stored);
}

export async function listArduinoStudioProjects(): Promise<ArduinoProjectSummary[]> {
  const allKeys = await kvKeys();
  const projectKeys = allKeys.filter((key) => key.startsWith(ARDUINO_PROJECT_STORAGE_PREFIX));
  const projects: ArduinoProjectSummary[] = [];
  for (const key of projectKeys) {
    const stored = await kvGet<unknown>(key);
    if (stored === undefined) continue;
    const validation = validateArduinoStudioProject(stored);
    if (!validation.ok || !validation.project) continue;
    const project = validation.project;
    projects.push({
      id: project.id,
      name: project.name,
      boardId: project.boardId,
      updatedAt: project.updatedAt,
      componentCount: project.components.length,
      connectionCount: project.connections.length,
      firmwareFileCount: project.firmwareFiles.length,
    });
  }
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteArduinoStudioProject(projectId: string): Promise<void> {
  await kvDel(`${ARDUINO_PROJECT_STORAGE_PREFIX}${projectId}`);
}

/* ── 1. Local Offline-First Snapshots (IndexedDB / idb-keyval) ──────────── */

export async function saveLocalProjectSnapshot(
  mechaProject: MechaProject,
  siState: SIProjectState
): Promise<LocalProjectSnapshot> {
  const savedAt = new Date().toISOString();
  const snap: LocalProjectSnapshot = {
    projectId: mechaProject.id,
    name: mechaProject.name,
    domain: mechaProject.domain,
    savedAt,
    solidsCount: mechaProject.solids.length,
    jointsCount: mechaProject.joints.length,
    requirementsCount: mechaProject.requirements.length,
    mechaProject,
    siState,
    backend: canUseIndexedDb() ? 'indexeddb' : 'memory',
  };
  const backend = await kvSet(`${SNAPSHOT_PREFIX}${mechaProject.id}`, snap);
  snap.backend = backend;
  await kvSet(LAST_ACTIVE_KEY, mechaProject.id);
  return snap;
}

export async function loadLocalProjectSnapshot(
  projectId: string
): Promise<LocalProjectSnapshot | null> {
  const found = await kvGet<LocalProjectSnapshot>(`${SNAPSHOT_PREFIX}${projectId}`);
  return found ?? null;
}

export async function loadLastActiveLocalSnapshot(): Promise<LocalProjectSnapshot | null> {
  const lastId = await kvGet<string>(LAST_ACTIVE_KEY);
  if (!lastId) return null;
  return loadLocalProjectSnapshot(lastId);
}

export async function listLocalSnapshots(): Promise<
  Array<Omit<LocalProjectSnapshot, 'mechaProject' | 'siState'>>
> {
  const allKeys = await kvKeys();
  const snapKeys = allKeys.filter((k) => k.startsWith(SNAPSHOT_PREFIX));
  const items: Array<Omit<LocalProjectSnapshot, 'mechaProject' | 'siState'>> = [];
  for (const k of snapKeys) {
    const s = await kvGet<LocalProjectSnapshot>(k);
    if (!s) continue;
    items.push({
      projectId: s.projectId,
      name: s.name,
      domain: s.domain,
      savedAt: s.savedAt,
      solidsCount: s.solidsCount,
      jointsCount: s.jointsCount,
      requirementsCount: s.requirementsCount,
      backend: s.backend,
    });
  }
  return items.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteLocalSnapshot(projectId: string): Promise<void> {
  await kvDel(`${SNAPSHOT_PREFIX}${projectId}`);
}

/* ── 2. Named Local Version Checkpoints ─────────────────────────────────── */

export async function saveLocalVersionCheckpoint(
  mechaProject: MechaProject,
  siState: SIProjectState,
  label: string
): Promise<LocalVersionCheckpoint> {
  const id = `ckpt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const ckpt: LocalVersionCheckpoint = {
    id,
    projectId: mechaProject.id,
    label: label.trim() || `Checkpoint ${new Date().toLocaleTimeString('fr-FR')}`,
    createdAt: new Date().toISOString(),
    mechaProject,
    siState,
  };
  await kvSet(`${CHECKPOINT_PREFIX}${mechaProject.id}:${id}`, ckpt);
  return ckpt;
}

export async function listLocalVersionCheckpoints(
  projectId: string
): Promise<LocalVersionCheckpoint[]> {
  const allKeys = await kvKeys();
  const prefix = `${CHECKPOINT_PREFIX}${projectId}:`;
  const list: LocalVersionCheckpoint[] = [];
  for (const k of allKeys) {
    if (!k.startsWith(prefix)) continue;
    const item = await kvGet<LocalVersionCheckpoint>(k);
    if (item) list.push(item);
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* ── 3. Offline-First Cloud Sync Queue & Supabase Bridge ────────────────── */

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseClient());
}

export function isBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export async function getPendingCloudSyncQueue(): Promise<PendingCloudSyncItem[]> {
  const q = await kvGet<PendingCloudSyncItem[]>(SYNC_QUEUE_KEY);
  return Array.isArray(q) ? q : [];
}

export async function enqueuePendingCloudSync(
  item: Omit<PendingCloudSyncItem, 'id' | 'enqueuedAt' | 'attempts'>
): Promise<PendingCloudSyncItem[]> {
  const current = await getPendingCloudSyncQueue();
  const filtered = current.filter(
    (x) => !(x.projectId === item.projectId && x.workspaceId === item.workspaceId)
  );
  const entry: PendingCloudSyncItem = {
    ...item,
    id: `sync-${Date.now().toString(36)}`,
    enqueuedAt: new Date().toISOString(),
    attempts: 0,
  };
  const next = [...filtered, entry].slice(-25);
  await kvSet(SYNC_QUEUE_KEY, next);
  return next;
}

export async function flushPendingCloudSync(): Promise<{
  flushed: number;
  remaining: number;
  errors: string[];
}> {
  const queue = await getPendingCloudSyncQueue();
  if (queue.length === 0) return { flushed: 0, remaining: 0, errors: [] };
  if (!isBrowserOnline() || !isSupabaseConfigured()) {
    return { flushed: 0, remaining: queue.length, errors: ['Hors ligne ou Supabase inactif.'] };
  }

  let flushed = 0;
  const stillPending: PendingCloudSyncItem[] = [];
  const errors: string[] = [];

  for (const item of queue) {
    try {
      await saveCloudProject({
        workspaceId: item.workspaceId,
        userId: item.userId,
        project: item.mechaProject,
        isSparkGenerated: item.isSpark,
      });
      flushed += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur sync Supabase';
      errors.push(`${item.mechaProject.name}: ${msg}`);
      stillPending.push({ ...item, attempts: item.attempts + 1, lastError: msg });
    }
  }

  await kvSet(SYNC_QUEUE_KEY, stillPending);
  return { flushed, remaining: stillPending.length, errors };
}

/**
 * Unified save entry point: ALWAYS writes locally first (IndexedDB offline-first),
 * then pushes to Supabase if authenticated & online — otherwise queues safely for auto-flush.
 */
export async function saveProjectHybrid(opts: {
  mechaProject: MechaProject;
  siState: SIProjectState;
  userId?: string | null;
  workspaceId?: string | null;
  cloudId?: string;
  isSpark?: boolean;
  syncCloud?: boolean;
}): Promise<SaveHybridResult> {
  const local = await saveLocalProjectSnapshot(opts.mechaProject, opts.siState);

  if (!opts.syncCloud) {
    return {
      localOk: true,
      localBackend: local.backend,
      cloudStatus: 'skipped-unauthenticated',
      savedAt: local.savedAt,
      message: `Snapshot local sauvegardé (${local.backend}).`,
    };
  }

  if (!opts.userId || !opts.workspaceId) {
    return {
      localOk: true,
      localBackend: local.backend,
      cloudStatus: 'skipped-unauthenticated',
      savedAt: local.savedAt,
      message: `Sauvegardé en local (${local.backend}). Connectez Supabase Cloud pour la sync distante.`,
    };
  }

  if (!isBrowserOnline() || !isSupabaseConfigured()) {
    await enqueuePendingCloudSync({
      projectId: opts.mechaProject.id,
      workspaceId: opts.workspaceId,
      userId: opts.userId,
      isSpark: Boolean(opts.isSpark),
      mechaProject: opts.mechaProject,
    });
    return {
      localOk: true,
      localBackend: local.backend,
      cloudStatus: 'queued-offline',
      savedAt: local.savedAt,
      message: 'Hors ligne : snapshot local écrit et mis en file d’attente Supabase.',
    };
  }

  try {
    const row = await saveCloudProject({
      existingCloudId: opts.cloudId,
      workspaceId: opts.workspaceId,
      userId: opts.userId,
      project: opts.mechaProject,
      isSparkGenerated: Boolean(opts.isSpark),
    });
    return {
      localOk: true,
      localBackend: local.backend,
      cloudStatus: 'synced',
      cloudRowId: row?.id,
      savedAt: local.savedAt,
      message: `Synchronisé en local (${local.backend}) et sur Supabase Cloud.`,
    };
  } catch (err) {
    await enqueuePendingCloudSync({
      projectId: opts.mechaProject.id,
      workspaceId: opts.workspaceId,
      userId: opts.userId,
      isSpark: Boolean(opts.isSpark),
      mechaProject: opts.mechaProject,
    });
    return {
      localOk: true,
      localBackend: local.backend,
      cloudStatus: 'error',
      savedAt: local.savedAt,
      message: `Local OK · échec Supabase (mis en file): ${err instanceof Error ? err.message : 'erreur'}`,
    };
  }
}

/* ── 4. AES-GCM API Key Vault Facade (never leaks raw keys in diagnostics) ─ */

export async function getApiKeyVaultDiagnostics(): Promise<VaultDiagnostics> {
  const subtleCryptoAvailable =
    typeof crypto !== 'undefined' && typeof crypto.subtle !== 'undefined';

  if (typeof localStorage === 'undefined') {
    return {
      hasKey: false,
      algorithm: 'none',
      maskedPrefix: '',
      model: 'gemini-2.5-flash',
      mode: 'flash',
      surface: 'auto',
      subtleCryptoAvailable,
    };
  }

  const meta = loadGeminiConfigMeta();
  const rawEnvelope = localStorage.getItem('mecha_core_gemini_vault_v1');
  let algorithm: VaultDiagnostics['algorithm'] = 'none';
  if (rawEnvelope) {
    try {
      const parsed = JSON.parse(rawEnvelope) as { alg?: string };
      algorithm = parsed.alg === 'AES-GCM' ? 'AES-GCM-256' : 'fallback-b64';
    } catch {
      algorithm = 'none';
    }
  }

  const decrypted = await loadEncryptedApiKey().catch(() => '');
  const maskedPrefix =
    decrypted.length >= 8
      ? `${decrypted.slice(0, 4)}••••${decrypted.slice(-3)}`
      : decrypted.length > 0
        ? '••••'
        : '';

  return {
    hasKey: decrypted.length > 0,
    algorithm: decrypted.length > 0 ? algorithm : 'none',
    maskedPrefix,
    model: meta.model,
    mode: meta.mode,
    surface: meta.surface,
    subtleCryptoAvailable,
  };
}

/**
 * Clear in-memory fallback (primarily for clean test isolation).
 */
export function resetMemoryPersistenceForTests(): void {
  memoryFallback.clear();
}

/* ── 5. Consolidated Persistence Facade Object ──────────────────────────── */

export const persistenceManager = {
  // Arduino Studio local-first project repository
  saveArduinoStudioProject,
  loadArduinoStudioProject,
  listArduinoStudioProjects,
  deleteArduinoStudioProject,
  // Offline-first IndexedDB
  saveLocalProjectSnapshot,
  loadLocalProjectSnapshot,
  loadLastActiveLocalSnapshot,
  listLocalSnapshots,
  deleteLocalSnapshot,
  saveLocalVersionCheckpoint,
  listLocalVersionCheckpoints,
  // Hybrid Sync Queue & Supabase
  isSupabaseConfigured,
  isBrowserOnline,
  getPendingCloudSyncQueue,
  enqueuePendingCloudSync,
  flushPendingCloudSync,
  saveProjectHybrid,
  // Direct Supabase passthrough (preserving 100% of existing signatures)
  getInitialSession,
  fetchUserProfile,
  listMyWorkspaces,
  listWorkspaceProjects,
  saveCloudProject,
  createVersionSnapshot,
  listProjectVersions,
  // AES-GCM Key Vault
  saveEncryptedApiKey,
  loadEncryptedApiKey,
  purgeStoredApiKey,
  saveGeminiConfigMeta,
  loadGeminiConfigMeta,
  getApiKeyVaultDiagnostics,
};

export type { CloudProjectRow, CloudVersionRow, CloudWorkspace, UserProfile };
