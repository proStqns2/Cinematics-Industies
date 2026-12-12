# Third-party software and notices

This register covers the direct libraries used by the web engineering workspaces. SPDX identifiers below were checked against the installed package metadata in this checkout on 2026-12-05; review again whenever dependency versions change. It is not a complete inventory of every transitive dependency in the application.

| Component | Installed version | Declared license | Use |
|---|---:|---|---|
| Three.js (`three`) | 0.187.0 | MIT | WebGL scene/viewports, loaders, geometry and exporters |
| Rapier (`@dimforge/rapier3d-compat`) | 0.21.0 | Apache-2.0 | Optional WASM rigid-body simulation |
| `three-bvh-csg` | 0.0.19 | MIT | CAD boolean operations |
| `three-mesh-bvh` | 0.10.0 | MIT | Mesh acceleration support |
| React / React DOM | 19.3.1 | MIT | UI |
| Zod | 4.6.7 | MIT | Runtime schemas and message validation |
| `@xyflow/react` | 13.0.3 | MIT | Existing SysML editors |
| Cytoscape.js | 3.35.0 | MIT | Existing CAD constraint graph |
| Monaco Editor / React binding | 0.58.0 / 4.7.0 | MIT | In-browser code editor |
| `idb-keyval` | 6.3.0 | Apache-2.0 | Existing IndexedDB utilities |
| jsPDF | 4.2.1 | MIT | Existing document export |

The optional Godot Web module is **not shipped in this repository**. Godot Engine is MIT-licensed; a separately supplied Web export must retain the corresponding upstream copyright/license notices. No Godot source has been copied or ported in this change. No Unity source or runtime is used.

License identifiers are not a substitute for preserving the full license texts required by each distribution. Before a public release, verify Vite's full production dependency graph (including transitive packages and any user-supplied Godot export) and include the applicable notices.
