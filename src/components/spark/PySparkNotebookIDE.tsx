import React, { useState } from 'react';
import {
  Play,
  PlayCircle,
  Plus,
  Trash2,
  Download,
  Terminal,
  GitBranch,
  Table2,
  FileCode2,
  Database,
  CheckCircle2,
  AlertTriangle,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import type {
  NotebookCell,
  NotebookCellLanguage,
  SparkClusterParams,
  SparkDataset,
} from '../../types/pyspark';
import { executePySparkCell, executeSparkSQL } from '../../engine/pysparkRuntime';
import { generateJupyterNotebookJson } from '../../engine/pysparkCodegen';

interface PySparkNotebookIDEProps {
  cells: NotebookCell[];
  datasets: SparkDataset[];
  cluster: SparkClusterParams;
  onChangeCells: (cells: NotebookCell[]) => void;
  onRegisterTempViews: (newDatasets: SparkDataset[]) => void;
  onNotify: (msg: string) => void;
}

const SNIPPETS: Array<{ label: string; lang: NotebookCellLanguage; code: (tbl: string) => string }> = [
  {
    label: 'Filter & Select',
    lang: 'pyspark',
    code: (t) => `df = spark.table("${t}")\ndf.printSchema()\ndf.limit(20).show()`,
  },
  {
    label: 'GroupBy + Agg',
    lang: 'pyspark',
    code: (t) =>
      `df = spark.table("${t}")\nsummary_df = df.summary()\nsummary_df.show()`,
  },
  {
    label: 'Spark SQL SELECT',
    lang: 'sql',
    code: (t) => `SELECT *\nFROM ${t}\nLIMIT 25;`,
  },
  {
    label: 'Spark SQL SHOW TABLES',
    lang: 'sql',
    code: () => `SHOW TABLES;`,
  },
  {
    label: 'createDataFrame()',
    lang: 'pyspark',
    code: () =>
      `df = spark.createDataFrame([\n    ("S0", "Bati", 5.0, "Acier"),\n    ("S1", "Manivelle", 0.65, "Alu"),\n    ("S2", "Bielle", 0.92, "Titane"),\n    ("S3", "Piston", 0.48, "Alu")\n], ["solid_id", "name", "mass_kg", "material"])\ndf.filter("mass_kg > 0.5").orderBy(F.col("mass_kg").desc()).show()`,
  },
  {
    label: 'MLlib K-Means',
    lang: 'pyspark',
    code: (t) =>
      `df = spark.table("${t}")\nclustered = run_kmeans(df, [], k=3)\nclustered.limit(25).show()`,
  },
  {
    label: 'MLlib Regression OLS',
    lang: 'pyspark',
    code: (t) =>
      `df = spark.table("${t}")\npred = run_linear_regression(df, [], "")\npred.limit(20).show()`,
  },
  {
    label: 'Anomalies Z-Score',
    lang: 'pyspark',
    code: (t) =>
      `df = spark.table("${t}")\nflagged = run_anomaly_zscore(df, "", z=2.0)\nflagged.filter("is_anomaly == true").show()`,
  },
];

export const PySparkNotebookIDE: React.FC<PySparkNotebookIDEProps> = ({
  cells,
  datasets,
  cluster,
  onChangeCells,
  onRegisterTempViews,
  onNotify,
}) => {
  const [execCounter, setExecCounter] = useState(1);
  const [resultView, setResultView] = useState<Record<string, 'table' | 'plan' | 'schema'>>({});
  const defaultTable = datasets[0]?.name ?? 'ma_table';

  const buildCatalogMap = () => {
    const map = new Map<string, SparkDataset>();
    for (const d of datasets) map.set(d.name.toLowerCase(), d);
    return map;
  };

  const runOneCell = (cellId: string) => {
    const catalog = buildCatalogMap();
    const initialKeys = new Set(catalog.keys());
    const count = execCounter;
    setExecCounter((c) => c + 1);

    const updated = cells.map((cell) => {
      if (cell.id !== cellId) return cell;
      if (cell.language === 'markdown') return cell;
      const res =
        cell.language === 'sql'
          ? executeSparkSQL(cell.code, catalog)
          : executePySparkCell(cell.code, catalog);
      return { ...cell, executionCount: count, lastResult: res };
    });

    onChangeCells(updated);
    const created: SparkDataset[] = [];
    for (const [k, v] of catalog.entries()) {
      if (!initialKeys.has(k)) created.push(v);
    }
    if (created.length > 0) onRegisterTempViews(created);
  };

  const runAllCells = () => {
    const catalog = buildCatalogMap();
    const initialKeys = new Set(catalog.keys());
    let cnt = execCounter;
    const updated = cells.map((cell) => {
      if (cell.language === 'markdown') return cell;
      const res =
        cell.language === 'sql'
          ? executeSparkSQL(cell.code, catalog)
          : executePySparkCell(cell.code, catalog);
      return { ...cell, executionCount: cnt++, lastResult: res };
    });
    setExecCounter(cnt);
    onChangeCells(updated);

    const created: SparkDataset[] = [];
    for (const [k, v] of catalog.entries()) {
      if (!initialKeys.has(k)) created.push(v);
    }
    if (created.length > 0) onRegisterTempViews(created);
    onNotify(`${updated.filter((c) => c.language !== 'markdown').length} cellule(s) exécutée(s).`);
  };

  const addCell = (lang: NotebookCellLanguage, code = '', title = '') => {
    const nc: NotebookCell = {
      id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: title || (lang === 'sql' ? 'Requête Spark SQL' : lang === 'markdown' ? 'Note' : 'Cellule PySpark'),
      language: lang,
      code,
      executionCount: null,
    };
    onChangeCells([...cells, nc]);
  };

  const moveCell = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= cells.length) return;
    const next = [...cells];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangeCells(next);
  };

  const exportIpynb = () => {
    const json = generateJupyterNotebookJson('Cinematics_PySpark_Notebook', cells, cluster);
    const blob = new Blob([json], { type: 'application/x-ipynb+json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cinematics_pyspark_notebook.ipynb';
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Notebook Jupyter (.ipynb nbformat 4.5) téléchargé.');
  };

  const exportPy = () => {
    const body = cells
      .map((c, i) => {
        if (c.language === 'markdown') return `# %% [markdown]\n${c.code.split('\n').map((l) => `# ${l}`).join('\n')}`;
        if (c.language === 'sql') return `# %% Cell ${i + 1}: ${c.title} (Spark SQL)\nspark.sql("""\n${c.code}\n""").show(50, truncate=False)`;
        return `# %% Cell ${i + 1}: ${c.title}\n${c.code}`;
      })
      .join('\n\n');
    const full = `from pyspark.sql import SparkSession, functions as F\nfrom pyspark.sql.window import Window\n\nspark = SparkSession.builder.appName("${cluster.appName}").getOrCreate()\n\n${body}\n`;
    const blob = new Blob([full], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cinematics_pyspark_notebook.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* TOOLBAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#080d1a] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={runAllCells}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110"
          >
            <PlayCircle className="h-3.5 w-3.5" /> Tout exécuter
          </button>
          <button
            type="button"
            onClick={() => addCell('pyspark', `df = spark.table("${defaultTable}")\ndf.show(20)`)}
            className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
          >
            <Plus className="h-3 w-3" /> PySpark
          </button>
          <button
            type="button"
            onClick={() => addCell('sql', `SELECT * FROM ${defaultTable} LIMIT 20;`)}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
          >
            <Plus className="h-3 w-3" /> Spark SQL
          </button>
          <button
            type="button"
            onClick={() => addCell('markdown', '## Analyse personnalisée\nDécrivez vos hypothèses ici.')}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
          >
            <Plus className="h-3 w-3" /> Note
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={exportIpynb}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-orange-200 hover:border-orange-400/60"
          >
            <Download className="h-3 w-3" /> .ipynb
          </button>
          <button
            type="button"
            onClick={exportPy}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:border-sky-400/60"
          >
            <FileCode2 className="h-3 w-3" /> .py
          </button>
        </div>
      </div>

      {/* AVAILABLE TABLES & QUICK SNIPPETS */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[10px]">
        <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-400">
          <Database className="h-3 w-3 text-cyan-400" /> Tables :
        </span>
        {datasets.length === 0 ? (
          <span className="text-slate-500">aucune (créez-en dans l’onglet Datasets ou via spark.createDataFrame)</span>
        ) : (
          datasets.map((d) => (
            <span key={d.id} className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-cyan-200">
              {d.name} ({d.rows.length})
            </span>
          ))
        )}
        <span className="mx-1 text-slate-700">|</span>
        <span className="text-slate-400">Insérer :</span>
        {SNIPPETS.map((sn) => (
          <button
            key={sn.label}
            type="button"
            onClick={() => addCell(sn.lang, sn.code(defaultTable), sn.label)}
            className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
          >
            + {sn.label}
          </button>
        ))}
      </div>

      {/* NOTEBOOK CELLS */}
      <div className="space-y-3">
        {cells.map((cell, idx) => {
          const res = cell.lastResult;
          const viewMode = resultView[cell.id] ?? 'table';
          return (
            <div key={cell.id} className="overflow-hidden rounded-2xl border border-slate-800 bg-[#080d1a]">
              {/* Cell Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/60 px-3 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-slate-500">
                    [{cell.executionCount ?? ' '}]
                  </span>
                  <select
                    value={cell.language}
                    onChange={(e) =>
                      onChangeCells(
                        cells.map((c) =>
                          c.id === cell.id ? { ...c, language: e.target.value as NotebookCellLanguage } : c
                        )
                      )
                    }
                    className={`rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      cell.language === 'sql'
                        ? 'text-amber-300'
                        : cell.language === 'markdown'
                          ? 'text-slate-300'
                          : 'text-[#00F5D4]'
                    }`}
                  >
                    <option value="pyspark">PYSPARK</option>
                    <option value="sql">SPARK SQL</option>
                    <option value="markdown">MARKDOWN</option>
                  </select>
                  <input
                    type="text"
                    value={cell.title}
                    onChange={(e) =>
                      onChangeCells(cells.map((c) => (c.id === cell.id ? { ...c, title: e.target.value } : c)))
                    }
                    className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1">
                  {cell.language !== 'markdown' && (
                    <button
                      type="button"
                      onClick={() => runOneCell(cell.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-400/20 px-2.5 py-1 font-mono text-[10px] font-bold text-[#00F5D4] ring-1 ring-cyan-400/40 hover:bg-cyan-400/30"
                      title="Exécuter (Ctrl+Entrée)"
                    >
                      <Play className="h-3 w-3 fill-current" /> Run
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => moveCell(idx, -1)}
                    disabled={idx === 0}
                    className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-30"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCell(idx, 1)}
                    disabled={idx === cells.length - 1}
                    className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-30"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  {cells.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onChangeCells(cells.filter((c) => c.id !== cell.id))}
                      className="rounded p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Code Editor */}
              <textarea
                rows={Math.max(3, Math.min(14, cell.code.split('\n').length + 1))}
                value={cell.code}
                onChange={(e) =>
                  onChangeCells(cells.map((c) => (c.id === cell.id ? { ...c, code: e.target.value } : c)))
                }
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && cell.language !== 'markdown') {
                    e.preventDefault();
                    runOneCell(cell.id);
                  }
                }}
                spellCheck={false}
                className={`w-full resize-y bg-[#040812] p-3 font-mono text-xs leading-relaxed focus:outline-none ${
                  cell.language === 'sql'
                    ? 'text-amber-100'
                    : cell.language === 'markdown'
                      ? 'text-slate-300'
                      : 'text-sky-100'
                }`}
                placeholder={
                  cell.language === 'sql'
                    ? 'SELECT * FROM ma_table WHERE ...'
                    : cell.language === 'markdown'
                      ? 'Écrivez vos notes techniques…'
                      : 'df = spark.table("ma_table")\ndf.filter("...").show()'
                }
              />

              {/* Cell Execution Output */}
              {res && (
                <div className="border-t border-slate-800 bg-slate-950/90 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <div className="flex items-center gap-2 font-mono">
                      {res.ok ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> OK · {res.durationMs} ms
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-300">
                          <AlertTriangle className="h-3 w-3" /> Erreur
                        </span>
                      )}
                      {res.outputTable && (
                        <span className="text-slate-400">
                          {res.outputTable.totalRows} ligne(s) × {res.outputTable.schema.length} col.
                        </span>
                      )}
                    </div>
                    {res.ok && res.outputTable && (
                      <div className="flex items-center gap-1">
                        {[
                          { k: 'table' as const, l: 'Table', I: Table2 },
                          { k: 'schema' as const, l: 'Schema', I: Terminal },
                          ...(res.catalystPlan ? [{ k: 'plan' as const, l: 'Catalyst', I: GitBranch }] : []),
                        ].map((b) => (
                          <button
                            key={b.k}
                            type="button"
                            onClick={() => setResultView((rv) => ({ ...rv, [cell.id]: b.k }))}
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[9px] ${
                              viewMode === b.k ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-500 hover:text-slate-200'
                            }`}
                          >
                            <b.I className="h-2.5 w-2.5" /> {b.l}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {!res.ok && (
                    <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-2.5 font-mono text-[11px] text-rose-200">
                      {res.error}
                    </div>
                  )}

                  {res.ok && res.stdout.length > 0 && viewMode === 'table' && (
                    <pre className="mb-2 overflow-x-auto rounded-lg bg-black/50 px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
                      {res.stdout.join('\n')}
                    </pre>
                  )}

                  {res.ok && res.mlMetrics && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {Object.entries(res.mlMetrics.metrics).map(([k, v]) => (
                        <span key={k} className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-200">
                          {k}: <strong>{String(v)}</strong>
                        </span>
                      ))}
                    </div>
                  )}

                  {res.ok && res.outputTable && viewMode === 'table' && res.outputTable.rows.length > 0 && (
                    <div className="max-h-[240px] overflow-auto rounded-xl border border-slate-800">
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead className="sticky top-0 bg-slate-900">
                          <tr>
                            {res.outputTable.schema.map((f) => (
                              <th key={f.name} className="border-b border-r border-slate-800 px-2.5 py-1 text-white">
                                {f.name} <span className="text-[9px] text-cyan-400">{f.type}</span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {res.outputTable.rows.slice(0, 80).map((row, ri) => (
                            <tr key={ri} className="border-b border-slate-800/50 hover:bg-slate-900/50">
                              {res.outputTable!.schema.map((f) => (
                                <td key={f.name} className="border-r border-slate-800/40 px-2.5 py-1 text-slate-200">
                                  {row[f.name] === null || row[f.name] === undefined ? (
                                    <span className="text-slate-600">null</span>
                                  ) : (
                                    String(row[f.name])
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {res.ok && viewMode === 'schema' && res.printSchemaText && (
                    <pre className="overflow-x-auto rounded-lg bg-black/70 p-2.5 font-mono text-[11px] text-emerald-300">
                      {res.printSchemaText}
                    </pre>
                  )}

                  {res.ok && viewMode === 'plan' && res.catalystPlan && (
                    <pre className="overflow-x-auto rounded-lg bg-black/70 p-2.5 font-mono text-[10px] text-cyan-200">
                      {['== Physical Plan ==', ...res.catalystPlan.physicalPlan, '', '== Optimizations ==', ...res.catalystPlan.optimizationsApplied.map((o) => ` * ${o}`)].join('\n')}
                    </pre>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
