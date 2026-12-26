export type WorkshopId =
  | 'home'
  | 'ingestion'
  | 'kinematics'
  | 'spark'
  | 'modeling'
  | 'joints'
  | 'sysml-home'
  | 'sysml-req'
  | 'sysml-bdd'
  | 'sysml-ibd'
  | 'sysml-stm'
  | 'sysml-seq'
  | 'sysml-uc'
  | 'sysml-act'
  | 'sysml-advanced'
  | 'si-cad'
  | 'system-design'
  | 'workspace'
  | 'export'
  | 'settings'
  | 'freecad-tech';

export type JointType =
  | 'encastrement'
  | 'pivot'
  | 'glissiere'
  | 'helicoidale'
  | 'pivot_glissant'
  | 'rotule'
  | 'rotule_doigt'
  | 'appui_plan'
  | 'lineaire_annulaire'
  | 'lineaire_rectiligne'
  | 'ponctuelle'
  | 'engrenage'
  | 'courroie_poulie'
  | 'chaine_pignon'
  | 'came_galet'
  | 'cremaillere'
  | 'cardan'
  | 'ressort'
  | 'amortisseur'
  | 'verin';

export type AxisName = 'x' | 'y' | 'z' | '-x' | '-y' | '-z';

export type Vec3 = {
  x: number;
  y: number;
  z: number;
};

export type DofVector = {
  tx: 0 | 1;
  ty: 0 | 1;
  tz: 0 | 1;
  rx: 0 | 1;
  ry: 0 | 1;
  rz: 0 | 1;
};

export interface SolidClass {
  id: string; // e.g., 'S0', 'S1', 'S2'
  name: string;
  shortName: string;
  color: string;
  isGround: boolean;
  material?: string;
  massKg?: number;
  parts: string[];
  role: string;
  /** Optional relative position for nodal graph layout (0..900 x 0..540) */
  graphPos?: { x: number; y: number };
}

export interface KinematicJoint {
  id: string; // e.g., 'L01'
  name: string;
  type: JointType;
  solid1: string; // ID e.g. 'S0'
  solid2: string; // ID e.g. 'S1'
  centerLabel: string; // e.g., 'O', 'A', 'B'
  position: Vec3; // Base 3D coordinate in schematic units
  axis: AxisName; // Main axis or normal
  secondaryAxis?: AxisName; // For linéaire rectiligne / rotule à doigt
  dof: DofVector;
  /** Effective independent DOF (e.g., 1 for helicoidale where tx & rx are coupled) */
  ddl: number;
  pitchMm?: number; // For helicoidale
  gearRatio?: number; // For engrenage
  isAssumed?: boolean;
  confidence: number; // 0..100
  geometricCondition: string;
  notes?: string;
}

export interface KinematicLinkSegment {
  solidId: string;
  from: Vec3;
  to: Vec3;
  kind?: 'bar' | 'piston' | 'ground' | 'wheel' | 'jaw' | 'screw' | 'nut' | 'carrier';
  radius?: number;
  label?: string;
}

export type MechanismPresetKind =
  | 'slider-crank'
  | 'screw-gripper'
  | 'planetary-gear'
  | 'four-bar'
  | 'geneva-drive'
  | 'cam-follower'
  | 'whitworth-quick-return'
  | 'toggle-clamp'
  | 'serial-2r'
  | 'serial-3r'
  | 'generic';

export interface KinematicParamDef {
  id: string;
  label: string;
  symbol: string;
  unit: string;
  min: number;
  max: number;
  defaultValue: number;
  step: number;
  drivenJointId?: string;
}

export interface KinematicSchemaConfig {
  preset: MechanismPresetKind;
  inputParam: KinematicParamDef;
  /** Additional independent coordinates for exact serial-chain solvers. */
  additionalInputParams?: KinematicParamDef[];
  dimensions: Record<string, number>;
  segments: KinematicLinkSegment[];
  description: string;
}

export interface MechanicalAnalysis {
  N: number; // Number of solids (including ground)
  L: number; // Number of joints
  connectedComponents: number;
  gamma: number; // Cyclomatic number L - N + c
  Ic: number; // Sum of independent DOFs
  Ns: number; // Sum of spatial joint constraints: Σ(6 - ddl)
  Es: number; // Independent body-equation count: 6(N - connectedComponents)
  IcPlanar: number; // Sum of planar DOFs in (x,y)
  mu: number; // Useful mobility
  mi: number; // Internal mobility
  m: number; // Total mobility mu + mi
  h: number; // Spatial hyperstatism h = m - Ic + 6*gamma
  hPlanar: number; // Planar hyperstatism h_p = m_p - Ic_p + 3*gamma
  status: 'isostatique' | 'hyperstatique_modere' | 'hyperstatique_critique' | 'hypostatique' | 'bloque';
  chainType: 'chaine_ouverte' | 'chaine_fermee_simple' | 'chaine_complexe';
  pedagogicalSummary: string;
  loopExplanations: string[];
}

