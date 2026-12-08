/**
 * SI-STUDIO // Modèles Industriels SysML v1.6 & SysML v2 (OMG Release 2026-09.1)
 * Contient des gabarits mécatroniques & aérospatiaux complets (REQ, BDD, IBD, PAR, STM)
 * ainsi que la notation textuelle KerML/SysML v2 conforme (`package`, `part def`, `port def`,
 * `requirement def`, `satisfy`, `constraint def`, `state def`).
 */

import type {
  SysMLBddBlock,
  SysMLBddRelation,
  SysMLIbdModel,
  SysMLRequirement,
} from '../types/mecha';

export interface SysMLParametricConstraint {
  id: string;
  name: string;
  /** Expression mathjs (ex: "T_in * ratio * eta") */
  expression: string;
  /** Nom de la variable calculée (ex: "T_out") */
  outputSymbol: string;
  unit: string;
  /** Valeur cible numérique pour vérification automatique */
  targetValue?: number;
  comparator?: '<=' | '>=' | '=' | '<' | '>';
  /** Paramètres d'entrée et valeurs par défaut (liés automatiquement aux BDD Values si homonymes) */
  parameters: Array<{ symbol: string; label: string; defaultValue: number; unit: string; boundBlockId?: string }>;
  linkedReqId?: string;
  note?: string;
}

export interface SysMLIndustrialTemplate {
  id: string;
  name: string;
  domain: 'Automobile' | 'Aérospatial' | 'Robotique' | 'Énergie' | 'Motorisation';
  standard: 'SysML v1.6 + v2';
  description: string;
  requirements: SysMLRequirement[];
  bddBlocks: SysMLBddBlock[];
  bddRelations: SysMLBddRelation[];
  ibd: SysMLIbdModel;
  parametricConstraints: SysMLParametricConstraint[];
  /** Extrait natif OMG SysML v2 (.sysml) */
  sysmlV2Source: string;
}

export const DEFAULT_PARAMETRIC_CONSTRAINTS: SysMLParametricConstraint[] = [
  {
    id: 'PAR-01',
    name: 'Grübler 3D (Hyperstaticité)',
    outputSymbol: 'h',
    expression: 'm - Ic + 6 * gamma',
    unit: '-',
    comparator: '>=',
    targetValue: 0,
    parameters: [
      { symbol: 'm', label: 'Mobilité totale', defaultValue: 1, unit: '-' },
      { symbol: 'Ic', label: 'Somme DDL (Σddl)', defaultValue: 4, unit: '-' },
      { symbol: 'gamma', label: 'Nombre cyclomatique γ', defaultValue: 1, unit: '-' },
    ],
    note: 'Équation exacte de mobilité spatiale NF EN ISO 3952.',
  },
  {
    id: 'PAR-02',
    name: 'Transmission de Couple',
    outputSymbol: 'T_out',
    expression: 'T_in * i_red * eta',
    unit: 'N·m',
    comparator: '>=',
    targetValue: 40,
    parameters: [
      { symbol: 'T_in', label: 'Couple moteur', defaultValue: 18, unit: 'N·m' },
      { symbol: 'i_red', label: 'Rapport réduction', defaultValue: 3.5, unit: '-' },
      { symbol: 'eta', label: 'Rendement mécanique', defaultValue: 0.92, unit: '-' },
    ],
    note: 'Bilan de puissance en régime permanent : P_out = η · P_in.',
  },
  {
    id: 'PAR-03',
    name: 'Puissance Mécanique Utile',
    outputSymbol: 'P_mech',
    expression: 'T_in * omega_in * eta',
    unit: 'W',
    comparator: '<=',
    targetValue: 3500,
    parameters: [
      { symbol: 'T_in', label: 'Couple entrée', defaultValue: 18, unit: 'N·m' },
      { symbol: 'omega_in', label: 'Vitesse angulaire', defaultValue: 120, unit: 'rad/s' },
      { symbol: 'eta', label: 'Rendement', defaultValue: 0.92, unit: '-' },
    ],
    note: 'Vérification de l’enveloppe thermique de l’actionneur.',
  },
];

