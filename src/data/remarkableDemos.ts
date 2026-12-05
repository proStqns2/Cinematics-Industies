import type { MechaProject } from '../types/mecha';
import { createJoint } from '../utils/mechanicalCalc';

/* ============================================================================
 * REMARKABLE MECHANISM #5 — CROIX DE MALTE (GENEVA DRIVE 4 ENCOCHES)
 * ========================================================================== */
export const DEMO_GENEVA_DRIVE: MechaProject = {
  id: 'demo-geneva-drive',
  version: '2.0',
  name: 'Croix de Malte (4 encoches)',
  subtitle: 'Mécanisme d’indexation intermittente · Verrouillage mécanique',
  domain: 'Machine automatique / Horlogerie',
  sourceType: 'demo',
  sourceSummary: 'Bibliothèque Remarquable — Croix de Malte à 4 rainures radiales (R = 58 mm, d = 82 mm).',
  createdAt: '2026-12-05',
  updatedAt: '2026-12-05',
  sourceClarity: 98,
  mu: 1,
  mi: 0,
  pedagogicalNotes: 'Rapport de vitesse maximal atteint à θ = 0° : ω₂/ω₁ = R/(d−R) = 2,414. Durant 270° moteur, le croissant verrouille mécaniquement la croix S2.',
  loopExplanations: ['Boucle unique S0 —(L01)— S1 —(L12)— S2 —(L02)— S0 : entrée tangentielle sans choc de vitesse à α = ±45°.'],
  visionDetections: [],
  solids: [
    { id: 'S0', name: 'Bâti carter', shortName: 'Bâti', color: '#64748B', isGround: true, role: 'Support des deux paliers d’entraxe d = R√2', parts: ['Carter usiné', 'Paliers O₁ et O₂'], material: 'Aluminium 6061-T6' },
    { id: 'S1', name: 'Plateau moteur & goupille', shortName: 'Moteur', color: '#00F5D4', isGround: false, role: 'Entraînement continu + croissant de blocage', parts: ['Manivelle R=58', 'Galet P', 'Disque de verrouillage'], material: 'Acier cémenté 16MnCr5' },
    { id: 'S2', name: 'Croix de Malte (4 encoches)', shortName: 'Croix', color: '#F59E0B', isGround: false, role: 'Rotation intermittente 90° par tour moteur', parts: ['Roue à 4 fentes', 'Arbre indexé'], material: 'Acier traité 42CrMo4' },
  ],
  joints: [
    createJoint({ id: 'L01', name: 'Palier moteur', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O₁', position: { x: -42, y: 0, z: 0 }, axis: 'z', confidence: 99, geometricCondition: 'Axe moteur ⊥ au plan (O,x,y)' }),
    createJoint({ id: 'L02', name: 'Palier croix indexée', type: 'pivot', solid1: 'S0', solid2: 'S2', centerLabel: 'O₂', position: { x: 40, y: 0, z: 0 }, axis: 'z', confidence: 99, geometricCondition: 'Entraxe exact d = R / sin(π/4) = 82.0 mm' }),
    createJoint({ id: 'L12', name: 'Contact galet / rainure', type: 'lineaire_rectiligne', solid1: 'S1', solid2: 'S2', centerLabel: 'P', position: { x: 0, y: 15, z: 0 }, axis: 'x', secondaryAxis: 'z', confidence: 95, geometricCondition: 'Entrée tangentielle sans choc de vitesse (α = ±45°)' }),
  ],
  kinematics: {
    preset: 'geneva-drive',
    inputParam: { id: 'theta', label: 'Angle plateau moteur θ', symbol: 'θ', unit: '°', min: 0, max: 720, defaultValue: 340, step: 1, drivenJointId: 'L01' },
    dimensions: { slots: 4, crankR: 58 },
    segments: [],
    description: 'Conversion d’une rotation continue ω₁ en rotation indexée de 90° (25 % d’indexation, 75 % d’arrêt verrouillé).',
  },
  requirements: [
    { id: 'REQ-GD1', title: 'Pas d’indexation', text: 'Indexer le plateau de sortie exactement d’un quart de tour (90°) par révolution moteur.', type: 'Fonctionnelle', criterion: 'Δβ = 90° / tour', targetValue: 90, unit: '°', comparator: '==', status: 'Vérifié', satisfiedBy: ['BLK-GD-WHEEL'], verifiedBy: 'Simulation analytique' },
    { id: 'REQ-GD2', title: 'Entrée sans choc', text: 'La goupille doit entrer et sortir tangentiellement à la rainure pour annuler la vitesse initiale.', type: 'Performance', criterion: 'd = R / sin(π/n)', targetValue: 82, unit: 'mm', comparator: '==', status: 'Vérifié', satisfiedBy: ['BLK-GD-DRV', 'BLK-GD-WHEEL'], verifiedBy: 'Fermeture géométrique' },
    { id: 'REQ-GD3', title: 'Verrouillage en phase d’arrêt', text: 'Immobiliser la croix durant les 270° hors prise via le croissant cylindrique.', type: 'Sécurité', criterion: 'Jeu angulaire ≤ 0.1°', targetValue: 0.1, unit: '°', comparator: '<=', status: 'Vérifié', satisfiedBy: ['BLK-GD-DRV'], verifiedBy: 'Contrôle profil croissant' },
  ],
  bddBlocks: [
    { id: 'BLK-GD-SYS', name: 'Indexeur Croix de Malte', stereotype: 'system', solidIds: ['S0', 'S1', 'S2'], values: [{ name: 'nb_encoches', value: 4, unit: 'fentes' }, { name: 'entraxe_d', value: 82, unit: 'mm' }], operations: ['indexerPlateau()'], parts: ['Plateau moteur', 'Croix 4 encoches'] },
    { id: 'BLK-GD-DRV', name: 'Plateau moteur S1', stereotype: 'actuator', solidIds: ['S1'], values: [{ name: 'rayon_R', value: 58, unit: 'mm' }], operations: ['entrainerGalet()', 'verrouiller()'], parts: ['Galet P', 'Croissant'] },
    { id: 'BLK-GD-WHEEL', name: 'Croix indexée S2', stereotype: 'mechanical', solidIds: ['S2'], values: [{ name: 'ratio_omega_max', value: 2.41, unit: '' }], operations: ['pivoter90deg()'], parts: ['4 rainures radiales'] },
  ],
  bddRelations: [
    { id: 'r1', from: 'BLK-GD-SYS', to: 'BLK-GD-DRV', type: 'composition', multiplicity: '1' },
    { id: 'r2', from: 'BLK-GD-SYS', to: 'BLK-GD-WHEEL', type: 'composition', multiplicity: '1' },
  ],
  ibd: {
    systemFrameName: 'Indexeur Croix de Malte [4 encoches]',
    externalInputs: [{ id: 'in-1', label: 'Couple moteur (ω₁, C₁)', nature: 'energy', y: 170 }],
    externalOutputs: [{ id: 'out-1', label: 'Plateau indexé Δβ = 90°', nature: 'energy', y: 170 }],
    parts: [
      { id: 'ib-drv', name: 'Plateau moteur S1', typeName: 'Actionneur', blockId: 'BLK-GD-DRV', solidIds: ['S1'], chain: 'energie', chainRole: 'convertir', x: 140, y: 130, width: 200, height: 86, ports: [{ id: 'p-out', name: 'ω₁, C₁', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
      { id: 'ib-wh', name: 'Croix de Malte S2', typeName: 'Indexeur', blockId: 'BLK-GD-WHEEL', solidIds: ['S2'], chain: 'energie', chainRole: 'transmettre', x: 470, y: 130, width: 210, height: 86, ports: [{ id: 'p-in', name: 'Contact P', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }] },
    ],
    connectors: [{ id: 'ic1', fromPartId: 'ib-drv', fromPortId: 'p-out', toPartId: 'ib-wh', toPortId: 'p-in', label: 'Impulsion mécanique', nature: 'energy', subType: 'Énergie mécanique (ω, C)' }],
  },
  ambiguities: [],
};

/* ============================================================================
 * REMARKABLE MECHANISM #6 — CAME & POUSSOIR À GALET + RESSORT DYNAMIQUE
 * ========================================================================== */
export const DEMO_CAM_FOLLOWER: MechaProject = {
  id: 'demo-cam-follower',
  version: '2.0',
  name: 'Came & Poussoir à Galet',
  subtitle: 'Distribution moteur · Ressort hélicoïdal dynamique & loi s(θ)',
  domain: 'Moteur thermique / Distribution',
  sourceType: 'demo',
  sourceSummary: 'Bibliothèque Remarquable — Came à lobe lisse (R₀ = 38 mm, levée 30 mm) + galet roulant + ressort de rappel.',
  createdAt: '2026-12-05',
  updatedAt: '2026-12-05',
  sourceClarity: 98,
  mu: 1,
  mi: 1,
  pedagogicalNotes: 'Présence d’une mobilité interne mᵢ = 1 (rotation propre du galet S3 sur son axe B) réduisant drastiquement le frottement came/poussoir.',
  loopExplanations: ['Boucle S0 —(L01)— S1 —(L13)— S3 —(L23)— S2 —(L02)— S0 : contact maintenu par effort élastique F_r = F₀ + k·s(θ).'],
  visionDetections: [],
  solids: [
    { id: 'S0', name: 'Culasse / Bâti', shortName: 'Culasse', color: '#64748B', isGround: true, role: 'Support arbre à cames et guide soupape', parts: ['Palier O', 'Guide C', 'Coupelle fixe'], material: 'Fonte / Alu' },
    { id: 'S1', name: 'Arbre à came', shortName: 'Came', color: '#00F5D4', isGround: false, role: 'Impose la loi de levée s(θ)', parts: ['Lobe profilé', 'Arbre moteur'], material: 'Acier cémenté' },
    { id: 'S2', name: 'Tige poussoir & ressort', shortName: 'Poussoir', color: '#10B981', isGround: false, role: 'Translation verticale alternative', parts: ['Tige soupape', 'Coupelle mobile', 'Ressort k=18 N/mm'], material: 'Acier 50CrV4' },
    { id: 'S3', name: 'Galet suiveur', shortName: 'Galet', color: '#F59E0B', isGround: false, role: 'Réduit le frottement au contact came', parts: ['Galet Ø20', 'Axe B'], material: 'Acier 100Cr6' },
  ],
  joints: [
    createJoint({ id: 'L01', name: 'Palier arbre à came', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O', position: { x: 0, y: -38, z: 0 }, axis: 'z', confidence: 99, geometricCondition: 'Rotation continue ω₁' }),
    createJoint({ id: 'L02', name: 'Guidage tige', type: 'glissiere', solid1: 'S0', solid2: 'S2', centerLabel: 'C', position: { x: 0, y: 100, z: 0 }, axis: 'y', confidence: 99, geometricCondition: 'Axe (O,y) passant par O' }),
    createJoint({ id: 'L23', name: 'Axe galet', type: 'pivot', solid1: 'S2', solid2: 'S3', centerLabel: 'B', position: { x: 0, y: 20, z: 0 }, axis: 'z', confidence: 98, geometricCondition: 'Mobilité interne de roulement mᵢ = 1' }),
    createJoint({ id: 'L13', name: 'Contact came / galet', type: 'lineaire_rectiligne', solid1: 'S1', solid2: 'S3', centerLabel: 'I', position: { x: 0, y: 8, z: 0 }, axis: 'x', secondaryAxis: 'z', confidence: 95, geometricCondition: 'Maintien contact par ressort de rappel' }),
  ],
  kinematics: {
    preset: 'cam-follower',
    inputParam: { id: 'theta', label: 'Angle arbre à came θ', symbol: 'θ', unit: '°', min: 0, max: 360, defaultValue: 65, step: 1, drivenJointId: 'L01' },
    dimensions: { baseR: 38, lift: 30, rollerR: 10 },
    segments: [],
    description: 'Loi de levée s(θ) continue en C² tracée en temps réel à droite avec compression dynamique du ressort.',
  },
  requirements: [
    { id: 'REQ-CF1', title: 'Levée maximale', text: 'Assurer une course d’ouverture de 30 mm à θ = 90°.', type: 'Fonctionnelle', criterion: 's_max = 30 mm', targetValue: 30, unit: 'mm', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-CF-CAM'], verifiedBy: 'Courbe s(θ)' },
    { id: 'REQ-CF2', title: 'Non-décollement', text: 'Le ressort de rappel doit maintenir le contact came/galet à plein régime.', type: 'Sécurité', criterion: 'F_ressort ≥ 45 N', targetValue: 45, unit: 'N', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-CF-FOL'], verifiedBy: 'Bilan dynamique' },
  ],
  bddBlocks: [
    { id: 'BLK-CF-SYS', name: 'Distribution Came-Galet', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3'], values: [{ name: 'levee_max', value: 30, unit: 'mm' }], operations: ['ouvrirSoupape()'], parts: ['Came', 'Poussoir', 'Galet'] },
    { id: 'BLK-CF-CAM', name: 'Came profilée S1', stereotype: 'actuator', solidIds: ['S1'], values: [{ name: 'rayon_base', value: 38, unit: 'mm' }], operations: ['genererLoi()'], parts: ['Lobe C²'] },
    { id: 'BLK-CF-FOL', name: 'Poussoir + Ressort S2/S3', stereotype: 'mechanical', solidIds: ['S2', 'S3'], values: [{ name: 'raideur_k', value: 18, unit: 'N/mm' }], operations: ['translater()', 'rappeler()'], parts: ['Tige', 'Galet', 'Ressort'] },
  ],
  bddRelations: [
    { id: 'r1', from: 'BLK-CF-SYS', to: 'BLK-CF-CAM', type: 'composition', multiplicity: '1' },
    { id: 'r2', from: 'BLK-CF-SYS', to: 'BLK-CF-FOL', type: 'composition', multiplicity: '1' },
  ],
  ibd: {
    systemFrameName: 'Distribution Came & Poussoir',
    externalInputs: [{ id: 'in-1', label: 'Arbre à cames ω₁', nature: 'energy', y: 170 }],
    externalOutputs: [{ id: 'out-1', label: 'Levée soupape s(θ)', nature: 'energy', y: 170 }],
    parts: [
      { id: 'ib-cam', name: 'Came S1', typeName: 'Profil C²', blockId: 'BLK-CF-CAM', solidIds: ['S1'], chain: 'energie', chainRole: 'convertir', x: 140, y: 130, width: 190, height: 84, ports: [{ id: 'p1', name: 'r(θ)', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
      { id: 'ib-fol', name: 'Galet & Tige S2/S3', typeName: 'Poussoir', blockId: 'BLK-CF-FOL', solidIds: ['S2', 'S3'], chain: 'energie', chainRole: 'agir', x: 460, y: 130, width: 210, height: 84, ports: [{ id: 'p2', name: 'F_contact', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }] },
    ],
    connectors: [{ id: 'ic1', fromPartId: 'ib-cam', fromPortId: 'p1', toPartId: 'ib-fol', toPortId: 'p2', label: 'Effort normal Hertz', nature: 'energy', subType: 'Force F_n (N)' }],
  },
  ambiguities: [],
};

/* ============================================================================
 * REMARKABLE MECHANISM #7 — ÉTAU-LIMEUR / RETOUR RAPIDE DE WHITWORTH
 * ========================================================================== */
export const DEMO_WHITWORTH: MechaProject = {
  id: 'demo-whitworth',
  version: '2.0',
  name: 'Étau-Limeur (Retour Rapide)',
  subtitle: 'Mécanisme à coulisse oscillante de Whitworth · Ratio 2,1 : 1',
  domain: 'Machine-outil / Usinage',
  sourceType: 'demo',
  sourceSummary: 'Bibliothèque Remarquable — Retour rapide à coulisse oscillante (2 boucles fermées, coupe lente / retour rapide).',
  createdAt: '2026-12-05',
  updatedAt: '2026-12-05',
  sourceClarity: 97,
  mu: 1,
  mi: 0,
  pedagogicalNotes: 'Mécanisme planaire à 2 boucles indépendantes (γ = 2) : isostatique dans le plan (h_plan = 0). Le ratio QRR = (180+2α)/(180−2α) ≈ 2,1.',
  loopExplanations: [
    'Boucle 1 : S0 — S1 — S2 — S3 — S0 (oscillation asymétrique de la coulisse).',
    'Boucle 2 : S0 — S3 — S4 — S5 — S0 (transformation en translation du porte-outil).',
  ],
  visionDetections: [],
  solids: [
    { id: 'S0', name: 'Banc d’étau-limeur', shortName: 'Banc', color: '#64748B', isGround: true, role: 'Support des paliers O₁, O₂ et glissière outil', parts: ['Colonne fonte', 'Glissière supérieure'], material: 'Fonte EN-GJL-250' },
    { id: 'S1', name: 'Manivelle motrice', shortName: 'Maniv.', color: '#00F5D4', isGround: false, role: 'Rotation uniforme ω₁', parts: ['Plateau r=36 mm', 'Maneton A'], material: 'Acier C45' },
    { id: 'S2', name: 'Coulisseau bronze', shortName: 'Patin', color: '#A78BFA', isGround: false, role: 'Transmet l’effort dans la rainure', parts: ['Patin rectangulaire'], material: 'Bronze CuSn12' },
    { id: 'S3', name: 'Levier à coulisse', shortName: 'Coulisse', color: '#F59E0B', isGround: false, role: 'Oscillation angulaire asymétrique', parts: ['Bras rainuré L=148 mm'], material: 'Acier 42CrMo4' },
    { id: 'S4', name: 'Biellette de tête', shortName: 'Biellette', color: '#F43F5E', isGround: false, role: 'Relie la coulisse au chariot porte-outil', parts: ['Biellette 62 mm'], material: 'Acier C45' },
    { id: 'S5', name: 'Chariot porte-outil', shortName: 'Outil', color: '#10B981', isGround: false, role: 'Translation alternative de coupe', parts: ['Coulisseau outil', 'Outil carbure'], material: 'Acier trempé' },
  ],
  joints: [
    createJoint({ id: 'L01', name: 'Pivot moteur', type: 'pivot', solid1: 'S0', solid2: 'S1', centerLabel: 'O₁', position: { x: -45, y: -4, z: 0 }, axis: 'z', confidence: 99, geometricCondition: 'Axe moteur ⊥ au plan' }),
    createJoint({ id: 'L03', name: 'Pivot pied coulisse', type: 'pivot', solid1: 'S0', solid2: 'S3', centerLabel: 'O₂', position: { x: -45, y: -72, z: 0 }, axis: 'z', confidence: 99, geometricCondition: 'Entraxe vertical O₁O₂ = 68 mm' }),
    createJoint({ id: 'L12', name: 'Pivot maneton', type: 'pivot', solid1: 'S1', solid2: 'S2', centerLabel: 'A', position: { x: -12, y: 12, z: 0 }, axis: 'z', confidence: 98, geometricCondition: 'Parallèle à z' }),
    createJoint({ id: 'L23', name: 'Glissière coulisseau', type: 'glissiere', solid1: 'S2', solid2: 'S3', centerLabel: 'G', position: { x: -5, y: 24, z: 0 }, axis: 'y', confidence: 98, geometricCondition: 'Rainure radiale passant par O₂' }),
    createJoint({ id: 'L34', name: 'Pivot tête levier', type: 'pivot', solid1: 'S3', solid2: 'S4', centerLabel: 'B', position: { x: 12, y: 64, z: 0 }, axis: 'z', confidence: 98, geometricCondition: 'Parallèle à z' }),
    createJoint({ id: 'L45', name: 'Pivot chariot', type: 'pivot', solid1: 'S4', solid2: 'S5', centerLabel: 'C', position: { x: 72, y: 74, z: 0 }, axis: 'z', confidence: 98, geometricCondition: 'Parallèle à z' }),
    createJoint({ id: 'L05', name: 'Glissière porte-outil', type: 'glissiere', solid1: 'S0', solid2: 'S5', centerLabel: 'D', position: { x: 52, y: 74, z: 0 }, axis: 'x', confidence: 99, geometricCondition: 'Parallèle à x (banc horizontal)' }),
  ],
  kinematics: {
    preset: 'whitworth-quick-return',
    inputParam: { id: 'theta', label: 'Angle manivelle θ', symbol: 'θ', unit: '°', min: 0, max: 360, defaultValue: 35, step: 1, drivenJointId: 'L01' },
    dimensions: { crankR: 36, centerDist: 68, armLen: 148, linkLen: 62 },
    segments: [],
    description: 'Phase de coupe lente et régulière (~244°), suivie d’un retour à vide ultra-rapide (~116°).',
  },
  requirements: [
    { id: 'REQ-WQ1', title: 'Ratio retour rapide', text: 'Obtenir un temps de retour au moins 2 fois plus court que le temps de coupe.', type: 'Performance', criterion: 'QRR ≥ 2.0', targetValue: 2, unit: '', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-WQ-ARM'], verifiedBy: 'Calcul sin⁻¹(r/h)' },
  ],
  bddBlocks: [
    { id: 'BLK-WQ-SYS', name: 'Étau-Limeur Whitworth', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3', 'S4', 'S5'], values: [{ name: 'ratio_QRR', value: 2.1, unit: ':1' }], operations: ['raboterPiece()'], parts: ['Manivelle', 'Coulisse', 'Chariot'] },
    { id: 'BLK-WQ-ARM', name: 'Coulisse oscillante S2/S3', stereotype: 'mechanical', solidIds: ['S1', 'S2', 'S3'], values: [{ name: 'entraxe_h', value: 68, unit: 'mm' }], operations: ['oscillerAsymetrique()'], parts: ['Rainure', 'Patin bronze'] },
    { id: 'BLK-WQ-RAM', name: 'Chariot outil S4/S5', stereotype: 'mechanical', solidIds: ['S4', 'S5'], values: [{ name: 'course', value: 156, unit: 'mm' }], operations: ['usiner()'], parts: ['Biellette', 'Outil'] },
  ],
  bddRelations: [
    { id: 'r1', from: 'BLK-WQ-SYS', to: 'BLK-WQ-ARM', type: 'composition', multiplicity: '1' },
    { id: 'r2', from: 'BLK-WQ-SYS', to: 'BLK-WQ-RAM', type: 'composition', multiplicity: '1' },
  ],
  ibd: {
    systemFrameName: 'Étau-Limeur Whitworth',
    externalInputs: [{ id: 'in-1', label: 'Rotation moteur ω₁', nature: 'energy', y: 170 }],
    externalOutputs: [{ id: 'out-1', label: 'Course outil V_coupe', nature: 'energy', y: 170 }],
    parts: [
      { id: 'ib-arm', name: 'Coulisse S1–S3', typeName: 'Transmission', blockId: 'BLK-WQ-ARM', solidIds: ['S1', 'S2', 'S3'], chain: 'energie', chainRole: 'transmettre', x: 140, y: 130, width: 195, height: 84, ports: [{ id: 'p1', name: 'φ(t)', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
      { id: 'ib-ram', name: 'Chariot S4–S5', typeName: 'Effecteur', blockId: 'BLK-WQ-RAM', solidIds: ['S4', 'S5'], chain: 'energie', chainRole: 'agir', x: 460, y: 130, width: 195, height: 84, ports: [{ id: 'p2', name: 'V_coupe', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' }] },
    ],
    connectors: [{ id: 'ic1', fromPartId: 'ib-arm', fromPortId: 'p1', toPartId: 'ib-ram', toPortId: 'p2', label: 'Puissance mécanique', nature: 'energy', subType: 'Effort coupe F_c' }],
  },
  ambiguities: [],
};

/* ============================================================================
 * REMARKABLE MECHANISM #8 — PRESSE À GENOUILLÈRE (TOGGLE CLAMP)
 * ========================================================================== */
export const DEMO_TOGGLE_CLAMP: MechaProject = {
  id: 'demo-toggle-clamp',
  version: '2.0',
  name: 'Presse à Genouillère',
  subtitle: 'Amplification d’effort non-linéaire ×9 · Bridage industriel',
  domain: 'Serrage / Emboutissage',
  sourceType: 'demo',
  sourceSummary: 'Bibliothèque Remarquable — Genouillère symétrique L₁ = L₂ = 78 mm, gain mécanique G = 1 / (2 tan α).',
  createdAt: '2026-12-05',
  updatedAt: '2026-12-05',
  sourceClarity: 98,
  mu: 1,
  mi: 0,
  pedagogicalNotes: 'En statique idéale sans frottement, le gain d’effort G(α) = 1 / (2 tan α) tend vers +∞ lorsque α → 0 (position d’arc-boutement).',
  loopExplanations: ['Boucle 1 : vérin S1 ↔ bielle S2 ↔ bâti S0 ; Boucle 2 : bielle S2 ↔ bielle S3 ↔ coulisseau S4 ↔ bâti S0.'],
  visionDetections: [],
  solids: [
    { id: 'S0', name: 'Châssis presse', shortName: 'Châssis', color: '#64748B', isGround: true, role: 'Supporte le pivot O, le vérin et l’enclume', parts: ['Socle mécano-soudé', 'Enclume'], material: 'Acier S355' },
    { id: 'S1', name: 'Tige vérin d’entrée', shortName: 'Vérin', color: '#00F5D4', isGround: false, role: 'Applique l’effort vertical F_e = 120 N', parts: ['Tige Ø16'], material: 'Acier chromé' },
    { id: 'S2', name: 'Bielle gauche', shortName: 'Bielle G', color: '#F59E0B', isGround: false, role: 'Arc-boutement sur le bâti O', parts: ['Bras L₁ = 78 mm'], material: 'Acier 42CrMo4' },
    { id: 'S3', name: 'Bielle droite', shortName: 'Bielle D', color: '#F43F5E', isGround: false, role: 'Pousse le coulisseau de presse', parts: ['Bras L₂ = 78 mm'], material: 'Acier 42CrMo4' },
    { id: 'S4', name: 'Coulisseau presse', shortName: 'Poussoir', color: '#10B981', isGround: false, role: 'Transmet l’effort amplifié F_s à la pièce', parts: ['Poussoir prismatique'], material: 'Acier trempé' },
  ],
  joints: [
    createJoint({ id: 'L01', name: 'Guidage vérin', type: 'glissiere', solid1: 'S0', solid2: 'S1', centerLabel: 'A', position: { x: -25, y: 74, z: 0 }, axis: 'y', confidence: 99, geometricCondition: 'Vertical (O,y)' }),
    createJoint({ id: 'L02', name: 'Pivot bâti', type: 'pivot', solid1: 'S0', solid2: 'S2', centerLabel: 'O', position: { x: -95, y: 0, z: 0 }, axis: 'z', confidence: 99, geometricCondition: 'Axe z' }),
    createJoint({ id: 'L12', name: 'Articulation genouillère', type: 'pivot', solid1: 'S1', solid2: 'S2', centerLabel: 'B', position: { x: -25, y: 34, z: 0 }, axis: 'z', confidence: 98, geometricCondition: 'Triple articulation S1/S2/S3' }),
    createJoint({ id: 'L23', name: 'Pivot inter-bielles', type: 'pivot', solid1: 'S2', solid2: 'S3', centerLabel: 'B′', position: { x: -25, y: 34, z: 0 }, axis: 'z', confidence: 98, geometricCondition: 'Coaxial à B' }),
    createJoint({ id: 'L34', name: 'Pivot poussoir', type: 'pivot', solid1: 'S3', solid2: 'S4', centerLabel: 'C', position: { x: 45, y: 0, z: 0 }, axis: 'z', confidence: 98, geometricCondition: 'Axe z' }),
    createJoint({ id: 'L04', name: 'Glissière presse', type: 'glissiere', solid1: 'S0', solid2: 'S4', centerLabel: 'D', position: { x: 60, y: 0, z: 0 }, axis: 'x', confidence: 99, geometricCondition: 'Horizontal (O,x)' }),
  ],
  kinematics: {
    preset: 'toggle-clamp',
    inputParam: { id: 'stroke', label: 'Descente vérin', symbol: 's', unit: '%', min: 0, max: 100, defaultValue: 68, step: 1, drivenJointId: 'L01' },
    dimensions: { L1: 78, L2: 78 },
    segments: [],
    description: 'Près de l’alignement (α → 5°), l’effort horizontal F_s = F_e / (2 tan α) est multiplié par plus de 9 !',
  },
  requirements: [
    { id: 'REQ-TC1', title: 'Amplification effort', text: 'Fournir F_s ≥ 600 N en fin de course pour F_e = 120 N.', type: 'Performance', criterion: 'F_s / F_e ≥ 5', targetValue: 5, unit: '×', comparator: '>=', status: 'Vérifié', satisfiedBy: ['BLK-TC-ARM'], verifiedBy: 'Statique graphique' },
  ],
  bddBlocks: [
    { id: 'BLK-TC-SYS', name: 'Presse à Genouillère', stereotype: 'system', solidIds: ['S0', 'S1', 'S2', 'S3', 'S4'], values: [{ name: 'effort_entree', value: 120, unit: 'N' }], operations: ['briderPiece()'], parts: ['Vérin', 'Bielles', 'Poussoir'] },
    { id: 'BLK-TC-ARM', name: 'Genouillère S2/S3', stereotype: 'mechanical', solidIds: ['S2', 'S3'], values: [{ name: 'longueur_L', value: 78, unit: 'mm' }], operations: ['amplifierEffort()'], parts: ['Bielle gauche', 'Bielle droite'] },
  ],
  bddRelations: [
    { id: 'r1', from: 'BLK-TC-SYS', to: 'BLK-TC-ARM', type: 'composition', multiplicity: '1' },
  ],
  ibd: {
    systemFrameName: 'Presse à Genouillère',
    externalInputs: [{ id: 'in-1', label: 'Effort vérin F_e = 120 N', nature: 'energy', y: 170 }],
    externalOutputs: [{ id: 'out-1', label: 'Effort bridage F_s', nature: 'energy', y: 170 }],
    parts: [
      { id: 'ib-arm', name: 'Genouillère S2/S3', typeName: 'Amplificateur', blockId: 'BLK-TC-ARM', solidIds: ['S2', 'S3'], chain: 'energie', chainRole: 'transmettre', x: 260, y: 130, width: 220, height: 84, ports: [{ id: 'p1', name: 'F_s', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' }] },
    ],
    connectors: [],
  },
  ambiguities: [],
};

export const REMARKABLE_EXTRA_DEMOS: MechaProject[] = [
  DEMO_GENEVA_DRIVE,
  DEMO_CAM_FOLLOWER,
  DEMO_WHITWORTH,
  DEMO_TOGGLE_CLAMP,
];

/** Clean starter diagram for users building their own ISO 3952 kinematic schema from scratch. */
export function createBlankKinematicProject(title = 'Nouveau Schéma ISO 3952'): MechaProject {
  const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const today = new Date().toISOString().slice(0, 10);
  return {
    id,
    version: '2.0',
    name: title,
    subtitle: 'Schéma cinématique personnalisé · Éditeur de symboles ISO 3952',
    domain: 'Conception libre',
    sourceType: 'demo',
    sourceSummary: 'Créé dans l’Éditeur Visuel ISO 3952.',
    createdAt: today,
    updatedAt: today,
    sourceClarity: 100,
    mu: 1,
    mi: 0,
    pedagogicalNotes: 'Cliquez sur une liaison dans la palette ISO 3952 puis sur la grille pour enrichir votre mécanisme.',
    loopExplanations: [],
    visionDetections: [],
    solids: [
      { id: 'S0', name: 'Bâti fixe', shortName: 'Bâti', color: '#64748B', isGround: true, role: 'Référentiel fixe R₀', parts: ['Châssis'], material: 'Acier' },
      { id: 'S1', name: 'Solide moteur S1', shortName: 'Moteur', color: '#00F5D4', isGround: false, role: 'Corps d’entrée animé', parts: ['Arbre / Bras 1'], material: 'Aluminium' },
      { id: 'S2', name: 'Solide récepteur S2', shortName: 'Sortie', color: '#F59E0B', isGround: false, role: 'Corps mené', parts: ['Bras 2'], material: 'Acier' },
    ],
    joints: [
      createJoint({
        id: 'L01',
        name: 'Pivot moteur',
        type: 'pivot',
        solid1: 'S0',
        solid2: 'S1',
        centerLabel: 'O',
        position: { x: -60, y: 0, z: 0 },
        axis: 'z',
        confidence: 100,
        geometricCondition: 'Axe (O,z) lié au bâti S0',
      }),
      createJoint({
        id: 'L12',
        name: 'Pivot articulé',
        type: 'pivot',
        solid1: 'S1',
        solid2: 'S2',
        centerLabel: 'A',
        position: { x: 20, y: 38, z: 0 },
        axis: 'z',
        confidence: 100,
        geometricCondition: 'Axe (A,z) parallèle à (O,z)',
      }),
    ],
    kinematics: {
      preset: 'generic',
      inputParam: { id: 'q', label: 'Angle moteur θ₁', symbol: 'θ₁', unit: '°', min: 0, max: 360, defaultValue: 25, step: 1, drivenJointId: 'L01' },
      dimensions: {},
      segments: [],
      description: 'Placez des symboles de liaisons ISO 3952 sur la grille ou glissez les points O, A pour construire votre mécanisme.',
    },
    requirements: [
      { id: 'REQ-1.0', title: 'Fonction principale', text: 'Assurer la transmission de mouvement définie par le schéma cinématique.', type: 'Fonctionnelle', criterion: 'm_u ≥ 1', targetValue: 1, unit: 'ddl', comparator: '>=', status: 'À vérifier', satisfiedBy: ['BLK-SYS'], verifiedBy: 'Analyse de mobilité' },
    ],
    bddBlocks: [
      { id: 'BLK-SYS', name: title, stereotype: 'system', solidIds: ['S0', 'S1', 'S2'], values: [], operations: [], parts: ['S0', 'S1', 'S2'] },
    ],
    bddRelations: [],
    ibd: { systemFrameName: title, externalInputs: [], externalOutputs: [], parts: [], connectors: [] },
    ambiguities: [],
  };
}
