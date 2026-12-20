import { z } from 'zod';

export type IdeFileName =
  | 'Generator.cs'
  | 'MeshBuilder.cs'
  | 'SceneViewport.ts'
  | 'Shaders.glsl'
  | 'ModelParams.json';

export interface IdeVirtualFile {
  name: IdeFileName;
  language: 'csharp' | 'typescript' | 'glsl' | 'json';
  readOnly?: boolean;
  content: string;
}

export interface IdeParamDef {
  name: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  line: number;
}

export type IdePrimitiveKind =
  | 'box'
  | 'cylinder'
  | 'tube'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'gear'
  | 'spring'
  | 'flange'
  | 'hex_bolt'
  | 'bearing'
  | 'polygon'
  | 'csg_subtract'
  | 'csg_union'
  | 'csg_intersect';

export interface IdePrimitiveCommand {
  id: string;
  name: string;
  kind: IdePrimitiveKind;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale?: [number, number, number];
  color: string;
  metalness: number;
  targetName?: string;
  toolName?: string;
  roughness: number;
  params: Record<string, number>;
  sourceLine: number;
}

export interface IdeDiagnostic {
  line: number;
  /** 1-based code-unit column; defaults to the start of the diagnostic token. */
  column?: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface IdeConsoleLog {
  id: string;
  timestamp: string;
  level: 'info' | 'ok' | 'warn' | 'error';
  source: 'C#' | 'Three.js' | 'Effect' | 'Temporal' | 'Copilot' | 'Runner';
  message: string;
}

export interface IdeCsharpTemplate {
  id: string;
  label: string;
  category: string;
  description: string;
  code: string;
}

export const IdeCopilotResponseZod = z.object({
  ok: z.boolean(),
  mode: z.enum(['live-ai', 'deterministic-fallback']),
  provider: z.string(),
  model: z.string(),
  warning: z.string().optional(),
  latencyMs: z.number().default(0),
  data: z.object({
    summary: z.string(),
    targetFile: z.string().default('Generator.cs'),
    updatedCode: z.string().optional(),
    suggestedParams: z
      .array(
        z.object({
          name: z.string(),
          label: z.string().optional(),
          min: z.number(),
          max: z.number(),
          step: z.number(),
          value: z.number(),
        })
      )
      .default([]),
    notes: z.array(z.string()).default([]),
  }),
});

export type IdeCopilotResponse = z.infer<typeof IdeCopilotResponseZod>;

export const DEFAULT_MESH_BUILDER_CS = `// Référence intégrée : sous-ensemble C# interprété sans eval/Function (voir docs/ide-pro-3d-language-subset.md).
// Limites : 450 primitives, 2 000 itérations; ce n'est pas un compilateur C# général.
// Runner .NET externe facultatif via DOTNET_RUNNER_URL; le repli AST local reste borné.
namespace SiStudio.Cad3D
{
    public interface IMeshBuilder
    {
        void AddBox(double w, double h, double d, double x, double y, double z, string color = "#cbd5e1", string name = "Box", double rx = 0, double ry = 0, double rz = 0);
        void AddPlate(double w, double thickness, double d, double x, double y, double z, string color = "#64748b", string name = "Plate");
        void AddCylinder(double r, double h, double x, double y, double z, string color = "#94a3b8", string name = "Cylinder", double rx = 0, double ry = 0, double rz = 0);
        void AddShaft(double r, double length, double x, double y, double z, string color = "#e2e8f0", string name = "Shaft", double rx = 0, double ry = 0, double rz = 0);
        void AddTube(double rOut, double rIn, double h, double x, double y, double z, string color = "#38bdf8", string name = "Tube", double rx = 0, double ry = 0, double rz = 0);
        void AddSphere(double r, double x, double y, double z, string color = "#20b879", string name = "Sphere");
        void AddCone(double rBottom, double rTop, double h, double x, double y, double z, string color = "#f59e0b", string name = "Cone", double rx = 0, double ry = 0, double rz = 0);
        void AddTorus(double rMajor, double rTube, double x, double y, double z, string color = "#f59e0b", string name = "Torus", double rx = 0, double ry = 0, double rz = 0);
        void AddGear(int teeth, double moduleMm, double thickness, double boreR, double x, double y, double z, string color = "#cbd5e1", string name = "Gear", double ry = 0);
        void AddSpring(double coilR, double wireR, double turns, double height, double x, double y, double z, string color = "#20b879", string name = "Spring");
        void AddFlange(double rOut, double rIn, double h, int bolts, double x, double y, double z, string color = "#94a3b8", string name = "Flange");
    }
}`;

export const DEFAULT_SCENE_VIEWPORT_TS = `// Configuration déclarative du pont C# → Three.js BufferGeometry
export interface IdeViewportConfig {
  toneMapping: 'ACESFilmic';
  exposure: number;
  background: string;
  shadows: boolean;
  shaderMode: 'pbr' | 'custom_glsl' | 'wireframe';
  showNormals: boolean;
  showBoundingBoxes: boolean;
}

export const defaultViewportConfig: IdeViewportConfig = {
  toneMapping: 'ACESFilmic',
  exposure: 1.18,
  background: '#050c11',
  shadows: true,
  shaderMode: 'pbr',
  showNormals: false,
  showBoundingBoxes: false,
};
`;

export const DEFAULT_SHADERS_GLSL = `// Fragment shader personnalisé GLSL (mode "GLSL Custom" dans le Viewport 3D)
// Uniforms disponibles : uTime (float), uBaseColor (vec3)
// Varyings disponibles : vNormal (vec3), vViewDir (vec3), vWorldPos (vec3)

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewDir);
  float fresnel = pow(1.0 - abs(dot(N, V)), 2.2);
  float key = max(dot(N, normalize(vec3(0.55, 0.85, 0.45))), 0.14);
  float scan = 0.5 + 0.5 * sin(vWorldPos.y * 0.28 - uTime * 2.4);
  vec3 emerald = vec3(0.08, 0.86, 0.58);
  vec3 gold = vec3(0.96, 0.78, 0.34);
  vec3 col = uBaseColor * key + emerald * fresnel * 0.65 + gold * pow(scan, 10.0) * 0.18;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const DEFAULT_BLANK_GENERATOR_CS = `using System;

public class ModelGenerator
{
    [Param("Largeur platine (mm)", 40, 220, 5)]
    public double Width = 100;