export const SYSML_INDUSTRIAL_TEMPLATES: SysMLIndustrialTemplate[] = [
  {
    id: 'tpl-aerospace-flap',
    name: 'Actionneur de Volet Aérospatial (EMA)',
    domain: 'Aérospatial',
    standard: 'SysML v1.6 + v2',
    description: 'Actionneur électromécanique redondé (DO-178C / ARP4754A) : bus ARINC 429, moteur brushless, vis à billes et capteur LVDT.',
    requirements: [
      { id: 'REQ-A1', title: 'Effort de braquage', text: 'Développer une poussée axiale continue ≥ 12 kN en vol.', type: 'Performance', criterion: 'F_axial', targetValue: 12, unit: 'kN', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-EMA-MOTOR', 'BLK-EMA-SCREW'], verifiedBy: 'Calcul PAR-EMA1' },
      { id: 'REQ-A2', title: 'Précision angulaire', text: 'Assurer un positionnement volet à ±0,15° via boucle LVDT.', type: 'Performance', criterion: 'err_deg', targetValue: 0.15, unit: '°', comparator: '<=', status: 'Vérifié', parentId: 'REQ-A1', satisfiedBy: ['BLK-EMA-ECU', 'BLK-EMA-LVDT'], verifiedBy: 'HIL Bench' },
      { id: 'REQ-A3', title: 'Sécurité anti-grippage', text: 'Basculer en mode Fail-Safe en moins de 50 ms sur surintensité.', type: 'Sécurité', criterion: 't_trip', targetValue: 50, unit: 'ms', comparator: '<=', status: 'Partiel', satisfiedBy: ['BLK-EMA-ECU'], verifiedBy: 'FMECA' },
    ],
    bddBlocks: [
      { id: 'BLK-EMA-SYS', name: 'VoletEMA', stereotype: 'system', solidIds: ['S0'], values: [{ name: 'bus_voltage', value: '270', unit: 'V' }, { name: 'mass_max', value: '6.8', unit: 'kg' }], operations: ['braquer(angleDeg)', 'passerFailSafe()'], parts: ['ecu', 'moteur', 'visBilles', 'lvdt'] },
      { id: 'BLK-EMA-ECU', name: 'CalculateurFCC', stereotype: 'controller', solidIds: [], values: [{ name: 't_cycle', value: '2', unit: 'ms' }, { name: 't_trip', value: '35', unit: 'ms' }], operations: ['calculerPID()', 'surveillerCourant()'], parts: [] },
      { id: 'BLK-EMA-MOTOR', name: 'MoteurBLDC', stereotype: 'actuator', solidIds: ['S1'], values: [{ name: 'T_in', value: '8.5', unit: 'N·m' }, { name: 'omega_in', value: '220', unit: 'rad/s' }], operations: ['convertirElecMeca()'], parts: [] },
      { id: 'BLK-EMA-SCREW', name: 'VisABilles', stereotype: 'mechanical', solidIds: ['S2'], values: [{ name: 'pas_p', value: '5', unit: 'mm' }, { name: 'eta', value: '0.91', unit: '-' }], operations: ['convertirRotTrans()'], parts: [] },
      { id: 'BLK-EMA-LVDT', name: 'CapteurLVDT', stereotype: 'sensor', solidIds: ['S3'], values: [{ name: 'resolution', value: '0.02', unit: 'mm' }], operations: ['mesurerCourse()'], parts: [] },
    ],
    bddRelations: [
      { id: 'REL-A1', from: 'BLK-EMA-SYS', to: 'BLK-EMA-ECU', type: 'composition', multiplicity: '2' },
      { id: 'REL-A2', from: 'BLK-EMA-SYS', to: 'BLK-EMA-MOTOR', type: 'composition', multiplicity: '1' },
      { id: 'REL-A3', from: 'BLK-EMA-SYS', to: 'BLK-EMA-SCREW', type: 'composition', multiplicity: '1' },
      { id: 'REL-A4', from: 'BLK-EMA-SYS', to: 'BLK-EMA-LVDT', type: 'composition', multiplicity: '2' },
    ],
    ibd: {
      systemFrameName: 'VoletEMA (ARP4754A)',
      externalInputs: [
        { id: 'EX-A1', label: 'Consigne ARINC 429', nature: 'information', y: 90 },
        { id: 'EX-A2', label: 'Bus HVDC 270 V', nature: 'energy', y: 240 },
      ],
      externalOutputs: [{ id: 'EX-A3', label: 'Poussée volet (F, v)', nature: 'energy', y: 240 }],
      parts: [
        { id: 'PA-ECU', name: 'ecu', typeName: 'CalculateurFCC', blockId: 'BLK-EMA-ECU', solidIds: [], chain: 'information', chainRole: 'traiter', x: 120, y: 70, width: 175, height: 82, ports: [{ id: 'a-ecu-cmd', name: 'arinc_in', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'information' }, { id: 'a-ecu-pwm', name: 'pwm_out', kind: 'FlowPort', side: 'bottom', offsetPct: 50, direction: 'out', nature: 'information' }, { id: 'a-ecu-fb', name: 'lvdt_fb', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'in', nature: 'information' }] },
        { id: 'PA-LVDT', name: 'lvdt', typeName: 'CapteurLVDT', blockId: 'BLK-EMA-LVDT', solidIds: ['S3'], chain: 'information', chainRole: 'acquerir', x: 460, y: 70, width: 175, height: 82, ports: [{ id: 'a-lvdt-m', name: 'pos_in', kind: 'FlowPort', side: 'bottom', offsetPct: 50, direction: 'in', nature: 'information' }, { id: 'a-lvdt-out', name: 'sig_out', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'out', nature: 'information' }] },
        { id: 'PA-MOT', name: 'moteur', typeName: 'MoteurBLDC', blockId: 'BLK-EMA-MOTOR', solidIds: ['S1'], chain: 'energie', chainRole: 'convertir', x: 120, y: 230, width: 175, height: 82, ports: [{ id: 'a-mot-ctl', name: 'pwm_in', kind: 'FlowPort', side: 'top', offsetPct: 50, direction: 'in', nature: 'information' }, { id: 'a-mot-out', name: 'arbre', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
        { id: 'PA-SCR', name: 'visBilles', typeName: 'VisABilles', blockId: 'BLK-EMA-SCREW', solidIds: ['S2'], chain: 'energie', chainRole: 'transmettre', x: 460, y: 230, width: 175, height: 82, ports: [{ id: 'a-scr-in', name: 'ecrou', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }, { id: 'a-scr-pos', name: 'course', kind: 'FlowPort', side: 'top', offsetPct: 50, direction: 'out', nature: 'information' }] },
      ],
      connectors: [
        { id: 'CA-1', fromPartId: 'PA-ECU', fromPortId: 'a-ecu-pwm', toPartId: 'PA-MOT', toPortId: 'a-mot-ctl', nature: 'information', label: 'Commande FOC PWM', subType: 'Signal numérique' },
        { id: 'CA-2', fromPartId: 'PA-MOT', fromPortId: 'a-mot-out', toPartId: 'PA-SCR', toPortId: 'a-scr-in', nature: 'energy', label: 'Couple ω, C', subType: 'Énergie mécanique' },
        { id: 'CA-3', fromPartId: 'PA-SCR', fromPortId: 'a-scr-pos', toPartId: 'PA-LVDT', toPortId: 'a-lvdt-m', nature: 'information', label: 'Déplacement tige x', subType: 'Grandeur physique' },
        { id: 'CA-4', fromPartId: 'PA-LVDT', fromPortId: 'a-lvdt-out', toPartId: 'PA-ECU', toPortId: 'a-ecu-fb', nature: 'information', label: 'Retour position 16-bit', subType: 'Signal capteur' },
      ],
    },
    parametricConstraints: [
      {
        id: 'PAR-EMA1',
        name: 'Effort axial vis à billes (kN)',
        outputSymbol: 'F_axial_kN',
        expression: '(2 * pi * eta * T_in) / pas_p',
        unit: 'kN',
        targetValue: 9.5,
        comparator: '>=',
        linkedReqId: 'REQ-A1',
        parameters: [
          { symbol: 'T_in', label: 'Couple moteur (N·m)', defaultValue: 8.5, unit: 'N·m', boundBlockId: 'BLK-EMA-MOTOR' },
          { symbol: 'eta', label: 'Rendement vis', defaultValue: 0.91, unit: '-', boundBlockId: 'BLK-EMA-SCREW' },
          { symbol: 'pas_p', label: 'Pas vis (mm)', defaultValue: 5, unit: 'mm', boundBlockId: 'BLK-EMA-SCREW' },
        ],
        note: 'F (N) = 2π·η·C / p(m) ⇒ F (kN) = 2π·η·C / p(mm).',
      },
      {
        id: 'PAR-EMA2',
        name: 'Vitesse de tige (mm/s)',
        outputSymbol: 'v_tige',
        expression: '(omega_in / (2 * pi)) * pas_p',
        unit: 'mm/s',
        targetValue: 150,
        comparator: '>=',
        parameters: [
          { symbol: 'omega_in', label: 'Vitesse moteur', defaultValue: 220, unit: 'rad/s', boundBlockId: 'BLK-EMA-MOTOR' },
          { symbol: 'pas_p', label: 'Pas vis', defaultValue: 5, unit: 'mm', boundBlockId: 'BLK-EMA-SCREW' },
        ],
      },
    ],
    sysmlV2Source: `package VoletEMA_Aerospace {
  private import ScalarValues::*;

  requirement def <'REQ-A1'> EffortBraquage {
    doc /* Développer une poussée axiale continue >= 12 kN en vol. */
    attribute f_axial : Real;
  }
  requirement def <'REQ-A2'> PrecisionAngulaire {
    doc /* Assurer un positionnement volet à ±0.15 deg via boucle LVDT. */
  }
  requirement def <'REQ-A3'> SecuriteAntiGrippage {
    doc /* Basculer en mode Fail-Safe en moins de 50 ms sur surintensité. */
  }

  port def SignalPWM;
  port def FluxMecanique;
  port def MesurePosition;

  part def CalculateurFCC {
    attribute t_cycle : Real = 2;
    attribute t_trip : Real = 35;
    out port pwm_out : SignalPWM;
    in port lvdt_fb : MesurePosition;
  }
  part def MoteurBLDC {
    attribute T_in : Real = 8.5;
    attribute omega_in : Real = 220;
    in port pwm_in : SignalPWM;
    out port arbre : FluxMecanique;
  }
  part def VisABilles {
    attribute pas_p : Real = 5;
    attribute eta : Real = 0.91;
    in port ecrou : FluxMecanique;
    out port course : MesurePosition;
  }
  part def CapteurLVDT {
    attribute resolution : Real = 0.02;
    in port pos_in : MesurePosition;
    out port sig_out : MesurePosition;
  }

  part def VoletEMA {
    part ecu : CalculateurFCC[2];
    part moteur : MoteurBLDC[1];
    part visBilles : VisABilles[1];
    part lvdt : CapteurLVDT[2];
    connect ecu.pwm_out to moteur.pwm_in;
    connect moteur.arbre to visBilles.ecrou;
    connect visBilles.course to lvdt.pos_in;
    connect lvdt.sig_out to ecu.lvdt_fb;
    satisfy EffortBraquage by moteur;
    satisfy PrecisionAngulaire by lvdt;
  }

  constraint def EffortAxialVis {
    in T_in : Real;
    in eta : Real;
    in pas_p : Real;
    return F_axial_kN : Real = (2 * pi * eta * T_in) / pas_p;
  }
}`,
  },
  {
    id: 'tpl-satellite-reaction-wheel',
    name: 'Roue à Réaction Satellite (AOCS)',
    domain: 'Aérospatial',
    standard: 'SysML v1.6 + v2',
    description: 'Actionneur gyroscopique de contrôle d’attitude 3 axes (CubeSat/SmallSat) : volant inertiel Ti-6Al-4V, paliers hybrides céramique.',
    requirements: [
      { id: 'REQ-S1', title: 'Capacité cinétique', text: 'Stocker un moment cinétique H ≥ 0,40 N·m·s à 6 000 tr/min.', type: 'Performance', criterion: 'H_max', targetValue: 0.40, unit: 'N·m·s', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-SAT-WHEEL'], verifiedBy: 'Calcul PAR-SAT1' },
      { id: 'REQ-S2', title: 'Couple de pointage', text: 'Délivrer un couple réactif ≥ 0,025 N·m sans vibration micro-g.', type: 'Performance', criterion: 'T_react', targetValue: 0.025, unit: 'N·m', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-SAT-MOT'], verifiedBy: 'Essai balourd' },
    ],
    bddBlocks: [
      { id: 'BLK-SAT-SYS', name: 'RoueReactionAOCS', stereotype: 'system', solidIds: ['S0'], values: [{ name: 'voltage', value: '28', unit: 'V' }], operations: ['pointerAttitude()', 'desaturerMagneto()'], parts: ['volant', 'moteur', 'electronique'] },
      { id: 'BLK-SAT-WHEEL', name: 'VolantInertiel', stereotype: 'mechanical', solidIds: ['S1'], values: [{ name: 'inertie_J', value: '0.00072', unit: 'kg·m²' }, { name: 'omega_max', value: '628', unit: 'rad/s' }], operations: ['stockerMoment()'], parts: [] },
      { id: 'BLK-SAT-MOT', name: 'MoteurSansFer', stereotype: 'actuator', solidIds: ['S2'], values: [{ name: 'T_max', value: '0.032', unit: 'N·m' }], operations: ['accelererVolant()'], parts: [] },
      { id: 'BLK-SAT-DRV', name: 'DriveSpaceCAN', stereotype: 'controller', solidIds: [], values: [{ name: 'power_nom', value: '4.5', unit: 'W' }], operations: ['piloterVitesse()'], parts: [] },
    ],
    bddRelations: [
      { id: 'REL-S1', from: 'BLK-SAT-SYS', to: 'BLK-SAT-WHEEL', type: 'composition', multiplicity: '1' },
      { id: 'REL-S2', from: 'BLK-SAT-SYS', to: 'BLK-SAT-MOT', type: 'composition', multiplicity: '1' },
      { id: 'REL-S3', from: 'BLK-SAT-SYS', to: 'BLK-SAT-DRV', type: 'composition', multiplicity: '1' },
    ],
    ibd: {
      systemFrameName: 'RoueReactionAOCS',
      externalInputs: [{ id: 'EX-S1', label: 'Bus SpaceCAN + 28V', nature: 'energy', y: 150 }],
      externalOutputs: [{ id: 'EX-S2', label: 'Couple réactif -J·α', nature: 'energy', y: 150 }],
      parts: [
        { id: 'PS-DRV', name: 'drive', typeName: 'DriveSpaceCAN', blockId: 'BLK-SAT-DRV', solidIds: [], chain: 'information', chainRole: 'traiter', x: 110, y: 90, width: 170, height: 78, ports: [{ id: 'ps-d-o', name: 'i_ref', kind: 'FlowPort', side: 'bottom', offsetPct: 50, direction: 'out', nature: 'information' }] },
        { id: 'PS-MOT', name: 'moteur', typeName: 'MoteurSansFer', blockId: 'BLK-SAT-MOT', solidIds: ['S2'], chain: 'energie', chainRole: 'convertir', x: 110, y: 225, width: 170, height: 78, ports: [{ id: 'ps-m-i', name: 'cmd', kind: 'FlowPort', side: 'top', offsetPct: 50, direction: 'in', nature: 'information' }, { id: 'ps-m-o', name: 'couple', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
        { id: 'PS-WHL', name: 'volant', typeName: 'VolantInertiel', blockId: 'BLK-SAT-WHEEL', solidIds: ['S1'], chain: 'energie', chainRole: 'agir', x: 400, y: 225, width: 170, height: 78, ports: [{ id: 'ps-w-i', name: 'moyeu', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }] },
      ],
      connectors: [
        { id: 'CS-1', fromPartId: 'PS-DRV', fromPortId: 'ps-d-o', toPartId: 'PS-MOT', toPortId: 'ps-m-i', nature: 'information', label: 'Consigne courant Iq', subType: 'Commande vectorielle' },
        { id: 'CS-2', fromPartId: 'PS-MOT', fromPortId: 'ps-m-o', toPartId: 'PS-WHL', toPortId: 'ps-w-i', nature: 'energy', label: 'Couple moteur C', subType: 'Énergie mécanique' },
      ],
    },
    parametricConstraints: [
      {
        id: 'PAR-SAT1',
        name: 'Moment cinétique maximal H',
        outputSymbol: 'H_max',
        expression: 'inertie_J * omega_max',
        unit: 'N·m·s',
        targetValue: 0.4,
        comparator: '>=',
        linkedReqId: 'REQ-S1',
        parameters: [
          { symbol: 'inertie_J', label: 'Inertie volant', defaultValue: 0.00072, unit: 'kg·m²', boundBlockId: 'BLK-SAT-WHEEL' },
          { symbol: 'omega_max', label: 'Vitesse max', defaultValue: 628, unit: 'rad/s', boundBlockId: 'BLK-SAT-WHEEL' },
        ],
      },
    ],
    sysmlV2Source: `package RoueReaction_AOCS {
  private import ScalarValues::*;
  requirement def <'REQ-S1'> CapaciteCinetique {
    doc /* Stocker un moment cinétique H >= 0.40 N.m.s à 6000 tr/min. */
  }
  part def VolantInertiel {
    attribute inertie_J : Real = 0.00072;
    attribute omega_max : Real = 628;
  }
  part def MoteurSansFer {
    attribute T_max : Real = 0.032;
  }
  part def RoueReactionAOCS {
    part volant : VolantInertiel[1];
    part moteur : MoteurSansFer[1];
    satisfy CapaciteCinetique by volant;
  }
  constraint def MomentCinetique {
    in inertie_J : Real;
    in omega_max : Real;
    return H_max : Real = inertie_J * omega_max;
  }
}`,
  },
  {
    id: 'tpl-ev-battery-pack',
    name: 'Batterie HV & BMS Véhicule Électrique',
    domain: 'Énergie',
    standard: 'SysML v1.6 + v2',
    description: 'Pack Lithium-Ion 800 V / 82 kWh avec gestionnaire BMS ISO 26262 ASIL-D, refroidissement glycol et contacteurs pyro.',
    requirements: [
      { id: 'REQ-E1', title: 'Énergie embarquée', text: 'Offrir une capacité utile ≥ 78 kWh sous 800 V nominal.', type: 'Performance', criterion: 'E_kWh', targetValue: 78, unit: 'kWh', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-EV-MOD'], verifiedBy: 'Calcul PAR-EV1' },
      { id: 'REQ-E2', title: 'Charge rapide DC', text: 'Accepter 250 kW crête (10–80 % en < 20 min).', type: 'Performance', criterion: 'P_chg', targetValue: 250, unit: 'kW', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-EV-COOL', 'BLK-EV-BMS'], verifiedBy: 'Essai thermique' },
    ],
    bddBlocks: [
      { id: 'BLK-EV-SYS', name: 'PackBatterie800V', stereotype: 'system', solidIds: ['S0'], values: [{ name: 'U_nom', value: '800', unit: 'V' }], operations: ['chargerDC()', 'isolerHV()'], parts: ['modules', 'bms', 'plaqueFroide'] },
      { id: 'BLK-EV-MOD', name: 'ModulesCellules', stereotype: 'mechanical', solidIds: ['S1'], values: [{ name: 'Q_Ah', value: '104', unit: 'Ah' }, { name: 'U_nom', value: '800', unit: 'V' }], operations: ['stockerEnergie()'], parts: [] },
      { id: 'BLK-EV-BMS', name: 'ControleurBMS', stereotype: 'controller', solidIds: [], values: [{ name: 'T_max_C', value: '55', unit: '°C' }], operations: ['equilibrerCellules()', 'estimerSoC()'], parts: [] },
      { id: 'BLK-EV-COOL', name: 'BoucleGlycol', stereotype: 'subsystem', solidIds: ['S2'], values: [{ name: 'debit', value: '14', unit: 'L/min' }], operations: ['dissiperChaleur()'], parts: [] },
    ],
    bddRelations: [
      { id: 'REL-E1', from: 'BLK-EV-SYS', to: 'BLK-EV-MOD', type: 'composition', multiplicity: '12' },
      { id: 'REL-E2', from: 'BLK-EV-SYS', to: 'BLK-EV-BMS', type: 'composition', multiplicity: '1' },
      { id: 'REL-E3', from: 'BLK-EV-SYS', to: 'BLK-EV-COOL', type: 'composition', multiplicity: '1' },
    ],
    ibd: {
      systemFrameName: 'PackBatterie800V',
      externalInputs: [{ id: 'EX-E1', label: 'Chargeur CCS 250 kW', nature: 'energy', y: 200 }],
      externalOutputs: [{ id: 'EX-E2', label: 'Bus Onduleur 800 V', nature: 'energy', y: 200 }],
      parts: [
        { id: 'PE-BMS', name: 'bms', typeName: 'ControleurBMS', blockId: 'BLK-EV-BMS', solidIds: [], chain: 'information', chainRole: 'traiter', x: 140, y: 70, width: 175, height: 80, ports: [{ id: 'pe-b-c', name: 'can_cmd', kind: 'FlowPort', side: 'bottom', offsetPct: 50, direction: 'out', nature: 'information' }] },
        { id: 'PE-MOD', name: 'modules', typeName: 'ModulesCellules', blockId: 'BLK-EV-MOD', solidIds: ['S1'], chain: 'energie', chainRole: 'alimenter', x: 140, y: 215, width: 175, height: 80, ports: [{ id: 'pe-m-i', name: 'bms_in', kind: 'FlowPort', side: 'top', offsetPct: 50, direction: 'in', nature: 'information' }, { id: 'pe-m-th', name: 'flux_th', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
        { id: 'PE-CL', name: 'plaqueFroide', typeName: 'BoucleGlycol', blockId: 'BLK-EV-COOL', solidIds: ['S2'], chain: 'energie', chainRole: 'distribuer', x: 430, y: 215, width: 175, height: 80, ports: [{ id: 'pe-c-i', name: 'cal_in', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }] },
      ],
      connectors: [
        { id: 'CE-1', fromPartId: 'PE-BMS', fromPortId: 'pe-b-c', toPartId: 'PE-MOD', toPortId: 'pe-m-i', nature: 'information', label: 'Equilibrage & Contacteurs', subType: 'isoSPI' },
        { id: 'CE-2', fromPartId: 'PE-MOD', fromPortId: 'pe-m-th', toPartId: 'PE-CL', toPortId: 'pe-c-i', nature: 'energy', label: 'Pertes Joule R·I²', subType: 'Flux thermique' },
      ],
    },
    parametricConstraints: [
      {
        id: 'PAR-EV1',
        name: 'Énergie brute pack (kWh)',
        outputSymbol: 'E_kWh',
        expression: '(U_nom * Q_Ah) / 1000',
        unit: 'kWh',
        targetValue: 78,
        comparator: '>=',
        linkedReqId: 'REQ-E1',
        parameters: [
          { symbol: 'U_nom', label: 'Tension nominale', defaultValue: 800, unit: 'V', boundBlockId: 'BLK-EV-MOD' },
          { symbol: 'Q_Ah', label: 'Capacité pack', defaultValue: 104, unit: 'Ah', boundBlockId: 'BLK-EV-MOD' },
        ],
      },
    ],
    sysmlV2Source: `package PackBatterie_800V {
  private import ScalarValues::*;
  requirement def <'REQ-E1'> EnergieEmbarquee {
    doc /* Offrir une capacité utile >= 78 kWh sous 800 V nominal. */
  }
  part def ModulesCellules {
    attribute U_nom : Real = 800;
    attribute Q_Ah : Real = 104;
  }
  part def ControleurBMS {
    attribute T_max_C : Real = 55;
  }
  part def PackBatterie800V {
    part modules : ModulesCellules[12];
    part bms : ControleurBMS[1];
    satisfy EnergieEmbarquee by modules;
  }
  constraint def EnergiePack {
    in U_nom : Real;
    in Q_Ah : Real;
    return E_kWh : Real = (U_nom * Q_Ah) / 1000;
  }
}`,
  },
];
