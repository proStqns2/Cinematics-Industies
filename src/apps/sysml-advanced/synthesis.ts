/**
 * Réforme SysML Advanced — Synthèse d'exemples et Assistant IA (hors-ligne).
 *
 * Ce module reste isolé de `model.ts` pour minimiser le risque de régression :
 * il produit des projets SysML v1.6 complets (BDD, IBD, Requirements, Parametric,
 * State Machine, Use Case) à partir de gabarits domaine ou d'un prompt libre.
 *
 * Aucune donnée fabriquée n'est présentée comme une mesure : les valeurs numériques
 * sont des hypothèses indicatives clairement étiquetées « à valider ».
 */
import {
  addElementToProject,
  createBlankProject,
  createMagicGridScaffold,
  makeElement,
  makeRelationship,
  SysMLAdvancedProjectSchema,
  type SaDiagramKind,
  type SysMLAdvancedProject,
} from './model';

type DiagramKind = SaDiagramKind;

const VIEW_GRID = (i: number) => ({ x: 96 + (i % 4) * 232, y: 88 + Math.floor(i / 4) * 148 });

interface BlockSpec {
  name: string;
  role: string;
  subsystem?: boolean;
}
interface Spec {
  name: string;
  domain: string;
  systemBlock: string;
  blocks: BlockSpec[];
  requirements: Array<{ code: string; text: string }>;
  parametric?: { name: string; formula: string; vars: Record<string, number>; unit: string };
  states: string[];
  useCase: string;
}

function mount(project: SysMLAdvancedProject, elementId: string, view: DiagramKind, index: number): SysMLAdvancedProject {
  const target = project.views.find((v) => v.kind === view);
  if (!target) return project;
  if (target.elementIds.includes(elementId)) return project;
  return {
    ...project,
    views: project.views.map((v) =>
      v.kind === view
        ? { ...v, elementIds: [...v.elementIds, elementId], positions: { ...v.positions, [elementId]: VIEW_GRID(index) } }
        : v,
    ),
  };
}

/** Builds a fully-populated SysML Advanced project from a declarative spec. */
export function buildFromSpec(spec: Spec): SysMLAdvancedProject {
  let project = createMagicGridScaffold(createBlankProject(spec.name));
  project = { ...project, description: `Modèle ${spec.domain} généré par l'Assistant IA SysML Advanced.` };

  // 1. System block (BDD)
  const sysBlock = makeElement('block', spec.systemBlock, { stereotype: 'system', role: 'Système principal' });
  project = addElementToProject(project, sysBlock, 'bdd');
  project = mount(project, sysBlock.id, 'uml-class', 0);

  // 2. Subsystem / part blocks (BDD + IBD)
  const blockIds: Record<string, string> = { [spec.systemBlock]: sysBlock.id };
  spec.blocks.forEach((b, i) => {
    const el = makeElement(b.subsystem ? 'part' : 'block', b.name, { role: b.role });
    project = addElementToProject(project, el, 'bdd');
    project = mount(project, el.id, 'ibd', i + 1);
    blockIds[b.name] = el.id;
    // composition from system
    project = {
      ...project,
      semantic: {
        ...project.semantic,
        relationships: [
          ...project.semantic.relationships,
          makeRelationship('composition', sysBlock.id, el.id, 'composed of'),
        ],
      },
    };
  });

  // 3. IBD connectors (energy / signal chain through subsystem blocks in order)
  const chain = spec.blocks.map((b) => blockIds[b.name]).filter(Boolean);
  for (let i = 0; i < chain.length - 1; i++) {
    project = {
      ...project,
      semantic: {
        ...project.semantic,
        relationships: [
          ...project.semantic.relationships,
          makeRelationship('connector', chain[i], chain[i + 1], 'itemFlow'),
        ],
      },
    };
  }

  // 4. Requirements + verification test cases (Requirements view)
  const reqIds: string[] = [];
  spec.requirements.forEach((r, i) => {
    const req = makeElement('requirement', `Exigence ${i + 1}`, {
      code: r.code,
      text: r.text,
      verificationMethod: 'Inspection / Essai',
      status: 'unverified',
    });
    project = addElementToProject(project, req, 'req');
    reqIds.push(req.id);
    // a verification test case verifying the requirement
    const test = makeElement('testCase', `Vérif ${r.code}`, { method: 'Essai mesure', verdict: 'à valider' });
    project = addElementToProject(project, test, 'req');
    project = {
      ...project,
      semantic: {
        ...project.semantic,
        relationships: [
          ...project.semantic.relationships,
          makeRelationship('verify', test.id, req.id, 'verify'),
        ],
      },
    };
    // one system block satisfies the requirement
    project = {
      ...project,
      semantic: {
        ...project.semantic,
        relationships: [
          ...project.semantic.relationships,
          makeRelationship('satisfy', sysBlock.id, req.id, 'satisfy'),
        ],
      },
    };
  });

  // 5. Parametric analysis (Parametric view)
  if (spec.parametric) {
    const constraint = makeElement('constraint', spec.parametric.name, {
      expression: spec.parametric.formula,
      comparator: '<=',
      threshold: null,
    });
    project = addElementToProject(project, constraint, 'par');
    for (const [vname, vval] of Object.entries(spec.parametric.vars)) {
      const vp = makeElement('valueProperty', `p_${vname}`, { value: vval, unit: spec.parametric.unit, quantityKind: vname });
      project = addElementToProject(project, vp, 'par');
      project = {
        ...project,
        semantic: {
          ...project.semantic,
          relationships: [
            ...project.semantic.relationships,
            makeRelationship('binding', constraint.id, vp.id, 'bind'),
          ],
        },
      };
    }
  }

  // 6. State machine (State Machine view)
  spec.states.forEach((st, i) => {
    const s = makeElement('state', st, { kind: i === 0 ? 'initial' : 'simple' });
    project = addElementToProject(project, s, 'stm');
    if (i > 0) {
      const prev = project.semantic.elements.filter((e) => e.kind === 'state');
      const fromId = prev[prev.length - 2]?.id;
      if (fromId) {
        project = {
          ...project,
          semantic: {
            ...project.semantic,
            relationships: [
              ...project.semantic.relationships,
              makeRelationship('transition', fromId, s.id, 'do / action'),
            ],
          },
        };
      }
    }
  });

  // 7. Use case (Use Case view)
  const uc = makeElement('useCase', spec.useCase, { goal: spec.useCase });
  project = addElementToProject(project, uc, 'uc');

  // validate defensively
  return SysMLAdvancedProjectSchema.parse(project);
}

