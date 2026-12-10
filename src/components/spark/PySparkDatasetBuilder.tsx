import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Upload,
  Download,
  Table2,
  Code2,
  Cog,
  Network,
  BarChart3,
  Copy,
  Check,
  Wand2,
  Database,
} from 'lucide-react';
import type {
  SparkDataType,
  SparkDataset,
  SparkRow,
  SparkSchemaField,
} from '../../types/pyspark';
import {
  coerceValue,
  createEmptyDataset,
  formatPrintSchema,
  parseCsvToDataset,
  parseJsonToDataset,
  profileDataFrame,
  sanitizeTableName,
} from '../../engine/pysparkRuntime';
import { generateSchemaPySpark } from '../../engine/pysparkCodegen';

const SPARK_TYPES: SparkDataType[] = [
  'string',
  'integer',
  'long',
  'double',
  'boolean',
  'timestamp',
];

interface PySparkDatasetBuilderProps {
  datasets: SparkDataset[];
  selectedDatasetId: string | null;
  activeProjectName: string;
  onSelectDataset: (id: string) => void;
  onAddDataset: (ds: SparkDataset) => void;
  onUpdateDataset: (id: string, updater: (d: SparkDataset) => SparkDataset) => void;
  onDeleteDataset: (id: string) => void;
  onImportKinematicsLive: () => void;
  onImportSystemDesignLive: () => void;
  onNotify: (msg: string) => void;
}

