/**
 * Registre déclaratif des ateliers / laboratoires SI-STUDIO.
 *
 * Objectif (MASTER PLAN · priorité 4) : permettre d'ajouter de futurs
 * laboratoires de schématisation/modélisation SANS refactorer le cœur
 * (god-component App.tsx / HomePage). Chaque lab s'enregistre ici avec ses
 * métadonnées + un point d'entrée `run(ctx)` découplé de la vue.
 *
 * Le contexte de lancement est volontairement minimal (3 méthodes) pour que le
 * registre reste indépendant de HomePage. Les vues consommatrices passent leur
 * `props` qui satisfont ce contexte.
 */
import { Box, Boxes, GitFork, Network, Sparkles, type LucideIcon } from 'lucide-react';
import type { JointType, WorkshopId } from '../types/mecha';
import type { SparkStudioMode } from '../components/workshops/CinematicsSparkWorkshop';

export interface LabLaunchContext {
  onNavigate: (workshop: WorkshopId) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
  onOpenSparkMode: (mode: SparkStudioMode) => void;
}

export type LabCategory =
  | 'mechanical'
  | 'ai'
  | 'systems'
  | 'architecture'
  | 'modeling';

export interface LabDescriptor {
  id: string;
  title: string;
  eyebrow: string;
  text: string;
  proof: string;
  action: string;
  Icon: LucideIcon;
  category: LabCategory;
  run: (ctx: LabLaunchContext) => void;
}

export const LAB_REGISTRY: LabDescriptor[] = [
  {
    id: 'iso',
    title: 'Cinématique ISO 3952',
    eyebrow: 'MÉCANIQUE · ISO',
    text: 'Traceur normalisé, 20 liaisons, torseurs et solveurs de mobilité m et hyperstaticité h.',
    proof: '20 liaisons · 6 topologies paramétriques',
    action: 'Ouvrir l’atelier ISO',
    Icon: GitFork,
    category: 'mechanical',
    run: (ctx) => ctx.onStartBlankBuilder(),
  },
  {
    id: 'spark',
    title: 'SI-Spark Studio IA',
    eyebrow: 'SYNTHÈSE MULTIMODALE',
    text: 'Du texte et du croquis vers des schémas ISO 3952, des modèles SysML et des architectures système.',
    proof: 'Entrée texte ou croquis · mode Forge',
    action: 'Lancer SI-Spark',
    Icon: Sparkles,
    category: 'ai',
    run: (ctx) => ctx.onOpenSparkMode('forge'),
  },
  {
    id: 'sysml',
    title: 'SysML Studio + Copilot',
    eyebrow: 'INGÉNIERIE SYSTÈME',
    text: 'Sept vues REQ, BDD, IBD, STM, SEQ, UC et ACT avec matrice de traçabilité.',
    proof: '7 vues · matrice de traçabilité',
    action: 'Ouvrir SysML',
    Icon: Boxes,
    category: 'systems',
    run: (ctx) => ctx.onNavigate('sysml-home'),
  },
  {
    id: 'design',
    title: 'System Design 2D & 3D',
    eyebrow: 'ARCHITECTURE',
    text: 'Topologies distribuées sur canevas React Flow et inspection spatiale WebGL avec Three.js.',
    proof: 'Canevas 2D · inspection 3D',
    action: 'Concevoir',
    Icon: Network,
    category: 'architecture',
    run: (ctx) => ctx.onNavigate('system-design'),
  },
  {
    id: 'cad-arduino',
    title: 'Modélisation paramétrique 3D',
    eyebrow: 'ADVANCED MODELING · PRO',
    text: 'Conception de solides CSG, inspection spatiale Three.js et flux direct vers l’IDE Pro 3D.',
    proof: 'Solides CSG · aperçu 3D',
    action: 'Ouvrir SI-CAD',
    Icon: Box,
    category: 'modeling',
    run: (ctx) => ctx.onNavigate('si-cad'),
  },
];

export function getLabById(id: string): LabDescriptor | undefined {
  return LAB_REGISTRY.find((lab) => lab.id === id);
}
