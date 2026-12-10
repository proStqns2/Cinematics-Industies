import { z } from 'zod';
import type { MechaProject } from '../types/mecha';

/* ============================================================================
 * SYSML EXTENDED MODELS — STM (États), SEQ (Séquence), UC (Cas d'utilisation),
 * ACT (Activité) — Zod v4 validated, exportable to Mermaid, PlantUML & JSON.
 * ========================================================================== */

export type StmNodeKind = 'initial' | 'state' | 'composite' | 'choice' | 'fork' | 'final';

export const StmNodeSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['initial', 'state', 'composite', 'choice', 'fork', 'final']),
  label: z.string(),
  entryAction: z.string().optional(),
  doActivity: z.string().optional(),
  exitAction: z.string().optional(),
  color: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  x: z.number(),
  y: z.number(),
});

export const StmTransitionSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  event: z.string().default(''),
  guard: z.string().default(''),
  action: z.string().default(''),
});

export const StmDiagramSchema = z.object({
  title: z.string().default('Machine à états système'),
  nodes: z.array(StmNodeSchema),
  transitions: z.array(StmTransitionSchema),
});

export type StmNodeData = z.infer<typeof StmNodeSchema>;
export type StmTransitionData = z.infer<typeof StmTransitionSchema>;
export type StmDiagramModel = z.infer<typeof StmDiagramSchema>;

export type SeqLifelineKind = 'actor' | 'boundary' | 'control' | 'system' | 'entity' | 'database';
export type SeqMessageKind = 'sync' | 'async' | 'reply' | 'self' | 'create';
export type SeqFragmentKind = 'alt' | 'opt' | 'loop' | 'par' | 'ref';

export const SeqLifelineSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  stereotype: z.string().default('block'),
  kind: z.enum(['actor', 'boundary', 'control', 'system', 'entity', 'database']),
  color: z.string().default('#00F5D4'),
});

export const SeqMessageSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(['sync', 'async', 'reply', 'self', 'create']),
  guard: z.string().optional(),
  latencyMs: z.number().optional(),
});

export const SeqFragmentSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['alt', 'opt', 'loop', 'par', 'ref']),
  condition: z.string().default('condition'),
  startIdx: z.number().int().min(0),
  endIdx: z.number().int().min(0),
});

export const SeqDiagramSchema = z.object({
  title: z.string().default('Diagramme de séquence nominal'),
  lifelines: z.array(SeqLifelineSchema),
  messages: z.array(SeqMessageSchema),
  fragments: z.array(SeqFragmentSchema),
});

export type SeqLifeline = z.infer<typeof SeqLifelineSchema>;
export type SeqMessage = z.infer<typeof SeqMessageSchema>;
export type SeqFragment = z.infer<typeof SeqFragmentSchema>;
export type SeqDiagramModel = z.infer<typeof SeqDiagramSchema>;

export type UcNodeKind = 'actor_primary' | 'actor_secondary' | 'actor_system' | 'usecase' | 'boundary';
export type UcRelationKind = 'assoc' | 'include' | 'extend' | 'generalize';

export const UcNodeSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['actor_primary', 'actor_secondary', 'actor_system', 'usecase', 'boundary']),
  label: z.string().min(1),
  summary: z.string().optional(),
  priority: z.enum(['Haute', 'Moyenne', 'Basse']).optional(),
  precondition: z.string().optional(),
  nominalFlow: z.string().optional(),
  color: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  x: z.number(),
  y: z.number(),
});

export const UcRelationSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  kind: z.enum(['assoc', 'include', 'extend', 'generalize']),
  label: z.string().optional(),
});

export const UcDiagramSchema = z.object({
  title: z.string().default('Diagramme de cas d’utilisation'),
  systemName: z.string().default('Système étudié'),
  nodes: z.array(UcNodeSchema),
  relations: z.array(UcRelationSchema),
});