export const PySparkDatasetBuilder: React.FC<PySparkDatasetBuilderProps> = ({
  datasets,
  selectedDatasetId,
  activeProjectName,
  onSelectDataset,
  onAddDataset,
  onUpdateDataset,
  onDeleteDataset,
  onImportKinematicsLive,
  onImportSystemDesignLive,
  onNotify,
}) => {
  const active = datasets.find((d) => d.id === selectedDatasetId) ?? datasets[0] ?? null;
  const [subTab, setSubTab] = useState<'grid' | 'schema' | 'profile' | 'import'>('grid');
  const [newTableName, setNewTableName] = useState('');
  const [newColName, setNewColName] = useState('');
  const [newColType, setNewColType] = useState<SparkDataType>('double');
  const [importMode, setImportMode] = useState<'csv' | 'json' | 'synth'>('csv');
  const [importName, setImportName] = useState('custom_data');
  const [importText, setImportText] = useState(
    'id,machine,speed_rpm,torque_nm,temp_c,status\n1,AXE-01,1200,14.5,42.1,OK\n2,AXE-01,1450,18.2,48.6,OK\n3,AXE-02,980,22.4,61.0,WARN\n4,AXE-02,1650,29.8,88.4,ALERT'
  );
  const [importDelimiter, setImportDelimiter] = useState(',');
  const [synthRows, setSynthRows] = useState(30);
  const [synthNoise, setSynthNoise] = useState(12);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const profiles = useMemo(
    () => (active ? profileDataFrame(active.schema, active.rows) : []),
    [active]
  );

  const handleCreateBlank = () => {
    const base = sanitizeTableName(newTableName || `table_${datasets.length + 1}`);
    const ds = createEmptyDataset(base);
    onAddDataset(ds);
    onSelectDataset(ds.id);
    setNewTableName('');
    setSubTab('grid');
    onNotify(`Table vierge « ${ds.name} » créée — éditez vos colonnes et cellules.`);
  };

  const handleAddColumn = () => {
    if (!active) return;
    const colName = sanitizeTableName(newColName || `col_${active.schema.length + 1}`);
    if (active.schema.some((f) => f.name === colName)) {
      onNotify(`La colonne « ${colName} » existe déjà.`);
      return;
    }
    const defaultVal =
      newColType === 'integer' || newColType === 'long' || newColType === 'double'
        ? 0
        : newColType === 'boolean'
          ? false
          : '';
    onUpdateDataset(active.id, (d) => ({
      ...d,
      schema: [...d.schema, { name: colName, type: newColType, nullable: true }],
      rows: d.rows.map((r) => ({ ...r, [colName]: defaultVal })),
      updatedAt: new Date().toISOString(),
    }));
    setNewColName('');
  };

  const handleRemoveColumn = (colName: string) => {
    if (!active || active.schema.length <= 1) return;
    onUpdateDataset(active.id, (d) => ({
      ...d,
      schema: d.schema.filter((f) => f.name !== colName),
      rows: d.rows.map((r) => {
        const nr = { ...r };
        delete nr[colName];
        return nr;
      }),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleAddRow = () => {
    if (!active) return;
    const row: SparkRow = {};
    active.schema.forEach((f, idx) => {
      if (idx === 0 && (f.type === 'integer' || f.type === 'long')) {
        row[f.name] = active.rows.length + 1;
      } else if (f.type === 'integer' || f.type === 'long' || f.type === 'double') {
        row[f.name] = 0;
      } else if (f.type === 'boolean') {
        row[f.name] = false;
      } else {
        row[f.name] = '';
      }
    });
    onUpdateDataset(active.id, (d) => ({
      ...d,
      rows: [...d.rows, row],
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleCellChange = (rowIdx: number, field: SparkSchemaField, raw: string) => {
    if (!active) return;
    const val = coerceValue(raw, field.type);
    onUpdateDataset(active.id, (d) => {
      const next = [...d.rows];
      next[rowIdx] = { ...next[rowIdx], [field.name]: val };
      return { ...d, rows: next, updatedAt: new Date().toISOString() };
    });
  };

  const handleRunImport = () => {
    try {
      const ds =
        importMode === 'csv'
          ? parseCsvToDataset(importName || 'csv_import', importText, importDelimiter)
          : parseJsonToDataset(importName || 'json_import', importText);
      onAddDataset(ds);
      onSelectDataset(ds.id);
      setSubTab('grid');
      onNotify(`Dataset « ${ds.name} » importé (${ds.rows.length} lignes × ${ds.schema.length} col.).`);
    } catch (err) {
      onNotify(`Erreur d’import : ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleGenerateSynthetic = () => {
    const n = Math.max(5, Math.min(250, synthRows));
    const noise = Math.max(0, synthNoise) / 100;
    const groups = ['grp_A', 'grp_B', 'grp_C'];
    const rows: SparkRow[] = [];
    for (let i = 0; i < n; i++) {
      const x = Number((i * 2.5).toFixed(2));
      const jitter = Math.sin(i * 12.9898) * 43758.5453;
      const u = jitter - Math.floor(jitter) - 0.5;
      const outlier = i === Math.floor(n * 0.72) ? 45 : 0;
      const y = Number((18 + 1.45 * x + u * noise * 80 + outlier).toFixed(2));
      const metric = Number((50 + 30 * Math.sin(i * 0.35) + u * noise * 25).toFixed(2));
      rows.push({
        id: i + 1,
        segment: groups[i % groups.length],
        x_input: x,
        y_target: y,
        sensor_val: metric,
        active: i % 7 !== 0,
      });
    }
    const now = new Date().toISOString();
    const ds: SparkDataset = {
      id: `ds-syn-${Date.now()}`,
      name: sanitizeTableName(importName || 'synth_dataset'),
      description: `Série synthétique paramétrique (${n} lignes, bruit ${synthNoise}%)`,
      sourceKind: 'custom',
      schema: [
        { name: 'id', type: 'integer', nullable: false },
        { name: 'segment', type: 'string', nullable: false },
        { name: 'x_input', type: 'double', nullable: false },
        { name: 'y_target', type: 'double', nullable: false },
        { name: 'sensor_val', type: 'double', nullable: false },
        { name: 'active', type: 'boolean', nullable: false },
      ],
      rows,
      createdAt: now,
      updatedAt: now,
    };
    onAddDataset(ds);
    onSelectDataset(ds.id);
    setSubTab('grid');
    onNotify(`Dataset synthétique « ${ds.name} » généré (${n} lignes).`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      const baseName = file.name.replace(/\.[^.]+$/, '');
      try {
        const ds = file.name.toLowerCase().endsWith('.json') || file.name.toLowerCase().endsWith('.ndjson')
          ? parseJsonToDataset(baseName, content)
          : parseCsvToDataset(baseName, content, content.includes(';') && !content.includes(',') ? ';' : ',');
        onAddDataset(ds);
        onSelectDataset(ds.id);
        setSubTab('grid');
        onNotify(`Fichier « ${file.name} » chargé (${ds.rows.length} lignes).`);
      } catch (err) {
        onNotify(`Fichier invalide : ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const downloadDataset = (fmt: 'json' | 'csv') => {
    if (!active) return;
    let body = '';
    let mime = 'application/json';
    if (fmt === 'json') {
      body = JSON.stringify(active.rows, null, 2);
    } else {
      mime = 'text/csv;charset=utf-8';
      const cols = active.schema.map((f) => f.name);
      const esc = (v: unknown) => {
        if (v === null || v === undefined) return '';
        const s = String(v);
        return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
      };
      body = [cols.join(','), ...active.rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
    }
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.name}.${fmt}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT SIDEBAR: Catalog of user tables & bridges */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#080d1a] p-3.5 lg:col-span-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
            <Database className="h-3.5 w-3.5" />
            <span>Spark Catalog ({datasets.length})</span>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-cyan-400/60"
            title="Importer un fichier CSV ou JSON"
          >
            <Upload className="h-3 w-3 text-cyan-400" />
            Fichier
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.json,.ndjson"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>

        {/* Create new blank table */}
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newTableName}
            onChange={(e) => setNewTableName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateBlank()}
            placeholder="nom_nouvelle_table"
            className="w-full rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCreateBlank}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-cyan-400 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-cyan-300"
            title="Créer une table vierge éditable"
          >
            <Plus className="h-3.5 w-3.5" />
            Créer
          </button>
        </div>

        {/* Live Studio Bridges */}
        <div className="space-y-1.5 rounded-xl border border-slate-800/90 bg-slate-950/60 p-2">
          <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">
            Capturer depuis vos modèles
          </div>
          <button
            type="button"
            onClick={onImportKinematicsLive}
            className="flex w-full items-center gap-2 rounded-lg border border-teal-500/30 bg-teal-500/10 px-2.5 py-1.5 text-left text-[11px] font-medium text-teal-200 transition hover:bg-teal-500/20"
          >
            <Cog className="h-3.5 w-3.5 shrink-0 text-[#00F5D4]" />
            <span className="truncate">Télémétrie « {activeProjectName} »</span>
          </button>
          <button
            type="button"
            onClick={onImportSystemDesignLive}
            className="flex w-full items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-left text-[11px] font-medium text-sky-200 transition hover:bg-sky-500/20"
          >
            <Network className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">Traces System Design actif</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className="flex w-full items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 text-left text-[11px] font-medium text-indigo-200 transition hover:bg-indigo-500/20"
          >
            <Wand2 className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
            <span>Coller CSV / JSON / Synthétique</span>
          </button>
        </div>

        {/* Table list */}
        <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-0.5">
          {datasets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-[11px] text-slate-400">
              Aucune table. Créez une table vierge ci-dessus ou importez un CSV/JSON.
            </div>
          ) : (
            datasets.map((ds) => {
              const isSel = active?.id === ds.id;
              return (
                <div
                  key={ds.id}
                  onClick={() => onSelectDataset(ds.id)}
                  className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                    isSel
                      ? 'border-[#00F5D4]/60 bg-[#00F5D4]/10 text-white'
                      : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-bold">{ds.name}</div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-slate-400">
                      <span>{ds.rows.length} lignes</span>
                      <span>·</span>
                      <span>{ds.schema.length} col.</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDataset(ds.id);
                    }}
                    className="rounded-lg p-1 text-slate-500 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-300 group-hover:opacity-100"
                    title="Supprimer cette table"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT WORKSPACE: Interactive Spreadsheet / Schema / Profiling / Import */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#080d1a] p-4 lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'grid' as const, label: 'Éditeur Table', Icon: Table2 },
              { id: 'schema' as const, label: 'Schéma StructType', Icon: Code2 },
              { id: 'profile' as const, label: 'Profilage EDA', Icon: BarChart3 },
              { id: 'import' as const, label: 'Importer / Générer', Icon: Upload },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  subTab === t.id
                    ? 'bg-cyan-400/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/45'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <t.Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          {active && subTab !== 'import' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => downloadDataset('csv')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-400/50"
              >
                <Download className="h-3 w-3" /> CSV
              </button>
              <button
                type="button"
                onClick={() => downloadDataset('json')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-400/50"
              >
                <Download className="h-3 w-3" /> JSON
              </button>
            </div>
          )}
        </div>

        {/* SUB-TAB: IMPORT / SYNTHETIC */}
        {subTab === 'import' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['csv', 'json', 'synth'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setImportMode(m)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    importMode === m
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {m === 'csv' ? 'Coller CSV / TSV' : m === 'json' ? 'Coller JSON / NDJSON' : 'Générateur Synthétique'}
                </button>
              ))}
              <input
                type="text"
                value={importName}
                onChange={(e) => setImportName(e.target.value)}
                placeholder="nom_table"
                className="ml-auto rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white"
              />
            </div>

            {importMode === 'synth' ? (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-slate-300">
                  <span>Nombre de lignes ({synthRows})</span>
                  <input
                    type="range"
                    min={10}
                    max={200}
                    value={synthRows}
                    onChange={(e) => setSynthRows(Number(e.target.value))}
                    className="w-full accent-[#00F5D4]"
                  />
                </label>
                <label className="space-y-1 text-xs text-slate-300">
                  <span>Niveau de bruit gaussien ({synthNoise}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={synthNoise}
                    onChange={(e) => setSynthNoise(Number(e.target.value))}
                    className="w-full accent-[#00F5D4]"
                  />
                </label>
                <div className="sm:col-span-2 flex items-center justify-between pt-2">
                  <span className="text-[11px] text-slate-400">
                    Inclut 1 anomalie contrôlée pour tester MLlib Z-Score, KMeans et LinearRegression.
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateSynthetic}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F5D4] px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110"
                  >
                    <Wand2 className="h-3.5 w-3.5" /> Générer la table
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {importMode === 'csv' && (
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>Délimiteur :</span>
                    {[',', ';', '\t'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setImportDelimiter(d)}
                        className={`rounded-lg border px-2 py-0.5 font-mono text-xs ${
                          importDelimiter === d
                            ? 'border-cyan-400 bg-cyan-500/20 text-white'
                            : 'border-slate-700 bg-slate-900'
                        }`}
                      >
                        {d === '\t' ? 'TAB' : d}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  rows={10}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                  placeholder={importMode === 'csv' ? 'col1,col2\n1,abc' : '[{"id": 1, "value": 42.5}]'}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleRunImport}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F5D4] px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110"
                  >
                    <Upload className="h-3.5 w-3.5" /> Enregistrer dans Spark Catalog
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* EMPTY STATE */}
        {!active && subTab !== 'import' && (
          <div className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-sm text-slate-400">
            Créez votre première table vierge à gauche, collez un CSV/JSON ou capturez les données de votre mécanisme ISO 3952.
          </div>
        )}

        {/* SUB-TAB: LIVE EDITABLE SPREADSHEET GRID */}
        {active && subTab === 'grid' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="mr-auto">
                <input
                  type="text"
                  value={active.name}
                  onChange={(e) =>
                    onUpdateDataset(active.id, (d) => ({
                      ...d,
                      name: sanitizeTableName(e.target.value),
                    }))
                  }
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 font-mono text-xs font-bold text-[#00F5D4] focus:border-cyan-400 focus:outline-none"
                />
                <span className="ml-2 text-[11px] text-slate-400">{active.description}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddColumn()}
                  placeholder="+ colonne"
                  className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                />
                <select
                  value={newColType}
                  onChange={(e) => setNewColType(e.target.value as SparkDataType)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-cyan-300"
                >
                  {SPARK_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddColumn}
                  className="rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
                >
                  + Col
                </button>
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="rounded-lg bg-emerald-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-300"
                >
                  + Ligne
                </button>
              </div>
            </div>

            <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-800 bg-slate-950/90">
              <table className="w-full border-collapse text-left font-mono text-[11px]">
                <thead className="sticky top-0 z-10 bg-slate-900 text-slate-300">
                  <tr>
                    <th className="w-9 border-b border-r border-slate-800 px-2 py-2 text-center text-[10px] text-slate-500">
                      #
                    </th>
                    {active.schema.map((f) => (
                      <th key={f.name} className="min-w-[115px] border-b border-r border-slate-800 px-2 py-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-white">{f.name}</span>
                          {active.schema.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveColumn(f.name)}
                              className="text-slate-600 hover:text-rose-400"
                              title={`Supprimer la colonne ${f.name}`}
                            >
                              ×
                            </button>
                          )}
                        </div>
                        <div className="text-[9px] font-normal text-cyan-400/80">{f.type}</div>
                      </th>
                    ))}
                    <th className="w-8 border-b border-slate-800 px-1" />
                  </tr>
                </thead>
                <tbody>
                  {active.rows.slice(0, 120).map((row, ri) => (
                    <tr key={ri} className="border-b border-slate-800/70 hover:bg-slate-900/60">
                      <td className="border-r border-slate-800 px-2 py-1 text-center text-[10px] text-slate-500">
                        {ri + 1}
                      </td>
                      {active.schema.map((f) => (
                        <td key={f.name} className="border-r border-slate-800/60 p-0">
                          <input
                            type="text"
                            value={row[f.name] === null || row[f.name] === undefined ? '' : String(row[f.name])}
                            onChange={(e) => handleCellChange(ri, f, e.target.value)}
                            className="w-full bg-transparent px-2 py-1 text-slate-100 focus:bg-cyan-500/10 focus:outline-none"
                          />
                        </td>
                      ))}
                      <td className="px-1 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDataset(active.id, (d) => ({
                              ...d,
                              rows: d.rows.filter((_, idx) => idx !== ri),
                            }))
                          }
                          className="text-slate-600 hover:text-rose-400"
                          title="Supprimer ligne"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {active.rows.length > 120 && (
                <div className="border-t border-slate-800 bg-slate-900/70 px-3 py-1.5 text-[10px] text-slate-400">
                  Affichage des 120 premières lignes sur {active.rows.length} (toutes les lignes sont exécutées par PySpark).
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUB-TAB: SCHEMA & PYSPARK STRUCTTYPE */}
        {active && subTab === 'schema' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="font-mono text-[11px] font-bold text-cyan-300">
                df.printSchema() — Modifier les types
              </div>
              <div className="space-y-1.5">
                {active.schema.map((f, idx) => (
                  <div key={f.name} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5">
                    <span className="flex-1 truncate font-mono text-xs text-white">{f.name}</span>
                    <select
                      value={f.type}
                      onChange={(e) => {
                        const nt = e.target.value as SparkDataType;
                        onUpdateDataset(active.id, (d) => ({
                          ...d,
                          schema: d.schema.map((c, ci) => (ci === idx ? { ...c, type: nt } : c)),
                          rows: d.rows.map((r) => ({
                            ...r,
                            [f.name]: r[f.name] == null ? null : coerceValue(String(r[f.name]), nt),
                          })),
                        }));
                      }}
                      className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300"
                    >
                      {SPARK_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 text-[10px] text-slate-400">
                      <input
                        type="checkbox"
                        checked={f.nullable}
                        onChange={(e) =>
                          onUpdateDataset(active.id, (d) => ({
                            ...d,
                            schema: d.schema.map((c, ci) => (ci === idx ? { ...c, nullable: e.target.checked } : c)),
                          }))
                        }
                      />
                      null
                    </label>
                  </div>
                ))}
              </div>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-black/50 p-2.5 font-mono text-[10px] text-emerald-300">
                {formatPrintSchema(active.schema)}
              </pre>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold text-amber-300">
                  PySpark StructType (Python)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(generateSchemaPySpark(active));
                    setCopiedSchema(true);
                    setTimeout(() => setCopiedSchema(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400"
                >
                  {copiedSchema ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedSchema ? 'Copié' : 'Copier'}
                </button>
              </div>
              <pre className="max-h-[340px] overflow-auto rounded-lg bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-sky-200">
                {generateSchemaPySpark(active)}
              </pre>
            </div>
          </div>
        )}

        {/* SUB-TAB: EDA COLUMN PROFILING */}
        {active && subTab === 'profile' && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {profiles.map((p) => {
              const completeness = active.rows.length
                ? Math.round(((active.rows.length - p.nullCount) / active.rows.length) * 100)
                : 100;
              return (
                <div key={p.name} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-white">{p.name}</span>
                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">
                      {p.type}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#00F5D4] to-sky-400"
                      style={{ width: `${completeness}%` }}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-[10px] text-slate-400">
                    <div>Non-null : <span className="text-slate-100">{p.count} ({completeness}%)</span></div>
                    <div>Distincts : <span className="text-slate-100">{p.distinctCount}</span></div>
                    {p.min !== undefined && <div>Min : <span className="text-emerald-300">{String(p.min)}</span></div>}
                    {p.max !== undefined && <div>Max : <span className="text-amber-300">{String(p.max)}</span></div>}
                    {p.mean !== undefined && <div>Moy : <span className="text-cyan-300">{p.mean}</span></div>}
                    {p.stddev !== undefined && <div>σ : <span className="text-indigo-300">{p.stddev}</span></div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
