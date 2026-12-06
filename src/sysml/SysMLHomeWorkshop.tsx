import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileCode2,
  GitMerge,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import type {
  BddRelationType,
  FlowNature,
  MechaProject,
  ReqType,
  WorkshopId,
} from '../types/mecha';
import {
  buildUnifiedSysmlPackage,
  computeSysmlDashboardMetrics,
  exportUnifiedSysml,
  syncIsoMechanismIntoSysml,
  type SysmlExportFormat,
} from './sysmlModelAdapter';

interface SysMLHomeWorkshopProps {
  project: MechaProject;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onOpenWorkshop: (target: WorkshopId) => void;
  onNotify: (msg: string) => void;
}

/**
 * Home Page dédiée du module `SysML` (`SysMLHome`) de SI-Studio :
 *  - Vue synthétique du modèle (REQ / BDD / IBD / couverture / alertes traçabilité)
 *  - Accès directs aux 3 ateliers complets (`sysml-req`, `sysml-bdd`, `sysml-ibd`)
 *  - Création rapide intégrée (Exigence, Bloc BDD, Connecteur MEI)
 *  - Synchronisation 1-clic avec les solides & liaisons ISO 3952
 *  - Matrice de traçabilité croisée REQ × BDD × Solides
 *  - Exports structurés : JSON validé Zod, Markdown technique, Mermaid, PlantUML
 */