export type UcNodeData = z.infer<typeof UcNodeSchema>;
export type UcRelationData = z.infer<typeof UcRelationSchema>;
export type UcDiagramModel = z.infer<typeof UcDiagramSchema>;

export type ActNodeKind = 'initial' | 'action' | 'decision' | 'fork' | 'swimlane' | 'object' | 'final';

export const ActNodeSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['initial', 'action', 'decision', 'fork', 'swimlane', 'object', 'final']),
  label: z.string(),
  swimlane: z.string().default('Système'),
  durationHint: z.string().optional(),
  color: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  x: z.number(),
  y: z.number(),
});

export const ActFlowSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  guard: z.string().default(''),
  isObjectFlow: z.boolean().optional(),
});

export const ActDiagramSchema = z.object({
  title: z.string().default('Diagramme d’activité'),
  nodes: z.array(ActNodeSchema),
  flows: z.array(ActFlowSchema),
});

export type ActNodeData = z.infer<typeof ActNodeSchema>;
export type ActFlowData = z.infer<typeof ActFlowSchema>;
export type ActDiagramModel = z.infer<typeof ActDiagramSchema>;

export const SysMLExtendedBundleSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  stm: StmDiagramSchema,
  seq: SeqDiagramSchema,
  uc: UcDiagramSchema,
  act: ActDiagramSchema,
});

export type SysMLExtendedBundle = z.infer<typeof SysMLExtendedBundleSchema>;

/* ---------- BLANK FACTORIES (Start from zero!) ---------- */

export function createBlankStm(title = 'Nouvelle Machine à États'): StmDiagramModel {
  return {
    title,
    nodes: [
      { id: 'stm-init', kind: 'initial', label: 'Début', x: 80, y: 180 },
      {
        id: 'stm-1',
        kind: 'state',
        label: 'Attente',
        entryAction: 'initCapteurs()',
        doActivity: 'surveillerConsigne()',
        exitAction: '',
        color: '#00F5D4',
        x: 240,
        y: 145,
      },
    ],
    transitions: [
      { id: 'tr-1', source: 'stm-init', target: 'stm-1', event: 'powerOn', guard: '', action: '' },
    ],
  };
}

export function createBlankSeq(title = 'Nouveau Diagramme de Séquence'): SeqDiagramModel {
  return {
    title,
    lifelines: [
      { id: 'll-1', name: 'Utilisateur', stereotype: 'actor', kind: 'actor', color: '#F59E0B' },
      { id: 'll-2', name: 'Contrôleur', stereotype: 'block', kind: 'control', color: '#00F5D4' },
    ],
    messages: [
      { id: 'msg-1', from: 'll-1', to: 'll-2', label: 'démarrerCycle()', kind: 'sync' },
    ],
    fragments: [],
  };
}

export function createBlankUc(systemName = 'Mon Système'): UcDiagramModel {
  return {
    title: `Cas d’utilisation — ${systemName}`,
    systemName,
    nodes: [
      { id: 'uc-a1', kind: 'actor_primary', label: 'Opérateur', x: 60, y: 170 },
      {
        id: 'uc-1',
        kind: 'usecase',
        label: 'Piloter le système',
        priority: 'Haute',
        summary: 'Action principale attendue par l’utilisateur.',
        nominalFlow: '1. Sélectionner consigne\n2. Valider démarrage\n3. Observer retour',
        x: 340,
        y: 165,
      },
    ],
    relations: [{ id: 'ucr-1', source: 'uc-a1', target: 'uc-1', kind: 'assoc' }],
  };
}

export function createBlankAct(title = 'Nouveau Diagramme d’Activité'): ActDiagramModel {
  return {
    title,
    nodes: [
      { id: 'act-init', kind: 'initial', label: 'Début', swimlane: 'Opérateur', x: 320, y: 40 },
      { id: 'act-1', kind: 'action', label: 'Acquérir consigne', swimlane: 'Système', x: 250, y: 140 },
    ],
    flows: [{ id: 'af-1', source: 'act-init', target: 'act-1', guard: '' }],
  };
}

