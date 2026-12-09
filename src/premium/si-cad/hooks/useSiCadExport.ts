/**
 * ============================================================================
 * SI-CAD V15 — EXPORT PIPELINE HOOK
 * Server-side parametric code (STEP AP214 / CadQuery / build123d / OpenSCAD),
 * the local Blender bpy generator, and the binary mesh exports. All offline
 * paths degrade to a deterministic local artefact instead of failing.
 * ============================================================================
 */

import { useCallback, useRef, useState } from 'react';
import { useSiCadStore, type SiCadScriptFormat } from '../state/siCadStore';
import {
  buildExportGroupFromParts,
  exportBomToCsv,
  exportGroupToGlb,
  exportGroupToObj,
  exportGroupToStl,
  triggerFileDownload,
} from '../geometry/cadGeometryBuilder';
import { buildBlenderPython, downloadBlenderPython } from '../blender/blenderBridge';
import { downloadCadJson } from '../actions/siCadCommands';
import { runWithEffectPipeline } from '../../shared/effectPipeline';

export type SiCadExportKind =
  | 'glb'
  | 'stl'
  | 'obj'
  | 'json'
  | 'step_ap214'
  | 'cadquery_py'
  | 'build123d_py'
  | 'openscad'
  | 'blender_py'
  | 'bom';

const SCRIPT_EXT: Record<string, string> = {
  step_ap214: 'step',
  openscad: 'scad',
  cadquery_py: 'py',
  build123d_py: 'py',
};

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'si_cad';
}

export function useSiCadExport(notifyProp: (msg: string) => void) {
  const [scriptText, setScriptText] = useState('');
  const [loading, setLoading] = useState(false);
  // Stable indirection: the export callbacks must never be re-created just
  // because the parent re-rendered (otherwise the script preview effect loops).
  const notifyRef = useRef(notifyProp);
  notifyRef.current = notifyProp;
  const notify = useCallback((msg: string) => notifyRef.current(msg), []);

  const fetchScript = useCallback(
    async (format: SiCadScriptFormat, download: boolean) => {
      const snapshot = useSiCadStore.getState();

      // Blender bpy is generated fully client-side (no server round-trip).
      if (format === 'blender_py') {
        const script = buildBlenderPython(snapshot.assemblyName, snapshot.parts, snapshot.mates);
        setScriptText(script);
        if (download) {
          downloadBlenderPython(script, slugify(snapshot.assemblyName));
          notify('Script Blender bpy (.py) généré.');
        }
        return;
      }

      setLoading(true);
      const res = await runWithEffectPipeline(
        async () => {
          const resp = await fetch('/api/v1/si-cad/export-step', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              assemblyName: snapshot.assemblyName,
              parts: snapshot.parts.map((p) => ({ ...p, densityKgM3: 1 })),
              mates: snapshot.mates,
              format,
            }),
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          return (await resp.json()) as {
            ok: boolean;
            filename: string;
            mimeType: string;
            content: string;
          };
        },
        { label: `export-${format}`, timeoutMs: 9000, retries: 1 }
      );
      setLoading(false);

      if (res.ok && res.value?.content) {
        setScriptText(res.value.content);
        if (download) {
          triggerFileDownload(res.value.content, res.value.filename, res.value.mimeType);
          notify(`Export ${res.value.filename} téléchargé.`);
        }
        return;
      }

      // Offline deterministic fallback — never leave the user empty handed.
      const fallback =
        `# Repli local ${format} — ${snapshot.assemblyName}\n` +
        `# ${snapshot.parts.length} pièce(s) · serveur indisponible, export paramétrique local\n` +
        snapshot.parts
          .map(
            (p) =>
              `# ${p.name} · ${p.kind} · pos=${JSON.stringify(p.position)} · dims=${JSON.stringify(
                p.dimensions
              )}`
          )
          .join('\n');
      setScriptText(fallback);
      if (download) {
        const ext = SCRIPT_EXT[format] ?? 'txt';
        triggerFileDownload(fallback, `si_cad_assembly.${ext}`, 'text/plain;charset=utf-8');
        notify(`Export local .${ext} généré (serveur indisponible).`);
      }
    },
    [notify]
  );

  const exportAs = useCallback(
    async (kind: SiCadExportKind) => {
      const snapshot = useSiCadStore.getState();
      const slug = slugify(snapshot.assemblyName);

      if (kind === 'json') {
        downloadCadJson(snapshot);
        notify('Projet SI-CAD exporté (.sicad.json).');
        return;
      }
      if (kind === 'bom') {
        triggerFileDownload(
          exportBomToCsv(snapshot.assemblyName, snapshot.parts),
          `${slug}_nomenclature_bom.csv`,
          'text/csv;charset=utf-8'
        );
        notify(`Nomenclature BOM exportée (${snapshot.parts.length} repères).`);
        return;
      }
      if (kind === 'step_ap214' || kind === 'cadquery_py' || kind === 'build123d_py' || kind === 'openscad' || kind === 'blender_py') {
        await fetchScript(kind, true);
        return;
      }

      const group = buildExportGroupFromParts(snapshot.parts, snapshot.importedMeshes);
      if (kind === 'stl') {
        exportGroupToStl(group, `${slug}.stl`, true);
        notify(`Export STL binaire ${slug}.stl téléchargé.`);
      } else if (kind === 'obj') {
        exportGroupToObj(group, `${slug}.obj`);
        notify(`Export Wavefront ${slug}.obj téléchargé.`);
      } else {
        await exportGroupToGlb(group, `${slug}.glb`);
        notify(`Export glTF/GLB ${slug}.glb téléchargé.`);
      }
    },
    [fetchScript, notify]
  );

  return { scriptText, loading, fetchScript, exportAs };
}
