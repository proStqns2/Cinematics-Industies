import React, { useState, useMemo, useRef } from 'react';
import {
  Download,
  Copy,
  Check,
  Printer,
  FileCode2,
  FileJson,
  Upload,
  FileText,
  Image as ImageIcon,
  ExternalLink,
  Loader2,
  Box,
  GraduationCap,
  HelpCircle,
} from 'lucide-react';
import type {
  HealthMetrics,
  MechanicalAnalysis,
  MechaProject,
  WorkshopId,
} from '../../types/mecha';
import {
  downloadBlob,
  exportMechaJson,
  exportPng4KFromSvg,
  exportSvgFromElement,
  generateMarkdownDossier,
  generateMermaidBundle,
  generatePlantUml,
  openPrintableReport,
  slugify,
} from '../../engine/exportEngine';
import {
  generateOpenScadScript,
  generatePythonSimScript,
  generateStructuredCadJson,
  generateThreeJsSceneSpec,
  generateTipeSynthesis,
  openPrintableTipeSheet,
} from '../../engine/cadExportEngine';
import { generateTechnicalPdfDossier } from '../../engine/pdfDossierEngine';
import { JOINT_CATALOG } from '../../utils/mechanicalCalc';
import { KinematicWorkshop } from './KinematicWorkshop';
import { JointGraphWorkshop } from './JointGraphWorkshop';
import { SysMLReqWorkshop } from './SysMLReqWorkshop';
import { SysMLBddWorkshop } from './SysMLBddWorkshop';
import { SysMLIbdWorkshop } from './SysMLIbdWorkshop';

interface ExportDossierWorkshopProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  health: HealthMetrics;
  onImportMechaJson: (file: File) => Promise<void>;
  onNavigateWorkshop: (id: WorkshopId) => void;
  onNotify: (msg: string) => void;
}

type CodeTab =
  | 'mermaid-all'
  | 'mermaid-liaisons'
  | 'mermaid-req'
  | 'mermaid-bdd'
  | 'mermaid-ibd'
  | 'plantuml'
  | 'markdown';

type DiagramKey = 'kinematics' | 'joints' | 'sysml-req' | 'sysml-bdd' | 'sysml-ibd';

const DIAGRAMS: Array<{ id: DiagramKey; title: string; sub: string; fileSuffix: string }> = [
  { id: 'kinematics', title: 'Schéma Cinématique', sub: 'ISO 3952 2D', fileSuffix: 'cinematique' },
  { id: 'joints', title: 'Graphe des Liaisons', sub: 'Classes Sᵢ & arcs', fileSuffix: 'graphe_liaisons' },
  { id: 'sysml-req', title: 'SysML · req', sub: 'Exigences', fileSuffix: 'sysml_req' },
  { id: 'sysml-bdd', title: 'SysML · bdd', sub: 'Définition Blocs', fileSuffix: 'sysml_bdd' },
  { id: 'sysml-ibd', title: 'SysML · ibd', sub: 'Blocs Internes MEI', fileSuffix: 'sysml_ibd' },
];

const noop = () => {};