    [Param("Épaisseur platine (mm)", 4, 40, 2)]
    public double Height = 12;

    [Param("Profondeur platine (mm)", 40, 180, 5)]
    public double Depth = 70;

    public void Build(MeshBuilder mb)
    {
        // Espace C# vierge prêt pour la création 3D
        mb.AddPlate(Width, Height, Depth, 0, Height / 2, 0, "#475569", "Platine_Base");
        mb.AddCylinder(14, 28, 0, Height + 14, 0, "#cbd5e1", "Moyeu_Central");
    }
}
`;

export const IDE_CSHARP_TEMPLATES: IdeCsharpTemplate[] = [
  {
    id: 'gear_reducer',
    label: 'Réducteur à engrenages droits',
    category: 'Transmission',
    description: 'Train d’engrenages ISO paramétrique avec arbres et platine.',
    code: `using System;

public class GearReducerGenerator
{
    [Param("Dents pignon Z1", 10, 32, 1)]
    public double Z1 = 16;

    [Param("Dents roue Z2", 18, 52, 1)]
    public double Z2 = 30;

    [Param("Module m (mm)", 1.5, 5, 0.5)]
    public double Module = 2.5;

    [Param("Largeur denture (mm)", 8, 32, 2)]
    public double Thickness = 16;

    public void Build(MeshBuilder mb)
    {
        double entraxe = Module * (Z1 + Z2) / 2.0;
        double x1 = -entraxe / 2.0;
        double x2 = entraxe / 2.0;

        mb.AddPlate(entraxe + 110, 12, 110, 0, 6, 0, "#334155", "Carter_Inferieur");
        mb.AddGear(Z1, Module, Thickness, 7, x1, 28, 0, "#20b879", "Pignon_Moteur", 0);
        mb.AddGear(Z2, Module, Thickness, 9, x2, 28, 0, "#cbd5e1", "Roue_Receptrice", 180.0 / Z2);
        mb.AddShaft(7, 64, x1, 34, 0, "#e2e8f0", "Arbre_Entree");
        mb.AddShaft(9, 72, x2, 38, 0, "#94a3b8", "Arbre_Sortie");
        mb.AddFlange(24, 9, 8, 6, x2, 16, 0, "#d4af37", "Palier_Laiton");
    }
}
`,
  },
  {
    id: 'robot_arm',
    label: 'Bras robotisé 3R articulé',
    category: 'Robotique',
    description: 'Cinématique directe C# (θ₁, θ₂, L₁, L₂) avec préhenseur.',
    code: `using System;

public class RobotArm3RGenerator
{
    [Param("Longueur L1 (mm)", 40, 120, 4)]
    public double L1 = 76;

    [Param("Longueur L2 (mm)", 30, 110, 4)]
    public double L2 = 62;

    [Param("Angle θ1 (°)", -60, 60, 2)]
    public double Theta1 = 22;

    [Param("Angle θ2 (°)", -90, 90, 2)]
    public double Theta2 = -38;