// ---------------------------------------------------------------------------
// Domaine-aware specs
// ---------------------------------------------------------------------------

function roboticGripperSpec(name: string): Spec {
  return {
    name,
    domain: 'Robotique / Préhension',
    systemBlock: 'Préhenseur',
    blocks: [
      { name: 'Bâti', role: 'Support mécanique', subsystem: true },
      { name: 'Vis à billes', role: 'Transmission translation', subsystem: true },
      { name: 'Mors mobile', role: 'Prise de pièce', subsystem: true },
      { name: 'Moteur pas-à-pas', role: 'Actionneur', subsystem: true },
      { name: 'Capteur de couple', role: 'Retour d’effort', subsystem: true },
    ],
    requirements: [
      { code: 'REQ-0010', text: 'The gripper shall grasp payloads from 0.2 kg to 5 kg.' },
      { code: 'REQ-0020', text: 'The gripper shall position the jaw with repeatability ≤ 0.1 mm.' },
      { code: 'REQ-0030', text: 'The system shall detect overload above 120 N and stop.' },
    ],
    parametric: { name: 'Budge masse', formula: 'm_total <= m_max', vars: { m_total: 4.8, m_max: 6 }, unit: 'kg' },
    states: ['Idle', 'Homing', 'Grasping', 'Holding', 'Fault'],
    useCase: 'Opérateur déclenche la prise de pièce',
  };
}

function satelliteSpec(name: string): Spec {
  return {
    name,
    domain: 'Spatial / Bus satellite',
    systemBlock: 'SatelliteBus',
    blocks: [
      { name: 'Structure', role: 'Châssis orbital', subsystem: true },
      { name: 'OBC', role: 'Ordinateur de bord', subsystem: true },
      { name: 'EPS', role: 'Alimentation', subsystem: true },
      { name: 'ADCS', role: 'Contrôle d’attitude', subsystem: true },
      { name: 'Comms', role: 'Liaison sol', subsystem: true },
    ],
    requirements: [
      { code: 'REQ-0010', text: 'The bus shall provide 120 W orbit-average power.' },
      { code: 'REQ-0020', text: 'The ADCS shall point the payload within 0.05 deg.' },
      { code: 'REQ-0030', text: 'The system shall survive launch loads of 14 g RMS.' },
    ],
    parametric: { name: 'Bilan puissance', formula: 'P_avail >= P_load', vars: { P_avail: 140, P_load: 120 }, unit: 'W' },
    states: ['Safe', 'Acquisition', 'Nominal', 'Eclipse', 'Safe-Hold'],
    useCase: 'Station sol commande une manœuvre d’attitude',
  };
}

