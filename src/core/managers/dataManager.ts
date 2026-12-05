import { z } from 'zod';
import type { MechaProject } from '../../types/mecha';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { probeBackendHealth } from '../../live/liveBridge';

/* ============================================================================
 * SI-STUDIO CORE — DATA MANAGER (`Supabase · PostgreSQL · API v1 · LocalStorage`)
 * Développement de RYAD YAZIDI
 *
 * Centralise la santé des couches de persistance et la sérialisation validée Zod.
 * ========================================================================== */

export const ProjectBackupEnvelopeSchema = z.object({
  schema: z.literal('si-studio-backup-v5'),
  exportedAt: z.string(),
  author: z.string(),
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  checksumLength: z.number().int().nonnegative(),
  project: z.record(z.string(), z.unknown()),
});

export type ProjectBackupEnvelope = z.infer<typeof ProjectBackupEnvelopeSchema>;

export interface DataLayerHealth {
  localStorageAvailable: boolean;
  localStorageKeys: number;
  localStorageKb: number;
  supabaseConfigured: boolean;
  postgresTablesDefined: number;
  apiReachable: boolean | null;
}

export class SiDataManager {
  readonly id = 'data-manager';
  readonly label = 'Data Manager';
  readonly technologies = ['Supabase', 'PostgreSQL RLS (9 tables)', 'REST /api/v1', 'localStorage'];

  private lastApiReachable: boolean | null = null;

  getLocalMetrics(): DataLayerHealth {
    let available = false;
    let keys = 0;
    let bytes = 0;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        available = true;
        keys = window.localStorage.length;
        for (let i = 0; i < keys; i++) {
          const k = window.localStorage.key(i);
          if (!k) continue;
          bytes += (k.length + (window.localStorage.getItem(k) || '').length) * 2;
        }
      } catch {
        available = false;
      }
    }
    const sb = getSupabaseClient();
    return {
      localStorageAvailable: available,
      localStorageKeys: keys,
      localStorageKb: Number((bytes / 1024).toFixed(1)),
      supabaseConfigured: sb !== null,
      postgresTablesDefined: 9, // 6 socle + 3 incrémentales V5 (`src/server/schema.sql`)
      apiReachable: this.lastApiReachable,
    };
  }

  async probeApiHealth(baseUrl = ''): Promise<{ reachable: boolean; detail: string }> {
    const res = await probeBackendHealth({ baseUrl });
    this.lastApiReachable = res.reachable;
    return {
      reachable: res.reachable,
      detail: res.reachable
        ? `API joignable (uptime ${res.uptimeSec ?? 0}s)`
        : 'API Node hors-ligne (démarrer `npm run server` ou `npx nx run si-studio-api:serve`).',
    };
  }

  createValidatedBackup(project: MechaProject): ProjectBackupEnvelope {
    const serialized = JSON.stringify(project);
    return ProjectBackupEnvelopeSchema.parse({
      schema: 'si-studio-backup-v5',
      exportedAt: new Date().toISOString(),
      author: 'Développement de RYAD YAZIDI',
      projectId: project.id,
      projectName: project.name,
      checksumLength: serialized.length,
      project: JSON.parse(serialized) as Record<string, unknown>,
    });
  }
}