export type ReqType = 'Fonctionnelle' | 'Performance' | 'Contrainte' | 'Sécurité';
export type ReqStatus = 'Vérifié' | 'Partiel' | 'À vérifier' | 'Non conforme';

export interface SysMLRequirement {
  id: string; // e.g., 'REQ-1.0'
  title: string;
  text: string;
  type: ReqType;
  criterion: string;
  targetValue?: number;
  unit?: string;
  linkedValueKey?: string; // e.g. 'blockId.valueName' for live impact check
  comparator?: '>=' | '<=' | '==' | 'range';
  status: ReqStatus;
  parentId?: string; // deriveReqt arrow
  satisfiedBy: string[]; // BDD block IDs
  verifiedBy: string; // Test/simulation name
  pos?: { x: number; y: number };
}

export type BlockStereotype =
  | 'system'
  | 'subsystem'
  | 'actuator'
  | 'sensor'
  | 'mechanical'
  | 'controller'
  | 'power';

export interface SysMLBlockValue {
  name: string;
  value: number | string;
  unit: string;
  editable?: boolean;
  min?: number;
  max?: number;
  step?: number;
}

export interface SysMLBddBlock {
  id: string; // e.g., 'BLK-SYS'
  name: string;
  stereotype: BlockStereotype;
  solidIds: string[]; // Synchronized highlights with kinematic classes!
  values: SysMLBlockValue[];
  operations: string[];
  parts: string[];
  description?: string;
  pos?: { x: number; y: number };
}

export type BddRelationType = 'composition' | 'aggregation' | 'generalization' | 'association';

export interface SysMLBddRelation {
  id: string;
  from: string; // parent / whole
  to: string; // child / part
  type: BddRelationType;
  multiplicity?: string;
  label?: string;
}

export type FlowNature = 'energy' | 'matter' | 'information';
export type ChainRole =
  | 'alimenter'
  | 'distribuer'
  | 'convertir'
  | 'transmettre'
  | 'agir'
  | 'acquerir'
  | 'traiter'
  | 'communiquer';

export interface SysMLIbdPort {
  id: string;
  name: string;
  kind: 'FlowPort' | 'ProxyPort';
  side: 'left' | 'right' | 'top' | 'bottom';
  offsetPct: number; // 15..85
  direction: 'in' | 'out' | 'inout';
  nature: FlowNature;
}

export interface SysMLIbdPart {
  id: string;
  name: string;
  typeName: string;
  blockId: string;
  solidIds: string[];
  chain: 'energie' | 'information' | 'externe';
  chainRole: ChainRole;
  x: number;
  y: number;
  width: number;
  height: number;
  ports: SysMLIbdPort[];
}

export interface SysMLIbdConnector {
  id: string;
  fromPartId: string;
  fromPortId: string;
  toPartId: string;
  toPortId: string;
  nature: FlowNature;
  label: string;
  subType: string; // e.g. 'Énergie mécanique (ω, C)', 'Signal PWM', 'Pièce brute'
}

export interface SysMLIbdModel {
  systemFrameName: string;
  externalInputs: Array<{ id: string; label: string; nature: FlowNature; y: number }>;
  externalOutputs: Array<{ id: string; label: string; nature: FlowNature; y: number }>;
  parts: SysMLIbdPart[];
  connectors: SysMLIbdConnector[];
}

export interface AmbiguityFlag {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  description: string;
  targetIds: string[]; // solid, joint, or req IDs
  suggestedPrompt: string;
  resolved?: boolean;
  resolutionNote?: string;
}

export interface HealthMetrics {
  overall: number; // 0..100
  sourceClarity: number; // 0..100
  kinematicCoherence: number; // 0..100
  isostaticScore: number; // 0..100
  sysmlTraceability: number; // 0..100
  verdict: string;
}

export interface VisionDetection {
  partName: string;
  category: 'bati' | 'actionneur' | 'capteur' | 'transmission' | 'effecteur' | 'liaison';
  suggestedSolidId: string;
  confidence: number;
  notes: string;
}

