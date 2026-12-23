import type { MechaProject } from '../types/mecha';
import { computeMechanicalAnalysis } from '../utils/mechanicalCalc';

function sid(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_]/g, '_') || 'node';
}

function esc(raw: string): string {
  return String(raw).replace(/"/g, "'").replace(/\n/g, ' ');
}

export type TextDiagramKind =
  | 'mermaid_joints'
  | 'mermaid_bdd'
  | 'mermaid_ibd'
  | 'mermaid_req'
  | 'mermaid_seq'
  | 'plantuml_joints'
  | 'plantuml_bdd'
  | 'plantuml_ibd'
  | 'plantuml_req'
  | 'markdown_dossier'
  | 'nextjs_router_kit';

export const TEXT_DIAGRAM_OPTIONS: Array<{
  id: TextDiagramKind;
  label: string;
  ext: string;
  engine: 'Mermaid.js' | 'PlantUML' | 'Markdown' | 'Next.js App Router';
}> = [
  { id: 'mermaid_joints', label: 'Graphe des Liaisons', ext: 'mmd', engine: 'Mermaid.js' },
  { id: 'mermaid_bdd', label: 'SysML BDD (Blocs)', ext: 'mmd', engine: 'Mermaid.js' },
  { id: 'mermaid_ibd', label: 'SysML IBD (Flux M·E·I)', ext: 'mmd', engine: 'Mermaid.js' },
  { id: 'mermaid_req', label: 'SysML REQ (Exigences)', ext: 'mmd', engine: 'Mermaid.js' },
  { id: 'mermaid_seq', label: 'Séquence Pipeline IA', ext: 'mmd', engine: 'Mermaid.js' },
  { id: 'plantuml_joints', label: 'Graphe Liaisons', ext: 'puml', engine: 'PlantUML' },
  { id: 'plantuml_bdd', label: 'SysML BDD', ext: 'puml', engine: 'PlantUML' },
  { id: 'plantuml_ibd', label: 'SysML IBD', ext: 'puml', engine: 'PlantUML' },
  { id: 'plantuml_req', label: 'SysML REQ', ext: 'puml', engine: 'PlantUML' },
  { id: 'markdown_dossier', label: 'Rapport Markdown + LaTeX', ext: 'md', engine: 'Markdown' },
  { id: 'nextjs_router_kit', label: 'Kit Adaptateur App Router', ext: 'tsx', engine: 'Next.js App Router' },
];

export function generateMermaidJointGraph(project: MechaProject): string {
  const an = computeMechanicalAnalysis(project);
  const lines = [
    `%% Cinematics Industries — Graphe des Liaisons ISO 3952 (${project.name})`,
    `%% N=${an.N}, L=${an.L}, gamma=${an.gamma}, m=${an.m}, h_spatial=${an.h}`,
    'flowchart LR',
    '  classDef ground fill:#1e293b,stroke:#94a3b8,stroke-width:2px,color:#f8fafc;',
    '  classDef mobile fill:#071a26,stroke:#00F5D4,stroke-width:2px,color:#e2e8f0;',
  ];
  for (const s of project.solids) {
    const label = esc(`${s.id} · ${s.shortName || s.name}${s.isGround ? ' [Bâti R₀]' : ''}`);
    lines.push(s.isGround ? `  ${sid(s.id)}[/"${label}"/]:::ground` : `  ${sid(s.id)}["${label}"]:::mobile`);
  }
  for (const j of project.joints) {
    const lbl = esc(`${j.id} (${j.centerLabel}) : ${j.type} · axe ${j.axis} · ${j.ddl} ddl`);
    lines.push(`  ${sid(j.solid1)} <-->|"${lbl}"| ${sid(j.solid2)}`);
  }
  return lines.join('\n');
}

export function generateMermaidBdd(project: MechaProject): string {
  const lines = [
    `%% SysML Block Definition Diagram — ${project.name}`,
    'classDiagram',
  ];
  for (const b of project.bddBlocks) {
    lines.push(`  class ${sid(b.id)} {`);
    lines.push(`    <<${b.stereotype}>>`);
    lines.push(`    +${esc(b.name)}`);
    for (const v of b.values) {
      lines.push(`    +${esc(v.name)}: ${esc(String(v.value))} ${esc(v.unit)}`.trimEnd());
    }
    for (const op of b.operations) {
      lines.push(`    +${esc(op)}`);
    }
    lines.push('  }');
  }
  for (const r of project.bddRelations) {
    const arrow = r.type === 'composition' ? '*--' : r.type === 'aggregation' ? 'o--' : '-->';
    lines.push(`  ${sid(r.from)} ${arrow} ${sid(r.to)} : ${esc(r.label || r.type)}`);
  }
  return lines.join('\n');
}

export function generateMermaidIbd(project: MechaProject): string {
  const lines = [
    `%% SysML Internal Block Diagram (Flux M·E·I) — ${project.ibd.systemFrameName}`,
    'flowchart LR',
    `  subgraph SYS["ibd [block] ${esc(project.ibd.systemFrameName)}"]`,
  ];
  for (const p of project.ibd.parts) {
    lines.push(`    ${sid(p.id)}["${esc(p.name)} : ${esc(p.typeName)}\\n[${p.chainRole}]"]`);
  }
  for (const c of project.ibd.connectors) {
    const tag = c.nature === 'energy' ? '⚡ E' : c.nature === 'matter' ? '📦 M' : '📡 I';
    const arrow = c.nature === 'information' ? '-.->' : '==>';
    lines.push(`    ${sid(c.fromPartId)} ${arrow}|"${tag} · ${esc(c.label)}"| ${sid(c.toPartId)}`);
  }
  lines.push('  end');
  for (const ext of project.ibd.externalInputs) {
    const eid = sid(`in_${ext.id}`);
    lines.push(`  ${eid}(("${esc(ext.label)}"))`);
    if (project.ibd.parts[0]) lines.push(`  ${eid} --> ${sid(project.ibd.parts[0].id)}`);
  }
  for (const ext of project.ibd.externalOutputs) {
    const oid = sid(`out_${ext.id}`);
    lines.push(`  ${oid}(("${esc(ext.label)}"))`);
    const last = project.ibd.parts[project.ibd.parts.length - 1];
    if (last) lines.push(`  ${sid(last.id)} --> ${oid}`);
  }
  return lines.join('\n');
}

export function generateMermaidReq(project: MechaProject): string {
  const lines = [
    `%% SysML Requirements Diagram — ${project.name}`,
    'requirementDiagram',
  ];
  for (const r of project.requirements) {
    const rid = sid(r.id);
    lines.push(`  requirement ${rid} {`);
    lines.push(`    id: ${esc(r.id)}`);
    lines.push(`    text: "${esc(r.title)} (${esc(r.criterion)})"`);
    lines.push(`    risk: ${r.status === 'Non conforme' ? 'high' : r.status === 'Vérifié' ? 'low' : 'medium'}`);
    lines.push('    verifymethod: analysis');
    lines.push('  }');
    for (const blk of r.satisfiedBy) {
      const bid = sid(blk);
      lines.push(`  element ${bid} {`);
      lines.push('    type: "SysML Block"');
      lines.push('  }');
      lines.push(`  ${bid} - satisfies -> ${rid}`);
    }
  }
  return lines.join('\n');
}

export function generateMermaidPipelineSeq(project: MechaProject): string {
  return [
    'sequenceDiagram',
    '  autonumber',
    '  participant U as Utilisateur (Live Yjs)',
    '  participant MW as media.worker.ts',
    '  participant G as Gemini (@google/genai)',
    '  participant Z as Validateur Zod',
    '  participant KW as kinematics.worker.ts',
    '  participant SW as sysml-audit.worker.ts',
    `  U->>MW: Import image/PDF/vidéo (« ${esc(project.name)} »)`,
    '  MW-->>U: Keyframes + centroïdes mouvement (off-thread)',
    '  U->>G: Prompt multimodal + responseMimeType=application/json',
    '  G-->>Z: JSON structuré ISO 3952 + SysML',
    '  Z-->>U: safeParse() OK ✓ (solids, joints, req, bdd)',
    '  par Calculs Comlink en parallèle',
    '    U->>KW: Balayage + γ, m, h + Newton-Raphson',
    '    U->>SW: Audit traçabilité REQ/BDD/IBD',
    '  end',
    '  KW-->>U: Courbes vitesses/accélérations 60 FPS',
    '  SW-->>U: Score qualité & exports Mermaid/PlantUML',
  ].join('\n');
}

export function generatePlantUmlJoints(project: MechaProject): string {
  const lines = [
    '@startuml',
    `title Graphe des Liaisons ISO 3952 — ${project.name}`,
    'skinparam backgroundColor #070C17',
    'skinparam componentStyle rectangle',
    'skinparam componentBackgroundColor #0F1D33',
    'skinparam componentBorderColor #00F5D4',
    'skinparam componentFontColor #F8FAFC',
    'skinparam arrowColor #38BDF8',
    'skinparam arrowFontColor #CBD5E1',
  ];
  for (const s of project.solids) {
    const stereo = s.isGround ? '<<bâti R0>>' : '<<solide>>';
    lines.push(`component "${esc(s.id)} : ${esc(s.name)}" as ${sid(s.id)} ${stereo}`);
  }
  for (const j of project.joints) {
    lines.push(
      `${sid(j.solid1)} <--> ${sid(j.solid2)} : ${esc(j.id)} (${esc(j.centerLabel)})\\n${j.type} · ${j.ddl} ddl · axe ${j.axis}`
    );
  }
  lines.push('@enduml');
  return lines.join('\n');
}

export function generatePlantUmlBdd(project: MechaProject): string {
  const lines = [
    '@startuml',
    `title SysML BDD — ${project.name}`,
    'skinparam classAttributeIconSize 0',
    'skinparam backgroundColor #070C17',
    'skinparam classBackgroundColor #0E1B2F',
    'skinparam classBorderColor #00F5D4',
    'skinparam classFontColor #F8FAFC',
  ];
  for (const b of project.bddBlocks) {
    lines.push(`class "${esc(b.name)}" as ${sid(b.id)} <<${b.stereotype}>> {`);
    for (const v of b.values) {
      lines.push(`  +${esc(v.name)} = ${esc(String(v.value))} ${esc(v.unit)}`.trimEnd());
    }
    for (const op of b.operations) {
      lines.push(`  +${esc(op)}`);
    }
    lines.push('}');
  }
  for (const r of project.bddRelations) {
    const arrow = r.type === 'composition' ? '*--' : r.type === 'aggregation' ? 'o--' : '-->';
    lines.push(`${sid(r.from)} ${arrow} ${sid(r.to)} : ${esc(r.label || r.type)}`);
  }
  lines.push('@enduml');
  return lines.join('\n');
}

export function generatePlantUmlIbd(project: MechaProject): string {
  const lines = [
    '@startuml',
    `title SysML IBD (Flux M·E·I) — ${project.ibd.systemFrameName}`,
    'skinparam backgroundColor #070C17',
    `package "ibd [block] ${esc(project.ibd.systemFrameName)}" {`,
  ];
  for (const p of project.ibd.parts) {
    lines.push(`  rectangle "${esc(p.name)}\\n:${esc(p.typeName)}\\n<<${p.chainRole}>>" as ${sid(p.id)}`);
  }
  for (const c of project.ibd.connectors) {
    const tag = c.nature === 'energy' ? 'Énergie' : c.nature === 'matter' ? 'Matière' : 'Info';
    lines.push(`  ${sid(c.fromPartId)} --> ${sid(c.toPartId)} : [${tag}] ${esc(c.label)}`);
  }
  lines.push('}');
  lines.push('@enduml');
  return lines.join('\n');
}

export function generatePlantUmlReq(project: MechaProject): string {
  const lines = [
    '@startuml',
    `title SysML Exigences (REQ) — ${project.name}`,
    'skinparam backgroundColor #070C17',
  ];
  for (const r of project.requirements) {
    lines.push(`object "${esc(r.id)} : ${esc(r.title)}" as ${sid(r.id)} <<requirement>> {`);
    lines.push(`  type = ${esc(r.type)}`);
    lines.push(`  critère = ${esc(r.criterion)}`);
    lines.push(`  cible = ${r.comparator ?? ''} ${r.targetValue ?? ''} ${esc(r.unit ?? '')}`.trimEnd());
    lines.push(`  statut = ${esc(r.status)}`);
    lines.push('}');
    for (const blk of r.satisfiedBy) {
      lines.push(`rectangle "${esc(blk)}" as ${sid(blk)} <<block>>`);
      lines.push(`${sid(blk)} ..> ${sid(r.id)} : <<satisfy>>`);
    }
  }
  lines.push('@enduml');
  return lines.join('\n');
}

export function generateMarkdownDossier(project: MechaProject): string {
  const an = computeMechanicalAnalysis(project);
  return `# Dossier d'Ingénierie — ${project.name}

> ${project.subtitle} · Domaine : **${project.domain}**

## 1. Synthèse Topologique & Cinématique (ISO 3952)

- Solides : $N = ${an.N}$
- Liaisons : $L = ${an.L}$
- Nombre cyclomatique : $\\gamma = L - N + p = ${an.gamma}$
- Somme des DDL : $I_c = ${an.Ic}$
- Mobilité : $m = m_u + m_i = ${project.mu} + ${project.mi} = ${an.m}$
- Hyperstaticité spatiale : $h = m - I_c + 6\\gamma = ${an.h}$
- Hyperstaticité plane : $h_{plan} = ${an.hPlanar}$

### Tableau des liaisons
| ID | Nom | Type ISO 3952 | Solides | Centre | Axe | DDL |
|---|---|---|---|---|---|---:|
${project.joints.map((j) => `| ${j.id} | ${j.name} | ${j.type} | ${j.solid1} ↔ ${j.solid2} | ${j.centerLabel} | ${j.axis} | ${j.ddl} |`).join('\n')}

## 2. Graphe des Liaisons (Mermaid)

\`\`\`mermaid
${generateMermaidJointGraph(project)}
\`\`\`

## 3. Diagramme de Blocs SysML — BDD (Mermaid)

\`\`\`mermaid
${generateMermaidBdd(project)}
\`\`\`

## 4. Diagramme des Flux Internes — IBD (Mermaid)

\`\`\`mermaid
${generateMermaidIbd(project)}
\`\`\`
`;
}

export function generateNextJsAppRouterKit(project: MechaProject): string {
  return `/**
 * Kit d'adaptation optionnel Next.js 15 (App Router) + TypeScript
 * NOTE : L'application live reste volontairement sur Vite 6 + React 19 afin de
 * préserver 100 % des ~50 000+ lignes existantes sans réécriture destructive.
 * Ce fichier vous permet d'exposer le studio et l'API Gemini côté serveur
 * dans un déploiement Next.js App Router si vous le souhaitez.
 */

// ── 1) app/api/gemini/route.ts (Route Handler sécurisé côté serveur) ────────
import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { MechaProjectGeminiSchema } from '@/schemas/geminiProjectSchema';

export async function POST(req: NextRequest) {
  const { prompt, model = 'gemini-4-hydrogen' } = await req.json();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'GEMINI_API_KEY manquante' }, { status: 401 });
  }
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: { responseMimeType: 'application/json' },
  });
  const parsed = MechaProjectGeminiSchema.safeParse(JSON.parse(response.text ?? '{}'));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, issues: parsed.error.issues }, { status: 422 });
  }
  return NextResponse.json({ ok: true, project: parsed.data });
}

// ── 2) app/studio/page.tsx (Client Boundary vers le Studio existant) ────────
// 'use client';
// import dynamic from 'next/dynamic';
// const StudioApp = dynamic(() => import('@/App'), { ssr: false });
// export default function StudioPage() { return <StudioApp />; }
// Projet actif exporté : "${esc(project.name)}" (${project.solids.length}S / ${project.joints.length}L)
`;
}

export function buildTextDiagram(project: MechaProject, kind: TextDiagramKind): string {
  switch (kind) {
    case 'mermaid_joints':
      return generateMermaidJointGraph(project);
    case 'mermaid_bdd':
      return generateMermaidBdd(project);
    case 'mermaid_ibd':
      return generateMermaidIbd(project);
    case 'mermaid_req':
      return generateMermaidReq(project);
    case 'mermaid_seq':
      return generateMermaidPipelineSeq(project);
    case 'plantuml_joints':
      return generatePlantUmlJoints(project);
    case 'plantuml_bdd':
      return generatePlantUmlBdd(project);
    case 'plantuml_ibd':
      return generatePlantUmlIbd(project);
    case 'plantuml_req':
      return generatePlantUmlReq(project);
    case 'markdown_dossier':
      return generateMarkdownDossier(project);
    case 'nextjs_router_kit':
      return generateNextJsAppRouterKit(project);
  }
}