/* ---------- PROJECT-DERIVED SMART GENERATORS ---------- */

export function deriveExtendedSysmlFromProject(project: MechaProject): SysMLExtendedBundle {
  const sysName = project.name || 'Mécanisme ISO 3952';
  const param = project.kinematics.inputParam;
  const firstSolid = project.solids.find((s) => !s.isGround)?.shortName ?? 'Actionneur S1';
  const lastSolid = project.solids[project.solids.length - 1]?.shortName ?? 'Effecteur';
  const primaryReq = project.requirements[0]?.title ?? 'Assurer la cinématique nominale';

  return {
    version: '1.0',
    stm: {
      title: `États-Transitions — ${sysName}`,
      nodes: [
        { id: 'stm-init', kind: 'initial', label: 'Init', x: 40, y: 190 },
        {
          id: 'stm-idle',
          kind: 'state',
          label: 'Veille / Repos',
          entryAction: 'couperPuissance()',
          doActivity: 'lireCapteursPosition()',
          exitAction: 'armerFreinSecurite(false)',
          color: '#38BDF8',
          x: 160,
          y: 150,
        },
        {
          id: 'stm-homing',
          kind: 'state',
          label: 'Prise d’Origine',
          entryAction: `reset(${param.symbol}=0)`,
          doActivity: `piloterLent(${firstSolid})`,
          exitAction: 'validerZero()',
          color: '#A78BFA',
          x: 420,
          y: 150,
        },
        {
          id: 'stm-run',
          kind: 'state',
          label: 'Cycle Nominal',
          entryAction: 'activerBouclePID()',
          doActivity: `animer(${param.symbol} ∈ [${param.min};${param.max}] ${param.unit})`,
          exitAction: 'enregistrerTelemetrie()',
          color: '#10B981',
          x: 680,
          y: 150,
        },
        {
          id: 'stm-choice',
          kind: 'choice',
          label: 'Effort OK ?',
          x: 730,
          y: 330,
        },
        {
          id: 'stm-fault',
          kind: 'state',
          label: 'Arrêt Sécurité',
          entryAction: 'activerFreinUrgence()',
          doActivity: 'signalerDefautLED()',
          exitAction: 'acquitterAlarme()',
          color: '#F43F5E',
          x: 420,
          y: 325,
        },
        { id: 'stm-final', kind: 'final', label: 'Arrêt', x: 200, y: 345 },
      ],
      transitions: [
        { id: 'tr-0', source: 'stm-init', target: 'stm-idle', event: 'miseSousTension', guard: '', action: '' },
        { id: 'tr-1', source: 'stm-idle', target: 'stm-homing', event: 'cmdInit', guard: 'portesFermees', action: 'bip(1)' },
        { id: 'tr-2', source: 'stm-homing', target: 'stm-run', event: 'zeroAtteint', guard: 'capteurOK', action: 'startCycle()' },
        { id: 'tr-3', source: 'stm-run', target: 'stm-choice', event: 'tick10ms', guard: '', action: 'lireCouple()' },
        { id: 'tr-4', source: 'stm-choice', target: 'stm-run', event: '', guard: 'F <= F_max', action: '' },
        { id: 'tr-5', source: 'stm-choice', target: 'stm-fault', event: 'surcharge', guard: 'F > F_max', action: 'logDefaut()' },
        { id: 'tr-6', source: 'stm-fault', target: 'stm-idle', event: 'resetOperateur', guard: 'zoneLibre', action: '' },
        { id: 'tr-7', source: 'stm-idle', target: 'stm-final', event: 'arretSysteme', guard: '', action: 'saveState()' },
      ],
    },
    seq: {
      title: `Séquence nominale — ${sysName}`,
      lifelines: [
        { id: 'll-op', name: 'Opérateur', stereotype: 'actor', kind: 'actor', color: '#F59E0B' },
        { id: 'll-ihm', name: 'IHM / API', stereotype: 'boundary', kind: 'boundary', color: '#38BDF8' },
        { id: 'll-ctrl', name: 'Automate PID', stereotype: 'control', kind: 'control', color: '#00F5D4' },
        { id: 'll-act', name: firstSolid, stereotype: 'block', kind: 'system', color: '#10B981' },
        { id: 'll-eff', name: lastSolid, stereotype: 'block', kind: 'entity', color: '#A78BFA' },
      ],
      messages: [
        { id: 'm1', from: 'll-op', to: 'll-ihm', label: `saisirConsigne(${param.symbol}*)`, kind: 'sync', latencyMs: 12 },
        { id: 'm2', from: 'll-ihm', to: 'll-ctrl', label: 'lancerSequence(consigne)', kind: 'sync', latencyMs: 5 },
        { id: 'm3', from: 'll-ctrl', to: 'll-ctrl', label: 'verifierLimitesSecurite()', kind: 'self', latencyMs: 1 },
        { id: 'm4', from: 'll-ctrl', to: 'll-act', label: 'appliquerCommandePWM(u)', kind: 'async', latencyMs: 2 },
        { id: 'm5', from: 'll-act', to: 'll-eff', label: `transmettreMouvement(${project.joints.length} liaisons)`, kind: 'sync', latencyMs: 18 },
        { id: 'm6', from: 'll-eff', to: 'll-ctrl', label: `retourCapteur(${param.symbol}_mes)`, kind: 'reply', latencyMs: 2 },
        { id: 'm7', from: 'll-ctrl', to: 'll-ihm', label: 'publierTelemetrie(OK)', kind: 'async', latencyMs: 4 },
        { id: 'm8', from: 'll-ihm', to: 'll-op', label: 'afficherEtatNominal()', kind: 'reply', latencyMs: 8 },
      ],
      fragments: [
        { id: 'f1', kind: 'loop', condition: 'Tant que |ε| > tolérance (100 Hz)', startIdx: 3, endIdx: 5 },
      ],
    },
    uc: {
      title: `Cas d’utilisation — ${sysName}`,
      systemName: sysName,
      nodes: [
        { id: 'uc-op', kind: 'actor_primary', label: 'Opérateur SI', x: 50, y: 110 },
        { id: 'uc-tech', kind: 'actor_secondary', label: 'Technicien Maint.', x: 50, y: 310 },
        { id: 'uc-sup', kind: 'actor_system', label: 'Supervision Cloud', x: 740, y: 195 },
        {
          id: 'uc-1',
          kind: 'usecase',
          label: primaryReq.slice(0, 34),
          priority: 'Haute',
          summary: `Fonction principale du système ${sysName}.`,
          nominalFlow: '1. Initialiser origine\n2. Appliquer loi moteur\n3. Contrôler position finale',
          x: 310,
          y: 75,
        },
        {
          id: 'uc-2',
          kind: 'usecase',
          label: 'Vérifier sécurité & butées',
          priority: 'Haute',
          summary: 'Surveillance continue effort, hyperstaticité & fin de course.',
          x: 520,
          y: 155,
        },
        {
          id: 'uc-3',
          kind: 'usecase',
          label: `Régler paramètre ${param.symbol}`,
          priority: 'Moyenne',
          summary: `Ajustement de ${param.label} (${param.min}..${param.max} ${param.unit}).`,
          x: 295,
          y: 215,
        },
        {
          id: 'uc-4',
          kind: 'usecase',
          label: 'Diagnostiquer & calibrer',
          priority: 'Moyenne',
          summary: 'Lecture des jeux de liaisons et export rapport télémétrie.',
          x: 340,
          y: 335,
        },
      ],
      relations: [
        { id: 'ur-1', source: 'uc-op', target: 'uc-1', kind: 'assoc' },
        { id: 'ur-2', source: 'uc-op', target: 'uc-3', kind: 'assoc' },
        { id: 'ur-3', source: 'uc-1', target: 'uc-2', kind: 'include' },
        { id: 'ur-4', source: 'uc-3', target: 'uc-1', kind: 'extend' },
        { id: 'ur-5', source: 'uc-tech', target: 'uc-4', kind: 'assoc' },
        { id: 'ur-6', source: 'uc-sup', target: 'uc-2', kind: 'assoc' },
        { id: 'ur-7', source: 'uc-sup', target: 'uc-4', kind: 'assoc' },
      ],
    },
    act: {
      title: `Flux d’activité — ${sysName}`,
      nodes: [
        { id: 'a-init', kind: 'initial', label: 'Start', swimlane: 'Opérateur', x: 360, y: 20 },
        { id: 'a-1', kind: 'action', label: 'Acquérir consigne & mode', swimlane: 'Opérateur', x: 280, y: 100 },
        { id: 'a-dec', kind: 'decision', label: 'Sécurité OK ?', swimlane: 'Contrôle', x: 345, y: 200 },
        { id: 'a-fork', kind: 'fork', label: 'Parallèle', swimlane: 'Contrôle', x: 280, y: 310 },
        { id: 'a-2', kind: 'action', label: `Animer ${firstSolid}`, swimlane: 'Mécanique', x: 110, y: 390 },
        { id: 'a-3', kind: 'action', label: 'Mesurer effort & vitesse', swimlane: 'Capteurs', x: 430, y: 390 },
        { id: 'a-err', kind: 'action', label: 'Lever alarme arrêt', swimlane: 'Sécurité', x: 560, y: 200 },
        { id: 'a-obj', kind: 'object', label: 'Rapport Télémétrie JSON', swimlane: 'Cloud', x: 275, y: 500 },
        { id: 'a-end', kind: 'final', label: 'Fin', swimlane: 'Cloud', x: 360, y: 595 },
      ],
      flows: [
        { id: 'af-1', source: 'a-init', target: 'a-1', guard: '' },
        { id: 'af-2', source: 'a-1', target: 'a-dec', guard: '' },
        { id: 'af-3', source: 'a-dec', target: 'a-fork', guard: '[oui]' },
        { id: 'af-4', source: 'a-dec', target: 'a-err', guard: '[défaut]' },
        { id: 'af-5', source: 'a-fork', target: 'a-2', guard: '' },
        { id: 'af-6', source: 'a-fork', target: 'a-3', guard: '' },
        { id: 'af-7', source: 'a-2', target: 'a-obj', guard: '', isObjectFlow: true },
        { id: 'af-8', source: 'a-3', target: 'a-obj', guard: '', isObjectFlow: true },
        { id: 'af-9', source: 'a-obj', target: 'a-end', guard: '' },
        { id: 'af-10', source: 'a-err', target: 'a-end', guard: '' },
      ],
    },
  };
}