export interface MechaProject {
  id: string;
  version: string;
  name: string;
  subtitle: string;
  domain: string;
  sourceType: 'demo' | 'image' | 'pdf' | 'video';
  sourceSummary: string;
  createdAt: string;
  updatedAt: string;
  sourceClarity: number;
  mu: number;
  mi: number;
  pedagogicalNotes: string;
  loopExplanations: string[];
  visionDetections: VisionDetection[];
  solids: SolidClass[];
  joints: KinematicJoint[];
  kinematics: KinematicSchemaConfig;
  requirements: SysMLRequirement[];
  bddBlocks: SysMLBddBlock[];
  bddRelations: SysMLBddRelation[];
  ibd: SysMLIbdModel;
  ambiguities: AmbiguityFlag[];
}

export type TelemetryAgent = 'SYSTEM' | 'VISION' | 'CINÉMATIQUE' | 'SYSML' | 'AUDITEUR' | 'COPILOTE' | 'LABO';
export type TelemetryLevel = 'info' | 'success' | 'warn' | 'error' | 'humor';

export interface TelemetryLog {
  id: string;
  timestamp: string;
  agent: TelemetryAgent;
  level: TelemetryLevel;
  message: string;
  detail?: string;
}

export type GeminiSurface = 'auto' | 'ai-studio' | 'vertex-express' | 'custom';

export interface GeminiConfig {
  apiKey: string;
  surface: GeminiSurface;
  customBaseUrl: string;
  model: string;
  mode: 'flash' | 'pro' | 'lite' | 'custom';
  temperature: number;
  maxRetries: number;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  resolvedSurface?: 'ai-studio' | 'vertex-express' | 'custom';
}

export interface ImageAnnotation {
  id: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  label: string;
  color: string;
}

export type MotionEventKind =
  | 'start'
  | 'peak_velocity'
  | 'reversal'
  | 'stop_limit'
  | 'sample';

export interface MotionProfilePoint {
  timeSec: number;
  motionScore: number; // 0..100
  centroidXPct: number;
  centroidYPct: number;
  velX: number;
  velY: number;
  tag?: MotionEventKind;
}

export interface MotionAnalysisSummary {
  profile: MotionProfilePoint[];
  heatmapDataUrl: string;
  hotspotPct: { x: number; y: number; w: number; h: number };
  peakTimeSec: number;
  peakScore: number;
  reversalCount: number;
}

export interface TrackedSample {
  frameId: string;
  timeSec: number;
  xPct: number;
  yPct: number;
  method: 'manual' | 'ncc-patch' | 'centroid';
  confidence: number; // 0..100
}

export interface TrajectoryGeometryHint {
  kind: 'circular' | 'linear' | 'curved' | 'static';
  r2: number; // 0..1
  summary: string;
  jointHypothesis: string;
  centerPct?: { x: number; y: number };
  radiusPct?: number;
  lineAngleDeg?: number;
  avgSpeedPctPerSec: number;
  maxSpeedPctPerSec: number;
  totalPathPct: number;
  avgSpeedMmPerSec?: number;
}

export interface TrackedPointSeries {
  id: string;
  label: string;
  color: string;
  samples: TrackedSample[];
  geometryHint?: TrajectoryGeometryHint;
}

export interface ExtractedFrame {
  id: string;
  label: string;
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png';
  selected: boolean;
  timestampSec?: number;
  pageNumber?: number;
  textExcerpt?: string;
  motionScore?: number;
  eventTag?: MotionEventKind;
  motionCentroidPct?: { x: number; y: number };
}

export interface IngestedPayload {
  kind: 'image' | 'pdf' | 'video';
  fileName: string;
  fileSizeBytes: number;
  frames: ExtractedFrame[];
  extractedText: string;
  annotations: ImageAnnotation[];
  userContextPrompt: string;
  trackedSeries?: TrackedPointSeries[];
  motionSummary?: MotionAnalysisSummary;
  scaleMmPerWidthPct?: number;
}

/* ============================================================================
 * R&D LAB — COMPUTATIONAL MECHANICS, SYSML AUDIT & ADVERSARIAL REVIEW TYPES
 * ========================================================================== */
export interface DofMatrixRow {
  jointId: string;
  jointLabel: string;
  type: JointType;
  solid1: string;
  solid2: string;
  centerLabel: string;
  point: Vec3;
  axis: AxisName;
  axisVec: Vec3;
  dof: DofVector;
  ddl: number;
  staticUnknowns: number;
  coupled: boolean;
}

export interface KinematicChainSegment {
  id: string;
  solidIds: string[];
  jointIds: string[];
  label: string;
}

export interface KinematicLoopInfo {
  id: string;
  solidIds: string[];
  jointIds: string[];
  IcLoop: number;
  IcLoopPlanar: number;
  hLoopSpatial: number; // assuming local m_loop = 1 unless noted
  hLoopPlanar: number;
  status: 'isostatique' | 'hyperstatique' | 'hypostatique';
  pattern: 'slider-crank' | 'four-bar' | 'screw-loop' | 'epicyclic' | 'general';
  summary: string;
}

