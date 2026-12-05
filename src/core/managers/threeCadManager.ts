import type { MechaProject } from '../../types/mecha';

/* ============================================================================
 * SI-STUDIO CORE — 3D & CAD MANAGER (`Three.js · Open CASCADE · Matter.js`)
 * Développement de RYAD YAZIDI
 *
 * Orchestre la scène 3D WebGL (Three.js), le descripteur multicorps (Matter.js)
 * et l'adaptateur CAO STEP ISO 10303-21 (Open CASCADE optionnel hors bundle).
 * ========================================================================== */

export interface Scene3DDescriptor {
  projectId: string;
  projectName: string;
  bodies: Array<{
    id: string;
    name: string;
    isGround: boolean;
    color: string;
    massKg: number;
    anchorCount: number;
  }>;
  constraints: Array<{
    id: string;
    type: string;
    axis: string;
    solid1: string;
    solid2: string;
    position2d: { x: number; y: number };
  }>;
}

export interface StepHeaderSummary {
  validIso10303: boolean;
  schema: string | null;
  fileName: string | null;
  entityLines: number;
  openCascadeKernelLoaded: boolean;
  note: string;
}

export class SiThreeCadManager {
  readonly id = '3d-cad-manager';
  readonly label = '3D Manager';
  readonly technologies = ['Three.js', 'CAD / Open CASCADE', 'Matter.js'];

  detectWebGlSupport(): { supported: boolean; renderer: string } {
    if (typeof document === 'undefined') {
      return { supported: false, renderer: 'SSR/Node (sans WebGL)' };
    }
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return { supported: false, renderer: 'Indisponible' };
      return {
        supported: true,
        renderer: gl instanceof WebGL2RenderingContext ? 'WebGL 2.0' : 'WebGL 1.0',
      };
    } catch {
      return { supported: false, renderer: 'Bloqué' };
    }
  }

  buildSceneDescriptor(project: MechaProject): Scene3DDescriptor {
    return {
      projectId: project.id,
      projectName: project.name,
      bodies: project.solids.map((s) => ({
        id: s.id,
        name: s.name,
        isGround: Boolean(s.isGround),
        color: s.color || '#36C5DF',
        massKg: typeof s.massKg === 'number' ? s.massKg : 1,
        anchorCount: project.joints.filter((j) => j.solid1 === s.id || j.solid2 === s.id).length,
      })),
      constraints: project.joints.map((j) => ({
        id: j.id,
        type: j.type,
        axis: j.axis ?? 'z',
        solid1: j.solid1,
        solid2: j.solid2,
        position2d: { x: j.position?.x ?? 0, y: j.position?.y ?? 0 },
      })),
    };
  }

  /**
   * Parseur léger d'en-tête ISO 10303-21 (STEP AP214/AP242).
   * Pour une tessellation B-Rep complète, relayer vers le microservice
   * `services/scientific-fastapi` équipé de `cadquery-ocp` (Open CASCADE).
   */
  inspectStepContent(stepText: string): StepHeaderSummary {
    const upper = stepText.toUpperCase();
    const validIso10303 = upper.includes('ISO-10303-21;') && upper.includes('HEADER;');
    const schemaMatch = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(stepText);
    const nameMatch = /FILE_NAME\s*\(\s*'([^']*)'/i.exec(stepText);
    const entityLines = (stepText.match(/^#\d+\s*=/gm) || []).length;
    return {
      validIso10303,
      schema: schemaMatch?.[1] ?? null,
      fileName: nameMatch?.[1] ?? null,
      entityLines,
      openCascadeKernelLoaded: false,
      note: validIso10303
        ? 'En-tête STEP ISO 10303-21 valide. Kernel B-Rep Open CASCADE non chargé dans le navigateur (connecter `scientific-fastapi` + `cadquery-ocp`).'
        : 'Contenu non conforme à l’en-tête ISO-10303-21.',
    };
  }

  /**
   * Exporte un squelette STEP AP214 minimal contenant les centres des liaisons
   * du mécanisme actif (points cartésiens `CARTESIAN_POINT`).
   */
  exportJointSkeletonStep(project: MechaProject): string {
    const now = new Date().toISOString().replace(/\.\d+Z$/, '');
    const clean = (s: string) => s.replace(/'/g, '').slice(0, 64);
    const lines = [
      'ISO-10303-21;',
      'HEADER;',
      `FILE_DESCRIPTION(('SI-Studio ISO 3952 Joint Skeleton'),'2;1');`,
      `FILE_NAME('${clean(project.id)}.stp','${now}',('RYAD YAZIDI'),('SI-Studio Core'),'SI-Studio','ThreeCadManager','');`,
      `FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));`,
      'ENDSEC;',
      'DATA;',
    ];
    project.joints.forEach((j, idx) => {
      const n = (idx + 1) * 10;
      const x = (j.position?.x ?? 0).toFixed(3);
      const y = (j.position?.y ?? 0).toFixed(3);
      lines.push(`#${n} = CARTESIAN_POINT('${clean(`${j.id}_${j.type}`)}',(${x},${y},0.000));`);
    });
    lines.push('ENDSEC;', 'END-ISO-10303-21;');
    return lines.join('\n');
  }
}