/* ---------- PERSISTENCE HELPERS ---------- */

const storageKey = (projectId: string) => `si_sysml_ext_v1:${projectId || 'default'}`;

export function createEmptyExtendedSysml(systemName = 'Nouveau Système'): SysMLExtendedBundle {
  return {
    version: '1.0',
    stm: { title: `stm [stateMachine] ${systemName}`, nodes: [], transitions: [] },
    seq: { title: `sd [interaction] ${systemName}`, lifelines: [], messages: [], fragments: [] },
    uc: { title: `uc [model] ${systemName}`, systemName, nodes: [], relations: [] },
    act: { title: `act [activity] ${systemName}`, nodes: [], flows: [] },
  };
}

export function loadExtendedSysml(project: MechaProject): SysMLExtendedBundle {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(storageKey(project.id));
      if (raw) {
        const parsed = SysMLExtendedBundleSchema.safeParse(JSON.parse(raw));
        if (parsed.success) return parsed.data;
      }
    } catch {
      // ignore corrupted storage
    }
  }
  // ZERO FORCED DEMO: always start blank unless the user explicitly loads a template or derives from ISO
  return createEmptyExtendedSysml(project.name || 'Nouveau Système');
}

export function saveExtendedSysml(projectId: string, bundle: SysMLExtendedBundle): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(projectId), JSON.stringify(bundle));
  } catch {
    // ignore quota
  }
}

