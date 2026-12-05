import type { MechaProject } from '../types/mecha';
import { computeHealthMetrics, computeMechanicalAnalysis, JOINT_CATALOG } from '../utils/mechanicalCalc';

/** Serialize an on-screen SVG element into a standalone crisp SVG string */
export function serializeSvgElement(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

  const vb = svg.getAttribute('viewBox');
  if (!vb) {
    const rect = svg.getBoundingClientRect();
    clone.setAttribute('viewBox', `0 0 ${Math.max(800, Math.round(rect.width))} ${Math.max(500, Math.round(rect.height))}`);
  }

  // Embed dark HUD background rect & fonts fallback
  const vbParts = (clone.getAttribute('viewBox') || '0 0 1000 600').split(/\s+/).map(Number);
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', String(vbParts[0] || 0));
  bg.setAttribute('y', String(vbParts[1] || 0));
  bg.setAttribute('width', String(vbParts[2] || 1000));
  bg.setAttribute('height', String(vbParts[3] || 600));
  bg.setAttribute('fill', '#060A12');
  clone.insertBefore(bg, clone.firstChild);

  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `
    text { font-family: 'JetBrains Mono', 'Inter', -apple-system, sans-serif; }
  `;
  clone.insertBefore(style, clone.firstChild);

  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
}

