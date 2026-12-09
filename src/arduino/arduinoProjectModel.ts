import { z } from 'zod';

export const ARDUINO_PROJECT_SCHEMA_VERSION = 1 as const;
export const ARDUINO_PROJECT_STORAGE_PREFIX = 'si_studio:arduino:v1:project:';

export const ArduinoBoardIdSchema = z.enum([
  'uno-r3',
  'mega-2560',
  'nano-classic',
  'esp32-generic',
  'esp8266-generic',
  'custom',
]);
export type ArduinoBoardId = z.infer<typeof ArduinoBoardIdSchema>;

export const ArduinoComponentKindSchema = z.enum([
  'resistor', 'capacitor', 'inductor', 'diode', 'led', 'zener-diode',
  'bjt', 'mosfet', 'op-amp', 'logic-gate', 'voltage-source', 'current-source',
  'ground', 'switch', 'relay', 'motor', 'sensor', 'microcontroller',
  'arduino-board', 'connector', 'integrated-circuit', 'other',
]);

export const ArduinoPinSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(80),
  electricalType: z.enum(['passive', 'input', 'output', 'bidirectional', 'power', 'ground', 'analog', 'digital', 'unknown']).default('unknown'),
  capabilities: z.array(z.string().max(40)).max(16).default([]),
}).strict();

export const ArduinoComponentSchema = z.object({
  id: z.string().min(1).max(100),
  reference: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  kind: ArduinoComponentKindSchema,
  value: z.string().max(120).optional(),
  properties: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  pins: z.array(ArduinoPinSchema).max(128).default([]),
  position: z.object({ x: z.number().finite(), y: z.number().finite() }).default({ x: 0, y: 0 }),
  rotationDeg: z.number().finite().default(0),
}).strict();

export const ArduinoProjectSchema = z.object({
  schemaVersion: z.literal(ARDUINO_PROJECT_SCHEMA_VERSION),
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).default(''),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  boardId: ArduinoBoardIdSchema,
  boardProfileVersion: z.number().int().positive().default(1),
  components: z.array(ArduinoComponentSchema).max(2000).default([]),
  electricalNodes: z.array(z.object({
    id: z.string().min(1).max(100),
    pinIds: z.array(z.string().min(1).max(100)).min(1).max(512),
    label: z.string().max(80).optional(),
  }).strict()).max(10000).default([]),
  connections: z.array(z.object({
    id: z.string().min(1).max(100),
    fromPinId: z.string().min(1).max(100),
    toPinId: z.string().min(1).max(100),
    nodeId: z.string().min(1).max(100),
  }).strict()).max(20000).default([]),
  wires: z.array(z.object({
    id: z.string().min(1).max(100),
    connectionId: z.string().min(1).max(100),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#22c55e'),
    route: z.array(z.object({ x: z.number().finite(), y: z.number().finite() }).strict()).max(512).default([]),
  }).strict()).max(20000).default([]),
  firmwareFiles: z.array(z.object({
    id: z.string().min(1).max(100),
    path: z.string().min(1).max(240),
    language: z.enum(['arduino-cpp', 'header', 'json', 'ini']).default('arduino-cpp'),
    content: z.string().max(1_000_000),
  }).strict()).max(200).default([]),
  libraries: z.array(z.object({
    name: z.string().min(1).max(160),
    version: z.string().max(80).optional(),
    source: z.enum(['arduino-library-manager', 'platformio', 'local']).default('arduino-library-manager'),
  }).strict()).max(500).default([]),
  simulation: z.object({
    engine: z.enum(['none', 'ngspice', 'openmodelica']).default('none'),
    status: z.enum(['not-configured', 'ready', 'running', 'completed', 'failed', 'cancelled']).default('not-configured'),
    settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  }).strict().default({ engine: 'none', status: 'not-configured', settings: {} }),
  simulationResults: z.array(z.object({
    id: z.string().min(1).max(100),
    engine: z.enum(['ngspice', 'openmodelica']),
    sourceHash: z.string().min(1).max(160),
    completedAt: z.string().datetime(),
    series: z.array(z.object({
      name: z.string().min(1).max(120),
      unit: z.string().max(40),
      points: z.array(z.tuple([z.number().finite(), z.number().finite()])).max(2_000_000),
    }).strict()).max(500),
  }).strict()).max(100).default([]),
  validationResults: z.array(z.object({
    id: z.string().min(1).max(100),
    severity: z.enum(['critical', 'warning', 'recommendation', 'info']),
    ruleId: z.string().min(1).max(120),
    message: z.string().min(1).max(1000),
    entityIds: z.array(z.string().max(100)).max(100).default([]),
    validatedAt: z.string().datetime(),
  }).strict()).max(10000).default([]),
  assembly3d: z.object({
    adapter: z.enum(['blender-native']),
    status: z.enum(['not-configured', 'ready', 'out-of-sync', 'error']).default('not-configured'),
    sceneId: z.string().max(160).optional(),
    objectIds: z.array(z.string().max(160)).max(10000).default([]),
  }).strict().default({ adapter: 'blender-native', status: 'not-configured', objectIds: [] }),
  revision: z.number().int().nonnegative().default(0),
}).strict();