/* ---------- MERMAID & PLANTUML EXPORTERS ---------- */

const safeId = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, '_');

export function exportStmToMermaid(stm: StmDiagramModel): string {
  const lines: string[] = ['stateDiagram-v2', `  %% ${stm.title}`];
  const nodeMap = new Map(stm.nodes.map((n) => [n.id, n]));

  for (const n of stm.nodes) {
    if (n.kind === 'initial' || n.kind === 'final') continue;
    const id = safeId(n.id);
    if (n.kind === 'choice') {
      lines.push(`  state ${id} <<choice>>`);
    } else {
      lines.push(`  state "${n.label.replace(/"/g, "'")}" as ${id}`);
      if (n.entryAction) lines.push(`  ${id} : entry / ${n.entryAction}`);
      if (n.doActivity) lines.push(`  ${id} : do / ${n.doActivity}`);
      if (n.exitAction) lines.push(`  ${id} : exit / ${n.exitAction}`);
    }
  }
  for (const t of stm.transitions) {
    const src = nodeMap.get(t.source);
    const dst = nodeMap.get(t.target);
    const s = src?.kind === 'initial' ? '[*]' : safeId(t.source);
    const d = dst?.kind === 'final' ? '[*]' : safeId(t.target);
    const parts = [
      t.event.trim(),
      t.guard.trim() ? `[${t.guard.trim()}]` : '',
      t.action.trim() ? `/ ${t.action.trim()}` : '',
    ].filter(Boolean);
    lines.push(parts.length ? `  ${s} --> ${d} : ${parts.join(' ')}` : `  ${s} --> ${d}`);
  }
  return lines.join('\n');
}