/** Trigger browser file download */
export function downloadBlob(content: string | Blob, fileName: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSvgFromElement(svg: SVGSVGElement, fileName: string): void {
  const str = serializeSvgElement(svg);
  downloadBlob(str, fileName.endsWith('.svg') ? fileName : `${fileName}.svg`, 'image/svg+xml;charset=utf-8');
}

/** Export any SVG element as crisp 4K PNG (3840px wide!) */
export async function exportPng4KFromSvg(
  svg: SVGSVGElement,
  fileName: string,
  targetWidth = 3840
): Promise<void> {
  const svgStr = serializeSvgElement(svg);
  const vbParts = (svg.getAttribute('viewBox') || '0 0 1000 600').split(/\s+/).map(Number);
  const aspect = (vbParts[3] || 600) / Math.max(1, vbParts[2] || 1000);
  const width = targetWidth;
  const height = Math.round(width * aspect);

  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossible de rastériser le SVG en PNG 4K.'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Contexte Canvas 2D indisponible.');
    ctx.fillStyle = '#060A12';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Échec encodage PNG.'))), 'image/png', 1.0);
    });
    downloadBlob(pngBlob, fileName.endsWith('.png') ? fileName : `${fileName}.png`, 'image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ============================================================================
 * STANDALONE MERMAID.JS GENERATORS
 * ========================================================================== */
export function generateMermaidBundle(project: MechaProject): {
  liaisons: string;
  req: string;
  bdd: string;
  ibd: string;
  all: string;
} {
  // 1. Graphe des liaisons
  const lLines = [
    'graph LR',
    `  %% Graphe des liaisons ISO 3952 — ${project.name}`,
    ...project.solids.map(
      (s) => `  ${s.id}["${s.id} : ${s.shortName}${s.isGround ? ' (Bâti)' : ''}"]`
    ),
    ...project.joints.map(
      (j) =>
        `  ${j.solid1} ---|"${j.id} · ${JOINT_CATALOG[j.type].shortLabel} (${j.centerLabel}, ${j.axis}) [${j.ddl} DDL]"| ${j.solid2}`
    ),
  ];

  // 2. SysML req
  const reqLines = [
    'requirementDiagram',
    `  %% SysML req — ${project.name}`,
    ...project.requirements.map((r) => {
      const safeKey = r.id.replace(/[^a-zA-Z0-9_]/g, '_');
      const kind =
        r.type === 'Performance'
          ? 'performanceRequirement'
          : r.type === 'Contrainte'
          ? 'designConstraint'
          : 'functionalRequirement';
      return [
        `  ${kind} ${safeKey} {`,
        `    id: ${r.id}`,
        `    text: "${r.title.replace(/"/g, "'")} (${r.criterion.replace(/"/g, "'")})"`,
        `    risk: ${r.type === 'Sécurité' ? 'high' : 'medium'}`,
        `    verifymethod: ${r.verifiedBy.includes('SIM') ? 'simulation' : r.verifiedBy.includes('CALC') ? 'analysis' : 'test'}`,
        `  }`,
      ].join('\n');
    }),
    ...project.bddBlocks.map((b) => {
      const safeB = b.id.replace(/[^a-zA-Z0-9_]/g, '_');
      return `  element ${safeB} {\n    type: "${b.stereotype}"\n  }`;
    }),
    ...project.requirements
      .filter((r) => r.parentId)
      .map(
        (r) =>
          `  ${r.id.replace(/[^a-zA-Z0-9_]/g, '_')} - derives -> ${r.parentId!.replace(/[^a-zA-Z0-9_]/g, '_')}`
      ),
    ...project.requirements.flatMap((r) =>
      r.satisfiedBy.map(
        (bid) =>
          `  ${bid.replace(/[^a-zA-Z0-9_]/g, '_')} - satisfies -> ${r.id.replace(/[^a-zA-Z0-9_]/g, '_')}`
      )
    ),
  ];

  // 3. SysML bdd (classDiagram)
  const bddLines = [
    'classDiagram',
    `  %% SysML bdd — ${project.name}`,
    ...project.bddBlocks.map((b) => {
      const vals = b.values.map((v) => `    +${v.name} : ${v.value} ${v.unit}`.trimEnd());
      const ops = b.operations.map((o) => `    +${o}`);
      return [`  class ${b.name} {`, `    <<${b.stereotype}>>`, ...vals, ...ops, `  }`].join('\n');
    }),
    ...project.bddRelations.map((r) => {
      const f = project.bddBlocks.find((b) => b.id === r.from)?.name ?? r.from;
      const t = project.bddBlocks.find((b) => b.id === r.to)?.name ?? r.to;
      const arrow =
        r.type === 'composition'
          ? '*--'
          : r.type === 'aggregation'
          ? 'o--'
          : r.type === 'generalization'
          ? '<|--'
          : '-->';
      return `  ${f} ${arrow} "${r.multiplicity || '1'}" ${t}`;
    }),
  ];

  // 4. SysML ibd (flowchart MEI)
  const ibdLines = [
    'flowchart LR',
    `  %% SysML ibd (Flux MEI) — ${project.name}`,
    '  subgraph INFO["Chaîne d’Information"]',
    ...project.ibd.parts
      .filter((p) => p.chain === 'information')
      .map((p) => `    ${p.id.replace(/-/g, '_')}["${p.name} : ${p.typeName}"]`),
    '  end',
    '  subgraph ENERGIE["Chaîne d’Énergie"]',
    ...project.ibd.parts
      .filter((p) => p.chain !== 'information')
      .map((p) => `    ${p.id.replace(/-/g, '_')}["${p.name} : ${p.typeName}"]`),
    '  end',
    ...project.ibd.connectors.map((c) => {
      const a = c.fromPartId.replace(/-/g, '_');
      const b = c.toPartId.replace(/-/g, '_');
      const link = c.nature === 'information' ? '-.->' : c.nature === 'matter' ? '==>' : '-->';
      const tag = c.nature === 'energy' ? '[E]' : c.nature === 'matter' ? '[M]' : '[I]';
      return `  ${a} ${link}|"${tag} ${c.label}"| ${b}`;
    }),
  ];

  const liaisons = lLines.join('\n');
  const req = reqLines.join('\n');
  const bdd = bddLines.join('\n');
  const ibd = ibdLines.join('\n');
  return {
    liaisons,
    req,
    bdd,
    ibd,
    all: `### Graphe des liaisons\n\`\`\`mermaid\n${liaisons}\n\`\`\`\n\n### SysML req\n\`\`\`mermaid\n${req}\n\`\`\`\n\n### SysML bdd\n\`\`\`mermaid\n${bdd}\n\`\`\`\n\n### SysML ibd\n\`\`\`mermaid\n${ibd}\n\`\`\``,
  };
}

/* ============================================================================
 * PLANTUML GENERATOR
 * ========================================================================== */
export function generatePlantUml(project: MechaProject): string {
  const lines = [
    `@startuml ${project.name.replace(/[^a-zA-Z0-9]/g, '_')}_SysML`,
    'skinparam backgroundColor #070B14',
    'skinparam classBackgroundColor #0B1120',
    'skinparam classBorderColor #00F5D4',
    'skinparam classFontColor #E2E8F0',
    'skinparam arrowColor #94A3B8',
    `title MECHA-CORE // SysML BDD & Traçabilité — ${project.name}`,
    '',
    "' === BLOCS BDD ===",
    ...project.bddBlocks.flatMap((b) => [
      `class "${b.name}" as ${b.id.replace(/-/g, '_')} <<${b.stereotype}>> {`,
      ...b.values.map((v) => `  {field} ${v.name} = ${v.value} ${v.unit}`.trimEnd()),
      '  --',
      ...b.operations.map((o) => `  {method} ${o}`),
      '}',
    ]),
    '',
    "' === RELATIONS BDD ===",
    ...project.bddRelations.map((r) => {
      const op = r.type === 'composition' ? '*--' : r.type === 'aggregation' ? 'o--' : '<|--';
      return `${r.from.replace(/-/g, '_')} ${op} "${r.multiplicity || '1'}" ${r.to.replace(/-/g, '_')}`;
    }),
    '',
    "' === EXIGENCES REQ ===",
    ...project.requirements.map(
      (r) =>
        `class "${r.id}\\n${r.title}" as ${r.id.replace(/[^a-zA-Z0-9]/g, '_')} <<requirement>> {\n  critere = "${r.criterion}"\n  statut = "${r.status}"\n}`
    ),
    ...project.requirements.flatMap((r) =>
      r.satisfiedBy.map(
        (bid) =>
          `${bid.replace(/-/g, '_')} ..> ${r.id.replace(/[^a-zA-Z0-9]/g, '_')} : <<satisfy>>`
      )
    ),
    '',
    '@enduml',
  ];
  return lines.join('\n');
}

/* ============================================================================
 * COMPLETE MARKDOWN TECHNICAL DOSSIER
 * ========================================================================== */
export function generateMarkdownDossier(project: MechaProject): string {
  const analysis = computeMechanicalAnalysis(project);
  const health = computeHealthMetrics(project, analysis);
  const mermaid = generateMermaidBundle(project);

  return `# Dossier Technique d'Ingénierie — ${project.name}

> **Généré par MECHA-CORE // SysML Studio**  
> **Sous-titre :** ${project.subtitle}  
> **Domaine :** ${project.domain}  
> **Source :** ${project.sourceSummary}  
> **Date :** ${new Date(project.updatedAt).toLocaleString('fr-FR')}  
> **Indice de Santé Mécanique & Confiance :** **${health.overall}/100** (${health.verdict})

---

## 1. Synthèse & Bilan Cinématique (Norme CPGE / ISO 3952)

| Indicateur | Symbole | Valeur | Détail |
| :--- | :---: | :---: | :--- |
| Classes d'équivalence | $N$ | **${analysis.N}** | Bâti inclus ($S_0$) |
| Liaisons cinématiques | $L$ | **${analysis.L}** | Liaisons élémentaires ISO 3952 |
| Nombre cyclomatique | $\\gamma$ | **${analysis.gamma}** | $\\gamma = L - N + ${analysis.connectedComponents}$ |
| Inconnues cinématiques | $I_c$ | **${analysis.Ic}** | Somme des DDL indépendants |
| Mobilité utile / interne | $m_u / m_i$ | **${analysis.mu} / ${analysis.mi}** | Mobilité totale $m = ${analysis.m}$ |
| Hyperstatisme spatial | $h$ | **${analysis.h}** | $h = m - I_c + 6\\gamma = ${analysis.m} - ${analysis.Ic} + ${6 * analysis.gamma}$ |
| Estimation hyperstatisme plan | $h_{\\text{plan}}$ | **${analysis.hPlanar}** | En projection $(x, y)$ |

**Diagnostic :** ${analysis.pedagogicalSummary}

${project.pedagogicalNotes}

${
  project.loopExplanations.length > 0
    ? `### Équations & Boucles Fermées\n${project.loopExplanations.map((l) => `- ${l}`).join('\n')}\n`
    : ''
}

---

## 2. Classes d'Équivalence Cinématique

| Classe | Désignation | Matériau | Pièces constitutives | Rôle fonctionnel |
| :---: | :--- | :--- | :--- | :--- |
${project.solids
  .map(
    (s) =>
      `| **${s.id}**${s.isGround ? ' (Bâti)' : ''} | ${s.name} | ${s.material || '—'} | ${s.parts.join(', ')} | ${s.role} |`
  )
  .join('\n')}

---

## 3. Inventaire des Liaisons Normalisées (ISO 3952)

| ID | Liaison | Solides | Centre / Axe | DDL | Condition géométrique | Confiance |
| :---: | :--- | :---: | :---: | :---: | :--- | :---: |
${project.joints
  .map(
    (j) =>
      `| **${j.id}** | ${JOINT_CATALOG[j.type].label} | ${j.solid1} / ${j.solid2} | ${j.centerLabel}, $\\vec{${j.axis.replace('-', '')}}$ | **${j.ddl}** | ${j.geometricCondition} | ${j.confidence}%${j.isAssumed ? ' *(hyp.)*' : ''} |`
  )
  .join('\n')}

---

## 4. Matrice de Traçabilité des Exigences SysML (\`req\`)

| ID | Titre | Type | Critère quantifiable | Satisfait par (\`bdd\`) | Vérification | Statut |
| :---: | :--- | :---: | :--- | :---: | :--- | :---: |
${project.requirements
  .map(
    (r) =>
      `| **${r.id}** | ${r.title} | ${r.type} | ${r.criterion} | ${r.satisfiedBy.join(', ') || '—'} | ${r.verifiedBy} | **${r.status}** |`
  )
  .join('\n')}

---

## 5. Audit Critique & Zones d'Ambiguïté

${
  project.ambiguities.length === 0
    ? '_Aucune ambiguïté critique signalée._'
    : project.ambiguities
        .map(
          (a) =>
            `- **[${a.resolved ? 'RÉSOLU' : a.severity.toUpperCase()}] ${a.title}** (${a.targetIds.join(', ')}) : ${a.description}`
        )
        .join('\n')
}

---

## 6. Diagrammes Mermaid.js Intégrés

${mermaid.all}
`;
}

/** Generate clean printable HTML engineering dossier & open print dialog (Save as PDF) */
export function openPrintableReport(project: MechaProject): void {
  const analysis = computeMechanicalAnalysis(project);
  const health = computeHealthMetrics(project, analysis);

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Dossier Technique — ${project.name}</title>
  <style>
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; color: #0f172a; margin: 28px 36px; line-height: 1.5; font-size: 12.5px; }
    header { border-bottom: 2.5px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
    .brand { font-family: monospace; font-size: 11px; color: #0284c7; letter-spacing: 0.12em; text-transform: uppercase; font-weight: 700; }
    h1 { margin: 4px 0 2px; font-size: 22px; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; border-left: 4px solid #0284c7; padding-left: 10px; margin-top: 22px; color: #0f172a; }
    .kpi-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin: 14px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; text-align: center; }
    .kpi .v { font-family: monospace; font-size: 18px; font-weight: 700; color: #0f172a; }
    .kpi .l { font-size: 10px; color: #475569; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #0f172a; color: #f8fafc; font-weight: 600; }
    .badge { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; border: 1px solid #94a3b8; }
    .note { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 10px 12px; border-radius: 6px; margin: 10px 0; }
    footer { margin-top: 28px; border-top: 1px solid #cbd5e1; padding-top: 8px; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="brand">MECHA-CORE // SysML Studio — Dossier Technique Normalisé</div>
      <h1>${escapeHtml(project.name)}</h1>
      <div style="color:#475569">${escapeHtml(project.subtitle)} · ${escapeHtml(project.domain)}</div>
    </div>
    <div style="text-align:right;font-family:monospace;font-size:11px">
      <div>Santé : <strong>${health.overall}/100</strong></div>
      <div>Statut : <strong>h = ${analysis.h}</strong></div>
      <div>${new Date(project.updatedAt).toLocaleDateString('fr-FR')}</div>
    </div>
  </header>

  <h2>1. Bilan Cinématique & Hyperstatisme (h = m − Ic + 6γ)</h2>
  <div class="kpi-grid">
    <div class="kpi"><div class="v">${analysis.N}</div><div class="l">Solides (N)</div></div>
    <div class="kpi"><div class="v">${analysis.L}</div><div class="l">Liaisons (L)</div></div>
    <div class="kpi"><div class="v">${analysis.gamma}</div><div class="l">Cycles (γ)</div></div>
    <div class="kpi"><div class="v">${analysis.Ic}</div><div class="l">Inc. cin. (Ic)</div></div>
    <div class="kpi"><div class="v">${analysis.h}</div><div class="l">Hyperstatisme (h)</div></div>
  </div>
  <div class="note">
    <strong>Diagnostic :</strong> ${escapeHtml(analysis.pedagogicalSummary)}<br/>
    <span style="color:#334155">${escapeHtml(project.pedagogicalNotes)}</span>
  </div>

  <h2>2. Classes d'Équivalence Cinématique</h2>
  <table>
    <thead><tr><th>ID</th><th>Désignation</th><th>Matériau</th><th>Pièces</th><th>Rôle</th></tr></thead>
    <tbody>
      ${project.solids
        .map(
          (s) =>
            `<tr><td><strong>${escapeHtml(s.id)}</strong>${s.isGround ? ' (Bâti)' : ''}</td><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.material || '—')}</td><td>${escapeHtml(s.parts.join(', '))}</td><td>${escapeHtml(s.role)}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>3. Liaisons Cinématiques ISO 3952</h2>
  <table>
    <thead><tr><th>ID</th><th>Type</th><th>Solides</th><th>Centre / Axe</th><th>DDL</th><th>Condition géométrique</th></tr></thead>
    <tbody>
      ${project.joints
        .map(
          (j) =>
            `<tr><td><strong>${escapeHtml(j.id)}</strong></td><td>${escapeHtml(JOINT_CATALOG[j.type].label)}</td><td>${escapeHtml(j.solid1)} / ${escapeHtml(j.solid2)}</td><td>${escapeHtml(j.centerLabel)}, axe ${escapeHtml(j.axis)}</td><td><strong>${j.ddl}</strong></td><td>${escapeHtml(j.geometricCondition)}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>4. Matrice des Exigences SysML (req)</h2>
  <table>
    <thead><tr><th>ID</th><th>Exigence</th><th>Type</th><th>Critère</th><th>Satisfait par</th><th>Vérification</th><th>Statut</th></tr></thead>
    <tbody>
      ${project.requirements
        .map(
          (r) =>
            `<tr><td><strong>${escapeHtml(r.id)}</strong></td><td><strong>${escapeHtml(r.title)}</strong><br/>${escapeHtml(r.text)}</td><td>${escapeHtml(r.type)}</td><td>${escapeHtml(r.criterion)}</td><td>${escapeHtml(r.satisfiedBy.join(', '))}</td><td>${escapeHtml(r.verifiedBy)}</td><td><span class="badge">${escapeHtml(r.status)}</span></td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>5. Architecture Blocs SysML (bdd)</h2>
  <table>
    <thead><tr><th>Bloc</th><th>Stéréotype</th><th>Solides</th><th>Values</th><th>Operations</th></tr></thead>
    <tbody>
      ${project.bddBlocks
        .map(
          (b) =>
            `<tr><td><strong>${escapeHtml(b.name)}</strong></td><td>«${escapeHtml(b.stereotype)}»</td><td>${escapeHtml(b.solidIds.join(', '))}</td><td>${escapeHtml(b.values.map((v) => `${v.name}=${v.value}${v.unit}`).join('; '))}</td><td>${escapeHtml(b.operations.join(', '))}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>6. Audit Critique & Hypothèses</h2>
  <ul>
    ${project.ambiguities
      .map(
        (a) =>
          `<li><strong>[${a.resolved ? 'RÉSOLU' : a.severity.toUpperCase()}] ${escapeHtml(a.title)}</strong> : ${escapeHtml(a.description)}</li>`
      )
      .join('')}
  </ul>

  <footer>
    <span>MECHA-CORE // SysML Studio · ISO 3952 & OMG SysML v1.6</span>
    <span>Source : ${escapeHtml(project.sourceSummary)}</span>
  </footer>
  <script>window.onload = () => setTimeout(() => window.print(), 250);</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=980,height=760');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  } else {
    // Fallback download HTML if popup blocked
    downloadBlob(html, `${slugify(project.name)}_dossier.html`, 'text/html;charset=utf-8');
  }
}

export function exportMechaJson(project: MechaProject): void {
  const payload = JSON.stringify({ format: 'mecha-core/v1', project }, null, 2);
  downloadBlob(payload, `${slugify(project.name)}.mecha.json`, 'application/json;charset=utf-8');
}

export function parseMechaJson(rawText: string): MechaProject {
  const parsed = JSON.parse(rawText) as { format?: string; project?: MechaProject } | MechaProject;
  const candidate = 'project' in parsed && parsed.project ? parsed.project : (parsed as MechaProject);
  if (
    !candidate ||
    typeof candidate.name !== 'string' ||
    !Array.isArray(candidate.solids) ||
    !Array.isArray(candidate.joints) ||
    !Array.isArray(candidate.requirements) ||
    !Array.isArray(candidate.bddBlocks)
  ) {
    throw new Error('Fichier .mecha.json invalide : structure MECHA-CORE non reconnue.');
  }
  return candidate;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'mecha-project';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