    public void Build(MeshBuilder mb)
    {
        mb.AddFlange(52, 10, 14, 8, 0, 7, 0, "#334155", "Embase_Robot");
        mb.AddCylinder(24, 34, 0, 31, 0, "#475569", "Tourelle_Z");

        double a1 = Theta1 * Math.PI / 180.0;
        double a2 = (Theta1 + Theta2) * Math.PI / 180.0;
        double j1y = 48;
        double eX = Math.Sin(a1) * L1;
        double eY = j1y + Math.Cos(a1) * L1;

        mb.AddCylinder(13, 28, 0, j1y, 0, "#d4af37", "Pivot_Epaule", 90, 0, 0);
        mb.AddBox(16, L1, 18, eX / 2.0, (j1y + eY) / 2.0, 0, "#20b879", "Bras_L1", 0, 0, -Theta1);

        double wX = eX + Math.Sin(a2) * L2;
        double wY = eY + Math.Cos(a2) * L2;

        mb.AddCylinder(11, 24, eX, eY, 0, "#d4af37", "Pivot_Coude", 90, 0, 0);
        mb.AddBox(12, L2, 14, (eX + wX) / 2.0, (eY + wY) / 2.0, 0, "#cbd5e1", "AvantBras_L2", 0, 0, -(Theta1 + Theta2));
        mb.AddSphere(10, wX, wY, 0, "#38bdf8", "Poignet_Outil");
        mb.AddCone(8, 2, 22, wX, wY - 14, 0, "#f59e0b", "Effecteur", 180, 0, 0);
    }
}
`,
  },
  {
    id: 'suspension_spring',
    label: 'Amortisseur à ressort hélicoïdal',
    category: 'Suspension',
    description: 'Ressort 3D paramétrique avec coupelles percées et tige vérin.',
    code: `using System;

public class SuspensionGenerator
{
    [Param("Rayon d'enroulement (mm)", 14, 48, 2)]
    public double CoilR = 26;

    [Param("Rayon fil (mm)", 2, 7, 0.5)]
    public double WireR = 4.2;

    [Param("Nb spires", 4, 14, 1)]
    public double Turns = 8;

    [Param("Hauteur libre (mm)", 60, 170, 5)]
    public double Height = 115;

    public void Build(MeshBuilder mb)
    {
        mb.AddFlange(CoilR + 14, 8, 10, 6, 0, 5, 0, "#475569", "Coupelle_Basse");
        mb.AddCylinder(11, Height * 0.56, 0, Height * 0.28 + 8, 0, "#64748b", "Corps_Amortisseur");
        mb.AddShaft(6.5, Height * 0.92, 0, Height * 0.52, 0, "#e2e8f0", "Tige_Chromee");
        mb.AddSpring(CoilR, WireR, Turns, Height, 0, Height / 2.0 + 10, 0, "#20b879", "Ressort_Helice");
        mb.AddFlange(CoilR + 12, 7, 10, 6, 0, Height + 14, 0, "#d4af37", "Coupelle_Haute");
        mb.AddTorus(10, 3.2, 0, Height + 26, 0, "#cbd5e1", "Anneau_Fixation", 90, 0, 0);
    }
}
`,
  },
  {
    id: 'truss_frame',
    label: 'Châssis portique industriel',
    category: 'Structure',
    description: 'Boucle for C# générant colonnes, traverses et platines d’ancrage.',
    code: `using System;

public class TrussFrameGenerator
{
    [Param("Longueur (mm)", 100, 260, 10)]
    public double Span = 170;

    [Param("Hauteur (mm)", 60, 160, 10)]
    public double Height = 100;

    [Param("Profondeur (mm)", 50, 140, 10)]
    public double Depth = 80;

    [Param("Nb travées", 2, 6, 1)]
    public double Bays = 4;

    public void Build(MeshBuilder mb)
    {
        double halfL = Span / 2.0;
        double halfD = Depth / 2.0;

        for (int i = 0; i <= Bays; i++)
        {
            double x = -halfL + (Span * i) / Bays;
            mb.AddCylinder(4.5, Height, x, Height / 2.0 + 6, -halfD, "#94a3b8", "Poteau_A");
            mb.AddCylinder(4.5, Height, x, Height / 2.0 + 6, halfD, "#94a3b8", "Poteau_B");
            mb.AddBox(18, 6, 18, x, 3, -halfD, "#334155", "Pied_A");
            mb.AddBox(18, 6, 18, x, 3, halfD, "#334155", "Pied_B");
            mb.AddBox(6, 7, Depth + 8, x, Height + 8, 0, "#20b879", "Traverse");
        }

        mb.AddBox(Span + 12, 8, 8, 0, Height + 8, -halfD, "#cbd5e1", "Longeron_Arriere");
        mb.AddBox(Span + 12, 8, 8, 0, Height + 8, halfD, "#cbd5e1", "Longeron_Avant");
    }
}
`,
  },
  {
    id: 'planetary_assembly',
    label: 'Train épicycloïdal (planétaire)',
    category: 'Assemblage',
    description: 'Solaire central + N satellites générés par trigonométrie C#.',
    code: `using System;

public class PlanetaryGearGenerator
{
    [Param("Nb satellites", 3, 6, 1)]
    public double Satellites = 3;

