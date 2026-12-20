/**
 * ============================================================================
 * SI-STUDIO V13 — REAL MULTI-PAGE TECHNICAL PDF DOSSIER ENGINE
 * Powered by `jspdf` + `html-to-image` (lazy-loaded chunks — zero initial bloat)
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import type { HealthMetrics, MechanicalAnalysis, MechaProject } from '../types/mecha';
import { JOINT_CATALOG } from '../utils/mechanicalCalc';
import { runSysMLQualityAudit } from './sysmlAuditor';
import { exportProjectToSysMLv2, evaluateParametricConstraints } from '../engines/sysml/sysmlV2Engine';
import { DEFAULT_PARAMETRIC_CONSTRAINTS } from '../resources/sysml-templates';

export interface PdfDossierOptions {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  health: HealthMetrics;
  /** Optional visible DOM container elements (diagram cards / SVGs) to rasterize onto pages */
  diagramElements?: Array<{ title: string; subtitle?: string; element: HTMLElement | null }>;
  author?: string;
}

export interface PdfDossierResult {
  filename: string;
  pageCount: number;
  byteLength: number;
  capturedDiagrams: number;
}

function safeAscii(str: string): string {
  // jsPDF standard Helvetica handles Latin-1 well; normalize smart punctuation & Greek/math glyphs cleanly
  return String(str ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, ' | ')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u03B3/g, 'gamma')
    .replace(/\u03C9/g, 'omega')
    .replace(/\u03B7/g, 'eta')
    .replace(/\u0394/g, 'Delta')
    .replace(/\u00D7/g, 'x')
    .replace(/[^\x20-\xFF\n]/g, '');
}

function slugName(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'si-studio'
  );
}

/**
 * Generates and downloads a real multi-page A4 engineering PDF dossier via `jspdf` + `html-to-image`.
 */