export function exportSeqToMermaid(seq: SeqDiagramModel): string {
  const lines: string[] = ['sequenceDiagram', `  %% ${seq.title}`];
  for (const ll of seq.lifelines) {
    const kw = ll.kind === 'actor' ? 'actor' : 'participant';
    lines.push(`  ${kw} ${safeId(ll.id)} as ${ll.name}`);
  }
  seq.messages.forEach((m, idx) => {
    for (const f of seq.fragments) {
      if (f.startIdx === idx) lines.push(`  ${f.kind} ${f.condition}`);
    }
    const arrow =
      m.kind === 'reply' ? '-->>' : m.kind === 'async' ? '-)' : '->>';
    const txt = m.guard ? `[${m.guard}] ${m.label}` : m.label;
    lines.push(`  ${safeId(m.from)}${arrow}${safeId(m.to)}: ${txt}`);
    for (const f of seq.fragments) {
      if (f.endIdx === idx) lines.push('  end');
    }
  });
  return lines.join('\n');
}

export function exportSeqToPlantUml(seq: SeqDiagramModel): string {
  const lines: string[] = ['@startuml', `title ${seq.title}`];
  for (const ll of seq.lifelines) {
    const kw =
      ll.kind === 'actor'
        ? 'actor'
        : ll.kind === 'database'
          ? 'database'
          : ll.kind === 'boundary'
            ? 'boundary'
            : ll.kind === 'control'
              ? 'control'
              : ll.kind === 'entity'
                ? 'entity'
                : 'participant';
    lines.push(`${kw} "${ll.name}" as ${safeId(ll.id)}`);
  }
  seq.messages.forEach((m, idx) => {
    for (const f of seq.fragments) {
      if (f.startIdx === idx) lines.push(`${f.kind} ${f.condition}`);
    }
    const arrow = m.kind === 'reply' ? '-->' : m.kind === 'async' ? '->>' : '->';
    lines.push(`${safeId(m.from)} ${arrow} ${safeId(m.to)} : ${m.label}`);
    for (const f of seq.fragments) {
      if (f.endIdx === idx) lines.push('end');
    }
  });
  lines.push('@enduml');
  return lines.join('\n');
}

