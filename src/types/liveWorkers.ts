export type WorkerId = 'kinematics' | 'media' | 'sysmlAudit';

export type WorkerStatus = 'idle' | 'ready' | 'running' | 'fallback' | 'error';

export interface WorkerRuntimeState {
  id: WorkerId;
  label: string;
  file: string;
  status: WorkerStatus;
  usingNativeWorker: boolean;
  jobsCompleted: number;
  lastDurationMs: number | null;
  lastMessage: string;
  lastRunAt: string | null;
}

export interface AgentMascotMeta {
  id: string;
  name: string;
  role: string;
  image: string;
  accent: string;
  ringColor: string;
  workerId?: WorkerId;
  techStack: string[];
  idleQuote: string;
  workingQuote: string;
  xpBase: number;
}

export const AGENT_MASCOT_SQUAD: AgentMascotMeta[] = [
  {
    id: 'cinematique',
    name: 'Agent Cinématique',
    role: 'Schématisation ISO 3952',
    image: '/agents/agent-cinematique.png',
    accent: 'text-orange-300',
    ringColor: 'border-orange-400/55 shadow-orange-500/25',
    workerId: 'kinematics',
    techStack: ['SVG + D3 Zoom', 'ISO 3952', 'Comlink'],
    idleQuote: 'Mes axes z sont alignés au micron !',
    workingQuote: 'Projection 2D/3D et balayage angulaire en cours…',
    xpBase: 420,
  },
  {
    id: 'liaisons',
    name: 'Agent des Liaisons',
    role: 'Graphe & Torseurs {V}',
    image: '/agents/agent-liaisons.png',
    accent: 'text-sky-300',
    ringColor: 'border-sky-400/55 shadow-sky-500/25',
    workerId: 'kinematics',
    techStack: ['Cytoscape.js', 'KaTeX', 'math.js'],
    idleQuote: 'h = m − Ic + 6γ, toujours sous contrôle.',
    workingQuote: 'Détection des cycles γ et calcul du rang jacobien…',
    xpBase: 390,
  },
  {
    id: 'auditeur',
    name: 'Auditeur SysML',
    role: 'Exigences (REQ) OK / KO',
    image: '/agents/agent-auditeur.png',
    accent: 'text-violet-300',
    ringColor: 'border-violet-400/55 shadow-violet-500/25',
    workerId: 'sysmlAudit',
    techStack: ['Zod', 'SysML REQ', 'Comlink'],
    idleQuote: 'Loupe prête. Aucun JSON invalide ne passe.',
    workingQuote: 'Inspection Zod et traçabilité des exigences…',
    xpBase: 510,
  },
  {
    id: 'architecte',
    name: 'Architecte SysML',
    role: 'Blocs (BDD / IBD)',
    image: '/agents/agent-architecte.png',
    accent: 'text-emerald-300',
    ringColor: 'border-emerald-400/55 shadow-emerald-500/25',
    workerId: 'sysmlAudit',
    techStack: ['Mermaid.js', 'PlantUML', 'SysML IBD'],
    idleQuote: 'Casque vissé ! Flux M·E·I prêts à câbler.',
    workingQuote: 'Compilation BDD/IBD vers Mermaid & PlantUML…',
    xpBase: 460,
  },
  {
    id: 'visionnaire',
    name: 'Visionnaire IA',
    role: 'Capture Multimédia',
    image: '/agents/agent-visionnaire.png',
    accent: 'text-amber-300',
    ringColor: 'border-amber-400/55 shadow-amber-500/25',
    workerId: 'media',
    techStack: ['pdfjs-dist', 'HTML5 Canvas', 'Offscreen'],
    idleQuote: 'Objectif calibré pour PDF, PNG et vidéos HD.',
    workingQuote: 'Différenciation de frames & extraction keyframes…',
    xpBase: 380,
  },
  {
    id: 'simulateur',
    name: 'Simulateur',
    role: 'Mouvements & Dynamique',
    image: '/agents/agent-simulateur.png',
    accent: 'text-rose-300',
    ringColor: 'border-rose-400/55 shadow-rose-500/25',
    workerId: 'kinematics',
    techStack: ['Matter.js', 'Three.js', 'Newton-Raphson'],
    idleQuote: 'Prêt à sprinter à 60 FPS !',
    workingQuote: 'Résolution Newton-Raphson & corps rigides 2D…',
    xpBase: 540,
  },
  {
    id: 'orchestre',
    name: "Chef d'Orchestre Gemini",
    role: 'Cerveau Multimodal IA',
    image: '/agents/agent-orchestre.png',
    accent: 'text-fuchsia-300',
    ringColor: 'border-fuchsia-400/55 shadow-fuchsia-500/25',
    techStack: ['@google/genai', 'PySpark', 'Spark SQL'],
    idleQuote: 'Baguettes levées pour une symphonie JSON.',
    workingQuote: 'Orchestration multimodale Gemini en cours…',
    xpBase: 680,
  },
  {
    id: 'manager',
    name: "Chef d'Orchestre : Manager",
    role: 'Synchro Live & Équipe',
    image: '/agents/agent-manager.png',
    accent: 'text-pink-300',
    ringColor: 'border-pink-400/55 shadow-pink-500/25',
    techStack: ['Yjs CRDT', 'Supabase Realtime', 'Broadcast'],
    idleQuote: 'Tout le monde est synchronisé sans conflit !',
    workingQuote: 'Diffusion CRDT Yjs et gestion des verrous Live…',
    xpBase: 610,
  },
];