export const ExportDossierWorkshop: React.FC<ExportDossierWorkshopProps> = ({
  project,
  analysis,
  health,
  onImportMechaJson,
  onNavigateWorkshop,
  onNotify,
}) => {
  const [sectionTab, setSectionTab] = useState<'standard' | 'cad' | 'tipe'>('standard');
  const [cadLang, setCadLang] = useState<'json' | 'python' | 'openscad' | 'threejs'>('python');
  const [cadCopied, setCadCopied] = useState(false);
  const [codeTab, setCodeTab] = useState<CodeTab>('mermaid-bdd');
  const [copied, setCopied] = useState(false);
  const [previewKind, setPreviewKind] = useState<DiagramKey>('kinematics');
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const stageHostRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const mermaid = useMemo(() => generateMermaidBundle(project), [project]);
  const plantUml = useMemo(() => generatePlantUml(project), [project]);
  const markdown = useMemo(() => generateMarkdownDossier(project), [project]);

  const cadCode = useMemo(() => {
    if (sectionTab !== 'cad') return '';
    switch (cadLang) {
      case 'json':
        return generateStructuredCadJson(project, analysis);
      case 'python':
        return generatePythonSimScript(project, analysis);
      case 'openscad':
        return generateOpenScadScript(project);
      case 'threejs':
        return generateThreeJsSceneSpec(project);
    }
  }, [sectionTab, cadLang, project, analysis]);

  const tipeDoc = useMemo(
    () => (sectionTab === 'tipe' ? generateTipeSynthesis(project, analysis, health) : null),
    [sectionTab, project, analysis, health]
  );

  const handleCopyCad = async () => {
    await navigator.clipboard.writeText(cadCode);
    setCadCopied(true);
    setTimeout(() => setCadCopied(false), 1800);
    onNotify('Script CAO / simulation copié.');
  };

  const handleDownloadCad = () => {
    const meta = {
      json: { ext: 'cad.json', mime: 'application/json;charset=utf-8' },
      python: { ext: 'sim.py', mime: 'text/x-python;charset=utf-8' },
      openscad: { ext: 'model.scad', mime: 'text/plain;charset=utf-8' },
      threejs: { ext: 'scene.three.js', mime: 'application/javascript;charset=utf-8' },
    }[cadLang];
    downloadBlob(cadCode, `${slugify(project.name)}_${meta.ext}`, meta.mime);
    onNotify(`Fichier ${slugify(project.name)}_${meta.ext} téléchargé.`);
  };

  const activeCode = useMemo(() => {
    switch (codeTab) {
      case 'mermaid-liaisons': return mermaid.liaisons;
      case 'mermaid-req': return mermaid.req;
      case 'mermaid-bdd': return mermaid.bdd;
      case 'mermaid-ibd': return mermaid.ibd;
      case 'mermaid-all': return mermaid.all;
      case 'plantuml': return plantUml;
      case 'markdown': return markdown;
    }
  }, [codeTab, mermaid, plantUml, markdown]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeCode);
    setCopied(true);
    onNotify('Code copié dans le presse-papiers !');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadCode = () => {
    const base = slugify(project.name);
    if (codeTab === 'plantuml') {
      downloadBlob(plantUml, `${base}_sysml.puml`, 'text/plain;charset=utf-8');
      onNotify('Fichier PlantUML (.puml) téléchargé.');
    } else if (codeTab === 'markdown') {
      downloadBlob(markdown, `${base}_dossier_technique.md`, 'text/markdown;charset=utf-8');
      onNotify('Dossier technique Markdown (.md) téléchargé.');
    } else {
      downloadBlob(activeCode, `${base}_${codeTab}.mmd`, 'text/plain;charset=utf-8');
      onNotify('Diagramme Mermaid (.mmd) téléchargé.');
    }
  };

  const captureMainSvg = (): SVGSVGElement | null => {
    const host = stageHostRef.current;
    if (!host) return null;
    const svgs = Array.from(host.querySelectorAll('svg'));
    // Pick the diagram SVG with a large viewBox (>= 800 wide), never a small icon
    return (
      svgs.find((s) => {
        const vb = s.getAttribute('viewBox') || '';
        const w = Number(vb.split(/\s+/)[2] || 0);
        return w >= 800;
      }) ?? null
    );
  };

  const handleDirectExport = async (kind: DiagramKey, format: 'svg' | 'png4k') => {
    const key = `${kind}-${format}`;
    setBusyExport(key);
    setPreviewKind(kind);
    // Wait two frames so the target workshop SVG mounts cleanly
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    try {
      const svg = captureMainSvg();
      if (!svg) {
        onNotify('Impossible de capturer le diagramme SVG.');
        return;
      }
      const meta = DIAGRAMS.find((d) => d.id === kind)!;
      const base = `${slugify(project.name)}_${meta.fileSuffix}`;
      if (format === 'svg') {
        exportSvgFromElement(svg, `${base}.svg`);
        onNotify(`${meta.title} exporté en SVG HD.`);
      } else {
        await exportPng4KFromSvg(svg, `${base}_4K.png`, 3840);
        onNotify(`${meta.title} exporté en PNG 4K (3840 px).`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’export.');
    } finally {
      setBusyExport(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto hud-grid-bg p-4 lg:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#00F5D4] mb-1">
              Atelier 07 // Livrables & Dossier d’Ingénierie
            </div>
            <h1 className="font-display font-bold text-2xl text-white">
              Exports Multi-Formats — {project.name}
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Exportez chaque schéma en <strong className="text-slate-200">SVG HD</strong> ou{' '}
              <strong className="text-slate-200">PNG 4K</strong>, copiez le code{' '}
              <strong className="text-slate-200">Mermaid / PlantUML</strong>, imprimez le dossier technique PDF ou archivez le projet{' '}
              <code className="text-[#00F5D4]">.mecha.json</code>.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyExport === 'pdf-real'}
              onClick={async () => {
                setBusyExport('pdf-real');
                try {
                  const res = await generateTechnicalPdfDossier({
                    project,
                    analysis,
                    health,
                    diagramElements: stageHostRef.current
                      ? [
                          {
                            title:
                              DIAGRAMS.find((d) => d.id === previewKind)?.title ||
                              'Planche active',
                            subtitle: 'Capture vectorielle HD (html-to-image)',
                            element: stageHostRef.current,
                          },
                        ]
                      : [],
                  });
                  onNotify(
                    `PDF téléchargé : ${res.filename} (${res.pageCount} pages, ${Math.round(res.byteLength / 1024)} Ko).`
                  );
                } catch (err) {
                  onNotify(
                    `Erreur export PDF : ${err instanceof Error ? err.message : 'échec jsPDF'}`
                  );
                } finally {
                  setBusyExport(null);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00F5D4] hover:bg-[#22ffe0] disabled:opacity-60 text-[#070B14] font-display font-bold text-xs glow-cyan cursor-pointer"
            >
              {busyExport === 'pdf-real' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Télécharger PDF (.pdf)
            </button>
            <button
              onClick={() => {
                openPrintableReport(project);
                onNotify('Vue d’impression PDF ouverte.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-[#00F5D4]/35 text-xs font-medium text-[#00F5D4] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer / A4
            </button>
            <button
              onClick={() => {
                downloadBlob(
                  markdown,
                  `${slugify(project.name)}_dossier.md`,
                  'text/markdown;charset=utf-8'
                );
                onNotify('Rapport technique Markdown (.md) exporté.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-white cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-sky-400" />
              Export .md
            </button>
          </div>
        </div>

        {/* Progressive-Disclosure Section Switcher */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
          {(
            [
              { id: 'standard', label: 'Exports & Code (Standard)', Icon: Download, cls: 'text-[#00F5D4] bg-[#00F5D4]/14 border-[#00F5D4]/45' },
              { id: 'cad', label: 'Avancé / Labo CAO & Simu (JSON · Python · OpenSCAD · Three.js)', Icon: Box, cls: 'text-violet-200 bg-violet-500/18 border-violet-400/50' },
              { id: 'tipe', label: 'Fiche Synthèse TIPE / Oral SI', Icon: GraduationCap, cls: 'text-emerald-200 bg-emerald-500/16 border-emerald-400/45' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSectionTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-mono font-semibold cursor-pointer transition-all ${
                sectionTab === t.id
                  ? t.cls
                  : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <t.Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {/* SECTION 2: LABO CAO / SIMULATION EXTERNE */}
        {sectionTab === 'cad' && (
          <div className="space-y-4">
            <div className="rounded-2xl glass-panel border-violet-500/30 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 bg-[#060A12] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'python', label: 'Python (NumPy / Matplotlib)', badge: '.py' },
                      { id: 'openscad', label: 'OpenSCAD 3D Animé', badge: '.scad' },
                      { id: 'threejs', label: 'Three.js Scene Spec', badge: '.js' },
                      { id: 'json', label: 'JSON Paramétrique v2', badge: '.json' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      onClick={() => setCadLang(item.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer ${
                        cadLang === item.id
                          ? 'bg-violet-500/20 border-violet-400/60 text-violet-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span>{item.label}</span>
                      <span className="text-[9px] opacity-75">{item.badge}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopyCad}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-mono text-slate-200 cursor-pointer"
                  >
                    {cadCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {cadCopied ? 'Copié' : 'Copier'}
                  </button>
                  <button
                    onClick={handleDownloadCad}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-[11px] font-mono text-violet-100 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Télécharger
                  </button>
                </div>
              </div>

              <div className="px-4 py-2 bg-slate-950/90 border-b border-slate-800/80 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {cadLang === 'python' && 'Script autonome NumPy/Matplotlib : loi E/S, vitesse, fermeture géométrique & matrice DDL (6 colonnes) — prêt pour Jupyter / TIPE.'}
                  {cadLang === 'openscad' && 'Assemblage paramétrique 3D OpenSCAD animable via Affichage → Animer ($t ∈ [0,1]) avec cylindres/bâti/liaisons colorés.'}
                  {cadLang === 'threejs' && 'Module ES6 Three.js (buildMechaScene) : groupes par classe Sᵢ, sphères/axes de liaisons et maillages rigides.'}
                  {cadLang === 'json' && 'Spécification mecha-core/cad-scene/v2 : géométrie 3D échantillonnée, matrice 6-DDL, rang jacobien Plücker, boucles et SysML.'}
                </span>
                <span className="font-mono text-[10px] text-violet-300">
                  {cadCode.split('\n').length} lignes
                </span>
              </div>

              <pre className="p-4 max-h-[470px] overflow-auto bg-[#050810] text-[11px] font-mono text-slate-200 leading-relaxed">
                {cadCode}
              </pre>
            </div>
          </div>
        )}

        {/* SECTION 3: FICHE SYNTHÈSE TIPE / ORAL SCIENCES DE L'INGÉNIEUR */}
        {sectionTab === 'tipe' && tipeDoc && (
          <div className="space-y-4">
            <div className="rounded-2xl glass-panel border-emerald-500/30 p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-emerald-300 bg-emerald-500/12 border border-emerald-500/35 px-2.5 py-0.5 rounded-full mb-1.5">
                    <GraduationCap className="w-3.5 h-3.5" />
                    Préparation Oral Concours · CPGE PSI / PTSI / MP / SI
                  </div>
                  <h2 className="font-display font-bold text-xl text-white">
                    {tipeDoc.title}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">{tipeDoc.subtitle}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      openPrintableTipeSheet(tipeDoc, project);
                      onNotify('Fiche TIPE A4 prête à imprimer en PDF.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-[#070B14] font-display font-bold text-xs cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Imprimer Fiche A4
                  </button>
                  <button
                    onClick={() => {
                      downloadBlob(
                        tipeDoc.markdown,
                        `${slugify(project.name)}_fiche_TIPE.md`,
                        'text/markdown;charset=utf-8'
                      );
                      onNotify('Fiche TIPE Markdown (.md) téléchargée.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#00F5D4]" />
                    .md TIPE
                  </button>
                </div>
              </div>

              {/* Structured 4-step grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[
                  { num: '01', title: 'Problématique & Enjeux', body: tipeDoc.problematique, list: tipeDoc.enjeux, listLabel: 'Enjeux & cahier des charges', accent: 'border-[#00F5D4]/35' },
                  { num: '02', title: 'Modélisation Cinématique', body: '', list: tipeDoc.modelisationPoints, listLabel: 'Hypothèses, mobilité & rang jacobien', accent: 'border-sky-400/35' },
                  { num: '03', title: 'Architecture SysML & Contrôle Qualité', body: '', list: tipeDoc.sysmlPoints, listLabel: 'Synthèse req / bdd / ibd', accent: 'border-violet-400/35' },
                  { num: '04', title: 'Limites & Perspectives d’Optimisation', body: '', list: [...tipeDoc.limites.map((x) => `Limite : ${x}`), ...tipeDoc.perspectives.map((x) => `Piste : ${x}`)], listLabel: 'Analyse critique', accent: 'border-amber-400/35' },
                ].map((sec) => (
                  <div key={sec.num} className={`p-4 rounded-xl bg-[#060A12] border ${sec.accent} space-y-2`}>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[#00F5D4]">
                        {sec.num}
                      </span>
                      <h3 className="font-display font-bold text-sm text-white">{sec.title}</h3>
                    </div>
                    {sec.body && (
                      <p className="text-xs text-slate-300 leading-relaxed">{sec.body}</p>
                    )}
                    {sec.list.length > 0 && (
                      <div className="pt-1">
                        <div className="text-[9.5px] font-mono uppercase text-slate-500 mb-1">
                          {sec.listLabel}
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-300 leading-snug list-disc pl-4">
                          {sec.list.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Jury Oral Q&A Preparation */}
              <div className="p-4 rounded-xl bg-[#050810] border border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-display font-bold text-emerald-300 uppercase">
                  <HelpCircle className="w-4 h-4" />
                  Questions probables du jury TIPE & éléments de réponse
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {tipeDoc.juryQA.map((qa, i) => (
                    <div key={i} className="p-3 rounded-xl bg-[#060A12] border border-slate-800 space-y-1.5">
                      <div className="text-[11px] font-semibold text-white leading-snug">
                        Q{i + 1}. {qa.question}
                      </div>
                      <p className="text-[10.5px] text-slate-300 leading-relaxed border-t border-slate-800/80 pt-1.5">
                        {qa.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 1: STANDARD EXPORTS & CODE (100% preserved) */}
        {sectionTab === 'standard' && (
          <>
        {/* Row 1: Save/Load JSON + Direct 1-click SVG HD / PNG 4K export matrix */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl glass-panel-cyan flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#00F5D4] font-mono text-xs font-bold mb-2">
                <FileJson className="w-4 h-4" />
                ARCHIVE PROJET (.mecha.json)
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Sauvegardez l’intégralité de l’étude (classes Sᵢ, liaisons, positions personnalisées, exigences, valeurs BDD, flux IBD, ambiguïtés) et rechargez-la à tout moment.
              </p>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => {
                  exportMechaJson(project);
                  onNotify(`Archive ${slugify(project.name)}.mecha.json enregistrée.`);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#00F5D4]/15 hover:bg-[#00F5D4]/25 border border-[#00F5D4]/45 text-[#00F5D4] text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Importer
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.mecha.json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    try {
                      await onImportMechaJson(f);
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Erreur import.');
                    }
                  }
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="lg:col-span-2 p-4 rounded-2xl glass-panel border-slate-800">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2 text-amber-300 font-mono text-xs font-bold">
                <ImageIcon className="w-4 h-4" />
                EXPORTS DIRECTS SVG HD & PNG 4K (3840 PX)
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                1 clic par diagramme
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {DIAGRAMS.map((item) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-xl bg-[#060A12] border transition-all ${
                    previewKind === item.id ? 'border-[#00F5D4]/45' : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">{item.title}</span>
                    <button
                      onClick={() => onNavigateWorkshop(item.id)}
                      className="text-slate-500 hover:text-[#00F5D4] cursor-pointer"
                      title="Ouvrir l'atelier"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5 mb-2">{item.sub}</div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => handleDirectExport(item.id, 'svg')}
                      disabled={busyExport !== null}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded-md bg-slate-900 hover:bg-[#00F5D4]/15 border border-slate-700 hover:border-[#00F5D4]/50 text-[10px] font-mono text-[#00F5D4] cursor-pointer disabled:opacity-50"
                    >
                      {busyExport === `${item.id}-svg` ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      SVG HD
                    </button>
                    <button
                      onClick={() => handleDirectExport(item.id, 'png4k')}
                      disabled={busyExport !== null}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded-md bg-slate-900 hover:bg-amber-500/15 border border-slate-700 hover:border-amber-400/50 text-[10px] font-mono text-amber-300 cursor-pointer disabled:opacity-50"
                    >
                      {busyExport === `${item.id}-png4k` ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <ImageIcon className="w-3 h-3" />
                      )}
                      PNG 4K
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* On-demand offscreen render target (mounted ONLY during active export) */}
        {busyExport !== null && (
          <div
            ref={stageHostRef}
            aria-hidden="true"
            className="fixed -left-[9999px] top-0 w-[1080px] h-[720px] overflow-hidden pointer-events-none opacity-0"
          >
            {previewKind === 'kinematics' && (
              <KinematicWorkshop
                project={project}
                analysis={analysis}
                selectedSolidId={null}
                selectedJointId={null}
                onSelectSolid={noop}
                onSelectJoint={noop}
                onOpenJointWorkshop={noop}
                onNotify={noop}
              />
            )}
            {previewKind === 'joints' && (
              <JointGraphWorkshop
                project={project}
                analysis={analysis}
                selectedSolidId={null}
                selectedJointId={null}
                onSelectSolid={noop}
                onSelectJoint={noop}
                onUpdateProject={noop}
                onNotify={noop}
              />
            )}
            {previewKind === 'sysml-req' && (
              <SysMLReqWorkshop
                project={project}
                selectedSolidId={null}
                onUpdateProject={noop}
                onRunAuditPrompt={noop}
                onNotify={noop}
              />
            )}
            {previewKind === 'sysml-bdd' && (
              <SysMLBddWorkshop
                project={project}
                selectedSolidId={null}
                onSelectSolid={noop}
                onUpdateProject={noop}
                onNotify={noop}
              />
            )}
            {previewKind === 'sysml-ibd' && (
              <SysMLIbdWorkshop
                project={project}
                selectedSolidId={null}
                onSelectSolid={noop}
                onUpdateProject={noop}
                onNotify={noop}
              />
            )}
          </div>
        )}

        {/* Row 2: Live Mermaid.js / PlantUML / Markdown Code Generator */}
        <div className="rounded-2xl glass-panel border-slate-800 overflow-hidden">
          <div className="px-4 py-2.5 bg-[#060A12] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <FileCode2 className="w-4 h-4 text-[#00F5D4] mr-1" />
              {(
                [
                  ['mermaid-liaisons', 'Mermaid · Liaisons'],
                  ['mermaid-req', 'Mermaid · req'],
                  ['mermaid-bdd', 'Mermaid · bdd'],
                  ['mermaid-ibd', 'Mermaid · ibd'],
                  ['mermaid-all', 'Mermaid · Tout'],
                  ['plantuml', 'PlantUML (.puml)'],
                  ['markdown', 'Rapport (.md)'],
                ] as Array<[CodeTab, string]>
              ).map(([key, lbl]) => (
                <button
                  key={key}
                  onClick={() => setCodeTab(key)}
                  className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono border cursor-pointer transition-colors ${
                    codeTab === key
                      ? 'bg-[#00F5D4]/18 border-[#00F5D4]/55 text-[#00F5D4] font-bold'
                      : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-mono text-slate-200 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copied ? 'Copié !' : 'Copier'}
              </button>
              <button
                onClick={handleDownloadCode}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#00F5D4]/15 hover:bg-[#00F5D4]/25 border border-[#00F5D4]/45 text-[11px] font-mono text-[#00F5D4] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger
              </button>
            </div>
          </div>

          <pre className="p-4 max-h-[340px] overflow-auto bg-[#050810] text-[11.5px] font-mono text-slate-200 leading-relaxed">
            {activeCode}
          </pre>
        </div>

        {/* Row 3: Formatted Executive Dossier Preview */}
        <div className="rounded-2xl glass-panel border-slate-800 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
                Aperçu Dossier Technique Normalisé
              </span>
              <h2 className="font-display font-bold text-lg text-white">
                {project.name} — {project.subtitle}
              </h2>
            </div>
            <div className="text-right font-mono text-xs">
              <div className="text-[#00F5D4] font-bold">Santé : {health.overall}/100</div>
              <div className="text-slate-400 text-[10px]">
                N={analysis.N} · L={analysis.L} · γ={analysis.gamma} · Ic={analysis.Ic} · h={analysis.h}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="bg-[#060A12] border-b border-slate-800 font-mono text-[10px] text-slate-400">
                    <th className="p-2">Classe</th>
                    <th className="p-2">Désignation</th>
                    <th className="p-2">Matériau</th>
                  </tr>
                </thead>
                <tbody>
                  {project.solids.map((s) => (
                    <tr key={s.id} className="border-b border-slate-800/60">
                      <td className="p-2 font-mono font-bold" style={{ color: s.color }}>
                        {s.id}
                      </td>
                      <td className="p-2 text-slate-200">{s.name}</td>
                      <td className="p-2 text-slate-400">{s.material || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="bg-[#060A12] border-b border-slate-800 font-mono text-[10px] text-slate-400">
                    <th className="p-2">Liaison</th>
                    <th className="p-2">Type ISO 3952</th>
                    <th className="p-2">Solides</th>
                    <th className="p-2 text-center">DDL</th>
                  </tr>
                </thead>
                <tbody>
                  {project.joints.map((j) => (
                    <tr key={j.id} className="border-b border-slate-800/60">
                      <td className="p-2 font-mono font-bold text-[#00F5D4]">{j.id}</td>
                      <td className="p-2 text-slate-200">{JOINT_CATALOG[j.type].label}</td>
                      <td className="p-2 font-mono text-slate-400">
                        {j.solid1}/{j.solid2}
                      </td>
                      <td className="p-2 font-mono font-bold text-center text-emerald-300">
                        {j.ddl}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#060A12] border border-slate-800 text-xs text-slate-300 leading-relaxed">
            <strong className="text-white">Notes pédagogiques CPGE : </strong>
            {project.pedagogicalNotes}
          </div>
        </div>
          </>
        )}
      </div>
    </div>
  );
};
