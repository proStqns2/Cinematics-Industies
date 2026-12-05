import {
  FrameworkServiceRegistry,
  defaultFrameworkRegistry,
} from './registry';
import { SiAiManager } from './managers/aiManager';
import { SiDiagramManager } from './managers/diagramManager';
import { SiThreeCadManager } from './managers/threeCadManager';
import { SiScientificManager } from './managers/scientificManager';
import { SiCollaborationManager } from './managers/collaborationManager';
import { SiDataManager } from './managers/dataManager';

/* ============================================================================
 * SI-STUDIO CORE — CENTRAL TECHNOLOGY ORCHESTRATION ENGINE
 * & UNIFIED ENGINEERING API
 * Développement de RYAD YAZIDI
 *
 * Architecture :
 *   SI-STUDIO CORE
 *     ↓ Framework & Service Registry
 *     ↓ 6 Managers (AI · Diagram · 3D · Scientific · Collaboration · Data)
 *     ↓ Unified Engineering API (façade + bus d'événements typé)
 * ========================================================================== */

export type CoreEventTopic =
  | 'registry:audited'
  | 'ai:workflow_done'
  | 'diagram:rendered'
  | 'cad:step_exported'
  | 'scientific:computed'
  | 'collab:lock_changed'
  | 'data:backup_created';

export interface CoreBusEvent {
  id: string;
  topic: CoreEventTopic;
  source: string;
  summary: string;
  timestamp: string;
}

type EventListener = (ev: CoreBusEvent) => void;

export const NX_MONOREPO_PROJECTS = [
  { name: 'si-studio-web', root: '.', type: 'application', tier: 'Niveau 1', desc: 'Frontend React 19 + Vite 6 + Tailwind 4 + SI-Studio Core' },
  { name: 'si-studio-api', root: 'src/server', type: 'application', tier: 'Niveau 1', desc: 'Backend Node REST /api/v1/* + SSE + Rate Limiter' },
  { name: 'scientific-fastapi', root: 'services/scientific-fastapi', type: 'application', tier: 'Niveau 2', desc: 'Microservice Python FastAPI + NumPy / SciPy / SymPy / OCP' },
  { name: 'wasm-solver', root: 'services/wasm-solver', type: 'library', tier: 'Niveau 3', desc: 'Crate Rust + wasm-bindgen (Newton 4R, Varignon, Monte-Carlo)' },
  { name: 'pyspark-engine', root: 'pyspark_engine', type: 'library', tier: 'Niveau 3', desc: 'Moteur PySpark analytique & DataFrames' },
  { name: 'distributed-compute', root: 'services/distributed-compute', type: 'application', tier: 'Niveau 3', desc: 'Stack Docker Spark 3.5 + Redis 7 + FastAPI' },
] as const;

export class SiStudioCoreEngine {
  readonly version = '5.1.0-nx-core';
  readonly author = 'Développement de RYAD YAZIDI';

  readonly registry: FrameworkServiceRegistry;
  readonly ai: SiAiManager;
  readonly diagram: SiDiagramManager;
  readonly cad3d: SiThreeCadManager;
  readonly scientific: SiScientificManager;
  readonly collaboration: SiCollaborationManager;
  readonly data: SiDataManager;

  private readonly listeners = new Set<EventListener>();
  private readonly eventLog: CoreBusEvent[] = [];

  constructor(registry: FrameworkServiceRegistry = defaultFrameworkRegistry) {
    this.registry = registry;
    this.ai = new SiAiManager();
    this.diagram = new SiDiagramManager();
    this.cad3d = new SiThreeCadManager();
    this.scientific = new SiScientificManager();
    this.collaboration = new SiCollaborationManager();
    this.data = new SiDataManager();
  }

  emit(topic: CoreEventTopic, source: string, summary: string): CoreBusEvent {
    const ev: CoreBusEvent = {
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      topic,
      source,
      summary,
      timestamp: new Date().toTimeString().slice(0, 8),
    };
    this.eventLog.unshift(ev);
    if (this.eventLog.length > 60) this.eventLog.length = 60;
    for (const fn of this.listeners) fn(ev);
    return ev;
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getEventLog(): CoreBusEvent[] {
    return [...this.eventLog];
  }

  getManagersOverview() {
    return [
      { id: this.ai.id, label: this.ai.label, sub: 'GPT · Gemini · Vercel AI · LangGraph · Agents', domain: 'ai' as const, count: this.ai.listAgents().length, unit: 'agents' },
      { id: this.diagram.id, label: this.diagram.label, sub: 'React Flow · Mermaid · Cytoscape · D3', domain: 'diagram' as const, count: this.diagram.technologies.length, unit: 'moteurs' },
      { id: this.cad3d.id, label: this.cad3d.label, sub: 'Three.js · CAD (STEP/OCP) · Matter.js', domain: '3d-cad' as const, count: this.cad3d.technologies.length, unit: 'modules' },
      { id: this.scientific.id, label: this.scientific.label, sub: 'Python · SciPy · SymPy · WASM · Workers', domain: 'scientific' as const, count: this.scientific.technologies.length, unit: 'backends' },
      { id: this.collaboration.id, label: this.collaboration.label, sub: 'Yjs · Realtime · BroadcastChannel · SSE', domain: 'collaboration' as const, count: this.collaboration.technologies.length, unit: 'canaux' },
      { id: this.data.id, label: this.data.label, sub: 'Supabase · PostgreSQL · REST v1 · Cache', domain: 'data' as const, count: this.data.technologies.length, unit: 'couches' },
    ];
  }
}

let singleton: SiStudioCoreEngine | null = null;

/** Retourne l'instance partagée de `Unified Engineering API` (`SI-STUDIO CORE`). */
export function getUnifiedEngineeringApi(): SiStudioCoreEngine {
  if (!singleton) singleton = new SiStudioCoreEngine();
  return singleton;
}
