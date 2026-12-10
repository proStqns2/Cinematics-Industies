bl_info = {
    "name": "SI-Studio CAD Exporter (GLB)",
    "author": "Cinematics Industries",
    "version": (1, 0, 0),
    "blender": (3, 6, 0),
    "location": "File > Export > SI-Studio CAD (.glb)",
    "description": "Exports a Blender scene as a self-contained GLB mesh for the SI-CAD importer",
    "category": "Import-Export",
}

import bpy
from bpy.props import BoolProperty, StringProperty
from bpy_extras.io_utils import ExportHelper


class EXPORT_SCENE_OT_si_studio_glb(bpy.types.Operator, ExportHelper):
    """Export a portable, self-contained GLB for SI-CAD"""

    bl_idname = "export_scene.si_studio_glb"
    bl_label = "Export SI-Studio CAD (GLB)"
    bl_options = {"REGISTER"}

    filename_ext = ".glb"
    filter_glob: StringProperty(default="*.glb", options={"HIDDEN"})
    use_selection: BoolProperty(
        name="Selected objects only",
        description="Export only the currently selected objects",
        default=False,
    )
    apply_modifiers: BoolProperty(
        name="Apply modifiers",
        description="Export evaluated mesh geometry rather than unapplied modifiers",
        default=True,
    )

    def execute(self, context):
        if not hasattr(bpy.ops.export_scene, "gltf"):
            self.report(
                {"ERROR"},
                "Blender glTF 2.0 exporter is unavailable. Enable or install Blender's glTF 2.0 exporter, then retry.",
            )
            return {"CANCELLED"}

        try:
            bpy.ops.export_scene.gltf(
                filepath=self.filepath,
                export_format="GLB",
                use_selection=self.use_selection,
                export_apply=self.apply_modifiers,
            )
        except (RuntimeError, TypeError) as exc:
            self.report({"ERROR"}, "GLB export failed: {}".format(exc))
            return {"CANCELLED"}

        self.report({"INFO"}, "Self-contained GLB exported for SI-CAD")
        return {"FINISHED"}


class VIEW3D_PT_si_studio_export(bpy.types.Panel):
    """Small, discoverable SI-Studio export panel in the 3D View sidebar"""

    bl_label = "SI-Studio CAD"
    bl_idname = "VIEW3D_PT_si_studio_export"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "SI-Studio"

    def draw(self, context):
        layout = self.layout
        layout.label(text="Blender → SI-CAD", icon="EXPORT")
        layout.label(text="Exports a self-contained GLB mesh.")
        layout.operator(EXPORT_SCENE_OT_si_studio_glb.bl_idname, icon="MESH_DATA")


def _menu_export(self, context):
    self.layout.operator(
        EXPORT_SCENE_OT_si_studio_glb.bl_idname,
        text="SI-Studio CAD (.glb)",
        icon="MESH_DATA",
    )


CLASSES = (
    EXPORT_SCENE_OT_si_studio_glb,
    VIEW3D_PT_si_studio_export,
)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.TOPBAR_MT_file_export.append(_menu_export)


def unregister():
    bpy.types.TOPBAR_MT_file_export.remove(_menu_export)
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