// ============================================================================
// Worker Payloads & Results
// ============================================================================

export interface KinematicsSweepPoint {
  q: number;
  joints: Record<string, { x: number; y: number; z: number }>;
  speeds: Record<string, number>;
  accels: Record<string, number>;
  maxSpeed: number;
}

export interface KinematicsTopologySummary {
  N: number;
  L: number;
  components: number;
  cyclomaticGamma: number;
  sumDdl: number;
  staticUnknowns: number;
  mobilitySpatial: number;
  mobilityPlanar: number;
  hyperstaticSpatial: number;
  hyperstaticPlanar: number;
  openChainSolids: string[];
  closedLoopCount: number;
  cycles: string[][];
  isIsostaticSpatial: boolean;
  isIsostaticPlanar: boolean;
  grashofSummary: string | null;
}

export interface NewtonFourBarResult {
  converged: boolean;
  iterations: number;
  residual: number;
  theta3Deg: number;
  theta4Deg: number;
  omega3Ratio: number;
  omega4Ratio: number;
  history: Array<{ iter: number; residual: number; theta3Deg: number; theta4Deg: number }>;
  transmissionAngleDeg: number;
  equationLatex: string;
}

export interface KinematicsWorkerResult {
  topology: KinematicsTopologySummary;
  sweep: KinematicsSweepPoint[];
  peakSpeed: number;
  peakSpeedQ: number;
  peakAccel: number;
  meanResidualError: number;
  durationMs: number;
  executedInWorker: boolean;
}

export interface MediaFrameInput {
  index: number;
  timestampSec: number;
  width: number;
  height: number;
  /** Flattened RGBA bytes copied or transferred */
  rgba: Uint8ClampedArray;
}

export interface MediaKeyframeScore {
  index: number;
  timestampSec: number;
  motionScore: number;
  entropyScore: number;
  centroidX: number;
  centroidY: number;
  isKeyframe: boolean;
  tag: 'start' | 'peak_motion' | 'turning_point' | 'steady' | 'end';
}

export interface MediaWorkerResult {
  totalFrames: number;
  keyframeIndices: number[];
  scores: MediaKeyframeScore[];
  avgMotion: number;
  peakMotion: number;
  trackedPath: Array<{ x: number; y: number; t: number }>;
  durationMs: number;
  executedInWorker: boolean;
}

export interface SysmlAuditIssue {
  id: string;
  severity: 'ok' | 'info' | 'warning' | 'error';
  domain: 'REQ' | 'BDD' | 'IBD' | 'MECA';
  title: string;
  detail: string;
  targetId?: string;
}

export interface SysmlAuditWorkerResult {
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D';
  reqTotal: number;
  reqSatisfied: number;
  reqVerified: number;
  orphanSolids: string[];
  orphanBlocks: string[];
  disconnectedIbdParts: string[];
  flowCounts: { energy: number; matter: number; information: number };
  issues: SysmlAuditIssue[];
  mermaidJoints: string;
  mermaidBdd: string;
  plantUmlBdd: string;
  durationMs: number;
  executedInWorker: boolean;
}

// ============================================================================
// Live Collaboration Mode (Yjs CRDT + Presence + Soft Locks + Event Log)
// ============================================================================

export type LiveTransportMode = 'broadcast' | 'supabase' | 'hybrid' | 'cloudflare';

export interface LivePeerPresence {
  clientId: string;
  name: string;
  avatarId: string;
  color: string;
  activeWorkshop: string;
  selectedElementId: string | null;
  lockedElementId: string | null;
  cursorNote?: string;
  lastSeenAt: number;
  isSelf?: boolean;
}

export interface LiveElementLock {
  elementId: string;
  elementLabel: string;
  ownerId: string;
  ownerName: string;
  ownerColor: string;
  ownerAvatarId: string;
  acquiredAt: number;
  expiresAt: number;
}

export type LiveLogCategory = 'sync' | 'presence' | 'lock' | 'worker' | 'gemini' | 'physics' | 'system';

export interface LiveLogEntry {
  id: string;
  timestamp: string;
  category: LiveLogCategory;
  actor: string;
  avatarId?: string;
  message: string;
  detail?: string;
}

export interface LiveSharedPatch {
  projectId: string;
  projectName: string;
  motorQ?: number;
  updatedBy: string;
  updatedAt: number;
  summary: string;
  serializedProject?: string;
}

export interface LiveCommentThread {
  id: string;
  objectId: string;
  text: string;
  authorId: string;
  authorName: string;
  createdAt: number;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: number;
  replies: Array<{ id: string; authorId: string; authorName: string; text: string; createdAt: number }>;
}

export interface LiveRoomSnapshot {
  id: string;
  name: string;
  author: string;
  createdAt: number;
}

export interface LiveSessionState {
  enabled: boolean;
  roomId: string;
  transport: LiveTransportMode;
  connected: boolean;
  supabaseConnected: boolean;
  collabConnected: boolean;
  localConnected: boolean;
  connectionError: string | null;
  role: 'owner' | 'editor' | 'reader' | null;
  selfClientId: string;
  selfMemberId: string | null;
  selfName: string;
  selfAvatarId: string;
  selfColor: string;
  peers: LivePeerPresence[];
  locks: Record<string, LiveElementLock>;
  logs: LiveLogEntry[];
  syncCount: number;
  sharedMotorQ: number | null;
  lastSyncedAt: string | null;
  comments: LiveCommentThread[];
  snapshots: LiveRoomSnapshot[];
}
