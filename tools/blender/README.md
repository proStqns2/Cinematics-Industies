# Blender → SI-CAD (real GLB workflow)

This repository does **not** include Blender's source code or a `.blend` project from the supplied attachments. The browser cannot safely interpret Blender's native `.blend` database directly. SI-CAD already imports real STL, OBJ, GLB, GLTF, and SI-CAD JSON geometry; the recommended Blender handoff is a self-contained binary GLB.

## Install the exporter

1. In Blender, open **Edit → Preferences → Add-ons → Install from Disk**.
2. Select `tools/blender/si_studio_exporter.py` from this repository and enable **SI-Studio CAD Exporter (GLB)**.
3. In Blender, use **File → Export → SI-Studio CAD (.glb)**, or open the 3D View sidebar (`N`) → **SI-Studio** → **Export SI-Studio CAD (GLB)**.
4. Leave **Selected objects only** off to export the complete scene, or enable it to export only selected objects. The add-on uses Blender's glTF 2.0 exporter and can apply evaluated modifiers.
5. In SI-Studio, open **Advanced Modeling → SI-CAD 3D → Importer** and select the exported `.glb`.

The add-on outputs a real scene mesh in GLB, not a mock model. Blender's built-in glTF 2.0 exporter must be enabled. The handoff currently brings the mesh into SI-CAD's imported-mesh layer; it does not convert arbitrary Blender modifiers, node graphs, rigs, or scene hierarchy into editable parametric SI-CAD features.