export const SysMLHomeWorkshop: React.FC<SysMLHomeWorkshopProps> = ({
  project,
  onUpdateProject,
  onOpenWorkshop,
  onNotify,
}) => {
  const metrics = useMemo(() => computeSysmlDashboardMetrics(project), [project]);
  const validation = useMemo(() => buildUnifiedSysmlPackage(project), [project]);

  const [exportFmt, setExportFmt] = useState<SysmlExportFormat>('markdown');
  const [copied, setCopied] = useState(false);
  const [createTab, setCreateTab] = useState<'req' | 'bdd' | 'ibd'>('req');

  // Quick REQ creator
  const [reqTitle, setReqTitle] = useState('');
  const [reqType, setReqType] = useState<ReqType>('Performance');
  const [reqCriterion, setReqCriterion] = useState('Précision de positionnement');
  const [reqTarget, setReqTarget] = useState('0.5');
  const [reqUnit, setReqUnit] = useState('mm');
  const [reqParentId, setReqParentId] = useState('');
  const [reqBlockId, setReqBlockId] = useState(project.bddBlocks[0]?.id ?? '');

  // Quick BDD creator
  const [blkName, setBlkName] = useState('');
  const [blkParentId, setBlkParentId] = useState(project.bddBlocks[0]?.id ?? '');
  const [blkRelType, setBlkRelType] = useState<BddRelationType>('composition');
  const [blkSolidId, setBlkSolidId] = useState(project.solids[0]?.id ?? '');
  const [blkParamName, setBlkParamName] = useState('masse');
  const [blkParamVal, setBlkParamVal] = useState('1.2');
  const [blkParamUnit, setBlkParamUnit] = useState('kg');

  // Quick IBD connector creator
  const [conFrom, setConFrom] = useState(project.ibd.parts[0]?.id ?? '');
  const [conTo, setConTo] = useState(project.ibd.parts[1]?.id ?? project.ibd.parts[0]?.id ?? '');
  const [conNature, setConNature] = useState<FlowNature>('energy');
  const [conLabel, setConLabel] = useState('Puissance mécanique (C, ω)');

  const exportText = useMemo(
    () => exportUnifiedSysml(project, exportFmt),
    [project, exportFmt]
  );

  const handleSyncFromIso = () => {
    const res = syncIsoMechanismIntoSysml(project);
    if (res.addedBlocks === 0 && res.addedParts === 0 && res.addedConnectors === 0) {
      onNotify('Modèle SysML déjà synchronisé avec tous les solides & liaisons ISO 3952.');
      return;
    }
    onUpdateProject(() => res.nextProject);
    onNotify(
      `Synchro ISO → SysML : +${res.addedBlocks} bloc(s) BDD, +${res.addedParts} part(s) IBD, +${res.addedConnectors} flux MEI.`
    );
  };

  const handleAddReq = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim()) return;
    const nextIdx = project.requirements.length + 1;
    const id = `REQ-${nextIdx}.0`;
    const numeric = Number(reqTarget);
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: [
        ...p.requirements,
        {
          id,
          title: reqTitle.trim(),
          text: `${reqTitle.trim()} — ${reqCriterion.trim()}`,
          type: reqType,
          criterion: reqCriterion.trim() || 'Critère vérifiable',
          comparator: '<=',
          targetValue: Number.isFinite(numeric) ? numeric : undefined,
          unit: reqUnit.trim() || undefined,
          status: 'À vérifier',
          parentId: reqParentId || undefined,
          satisfiedBy: reqBlockId ? [reqBlockId] : [],
          verifiedBy: 'Simulation SI-Studio',
        },
      ],
    }));
    setReqTitle('');
    onNotify(`Exigence ${id} ajoutée au diagramme REQ.`);
  };

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blkName.trim()) return;
    const id = `BLK-${project.bddBlocks.length + 1}`;
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      bddBlocks: [
        ...p.bddBlocks,
        {
          id,
          name: blkName.trim(),
          stereotype: 'mechanical',
          solidIds: blkSolidId ? [blkSolidId] : [],
          values: blkParamName.trim()
            ? [{ name: blkParamName.trim(), value: Number(blkParamVal) || blkParamVal, unit: blkParamUnit.trim(), editable: true }]
            : [],
          operations: ['executerFonction()'],
          parts: [],
        },
      ],
      bddRelations: blkParentId
        ? [
            ...p.bddRelations,
            {
              id: `REL-${Date.now().toString(36)}`,
              from: blkParentId,
              to: id,
              type: blkRelType,
              multiplicity: '1',
              label: blkRelType,
            },
          ]
        : p.bddRelations,
    }));
    setBlkName('');
    onNotify(`Bloc ${id} créé dans le BDD (${blkRelType}).`);
  };

  const handleAddConnector = (e: React.FormEvent) => {
    e.preventDefault();
    if (!conFrom || !conTo || conFrom === conTo || !conLabel.trim()) {
      onNotify('Sélectionnez deux sous-blocs IBD distincts et un libellé de flux.');
      return;
    }
    const pFrom = project.ibd.parts.find((pt) => pt.id === conFrom);
    const pTo = project.ibd.parts.find((pt) => pt.id === conTo);
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      ibd: {
        ...p.ibd,
        connectors: [
          ...p.ibd.connectors,
          {
            id: `CON-${p.ibd.connectors.length + 1}`,
            fromPartId: conFrom,
            fromPortId: pFrom?.ports[pFrom.ports.length - 1]?.id || 'out',
            toPartId: conTo,
            toPortId: pTo?.ports[0]?.id || 'in',
            nature: conNature,
            label: conLabel.trim(),
            subType:
              conNature === 'energy'
                ? 'Flux énergétique'
                : conNature === 'matter'
                  ? 'Flux de matière'
                  : 'Signal / Donnée',
          },
        ],
      },
    }));
    onNotify(`Connecteur IBD « ${conLabel.trim()} » ajouté.`);
  };

  const handleCopyExport = () => {
    try {
      void navigator.clipboard.writeText(exportText);
      setCopied(true);
      onNotify(`Export SysML (${exportFmt.toUpperCase()}) copié !`);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleDownloadExport = () => {
    const ext =
      exportFmt === 'json'
        ? 'json'
        : exportFmt === 'markdown'
          ? 'md'
          : exportFmt === 'mermaid'
            ? 'mmd'
            : 'puml';
    const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id}-sysml-complet.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Fichier ${project.id}-sysml-complet.${ext} téléchargé.`);
  };

  return (
    <div className="min-h-full bg-[#050810] px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-[1480px] space-y-6 pb-14">
        {/* ================================================================
         * HERO — HOME PAGE SYSML
         * ============================================================== */}
        <section className="relative overflow-hidden rounded-3xl border border-cyan-500/35 bg-gradient-to-br from-[#061224] via-[#091a31] to-[#050d1a] p-6 shadow-[0_0_55px_-18px_rgba(0,245,212,0.4)]">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#00F5D4] via-sky-400 to-violet-400" />
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/12 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F5D4]">
                <Boxes className="h-3.5 w-3.5" />
                SI-Spark · SYSML COPILOT — POWERED BY GEMINI
                <span className="text-slate-500">|</span>
                <span className="text-amber-300">Développement de RYAD YAZIDI</span>
              </div>
              <h1 className="mt-3 font-display text-2xl font-extrabold text-white sm:text-3xl">
                SYSML STUDIO — INTELLIGENT SYSTEMS ENGINEERING
              </h1>
              <p className="mt-1 font-mono text-[11px] text-[#20B879]">
                Projet actif : {project.name} · 7 diagrammes actifs (REQ · BDD · IBD · STM · SEQ · UC · ACT) · PAR extension future
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                Pilotez vos <strong>exigences (`REQ`)</strong>, votre <strong>architecture de blocs (`BDD`)</strong> et vos <strong>flux Matière / Énergie / Information (`IBD`)</strong> en lien direct avec vos solides et liaisons normalisées ISO 3952.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-2xl border border-emerald-400/40 bg-emerald-950/35 px-4 py-2 text-center font-mono">
                <div className="text-[9px] uppercase text-emerald-300">Cohérence SysML</div>
                <div className="text-2xl font-black text-white">
                  {metrics.coherenceScore}
                  <span className="text-xs text-emerald-300">/100</span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSyncFromIso}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-4 py-3 text-xs font-extrabold text-slate-950 shadow-[0_0_24px_-6px_rgba(0,245,212,0.7)] transition hover:brightness-110"
              >
                <RefreshCw className="h-4 w-4" />
                Synchroniser ISO 3952 → SysML
              </button>
            </div>
          </div>

          {/* Synthetic KPIs */}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 font-mono">
            {[
              ['Exigences REQ', `${metrics.reqCount}`, `${metrics.verifiedReqCount} vérifiées`, 'text-violet-300'],
              ['Blocs BDD', `${metrics.blockCount}`, `${metrics.blockRelationCount} relations`, 'text-emerald-300'],
              ['Sous-blocs IBD', `${metrics.partCount}`, `${metrics.connectorCount} flux MEI`, 'text-sky-300'],
              ['Couverture <<satisfy>>', `${metrics.coveragePct}%`, `${metrics.uncoveredReqIds.length} non couverte(s)`, metrics.coveragePct === 100 ? 'text-emerald-300' : 'text-amber-300'],
              ['Solides ISO liés', `${metrics.solidLinkPct}%`, `${metrics.unlinkedSolidIds.length} non mappé(s)`, 'text-[#00F5D4]'],
              ['Validation Zod', validation.zodOk ? 'OK ✓' : `${validation.issues.length} err`, 'si-studio-sysml-1.6', validation.zodOk ? 'text-emerald-300' : 'text-rose-300'],
            ].map(([lbl, main, sub, tone]) => (
              <div
                key={lbl}
                className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3"
              >
                <div className="text-[9px] uppercase tracking-wider text-slate-400">{lbl}</div>
                <div className={`mt-1 text-lg font-extrabold ${tone}`}>{main}</div>
                <div className="text-[9.5px] text-slate-500">{sub}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================
         * 3 DIRECT ACCESS ATELIERS (`REQ`, `BDD`, `IBD`)
         * ============================================================== */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              id: 'sysml-req' as WorkshopId,
              code: 'req',
              title: 'Diagramme d’Exigences (REQ)',
              count: `${metrics.reqCount} exigences · ${metrics.coveragePct}% couvertes`,
              desc: 'Hiérarchie deriveReqt, refine, satisfy, verify, priorités, critères numériques et conformité live.',
              accent: 'border-violet-400/35 hover:border-violet-400/80',
              pill: 'bg-violet-500/20 text-violet-200',
              Icon: ClipboardCheck,
            },
            {
              id: 'sysml-bdd' as WorkshopId,
              code: 'bdd',
              title: 'Définition de Blocs (BDD)',
              count: `${metrics.blockCount} blocs · ${metrics.blockRelationCount} relations`,
              desc: 'Composition, agrégation, généralisation, attributs éditables, opérations et liaison aux classes d’équivalence.',
              accent: 'border-emerald-400/35 hover:border-emerald-400/80',
              pill: 'bg-emerald-500/20 text-emerald-200',
              Icon: Boxes,
            },
            {
              id: 'sysml-ibd' as WorkshopId,
              code: 'ibd',
              title: 'Blocs Internes & Flux MEI (IBD)',
              count: `E:${metrics.energyFlowCount} · M:${metrics.matterFlowCount} · I:${metrics.infoFlowCount}`,
              desc: 'Ports typés in/out/inout, chaînes d’énergie & d’information animées, passerelle directe vers les liaisons.',
              accent: 'border-sky-400/35 hover:border-sky-400/80',
              pill: 'bg-sky-500/20 text-sky-200',
              Icon: Workflow,
            },
          ].map(({ id, code, title, count, desc, accent, pill, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onOpenWorkshop(id)}
              className={`group flex flex-col justify-between rounded-3xl border bg-[#07101f]/90 p-5 text-left transition duration-200 hover:-translate-y-1 ${accent}`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${pill}`}>
                    <Icon className="h-3.5 w-3.5" /> {code}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">{count}</span>
                </div>
                <h2 className="mt-3 font-display text-base font-bold text-white">{title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{desc}</p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#00F5D4] group-hover:translate-x-1 transition">
                Ouvrir l’atelier complet <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </button>
          ))}
        </section>

        {/* ================================================================
         * TRACEABILITY ALERTS + QUICK ELEMENT CREATOR
         * ============================================================== */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Quick Creator */}
          <div className="rounded-3xl border border-slate-800 bg-[#07101f]/90 p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#00F5D4]" />
                <h3 className="text-sm font-bold text-white">Création rapide dans le modèle actif</h3>
              </div>
              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-0.5 text-[11px] font-bold">
                {(
                  [
                    ['req', '+ Exigence (REQ)'],
                    ['bdd', '+ Bloc (BDD)'],
                    ['ibd', '+ Flux MEI (IBD)'],
                  ] as const
                ).map(([t, lbl]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setCreateTab(t)}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      createTab === t
                        ? 'bg-[#00F5D4] text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {createTab === 'req' && (
              <form onSubmit={handleAddReq} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <label className="sm:col-span-2 text-slate-300">
                  Titre de l’exigence
                  <input
                    required
                    value={reqTitle}
                    onChange={(e) => setReqTitle(e.target.value)}
                    placeholder="ex. Limiter l’hyperstatisme de la chaîne principale"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-[#00F5D4] focus:outline-none"
                  />
                </label>
                <label className="text-slate-300">
                  Type
                  <select
                    value={reqType}
                    onChange={(e) => setReqType(e.target.value as ReqType)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-cyan-200"
                  >
                    <option value="Fonctionnelle">Fonctionnelle</option>
                    <option value="Performance">Performance</option>
                    <option value="Contrainte">Contrainte</option>
                    <option value="Sécurité">Sécurité</option>
                  </select>
                </label>
                <label className="text-slate-300">
                  Critère &amp; Cible
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={reqCriterion}
                      onChange={(e) => setReqCriterion(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-white"
                    />
                    <input
                      value={reqTarget}
                      onChange={(e) => setReqTarget(e.target.value)}
                      className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 font-mono text-white"
                    />
                    <input
                      value={reqUnit}
                      onChange={(e) => setReqUnit(e.target.value)}
                      className="w-14 rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 font-mono text-cyan-200"
                    />
                  </div>
                </label>
                <label className="text-slate-300">
                  Relation <code className="text-violet-300">&lt;&lt;deriveReqt&gt;&gt;</code> (parent)
                  <select
                    value={reqParentId}
                    onChange={(e) => setReqParentId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200"
                  >
                    <option value="">(Exigence racine)</option>
                    {project.requirements.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} — {r.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-slate-300">
                  Relation <code className="text-emerald-300">&lt;&lt;satisfy&gt;&gt;</code> (bloc BDD)
                  <select
                    value={reqBlockId}
                    onChange={(e) => setReqBlockId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200"
                  >
                    <option value="">(Aucun pour l’instant)</option>
                    {project.bddBlocks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} — {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="rounded-xl bg-gradient-to-r from-violet-400 to-sky-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110"
                  >
                    + Ajouter au diagramme REQ
                  </button>
                </div>
              </form>
            )}

            {createTab === 'bdd' && (
              <form onSubmit={handleAddBlock} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <label className="sm:col-span-2 text-slate-300">
                  Nom du bloc / sous-système
                  <input
                    required
                    value={blkName}
                    onChange={(e) => setBlkName(e.target.value)}
                    placeholder="ex. Réducteur épicycloïdal d’entrée"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>
                <label className="text-slate-300">
                  Bloc parent &amp; relation
                  <div className="mt-1 flex gap-1.5">
                    <select
                      value={blkParentId}
                      onChange={(e) => setBlkParentId(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-slate-200"
                    >
                      <option value="">(Autonome)</option>
                      {project.bddBlocks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.id} · {b.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={blkRelType}
                      onChange={(e) => setBlkRelType(e.target.value as BddRelationType)}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-emerald-200"
                    >
                      <option value="composition">composition</option>
                      <option value="aggregation">aggregation</option>
                      <option value="generalization">generalization</option>
                      <option value="association">association</option>
                    </select>
                  </div>
                </label>
                <label className="text-slate-300">
                  Solide ISO 3952 associé
                  <select
                    value={blkSolidId}
                    onChange={(e) => setBlkSolidId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-cyan-200"
                  >
                    <option value="">(Aucun)</option>
                    {project.solids.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} — {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="sm:col-span-2 text-slate-300">
                  Attribut initial (nom / valeur / unité)
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={blkParamName}
                      onChange={(e) => setBlkParamName(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-white"
                    />
                    <input
                      value={blkParamVal}
                      onChange={(e) => setBlkParamVal(e.target.value)}
                      className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-white"
                    />
                    <input
                      value={blkParamUnit}
                      onChange={(e) => setBlkParamUnit(e.target.value)}
                      className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-cyan-200"
                    />
                  </div>
                </label>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="rounded-xl bg-gradient-to-r from-emerald-400 to-[#00F5D4] px-4 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110"
                  >
                    + Ajouter au diagramme BDD
                  </button>
                </div>
              </form>
            )}

            {createTab === 'ibd' && (
              <form onSubmit={handleAddConnector} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <label className="text-slate-300">
                  Part source
                  <select
                    value={conFrom}
                    onChange={(e) => setConFrom(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200"
                  >
                    {project.ibd.parts.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.name} ({pt.chainRole})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-slate-300">
                  Part cible
                  <select
                    value={conTo}
                    onChange={(e) => setConTo(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200"
                  >
                    {project.ibd.parts.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.name} ({pt.chainRole})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-slate-300">
                  Nature du flux MEI
                  <select
                    value={conNature}
                    onChange={(e) => setConNature(e.target.value as FlowNature)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-amber-200"
                  >
                    <option value="energy">Énergie</option>
                    <option value="matter">Matière</option>
                    <option value="information">Information</option>
                  </select>
                </label>
                <label className="text-slate-300">
                  Libellé du flux
                  <input
                    required
                    value={conLabel}
                    onChange={(e) => setConLabel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </label>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="rounded-xl bg-gradient-to-r from-sky-400 to-[#00F5D4] px-4 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110"
                  >
                    + Ajouter au diagramme IBD
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Alerts & Bridge Status */}
          <div className="space-y-2.5 rounded-3xl border border-slate-800 bg-[#07101f]/90 p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                Alertes de traçabilité &amp; couverture
              </div>
              <button
                type="button"
                onClick={() => onOpenWorkshop('joints')}
                className="inline-flex items-center gap-1 font-mono text-[10px] text-[#00F5D4] hover:underline"
              >
                <Link2 className="h-3 w-3" /> Graphe Liaisons
              </button>
            </div>
            <div className="space-y-2">
              {metrics.alerts.map((al, i) => (
                <div
                  key={i}
                  className={`flex items-start gap-2 rounded-2xl border p-3 text-xs ${
                    al.severity === 'error'
                      ? 'border-rose-500/40 bg-rose-950/25 text-rose-100'
                      : al.severity === 'warning'
                        ? 'border-amber-400/40 bg-amber-950/20 text-amber-100'
                        : 'border-emerald-400/40 bg-emerald-950/20 text-emerald-100'
                  }`}
                >
                  {al.severity === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <div>
                    <span className="font-mono text-[10px] font-bold">[{al.domain}]</span>{' '}
                    {al.message}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================================================================
         * MATRICE DE TRAÇABILITÉ REQ × BDD × SOLIDES ISO 3952
         * ============================================================== */}
        <section className="rounded-3xl border border-slate-800 bg-[#07101f]/90 p-5">
          <div className="mb-3 flex items-center gap-2">
            <GitMerge className="h-4 w-4 text-violet-300" />
            <h3 className="text-sm font-bold text-white">
              Matrice de Traçabilité Croisée (`REQ` ↔ `BDD` ↔ Solides ISO 3952)
            </h3>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#040a14]">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-slate-800 bg-slate-950/85 text-[9.5px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">REQ</th>
                  <th className="px-3 py-2">Exigence</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Critère</th>
                  <th className="px-3 py-2">Statut</th>
                  <th className="px-3 py-2">&lt;&lt;satisfy&gt;&gt; Blocs BDD</th>
                  <th className="px-3 py-2">Solides ISO</th>
                </tr>
              </thead>
              <tbody>
                {project.requirements.map((r) => {
                  const solids = Array.from(
                    new Set(
                      r.satisfiedBy.flatMap(
                        (bid) => project.bddBlocks.find((b) => b.id === bid)?.solidIds ?? []
                      )
                    )
                  );
                  return (
                    <tr key={r.id} className="border-b border-slate-900 hover:bg-slate-900/40">
                      <td className="px-3 py-2 font-bold text-violet-300">{r.id}</td>
                      <td className="px-3 py-2 text-slate-200">{r.title}</td>
                      <td className="px-3 py-2 text-slate-400">{r.type}</td>
                      <td className="px-3 py-2 text-slate-300">
                        {r.criterion}
                        {r.targetValue !== undefined ? ` (${r.comparator ?? ''} ${r.targetValue} ${r.unit ?? ''})` : ''}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                            r.status === 'Vérifié'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : r.status === 'Non conforme'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-emerald-300">
                        {r.satisfiedBy.length > 0 ? r.satisfiedBy.join(', ') : <span className="text-rose-400">Non couverte</span>}
                      </td>
                      <td className="px-3 py-2 text-[#00F5D4]">
                        {solids.length > 0 ? solids.join(', ') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ================================================================
         * EXPORTS STRUCTURÉS (JSON ZOD · MARKDOWN · MERMAID · PLANTUML)
         * ============================================================== */}
        <section className="rounded-3xl border border-slate-800 bg-[#07101f]/90 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-[#00F5D4]" />
              <h3 className="text-sm font-bold text-white">
                Exports SysML Structurés (JSON Zod · Markdown · Mermaid · PlantUML)
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['json', 'JSON (Zod ✓)'],
                  ['markdown', 'Markdown'],
                  ['mermaid', 'Mermaid.js'],
                  ['plantuml', 'PlantUML'],
                ] as const
              ).map(([fmt, lbl]) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setExportFmt(fmt)}
                  className={`rounded-xl border px-3 py-1 font-mono text-[10.5px] font-bold transition ${
                    exportFmt === fmt
                      ? 'border-[#00F5D4] bg-[#00F5D4]/20 text-[#00F5D4]'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={handleCopyExport}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] font-bold text-white hover:border-cyan-400"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                Copier
              </button>
              <button
                type="button"
                onClick={handleDownloadExport}
                className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:brightness-110"
              >
                <Download className="h-3.5 w-3.5" /> Télécharger
              </button>
            </div>
          </div>
          <pre className="max-h-[300px] overflow-auto rounded-2xl border border-slate-800 bg-[#030812] p-4 font-mono text-[11px] leading-relaxed text-cyan-100">
            {exportText}
          </pre>
        </section>
      </div>
    </div>
  );
};