export async function generateTechnicalPdfDossier(
  opts: PdfDossierOptions
): Promise<PdfDossierResult> {
  const { jsPDF } = await import('jspdf');
  const { project, analysis, health } = opts;
  const author = opts.author || 'SI-STUDIO V13 · RYAD YAZIDI';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const margin = 14;
  const contentW = pageW - margin * 2;
  const dateStr = new Date().toISOString().slice(0, 10);

  const drawHeaderFooter = (pageNum: number, sectionLabel: string) => {
    doc.setFillColor(7, 13, 24);
    doc.rect(0, 0, pageW, 13, 'F');
    doc.setFillColor(0, 245, 212);
    doc.rect(0, 13, pageW, 0.7, 'F');
    doc.setTextColor(0, 245, 212);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('SI-STUDIO V13  |  DOSSIER TECHNIQUE INGENIERIE', margin, 8.2);
    doc.setTextColor(203, 213, 225);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(safeAscii(sectionLabel), pageW - margin, 8.2, { align: 'right' });

    // Footer cartouche line
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(7);
    doc.text(
      safeAscii(`${project.name}  |  NF EN ISO 3952 & OMG SysML v1.6 / v2  |  ${dateStr}`),
      margin,
      pageH - 7.2
    );
    doc.text(`Page ${pageNum}`, pageW - margin, pageH - 7.2, { align: 'right' });
  };

  /* ── PAGE 1 : COVER CARTOUCHE + GRUBLER ISO 3952 SYNTHESIS ── */
  doc.setFillColor(5, 11, 22);
  doc.rect(0, 0, pageW, 74, 'F');
  doc.setFillColor(0, 245, 212);
  doc.rect(0, 74, pageW, 1.4, 'F');

  doc.setTextColor(0, 245, 212);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('CINEMATICS INDUSTRIES  |  DOSSIER D\x27INGENIERIE MULTI-SYSTEME', margin, 22);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  const titleLines = doc.splitTextToSize(safeAscii(project.name || 'Systeme Mecanique'), contentW);
  doc.text(titleLines.slice(0, 2), margin, 36);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const descLines = doc.splitTextToSize(
    safeAscii(project.sourceSummary || 'Etude cinematique NF EN ISO 3952 et modelisation systeme OMG SysML v1.6 / v2.'),
    contentW
  );
  doc.text(descLines.slice(0, 2), margin, 53);

  doc.setTextColor(226, 232, 240);
  doc.setFontSize(8);
  doc.text(safeAscii(`Auteur : ${author}   |   Date : ${dateStr}   |   Normes : ISO 3952 / SysML v2 (2026-09.1)`), margin, 67);

  // KPI summary row (real computed state)
  let y = 84;
  const audit = runSysMLQualityAudit(project, false);
  const kpis = [
    { k: 'SOLIDES (N)', v: String(analysis.N), sub: `${analysis.connectedComponents} comp.` },
    { k: 'LIAISONS (L)', v: String(analysis.L), sub: `gamma = ${analysis.gamma}` },
    { k: 'MOBILITE (m)', v: String(analysis.m), sub: `mu=${analysis.mu}, mi=${analysis.mi}` },
    { k: 'HYPERSTAT. (h)', v: String(analysis.h), sub: `h_plan = ${analysis.hPlanar}` },
    { k: 'SCORE SYSML', v: `${audit.score}%`, sub: `Sante ${health.overall}%` },
  ];
  const boxW = (contentW - 12) / 5;
  kpis.forEach((kp, i) => {
    const bx = margin + i * (boxW + 3);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(bx, y, boxW, 20, 2, 2, 'FD');
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(kp.k, bx + 3, y + 5.5);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(13);
    doc.text(safeAscii(kp.v), bx + 3, y + 13);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(safeAscii(kp.sub), bx + 3, y + 17.6);
  });

  // 1.1 Classes d'equivalence
  y += 29;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Analyse Cinematique NF EN ISO 3952 (Grubler 3D & 2D)', margin, y);
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    safeAscii(
      `Nombre cyclomatique gamma = L - N + c = ${analysis.gamma}  |  Inconnues statiques Ic = ${analysis.Ic} (2D: ${analysis.IcPlanar})  |  Statut : ${analysis.status.toUpperCase()} (${analysis.chainType}).`
    ),
    margin,
    y
  );

  y += 6;
  // Joints table header
  const cols = [24, 48, 34, 24, 16, 36];
  const headers = ['ID', 'Liaison (ISO 3952)', 'Solides', 'Axe', 'DDL', 'Ns (6-DDL)'];
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, contentW, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  let cx = margin + 2;
  headers.forEach((h, i) => {
    doc.text(h, cx, y + 4.4);
    cx += cols[i];
  });
  y += 6.5;

  const solidById = new Map(project.solids.map((s) => [s.id, s.name]));
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  const jointRows = project.joints.slice(0, 18);
  jointRows.forEach((j, idx) => {
    const spec = JOINT_CATALOG[j.type];
    const dof = spec?.ddl ?? 1;
    const ns = spec?.inconnuesStatiques ?? (6 - dof);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, 5.8, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 5.8, margin + contentW, y + 5.8);
    doc.setTextColor(15, 23, 42);
    let rx = margin + 2;
    const vals = [
      safeAscii(j.id),
      safeAscii(spec?.label ?? j.type).slice(0, 28),
      safeAscii(`${j.solid1} / ${j.solid2}`),
      safeAscii(j.axis || 'z'),
      String(dof),
      `${ns} inc.`,
    ];
    vals.forEach((v, i) => {
      doc.text(v, rx, y + 4);
      rx += cols[i];
    });
    y += 5.8;
  });

  if (project.solids.length > 0 && y < pageH - 42) {
    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Classes d\x27equivalence cinematique :', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(51, 65, 85);
    const solidSummary = project.solids
      .map((s) => `${s.id} (${s.name}${s.isGround ? ', bati' : ''})`)
      .join('  |  ');
    const sLines = doc.splitTextToSize(safeAscii(solidSummary), contentW);
    doc.text(sLines.slice(0, 5), margin, y);
  }
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(7);
  doc.text(`Cartouche normalisation SI-STUDIO V13  |  ${solidById.size} solides  |  Page 1`, margin, pageH - 7.2);

  /* ── PAGE 2 : SYSML TRACEABILITY MATRIX + PAR MATHJS + AUDIT ── */
  doc.addPage();
  let pageNum = 2;
  drawHeaderFooter(pageNum, '2. Ingenierie Systeme SysML v1.6 / v2 & Audit Qualite');
  y = 22;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2.1 Matrice de Tracabilite Exigences <<satisfy>>', margin, y);
  y += 6;

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, contentW, 6.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(7);
  doc.text('ID', margin + 2, y + 4.2);
  doc.text('Exigence', margin + 22, y + 4.2);
  doc.text('Cible', margin + 100, y + 4.2);
  doc.text('Blocs <<satisfy>>', margin + 128, y + 4.2);
  doc.text('Statut', margin + 165, y + 4.2);
  y += 6.2;

  doc.setFont('helvetica', 'normal');
  const blockMap = new Map(project.bddBlocks.map((b) => [b.id, b.name]));
  project.requirements.slice(0, 16).forEach((r, idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, 5.8, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 5.8, margin + contentW, y + 5.8);
    doc.setTextColor(15, 23, 42);
    doc.text(safeAscii(r.id).slice(0, 11), margin + 2, y + 4);
    doc.text(safeAscii(r.title).slice(0, 44), margin + 22, y + 4);
    doc.text(safeAscii(`${r.targetValue ?? '-'} ${r.unit ?? ''}`).slice(0, 16), margin + 100, y + 4);
    const sat = r.satisfiedBy.map((id) => blockMap.get(id) ?? id).join(', ') || 'NON COUVERT';
    doc.text(safeAscii(sat).slice(0, 22), margin + 128, y + 4);
    doc.text(safeAscii(r.status), margin + 165, y + 4);
    y += 5.8;
  });

  // 2.2 Parametric equations (PAR - mathjs)
  y += 9;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2.2 Verification Parametrique SysML v2 (Solveur mathjs)', margin, y);
  y += 6;

  const evals = evaluateParametricConstraints(DEFAULT_PARAMETRIC_CONSTRAINTS, project, analysis);
  evals.forEach((ev) => {
    doc.setFillColor(ev.status === 'pass' ? 236 : 254, ev.status === 'pass' ? 253 : 242, ev.status === 'pass' ? 245 : 242);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentW, 9.5, 1.5, 1.5, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.text(safeAscii(`${ev.name} : ${ev.outputSymbol} = ${ev.expression}`), margin + 3, y + 4.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(
      safeAscii(
        `Resultat = ${ev.computedValue !== null ? ev.formattedValue : 'ERR'} ${ev.unit}   |   Cible : ${ev.comparator ?? ''} ${ev.targetValue ?? '-'} ${ev.unit}   |   Verdict : ${ev.status.toUpperCase()}`
      ),
      margin + 3,
      y + 8
    );
    y += 11.2;
  });

  // 2.3 Audit findings
  y += 6;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`2.3 Audit Qualite Automatique — Score ${audit.score} / 100`, margin, y);
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  if (audit.issues.length === 0) {
    doc.setTextColor(5, 150, 105);
    doc.text('Aucune anomalie bloquante detectee. Modele coherent ISO 3952 <-> SysML.', margin, y);
  } else {
    audit.issues.slice(0, 8).forEach((iss) => {
      doc.setTextColor(iss.severity === 'error' ? 190 : 120, iss.severity === 'error' ? 18 : 53, 15);
      doc.text(safeAscii(`[${iss.severity.toUpperCase()}] ${iss.title}`), margin + 2, y);
      y += 4.6;
    });
  }

  /* ── PAGE 3 : OMG SYSML v2 TEXTUAL SOURCE (.sysml) ── */
  doc.addPage();
  pageNum += 1;
  drawHeaderFooter(pageNum, '3. Notation Textuelle OMG SysML v2 (2026-09.1)');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('3. Source Textuelle OMG SysML v2 (.sysml)', margin, 22);

  const sysmlCode = exportProjectToSysMLv2(project, DEFAULT_PARAMETRIC_CONSTRAINTS);
  const codeLines = doc.splitTextToSize(safeAscii(sysmlCode), contentW - 6);
  doc.setFillColor(10, 15, 26);
  doc.roundedRect(margin, 26, contentW, Math.min(248, Math.max(40, codeLines.slice(0, 72).length * 3.35 + 8)), 2, 2, 'F');
  doc.setTextColor(167, 243, 208);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.6);
  doc.text(codeLines.slice(0, 72), margin + 3, 31.5);

  /* ── OPTIONAL CAPTURED DIAGRAM PAGES via html-to-image ── */
  let capturedDiagrams = 0;
  if (opts.diagramElements && opts.diagramElements.length > 0 && typeof window !== 'undefined') {
    try {
      const { toPng } = await import('html-to-image');
      for (const item of opts.diagramElements) {
        if (!item.element) continue;
        try {
          const rect = item.element.getBoundingClientRect();
          if (rect.width < 20 || rect.height < 20) continue;
          const dataUrl = await toPng(item.element, {
            pixelRatio: 2,
            backgroundColor: '#050b16',
            cacheBust: true,
          });
          doc.addPage();
          pageNum += 1;
          drawHeaderFooter(pageNum, `Planche Graphique — ${item.title}`);
          doc.setTextColor(15, 23, 42);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(11);
          doc.text(safeAscii(item.title), margin, 22);
          if (item.subtitle) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(100, 116, 139);
            doc.text(safeAscii(item.subtitle), margin, 27);
          }
          const aspect = rect.width / Math.max(1, rect.height);
          let imgW = contentW;
          let imgH = imgW / aspect;
          const maxImgH = pageH - 52;
          if (imgH > maxImgH) {
            imgH = maxImgH;
            imgW = imgH * aspect;
          }
          doc.addImage(dataUrl, 'PNG', margin + (contentW - imgW) / 2, 32, imgW, imgH, undefined, 'FAST');
          capturedDiagrams += 1;
        } catch {
          // Skip unreadable offscreen node gracefully
        }
      }
    } catch {
      // html-to-image optional fallback
    }
  }

  const filename = `${slugName(project.name)}-dossier-v13.pdf`;
  const ab = doc.output('arraybuffer');
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    doc.save(filename);
  }
  return {
    filename,
    pageCount: doc.getNumberOfPages(),
    byteLength: ab.byteLength,
    capturedDiagrams,
  };
}