    [Param("Dents solaire", 12, 24, 2)]
    public double SunTeeth = 16;

    [Param("Dents satellite", 8, 18, 2)]
    public double PlanetTeeth = 12;

    [Param("Module m (mm)", 1.5, 3.5, 0.5)]
    public double Mod = 2.2;

    public void Build(MeshBuilder mb)
    {
        double orbitR = Mod * (SunTeeth + PlanetTeeth) / 2.0;
        double ringIn = orbitR + Mod * PlanetTeeth / 2.0 + 3.0;

        mb.AddFlange(ringIn + 14, 10, 10, 8, 0, 5, 0, "#334155", "Porte_Satellites");
        mb.AddTube(ringIn + 14, ringIn, 22, 0, 21, 0, "#475569", "Couronne_Externe");
        mb.AddGear(SunTeeth, Mod, 18, 6, 0, 21, 0, "#d4af37", "Solaire_Central");
        mb.AddShaft(6, 52, 0, 28, 0, "#e2e8f0", "Arbre_Solaire");

        for (int i = 0; i < Satellites; i++)
        {
            double ang = (2.0 * Math.PI * i) / Satellites;
            double px = Math.Cos(ang) * orbitR;
            double pz = Math.Sin(ang) * orbitR;
            mb.AddGear(PlanetTeeth, Mod, 17, 4.5, px, 21, pz, "#20b879", "Satellite");
            mb.AddCylinder(4.5, 30, px, 20, pz, "#cbd5e1", "Axe_Satellite");
        }
    }
}
`,
  },
  {
    id: 'bearing_housing',
    label: 'Palier de roulement avec arbre',
    category: 'Assemblage',
    description: 'Palier, roulement, arbre et boulonnerie paramétrés.',
    code: `using System;

public class BearingHousingGenerator
{
    [Param("Entraxe (mm)", 48, 120, 4)]
    public double Span = 72;

    [Param("Diamètre arbre (mm)", 8, 24, 1)]
    public double ShaftDiameter = 14;

    public void Build(MeshBuilder mb)
    {
        mb.AddPlate(Span + 52, 8, 50, 0, 4, 0, "#334155", "Embase");
        mb.AddBox(Span + 28, 24, 34, 0, 20, 0, "#64748b", "Corps_Palier");
        mb.AddCylinder(18, 34, 0, 20, 0, "#d4af37", "Roulement", 90, 0, 0);
        mb.AddShaft(ShaftDiameter / 2.0, Span + 60, 0, 20, 0, "#e2e8f0", "Arbre", 90, 0, 0);
        for (int i = 0; i < 2; i++)
        {
            double x = i == 0 ? -Span / 2.0 : Span / 2.0;
            mb.AddHexBolt(5, 18, x, 13, -16, "#cbd5e1", "Fixation");
            mb.AddHexBolt(5, 18, x, 13, 16, "#cbd5e1", "Fixation");
        }
    }
}
`,
  },
];

import { CSHARP_CAD_PRESETS } from '../../resources/csharp-cad-presets.ts';

export const ALL_IDE_CSHARP_TEMPLATES: IdeCsharpTemplate[] = [
  ...IDE_CSHARP_TEMPLATES,
  ...CSHARP_CAD_PRESETS,
];

export function createInitialIdeFiles(): Record<IdeFileName, IdeVirtualFile> {
  return {
    'Generator.cs': {
      name: 'Generator.cs',
      language: 'csharp',
      content: DEFAULT_BLANK_GENERATOR_CS,
    },
    'MeshBuilder.cs': {
      name: 'MeshBuilder.cs',
      language: 'csharp',
      readOnly: true,
      content: DEFAULT_MESH_BUILDER_CS,
    },
    'SceneViewport.ts': {
      name: 'SceneViewport.ts',
      language: 'typescript',
      content: DEFAULT_SCENE_VIEWPORT_TS,
    },
    'Shaders.glsl': {
      name: 'Shaders.glsl',
      language: 'glsl',
      content: DEFAULT_SHADERS_GLSL,
    },
    'ModelParams.json': {
      name: 'ModelParams.json',
      language: 'json',
      content: JSON.stringify({ Width: 100, Height: 12, Depth: 70 }, null, 2),
    },
  };
}

export const IDE_PRO_STORAGE_KEY = 'si_studio_ide_pro_3d_v1';