export function exportUcToPlantUml(uc: UcDiagramModel): string {
  const lines: string[] = ['@startuml', 'left to right direction', `title ${uc.title}`];
  const actors = uc.nodes.filter((n) => n.kind.startsWith('actor_'));
  const cases = uc.nodes.filter((n) => n.kind === 'usecase');
  for (const a of actors) {
    lines.push(`actor "${a.label}" as ${safeId(a.id)}`);
  }
  lines.push(`rectangle "${uc.systemName}" {`);
  for (const c of cases) {
    lines.push(`  usecase "${c.label}" as ${safeId(c.id)}`);
  }
  lines.push('}');
  for (const r of uc.relations) {
    if (r.kind === 'include') lines.push(`${safeId(r.source)} .> ${safeId(r.target)} : <<include>>`);
    else if (r.kind === 'extend') lines.push(`${safeId(r.source)} .> ${safeId(r.target)} : <<extend>>`);
    else if (r.kind === 'generalize') lines.push(`${safeId(r.source)} --|> ${safeId(r.target)}`);
    else lines.push(`${safeId(r.source)} --> ${safeId(r.target)}`);
  }
  lines.push('@enduml');
  return lines.join('\n');
}

export function exportUcToMermaid(uc: UcDiagramModel): string {
  const lines: string[] = ['flowchart LR', `  %% ${uc.title}`];
  const actors = uc.nodes.filter((n) => n.kind.startsWith('actor_'));
  const cases = uc.nodes.filter((n) => n.kind === 'usecase');
  for (const a of actors) {
    lines.push(`  ${safeId(a.id)}[/"👤 ${a.label}"/]`);
  }
  lines.push(`  subgraph SYS["«system» ${uc.systemName}"]`);
  for (const c of cases) {
    lines.push(`    ${safeId(c.id)}(["${c.label}"])`);
  }
  lines.push('  end');
  for (const r of uc.relations) {
    if (r.kind === 'include') lines.push(`  ${safeId(r.source)} -. "«include»" .-> ${safeId(r.target)}`);
    else if (r.kind === 'extend') lines.push(`  ${safeId(r.source)} -. "«extend»" .-> ${safeId(r.target)}`);
    else if (r.kind === 'generalize') lines.push(`  ${safeId(r.source)} ==> ${safeId(r.target)}`);
    else lines.push(`  ${safeId(r.source)} --- ${safeId(r.target)}`);
  }
  return lines.join('\n');
}

export function exportActToMermaid(act: ActDiagramModel): string {
  const lines: string[] = ['flowchart TD', `  %% ${act.title}`];
  for (const n of act.nodes) {
    const id = safeId(n.id);
    if (n.kind === 'initial') lines.push(`  ${id}((●))`);
    else if (n.kind === 'final') lines.push(`  ${id}(((◉)))`);
    else if (n.kind === 'decision') lines.push(`  ${id}{"${n.label}"}`);
    else if (n.kind === 'fork') lines.push(`  ${id}["━━ ${n.label} ━━"]`);
    else if (n.kind === 'object') lines.push(`  ${id}[/"${n.label}"/]`);
    else lines.push(`  ${id}("${n.label}")`);
  }
  for (const f of act.flows) {
    const arrow = f.isObjectFlow ? '-.->' : '-->';
    lines.push(
      f.guard.trim()
        ? `  ${safeId(f.source)} ${arrow}|"${f.guard.trim()}"| ${safeId(f.target)}`
        : `  ${safeId(f.source)} ${arrow} ${safeId(f.target)}`
    );
  }
  return lines.join('\n');
}
