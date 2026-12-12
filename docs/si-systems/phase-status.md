# SI-Systems rollout status

Snapshot: 2026-12-05. This is a progress ledger, not a claim that the entire requested web lab is finished.

## Integrated in this implementation

- Scene schema v2 preserves normalized kinematic joints and SysML trace records; old v1 scene documents still parse.
- Scene tree supports explicit rigid-equivalence groups and root-level classes. Mechanism references are validated against classes; re-parent commands participate in undo/redo and prevent cycles / invalid class movement.
- Scene deletion removes dependent joints and target traces, and clears deleted ground references.
- Mechanism editor covers ten normalized joint families, a joint graph, explicit REQ/BDD links and a labeled SVG graph export. Structural mobility/hyperstaticity remain idealized counts; they are not rank-based analyses or certification.
- A planar four-bar example runs a Newton–Raphson closure solve in a worker, plots sampled output and exports CSV. It is deliberately described as independent from the current 3D geometry and Rapier.
- Joint overlays render in the Three.js workbench. Mechanism panel import is lazy and has a `VITE_SI_MECHANISM_LAB=false` rollout switch.
- Versioned `.silab.json` scene import/export and local persistence include mechanism data.
- Optional Godot Web export launcher is lazy, click-activated, sandboxed, has a versioned deployment path, and passes a versioned parent/child postMessage handshake. No Godot engine or export is included; see `godot-web-export.md`.

## Still partial or not implemented

- True geometry-aware joint anchors/axes, constraint residual solving and Jacobian rank / singularity analysis.
- ISO 3952-compliant symbolic representation and validation. Current graph/export is a convenient editable diagram, not a normative ISO drawing.
- Mechanism simulation coupled to scene geometry, normalized joints, Rapier or 3D motion; current analytic example is independent.
- Direct SI-Systems mesh/CAD file import (STEP/IGES/STL/OBJ/GLTF), robust tessellation/repair and an on-demand STEP/IGES kernel worker. Existing SI-CAD formats and exporters remain separate; do not treat them as integrated here.
- Full SysML diagram-type integration and model-level identity/trace semantics beyond the explicit REQ/BDD target mapping.
- Complete French/English localization and accessibility review across the whole workspace.
- Measured performance-budget work is incomplete. The latest production build completed, but HTML-referenced entry JS/CSS totaled **3,865,140 bytes (3,774.6 KiB) uncompressed**; the JS portion alone is 3,459,031 bytes. This misses the requested <200 KB initial-JS objective by a wide margin. Chunk output reports several large lazy chunks, including physics, TypeScript and PDF workers; gzip/Brotli transfer was not measured.
- No measured 60/30 fps, Lighthouse mobile score, cross-browser/device, browser visual, console, deployment, COOP/COEP, Godot export, or Vercel cache/compression validation has been performed.

## Verification for this snapshot

Commands run successfully:

- `npm run typecheck`
- `npm run test:si-systems` — 17 tests
- `npm run test:si-cad` — 6 tests
- `npm run test:v10` — 15 tests
- `npm run test:developer-intro` — 5 tests
- `npm run test:si-simlab` — 8 tests
- `npm run test:sysml-advanced` — 10 tests
- `npm run test:home-navigation` — 4 tests
- `node --max-old-space-size=1700 ./node_modules/vite/bin/vite.js build` — production build succeeded with existing mixed-import and >900 kB chunk warnings, plus Zod pure-annotation warnings.

The final welcome-label-only edit was made after these checks; rerun typecheck/tests if changing code further. No test here substitutes for browser/device measurements.