export type ArduinoStudioProject = z.infer<typeof ArduinoProjectSchema>;
export interface ArduinoProjectSummary {
  id: string;
  name: string;
  boardId: ArduinoBoardId;
  updatedAt: string;
  componentCount: number;
  connectionCount: number;
  firmwareFileCount: number;
}

export interface ArduinoBoardProfile {
  id: ArduinoBoardId;
  label: string;
  manufacturer: string;
  status: 'configured' | 'needs-exact-variant';
  mcu?: string;
  logicVoltageV?: number;
  flashKb?: number;
  sramKb?: number;
  digitalPins: string[];
  analogPins: string[];
  pwmPins: string[];
  interfaces: Record<string, string[]>;
  note: string;
}

/** Board details only appear as capabilities when this repository has a specific profile. */
export const ARDUINO_BOARD_PROFILES: readonly ArduinoBoardProfile[] = [
  {
    id: 'uno-r3', label: 'Arduino Uno Rev3', manufacturer: 'Arduino', status: 'configured',
    mcu: 'ATmega328P', logicVoltageV: 5, flashKb: 32, sramKb: 2,
    digitalPins: Array.from({ length: 14 }, (_, i) => `D${i}`),
    analogPins: Array.from({ length: 6 }, (_, i) => `A${i}`),
    pwmPins: ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'],
    interfaces: {
      UART: ['D0/RX', 'D1/TX'],
      I2C: ['A4/SDA', 'A5/SCL'],
      SPI: ['D10/SS', 'D11/MOSI', 'D12/MISO', 'D13/SCK'],
    },
    note: 'Profil local disponible. Les résultats de compilation, simulation et communication matérielle ne sont pas activés par ce profil seul.',
  },
  { id: 'mega-2560', label: 'Arduino Mega 2560', manufacturer: 'Arduino', status: 'needs-exact-variant', digitalPins: [], analogPins: [], pwmPins: [], interfaces: {}, note: 'Profil précis à ajouter avant toute validation de broches.' },
  { id: 'nano-classic', label: 'Arduino Nano (variante à préciser)', manufacturer: 'Arduino', status: 'needs-exact-variant', digitalPins: [], analogPins: [], pwmPins: [], interfaces: {}, note: 'Sélection de la révision et du MCU requise avant toute validation.' },
  { id: 'esp32-generic', label: 'ESP32 (carte à préciser)', manufacturer: 'Espressif / fabricants de cartes', status: 'needs-exact-variant', digitalPins: [], analogPins: [], pwmPins: [], interfaces: {}, note: 'Les broches et niveaux dépendent du module exact; aucune capacité n’est présumée.' },
  { id: 'esp8266-generic', label: 'ESP8266 (carte à préciser)', manufacturer: 'Espressif / fabricants de cartes', status: 'needs-exact-variant', digitalPins: [], analogPins: [], pwmPins: [], interfaces: {}, note: 'Les broches et niveaux dépendent du module exact; aucune capacité n’est présumée.' },
  { id: 'custom', label: 'Carte personnalisée', manufacturer: 'Utilisateur', status: 'needs-exact-variant', digitalPins: [], analogPins: [], pwmPins: [], interfaces: {}, note: 'Définissez une configuration explicite avant l’analyse électrique.' },
] as const;

export function getArduinoBoardProfile(id: ArduinoBoardId): ArduinoBoardProfile {
  const found = ARDUINO_BOARD_PROFILES.find((profile) => profile.id === id);
  if (!found) throw new Error(`Profil de carte Arduino inconnu: ${id}`);
  return found;
}