export interface BiconnectedSubsystem {
  id: string;
  solidIds: string[];
  jointIds: string[];
  gamma: number;
  Ic: number;
  hLocalSpatial: number;
  kind: 'chaine_ouverte' | 'isostatique' | 'hyperstatique' | 'hypostatique';
}

export interface RedundantJointFlag {
  jointId: string;
  severity: 'info' | 'warning' | 'critical';
  reason: string;
  suggestion: string;
}

export interface JacobianRankResult {
  equationsSpatial: number; // 6 * gamma
  unknownsSpatial: number; // Ic (in closed loops)
  rankSpatial: number;
  nullitySpatial: number; // computed loop mobility
  computedHSpatial: number; // 6*gamma - rankSpatial
  equationsPlanar: number; // 3 * gamma
  unknownsPlanar: number;
  rankPlanar: number;
  computedHPlanar: number;
  isSingular: boolean;
  note: string;
}

export interface LoopClosureInfo {
  kind: 'slider-crank' | 'four-bar' | 'screw-gripper' | 'planetary-gear' | 'general';
  detected: boolean;
  label: string;
  grashofClass?: string;
  equationsLatex: string[];
  parameters: Record<string, number>;
  residualMm: number;
  transmissionAngleDeg?: number;
}

export interface ComputationalMechanicsReport {
  dofMatrix: DofMatrixRow[];
  openChains: KinematicChainSegment[];
  closedLoops: KinematicLoopInfo[];
  subsystems: BiconnectedSubsystem[];
  jacobian: JacobianRankResult;
  redundantJoints: RedundantJointFlag[];
  detectedPattern: LoopClosureInfo['kind'];
  closure: LoopClosureInfo;
  assumptions: string[];
}

export type SysMLAuditSeverity = 'error' | 'warning' | 'info';
export type SysMLAuditCategory =
  | 'req-satisfy'
  | 'req-verify'
  | 'req-status'
  | 'bdd-ibd'
  | 'ibd-flow'
  | 'solid-sync';

export interface SysMLAuditIssue {
  id: string;
  severity: SysMLAuditSeverity;
  category: SysMLAuditCategory;
  title: string;
  description: string;
  targetIds: string[];
  targetWorkshop: WorkshopId;
  autoFixable: boolean;
  suggestedFix: string;
}

export interface SysMLAuditReport {
  score: number; // 0..100
  status: 'IN SYNC' | 'RE-VERIFIED' | 'DRIFT DETECTED';
  verifiedAt: string;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  issues: SysMLAuditIssue[];
  metrics: {
    reqTotal: number;
    reqSatisfied: number;
    reqVerified: number;
    bddTotal: number;
    bddInIbd: number;
    ibdPartsTotal: number;
    ibdConnectorsTotal: number;
    ibdConnectorsValid: number;
    solidsMapped: number;
    solidsTotal: number;
  };
}

export interface AdversarialPatch {
  kind: 'joint-type' | 'solid-reassign' | 'mobility' | 'gear-teeth' | 'req-add';
  jointId?: string;
  newType?: JointType;
  newAxis?: AxisName;
  partName?: string;
  fromSolidId?: string;
  toSolidId?: string;
  newMu?: number;
  newMi?: number;
  teeth?: { z1: number; z2: number; z0: number };
  req?: {
    title: string;
    text: string;
    criterion: string;
    type: ReqType;
  };
}

export interface AdversarialChallenge {
  id: string;
  category: 'liaison' | 'classe_equivalence' | 'mobilite' | 'exigence' | 'geometrie';
  title: string;
  severity: 'high' | 'medium' | 'low';
  targetIds: string[];
  initialClaim: string;
  counterClaim: string;
  mechanicalImpact: string;
  projectedH: number;
  deltaH: number;
  confidenceAlt: number;
  patch: AdversarialPatch;
  adopted?: boolean;
}

export interface AdversarialReviewReport {
  generatedAt: string;
  mode: 'gemini' | 'local';
  reviewerSummary: string;
  overallRisk: 'faible' | 'modere' | 'eleve';
  challenges: AdversarialChallenge[];
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  timestamp: string;
  content: string;
  appliedChanges?: string[];
  mode?: 'gemini' | 'local';
}

export interface PipelineProgress {
  running: boolean;
  stepIndex: number; // 0..4
  stepLabel: string;
  pct: number;
  steps: Array<{
    key: string;
    label: string;
    status: 'idle' | 'active' | 'done' | 'error';
  }>;
}
