/* ============================================================================
 * SI-STUDIO — REGISTRE MODULAIRE DES LABORATOIRES (Vague « Architecture »)
 * Source unique de déclaration des ateliers : id, route, icône, statut,
 * lazyComponent (chargé à la demande) et guideId (parcours Copilot guidé).
 * Ajouter un laboratoire = ajouter une entrée ici, SANS modifier App.tsx.
 * Développement de RYAD YAZIDI.
 * ========================================================================== */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import {
  Home,
  Sparkles,
  Cog,
  GitFork,
  UploadCloud,
  Boxes,
  LayoutDashboard,
  Network,
  FolderKanban,
  FileDown,
  Layers,
  Box,
  Workflow,
  ClipboardCheck,
} from 'lucide-react';

export type LabStatus = 'actif' | 'bientot';

export interface LabDefinition {
  id: string;
  route: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  status: LabStatus;
  lazyComponent: LazyExoticComponent<ComponentType<any>>;
  guideId?: string;
  description?: string;
}

/* Ateliers réels déjà présents (référencés depuis App.tsx, chargés à la demande). */
export const LAB_REGISTRY: LabDefinition[] = [
  {
    id: 'home',
    route: '/',
    label: 'Accueil',
    icon: Home,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../features/home/HomePage').then((m) => ({ default: m.HomePage })),
    ),
    guideId: 'guide-home',
    description: 'Portail SI-STUDIO — Développement de RYAD YAZIDI',
  },
  {
    id: 'spark',
    route: '/spark',
    label: 'SI-Spark',
    icon: Sparkles,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/CinematicsSparkWorkshop').then((m) => ({
        default: m.CinematicsSparkWorkshop,
      })),
    ),
    guideId: 'guide-spark',
    description: 'Forge IA multimodale — Vision 2D/3D & Texte (Gemini / Arena)',
  },
  {
    id: 'kinematics',
    route: '/cinematique',
    label: 'Cinématique ISO 3952',
    icon: Cog,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/KinematicWorkshop').then((m) => ({ default: m.KinematicWorkshop })),
    ),
    guideId: 'guide-kinematics',
    description: 'Schéma cinématique interactif + solveur de mobilité',
  },
  {
    id: 'joints',
    route: '/joints',
    label: '20 Liaisons & Torseurs',
    icon: GitFork,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/JointGraphWorkshop').then((m) => ({ default: m.JointGraphWorkshop })),
    ),
    guideId: 'guide-joints',
    description: 'Catalogue NF EN ISO 3952 & API de liaisons',
  },
  {
    id: 'ingestion',
    route: '/ingestion',
    label: 'Ingestion Média',
    icon: UploadCloud,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/IngestionStudio').then((m) => ({ default: m.IngestionStudio })),
    ),
    guideId: 'guide-ingestion',
    description: 'PDF, image, vidéo → schéma de liaisons',
  },
  {
    id: 'si-cad',
    route: '/si-cad',
    label: 'SI-CAD 3D',
    icon: Box,
    status: 'actif',
    lazyComponent: lazy(() => import('../apps/si-cad/SICadApp').then((m) => ({ default: m.SICadApp }))),
    guideId: 'guide-si-cad',
    description: 'Esquisse 2D, CSG/Extrude/Revolve, Booléens, exports GLB/STL/OBJ',
  },
  {
    id: 'sysml-advanced',
    route: '/sysml-advanced',
    label: 'SysML Advanced',
    icon: Boxes,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../apps/sysml-advanced/SysMLAdvancedApp').then((m) => ({ default: m.SysMLAdvancedApp })),
    ),
    guideId: 'guide-sysml-advanced',
    description: 'Studio SysML v1.6 + physique & synthèse',
  },
  {
    id: 'sysml-home',
    route: '/sysml',
    label: 'SysML Lab',
    icon: LayoutDashboard,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../sysml/SysMLWorkspaceHub').then((m) => ({ default: m.SysMLWorkspaceHub })),
    ),
    guideId: 'guide-sysml',
    description: '7 diagrammes SysML + traçabilité',
  },
  {
    id: 'system-design',
    route: '/system-design',
    label: 'System Design',
    icon: Network,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/SystemDesignCanvasWorkshop').then((m) => ({
        default: m.SystemDesignCanvasWorkshop,
      })),
    ),
    guideId: 'guide-system-design',
    description: 'Canevas de conception de systèmes & flux',
  },
  {
    id: 'workspace',
    route: '/workspace',
    label: 'Multi-Work Cloud',
    icon: FolderKanban,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/WorkspaceHubWorkshop').then((m) => ({
        default: m.WorkspaceHubWorkshop,
      })),
    ),
    guideId: 'guide-workspace',
    description: 'Workspaces Supabase & collaboration temps réel',
  },
  {
    id: 'export',
    route: '/export',
    label: 'Dossier & Exports',
    icon: FileDown,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/ExportDossierWorkshop').then((m) => ({
        default: m.ExportDossierWorkshop,
      })),
    ),
    guideId: 'guide-export',
    description: 'Rapport technique, SVG, JSON, STEP',
  },
  {
    id: 'modeling',
    route: '/modeling',
    label: 'Advanced Modeling',
    icon: Layers,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../premium/AdvancedModelingWorkshop').then((m) => ({ default: m.AdvancedModelingWorkshop })),
    ),
    guideId: 'guide-modeling',
    description: 'SI-SimLab, SI-CAD 3D, IDE Pro 3D, Arduino Studio',
  },
  {
    id: 'freecad-tech',
    route: '/freecad-tech',
    label: 'FreeCAD Tech',
    icon: Boxes,
    status: 'actif',
    lazyComponent: lazy(() =>
      import('../components/workshops/FreeCadTechWorkshop').then((m) => ({ default: m.FreeCadTechWorkshop })),
    ),
    guideId: 'guide-freecad-tech',
    description: 'Primitives FreeCAD (src/Mod/Part) rendues via le moteur SI-CAD + react-three-fiber',
  },
];

export const getLabById = (id: string): LabDefinition | undefined =>
  LAB_REGISTRY.find((lab) => lab.id === id);

export const getLabByRoute = (route: string): LabDefinition | undefined =>
  LAB_REGISTRY.find((lab) => lab.route === route);