export function createArduinoStudioProject(options: {
  name?: string;
  boardId?: ArduinoBoardId;
  id?: string;
  now?: string;
} = {}): ArduinoStudioProject {
  const now = options.now ?? new Date().toISOString();
  const id = options.id ?? (globalThis.crypto?.randomUUID?.() ?? `ard-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  return ArduinoProjectSchema.parse({
    schemaVersion: ARDUINO_PROJECT_SCHEMA_VERSION,
    id,
    name: options.name?.trim() || 'Nouveau projet Arduino',
    description: '',
    createdAt: now,
    updatedAt: now,
    boardId: options.boardId ?? 'uno-r3',
    boardProfileVersion: 1,
    components: [],
    electricalNodes: [],
    connections: [],
    wires: [],
    firmwareFiles: [],
    libraries: [],
    simulation: { engine: 'none', status: 'not-configured', settings: {} },
    simulationResults: [],
    validationResults: [],
    assembly3d: { adapter: 'blender-native', status: 'not-configured', objectIds: [] },
    revision: 0,
  });
}

export interface ArduinoModelIssue {
  code: string;
  path: string;
  message: string;
}

export function validateArduinoStudioProject(value: unknown): {
  ok: boolean;
  project?: ArduinoStudioProject;
  issues: ArduinoModelIssue[];
} {
  const parsed = ArduinoProjectSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        code: issue.code,
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  const project = parsed.data;
  const issues: ArduinoModelIssue[] = [];
  const componentIds = new Set<string>();
  const references = new Set<string>();
  const pinIds = new Set<string>();
  const nodeIds = new Set<string>();
  const connectionIds = new Set<string>();
  const pinsPerNode = new Map<string, Set<string>>();
  const nodeForPin = new Map<string, string>();
  const wireConnections = new Set<string>();

  const addUnique = (set: Set<string>, valueToAdd: string, path: string, label: string) => {
    if (set.has(valueToAdd)) issues.push({ code: 'duplicate_id', path, message: `${label} « ${valueToAdd} » n’est pas unique.` });
    set.add(valueToAdd);
  };

  project.components.forEach((component, componentIndex) => {
    addUnique(componentIds, component.id, `components.${componentIndex}.id`, 'ID de composant');
    addUnique(references, component.reference.toUpperCase(), `components.${componentIndex}.reference`, 'Référence');
    component.pins.forEach((pin, pinIndex) => {
      addUnique(pinIds, pin.id, `components.${componentIndex}.pins.${pinIndex}.id`, 'ID de broche');
    });
  });

  project.electricalNodes.forEach((node, nodeIndex) => {
    addUnique(nodeIds, node.id, `electricalNodes.${nodeIndex}.id`, 'ID de nœud');
    const members = new Set<string>();
    node.pinIds.forEach((pinId) => {
      if (!pinIds.has(pinId)) {
        issues.push({ code: 'unknown_pin', path: `electricalNodes.${nodeIndex}.pinIds`, message: `La broche « ${pinId} » n’existe pas dans ce projet.` });
      }
      if (members.has(pinId)) {
        issues.push({ code: 'duplicate_node_member', path: `electricalNodes.${nodeIndex}.pinIds`, message: `La broche « ${pinId} » apparaît plusieurs fois dans le nœud.` });
      }
      members.add(pinId);
      const previousNode = nodeForPin.get(pinId);
      if (previousNode && previousNode !== node.id) {
        issues.push({ code: 'pin_on_multiple_nodes', path: `electricalNodes.${nodeIndex}.pinIds`, message: `La broche « ${pinId} » est affectée à plusieurs nœuds.` });
      } else {
        nodeForPin.set(pinId, node.id);
      }
    });
    pinsPerNode.set(node.id, members);
  });

  project.connections.forEach((connection, index) => {
    addUnique(connectionIds, connection.id, `connections.${index}.id`, 'ID de connexion');
    const members = pinsPerNode.get(connection.nodeId);
    if (!members) {
      issues.push({ code: 'unknown_node', path: `connections.${index}.nodeId`, message: `Le nœud « ${connection.nodeId} » n’existe pas.` });
    }
    for (const [field, pinId] of [['fromPinId', connection.fromPinId], ['toPinId', connection.toPinId]] as const) {
      if (!pinIds.has(pinId)) {
        issues.push({ code: 'unknown_pin', path: `connections.${index}.${field}`, message: `La broche « ${pinId} » n’existe pas.` });
      }
      if (members && !members.has(pinId)) {
        issues.push({ code: 'connection_node_mismatch', path: `connections.${index}.${field}`, message: `La broche « ${pinId} » n’appartient pas au nœud « ${connection.nodeId} ».` });
      }
      if (nodeForPin.has(pinId) && nodeForPin.get(pinId) !== connection.nodeId) {
        issues.push({ code: 'connection_node_mismatch', path: `connections.${index}.${field}`, message: `La broche « ${pinId} » est affectée à un autre nœud.` });
      }
    }
    if (connection.fromPinId === connection.toPinId) {
      issues.push({ code: 'self_connection', path: `connections.${index}`, message: 'Une connexion ne peut pas relier une broche à elle-même.' });
    }
  });

  project.wires.forEach((wire, index) => {
    if (!connectionIds.has(wire.connectionId)) {
      issues.push({ code: 'unknown_connection', path: `wires.${index}.connectionId`, message: `La connexion « ${wire.connectionId} » n’existe pas.` });
    }
    if (wireConnections.has(wire.connectionId)) {
      issues.push({ code: 'duplicate_wire_mapping', path: `wires.${index}.connectionId`, message: `La connexion « ${wire.connectionId} » possède plusieurs représentations de fil.` });
    }
    wireConnections.add(wire.connectionId);
  });

  return { ok: issues.length === 0, project: issues.length === 0 ? project : undefined, issues };
}

export function parseArduinoStudioProject(value: unknown): ArduinoStudioProject {
  const result = validateArduinoStudioProject(value);
  if (!result.ok || !result.project) {
    throw new Error(result.issues.map((issue) => `${issue.path}: ${issue.message}`).join(' · ') || 'Projet Arduino invalide.');
  }
  return result.project;
}
