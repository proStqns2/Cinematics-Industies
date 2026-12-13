/**
 * SI-STUDIO // Presets Paramétriques C# pour IDE Pro 3D (`SIStudio.CAD3D`)
 * Scripts 100 % exécutables par `src/premium/ide-pro-3d/csharpMeshTranspiler.ts`
 * avec attributs `[Param(...)]` pour sliders temps réel et booléens BVH-CSG.
 */

import type { IdeCsharpTemplate } from '../premium/ide-pro-3d/ideProSchema.ts';

export const CSHARP_CAD_PRESETS: IdeCsharpTemplate[] = [
  {
    id: 'res_helical_chevron_gear',
    label: 'Engrenage étagé à chevrons (pseudo-hélicoïdal)',
    category: 'Ressources · Engrenages',
    description: 'Roue dentée double denture décalée + moyeu épaulé + roulement central.',
    code: `using System;

public class SteppedHelicalGear
{
    [Param("Nombre de dents Z", 14, 48, 2)]
    public double Teeth = 26;

    [Param("Module m (mm)", 1.5, 4.5, 0.5)]
    public double Module = 2.5;

    [Param("Épaisseur couronne (mm)", 12, 36, 2)]
    public double Width = 22;

    [Param("Décalage angulaire (°)", 2, 14, 1)]
    public double HelixOffset = 6;

    public void Build(MeshBuilder mb)
    {
        double sliceH = Width / 4.0;
        double bore = 11.0;

        // Empilage 4 tranches déphasées (effet chevron symétrique)
        mb.AddGear(Teeth, Module, sliceH, bore, 0, sliceH * 0.5, 0, "#cbd5e1", "Tranche_1", 0);
        mb.AddGear(Teeth, Module, sliceH, bore, 0, sliceH * 1.5, 0, "#94a3b8", "Tranche_2", HelixOffset);
        mb.AddGear(Teeth, Module, sliceH, bore, 0, sliceH * 2.5, 0, "#94a3b8", "Tranche_3", HelixOffset);
        mb.AddGear(Teeth, Module, sliceH, bore, 0, sliceH * 3.5, 0, "#cbd5e1", "Tranche_4", 0);

        // Moyeu épaulé + roulement à billes central
        mb.AddTube(20, bore, Width + 12, 0, Width / 2.0, 0, "#334155", "Moyeu_Acier");
        mb.AddBearing(18, 9, 10, 0, Width + 8, 0, "#00f0ff", "Roulement_6200");
    }
}
`,
  },
  {
    id: 'res_stepped_shaft_keyway',
    label: 'Arbre étagé avec rainure de clavette',
    category: 'Ressources · Arbres',
    description: 'Arbre de transmission multi-diamètres avec épaulements, roulements et rainure CSG.',
    code: `using System;

public class SteppedShaftWithKeyway
{
    [Param("Diamètre principal (mm)", 22, 48, 2)]
    public double MainDia = 34;

    [Param("Longueur totale (mm)", 120, 240, 10)]
    public double TotalLen = 170;

    [Param("Largeur clavette (mm)", 4, 12, 1)]
    public double KeyWidth = 8;

    public void Build(MeshBuilder mb)
    {
        double rMain = MainDia / 2.0;
        double rMid = rMain * 0.78;
        double rEnd = rMain * 0.58;

        // Tronçons coaxiaux verticaux (axe Y)
        mb.AddCylinder(rEnd, TotalLen, 0, TotalLen / 2.0, 0, "#cbd5e1", "Arbre_Extremites");
        mb.AddCylinder(rMid, TotalLen * 0.64, 0, TotalLen / 2.0, 0, "#94a3b8", "Portees_Roulements");
        mb.AddCylinder(rMain, TotalLen * 0.32, 0, TotalLen / 2.0, 0, "#64748b", "Epaulement_Central");

        // Paire de roulements montés en O
        mb.AddBearing(rMid + 13, rMid, 14, 0, TotalLen * 0.22, 0, "#0ea5e9", "Roulement_Inf");
        mb.AddBearing(rMid + 13, rMid, 14, 0, TotalLen * 0.78, 0, "#0ea5e9", "Roulement_Sup");

        // Clavette parallèle ISO 2491 (mise en évidence dorée)
        mb.AddBox(KeyWidth, TotalLen * 0.22, KeyWidth * 0.75, 0, TotalLen * 0.5, rMain - 1.2, "#f59e0b", "Clavette_ISO2491");
    }
}
`,
  },
  {
    id: 'res_ribbed_housing',
    label: 'Bâti nervuré ISO + visserie M10',
    category: 'Ressources · Structure',
    description: 'Châssis mécano-soudé avec nervures de rigidification, alésage palier et 4 vis M10.',
    code: `using System;

public class RibbedIsoHousing
{
    [Param("Largeur semelle (mm)", 110, 220, 10)]
    public double BaseW = 160;

    [Param("Profondeur semelle (mm)", 80, 160, 10)]
    public double BaseD = 110;

    [Param("Hauteur palier (mm)", 55, 120, 5)]
    public double HubH = 82;

    public void Build(MeshBuilder mb)
    {
        // Semelle usinée
        mb.AddPlate(BaseW, 14, BaseD, 0, 7, 0, "#334155", "Semelle_Base");

        // Voile vertical principal
        mb.AddBox(BaseW * 0.62, HubH, 18, 0, 14 + HubH / 2.0, 0, "#475569", "Voile_Principal");

        // 4 nervures latérales anti-flambement
        mb.AddBox(10, HubH * 0.72, BaseD * 0.66, -BaseW * 0.24, 14 + HubH * 0.36, 0, "#64748b", "Nervure_Gauche");
        mb.AddBox(10, HubH * 0.72, BaseD * 0.66,  BaseW * 0.24, 14 + HubH * 0.36, 0, "#64748b", "Nervure_Droite");

        // Logement palier supérieur + bride
        mb.AddFlange(34, 16, 22, 6, 0, HubH + 14, 0, "#94a3b8", "Palier_Superieur");

        // 4 vis hexagonales M10 aux coins
        double bx = BaseW * 0.40;
        double bz = BaseD * 0.36;
        mb.AddHexBolt(10, 26, -bx, 13, -bz, "#e2e8f0", "Vis_M10_1");
        mb.AddHexBolt(10, 26,  bx, 13, -bz, "#e2e8f0", "Vis_M10_2");
        mb.AddHexBolt(10, 26, -bx, 13,  bz, "#e2e8f0", "Vis_M10_3");
        mb.AddHexBolt(10, 26,  bx, 13,  bz, "#e2e8f0", "Vis_M10_4");
    }
}
`,
  },
  {
    id: 'res_crank_slider_assembly',
    label: 'Assemblage Bielle-Manivelle paramétrique',
    category: 'Ressources · Mécanismes',
    description: 'Position géométrique exacte calculée en C# selon l’angle moteur θ (fermeture FMD).',
    code: `using System;

public class CrankSliderAssembly
{
    [Param("Angle moteur θ (°)", 0, 360, 5)]
    public double ThetaDeg = 40;

    [Param("Rayon manivelle R (mm)", 25, 55, 2)]
    public double R = 38;

    [Param("Longueur bielle L (mm)", 85, 155, 5)]
    public double L = 115;

    public void Build(MeshBuilder mb)
    {
        double rad = ThetaDeg * Math.PI / 180.0;
        double ax = R * Math.Cos(rad);
        double az = R * Math.Sin(rad);
        double bx = ax + Math.Sqrt(Math.Max(1.0, L * L - az * az));

        // Bâti & rail cylindre
        mb.AddPlate(230, 8, 90, 65, 4, 0, "#1e293b", "Bati_S0");
        mb.AddCylinder(14, 24, 0, 20, 0, "#64748b", "Palier_O");

        // Manivelle S1 & maneton A
        mb.AddCylinder(10, 22, ax, 24, az, "#00f0ff", "Maneton_A");
        mb.AddBox(R, 8, 12, ax / 2.0, 22, az / 2.0, "#00d4ff", "Manivelle_S1");

        // Corps bielle S2 (point milieu)
        double mx = (ax + bx) / 2.0;
        double mz = az / 2.0;
        mb.AddBox(L * 0.88, 7, 10, mx, 30, mz, "#f59e0b", "Bielle_S2");

        // Piston S3 & chemise
        mb.AddBox(34, 26, 30, bx, 25, 0, "#10b981", "Piston_S3");
        mb.AddCylinder(7, 30, bx, 27, 0, "#e2e8f0", "Axe_Piston_B");
    }
}
`,
  },
  {
    id: 'res_bolted_flange_m10',
    label: 'Bride d’accouplement boulonnée ISO',
    category: 'Ressources · Accouplements',
    description: 'Paire de brides coaxiales avec joint torique élastomère et couronne de boulons M8.',
    code: `using System;

public class BoltedCouplingFlange
{
    [Param("Rayon externe (mm)", 36, 72, 2)]
    public double OuterR = 52;

    [Param("Alésage arbre (mm)", 10, 26, 2)]
    public double BoreR = 16;

    [Param("Nombre de boulons", 4, 12, 1)]
    public double BoltCount = 6;

    public void Build(MeshBuilder mb)
    {
        mb.AddFlange(OuterR, BoreR, 14, BoltCount, 0, 7, 0, "#94a3b8", "Bride_Inf");
        mb.AddTorus(OuterR * 0.62, 2.6, 0, 15.5, 0, "#10b981", "Joint_Torique");
        mb.AddFlange(OuterR, BoreR, 14, BoltCount, 0, 24, 0, "#cbd5e1", "Bride_Sup");
        mb.AddTube(BoreR + 10, BoreR, 56, 0, 16, 0, "#475569", "Manchon_Central");

        double pcd = OuterR * 0.78;
        for (int i = 0; i < (int)BoltCount; i++)
        {
            double ang = (2.0 * Math.PI * i) / BoltCount;
            double x = pcd * Math.Cos(ang);
            double z = pcd * Math.Sin(ang);
            mb.AddHexBolt(8, 36, x, 16, z, "#f59e0b", "Boulon_M8_" + i);
        }
    }
}
`,
  },
  {
    id: 'res_spring_damper_strut',
    label: 'Combiné Ressort-Amortisseur (Suspension)',
    category: 'Ressources · Dynamique',
    description: 'Jambe de force hélicoïdale coaxiale avec coupelles anodisées et tige chromée.',
    code: `using System;

public class SuspensionStrut
{
    [Param("Rayon spire (mm)", 18, 42, 2)]
    public double CoilR = 28;

    [Param("Nombre de spires", 5, 14, 1)]
    public double Turns = 8;

    [Param("Hauteur libre (mm)", 90, 180, 5)]
    public double Height = 128;

    public void Build(MeshBuilder mb)
    {
        // Coupelles inférieure & supérieure
        mb.AddFlange(CoilR + 9, 10, 9, 0, 0, 12, 0, "#334155", "Coupelle_Inf");
        mb.AddFlange(CoilR + 9, 10, 9, 0, 0, 12 + Height, 0, "#334155", "Coupelle_Sup");

        // Corps amortisseur & tige chromée
        mb.AddCylinder(13, Height * 0.62, 0, 12 + Height * 0.31, 0, "#0f172a", "Corps_Hydraulique");
        mb.AddCylinder(7, Height + 24, 0, 12 + Height * 0.54, 0, "#e2e8f0", "Tige_Chromee");

        // Ressort hélicoïdal
        mb.AddSpring(CoilR, 4.2, Turns, Height - 8, 0, 16 + (Height - 8) / 2.0, 0, "#10b981", "Ressort_Principal");
    }
}
`,
  },
];