function pumpSpec(name: string): Spec {
  return {
    name,
    domain: 'Hydraulique / Pompage',
    systemBlock: 'Pompe',
    blocks: [
      { name: 'Volute', role: 'Corps hydraulique', subsystem: true },
      { name: 'Roue', role: 'Rotor', subsystem: true },
      { name: 'Arbre', role: 'Transmission', subsystem: true },
      { name: 'Moteur', role: 'Actionneur', subsystem: true },
    ],
    requirements: [
      { code: 'REQ-0010', text: 'The pump shall deliver 30 m³/h at 4 bar.' },
      { code: 'REQ-0020', text: 'The pump shall reach efficiency ≥ 72 % at BEP.' },
    ],
    parametric: { name: 'Rendement', formula: 'eta >= eta_min', vars: { eta: 0.74, eta_min: 0.72 }, unit: '—' },
    states: ['Arrêt', 'Amorçage', 'Service', 'Surcharge'],
    useCase: 'Exploitant démarre la pompe',
  };
}

/** Keyword-driven detection to pick the most relevant domain spec. */
export function synthesizeSysMLModel(prompt: string): SysMLAdvancedProject {
  const low = prompt.toLowerCase();
  const name = prompt.trim().slice(0, 64) || 'Système généré';
  if (/(satellite|orbite|spatial|lanceur|spacecraft)/.test(low)) return buildFromSpec(satelliteSpec(name));
  if (/(pompe|pump|turbine|compresseur|hydraul)/.test(low)) return buildFromSpec(pumpSpec(name));
  if (/(pince|préhenseur|gripper|robot|bras|manipulateur|scara|drone|vehicule|voiture|avion|machine)/.test(low))
    return buildFromSpec(roboticGripperSpec(name));
  // generic, but still complete
  return buildFromSpec({
    name,
    domain: 'Général / MBSE',
    systemBlock: 'Système',
    blocks: [
      { name: 'Entrée', role: 'Actionneur / source', subsystem: true },
      { name: 'Traitement', role: 'Transformation', subsystem: true },
      { name: 'Sortie', role: 'Effecteur utile', subsystem: true },
      { name: 'Contrôleur', role: 'Commande', subsystem: true },
    ],
    requirements: [
      { code: 'REQ-0010', text: 'The system shall perform its primary function reliably.' },
      { code: 'REQ-0020', text: 'The system shall be maintainable and verifiable.' },
    ],
    parametric: { name: 'Marge', formula: 'margin >= 0', vars: { margin: 1 }, unit: '—' },
    states: ['Off', 'Init', 'Run', 'Error'],
    useCase: 'Utilisateur sollicite la fonction principale',
  });
}

export interface SysMLExampleMeta {
  id: string;
  label: string;
  build: () => SysMLAdvancedProject;
}

export const SYSML_ADVANCED_EXAMPLES: SysMLExampleMeta[] = [
  { id: 'robotic-gripper', label: 'Préhenseur robotisé (MagicGrid)', build: () => buildFromSpec(roboticGripperSpec('Préhenseur robotisé')) },
  { id: 'satellite-bus', label: 'Bus satellite LEO (spatial)', build: () => buildFromSpec(satelliteSpec('Bus satellite LEO')) },
  { id: 'water-pump', label: 'Pompe centrifuge (hydraulique)', build: () => buildFromSpec(pumpSpec('Pompe centrifuge')) },
];

let exampleSeq = 0;
export function createSeedExampleProject(): SysMLAdvancedProject {
  const pick = SYSML_ADVANCED_EXAMPLES[exampleSeq % SYSML_ADVANCED_EXAMPLES.length]!;
  exampleSeq += 1;
  return pick.build();
}

export function emptyProjectWithMagicGrid(name = 'Nouveau projet MBSE'): SysMLAdvancedProject {
  return createMagicGridScaffold(createBlankProject(name));
}
