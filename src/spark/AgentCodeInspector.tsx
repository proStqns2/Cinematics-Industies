import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Loader2,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type {
  AgentStructuredOutput,
  SiSparkAgentId,
} from '../extensions/schemas/siStudioSchemas';
import {
  SI_SPARK_AGENTS,
  executeSiSparkAgent,
  getAgentById,
  loadSavedAgentPrompt,
  resetAgentPrompt,
} from './siSparkAgents';
import {
  commitAgentPromptVersion,
  diffPromptLines,
  listAgentPromptVersions,
  type AgentPromptVersion,
} from './agentExecutionPipeline';
import { MathFormula } from '../utils/mathLatex';

interface AgentCodeInspectorProps {
  project: MechaProject;
  geminiConfig: GeminiConfig;
  initialAgentId?: SiSparkAgentId;
  onAgentExecuted?: (out: AgentStructuredOutput) => void;
  onOpenApiModal: () => void;
  onNotify: (msg: string) => void;
}

/**
 * Éditeur / Inspecteur de Code des 10 Agents IA `SI-SPARK` :
 *  - Sélection d'un agent (7 cœur + 3 agents avancés ★)
 *  - Édition & sauvegarde locale du prompt système (avec Reset)
 *  - Consultation / copie du contrat Zod & code d'appel TypeScript `@google/genai`
 *  - Test d'exécution en direct (analytique local OU Gemini live) avec validation Zod ✓
 *  - Export JSON & Markdown (notamment rapport TIPE complet!)
 */
export const AgentCodeInspector: React.FC<AgentCodeInspectorProps> = ({
  project,
  geminiConfig,
  initialAgentId = 'orchestre',
  onAgentExecuted,
  onOpenApiModal,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<SiSparkAgentId>(initialAgentId);
  const [viewTab, setViewTab] = useState<'prompt' | 'zod' | 'output'>('prompt');
  const [systemPrompt, setSystemPrompt] = useState<string>(() =>
    loadSavedAgentPrompt(initialAgentId)
  );
  const [userPrompt, setUserPrompt] = useState<string>(
    () => getAgentById(initialAgentId).exampleUserPrompt
  );
  const [preferLiveGemini, setPreferLiveGemini] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AgentStructuredOutput | null>(null);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setSelectedId(initialAgentId);
  }, [initialAgentId]);

  useEffect(() => {
    const def = getAgentById(selectedId);
    setSystemPrompt(loadSavedAgentPrompt(selectedId));
    setUserPrompt(def.exampleUserPrompt);
  }, [selectedId]);

  const agent = getAgentById(selectedId);
  const hasKey = geminiConfig.apiKey.trim().length > 0;

  const fullTsSnippet = `// Contrat Zod & orchestration @google/genai — ${agent.name}
// SI-Studio · Développement de RYAD YAZIDI
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { AgentStructuredOutputSchema } from './extensions/schemas/siStudioSchemas';

${agent.zodContractSnippet}

export async function invoke_${agent.id}(apiKey: string, projectJson: unknown, prompt: string) {
  const ai = new GoogleGenAI({ apiKey });
  const res = await ai.models.generateContent({
    model: '${geminiConfig.model || 'gemini-2.5-flash'}',
    contents: [systemPrompt_${agent.id}, JSON.stringify(projectJson), prompt].join('\\n\\n'),
    config: { temperature: ${geminiConfig.temperature ?? 0.2}, responseMimeType: 'application/json' },
  });
  return AgentStructuredOutputSchema.parse(JSON.parse(res.text ?? '{}'));
}`;

  const handleRun = async () => {
    if (preferLiveGemini && !hasKey) {
      onOpenApiModal();
      return;
    }
    setRunning(true);
    setFallbackNote(null);
    try {
      const { output, fallbackReason } = await executeSiSparkAgent({
        agentId: selectedId,
        project,
        userPrompt,
        systemPromptOverride: systemPrompt,
        geminiConfig,
        preferLiveGemini,
      });
      setResult(output);
      if (fallbackReason) setFallbackNote(fallbackReason);
      setViewTab('output');
      onAgentExecuted?.(output);
      onNotify(
        `${agent.shortTitle} exécuté (${output.mode === 'gemini-live' ? 'Gemini Live' : 'Local'}) en ${output.durationMs} ms — Zod OK ✓`
      );
    } finally {
      setRunning(false);
    }
  };

  const [promptVersions, setPromptVersions] = useState<AgentPromptVersion[]>(() =>
    listAgentPromptVersions(selectedId)
  );
  const [showDiff, setShowDiff] = useState(false);

  useEffect(() => {
    setPromptVersions(listAgentPromptVersions(selectedId));
    setShowDiff(false);
  }, [selectedId]);

  const handleSavePrompt = () => {
    const updated = commitAgentPromptVersion(
      selectedId,
      systemPrompt,
      `Révision ${new Date().toLocaleTimeString('fr-FR')}`
    );
    setPromptVersions(updated);
    onNotify(`Prompt système v${updated[0]?.version ?? 1} sauvegardé pour ${agent.name}.`);
  };

  const handleResetPrompt = () => {
    const defPrompt = resetAgentPrompt(selectedId);
    setSystemPrompt(defPrompt);
    onNotify(`Prompt système réinitialisé pour ${agent.name}.`);
  };

  const handleDownloadResult = (kind: 'json' | 'md') => {
    if (!result) return;
    const content =
      kind === 'md'
        ? result.markdownReport ||
          `# ${result.agentName} — ${project.name}\n\n${result.summary}\n\n## Constats\n${result.findings.map((f) => `- **[${f.severity.toUpperCase()}] ${f.title}** : ${f.detail}`).join('\n')}\n\n## Recommandations\n${result.recommendations.map((r) => `- ${r}`).join('\n')}`
        : JSON.stringify(result, null, 2);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id}-agent-${agent.id}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left rail: all 10 agents */}
      <aside className="space-y-1.5 rounded-3xl border border-amber-400/25 bg-[#070d18]/88 p-3 backdrop-blur-xl lg:col-span-4">
        <div className="flex items-center justify-between px-1 pb-1 font-mono text-[10px] uppercase tracking-wider text-amber-300">
          <span>10 Agents SI-SPARK</span>
          <span className="text-slate-400">7 cœur · 3 ★</span>
        </div>
        <div className="max-h-[540px] space-y-1.5 overflow-y-auto pr-0.5">
          {SI_SPARK_AGENTS.map((a) => {
            const active = a.id === selectedId;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedId(a.id)}
                className={`flex w-full items-center gap-2.5 rounded-2xl border p-2 text-left transition ${
                  active
                    ? 'border-amber-400/80 bg-gradient-to-r from-orange-500/20 via-amber-500/15 to-cyan-500/10 text-white shadow-[0_0_20px_-6px_rgba(251,191,36,0.6)]'
                    : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                <img
                  src={a.mascotImage}
                  alt={a.name}
                  className="h-10 w-10 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11.5px] font-bold">{a.name}</span>
                    {a.category === 'advanced' && (
                      <span className="shrink-0 rounded bg-amber-400/20 px-1 py-0.2 font-mono text-[8px] font-bold text-amber-300">
                        NEW
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">{a.role}</div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right pane: Prompt editor + Zod code + Live Execution output */}
      <div className="space-y-4 rounded-3xl border border-cyan-400/30 bg-[#070d18]/90 p-5 backdrop-blur-xl lg:col-span-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div className="flex items-center gap-3">
            <img
              src={agent.mascotImage}
              alt={agent.name}
              className={`h-12 w-12 rounded-2xl border border-slate-700 object-cover ${
                running ? 'agent-working-bounce' : ''
              }`}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-extrabold text-white">{agent.name}</h3>
                <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${agent.badgeClass}`}>
                  id: {agent.id}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-300">{agent.role}</p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-0.5 font-mono text-[10px] font-bold">
            {(
              [
                ['prompt', 'Prompt', Terminal],
                ['zod', 'Code Zod', Code2],
                ['output', 'Résultat', Sparkles],
              ] as const
            ).map(([t, lbl, Icon]) => (
              <button
                key={t}
                type="button"
                onClick={() => setViewTab(t)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition ${
                  viewTab === t
                    ? 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" /> {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* User test prompt + Run bar */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={userPrompt}
            onChange={(e) => setUserPrompt(e.target.value)}
            placeholder="Instruction de test pour l'agent…"
            className="min-w-[220px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-[10px] text-slate-300">
            <input
              type="checkbox"
              checked={preferLiveGemini}
              onChange={(e) => setPreferLiveGemini(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-400"
            />
            Gemini Live {hasKey ? '✓' : '(clé)'}
          </label>
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRun()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 via-amber-400 to-[#00F5D4] px-4 py-2 text-xs font-extrabold text-slate-950 shadow-[0_0_24px_-6px_rgba(255,120,40,0.75)] hover:brightness-110 disabled:opacity-60"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Exécution…' : 'Tester l’Agent'}
          </button>
        </div>

        {viewTab === 'prompt' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Prompt Système éditable (stocké localement)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleResetPrompt}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" /> Réinitialiser
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiff((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#36C5DF]/40 bg-[#36C5DF]/10 px-2.5 py-1 text-[10px] text-[#8fe4f3] hover:bg-[#36C5DF]/20 cursor-pointer"
                >
                  {showDiff ? 'Masquer diff' : `Diff / Versions (${promptVersions.length})`}
                </button>
                <button
                  type="button"
                  onClick={handleSavePrompt}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Save className="h-3 w-3" /> Sauvegarder v{(promptVersions[0]?.version ?? 0) + 1}
                </button>
              </div>
            </div>
            <textarea
              rows={9}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              spellCheck={false}
              className="w-full rounded-2xl border border-slate-800 bg-[#030710] p-3.5 font-mono text-xs leading-relaxed text-amber-100 focus:border-amber-400 focus:outline-none"
            />
            {showDiff && (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#060b14] p-3 font-mono text-[10.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                  <span>Comparaison vs prompt par défaut :</span>
                  {promptVersions.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {promptVersions.slice(0, 5).map((v) => (
                        <button
                          key={v.version}
                          type="button"
                          onClick={() => {
                            setSystemPrompt(v.prompt);
                            onNotify(`Version v${v.version} restaurée dans l’éditeur.`);
                          }}
                          className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9.5px] text-amber-200 hover:border-amber-400 cursor-pointer"
                        >
                          v{v.version} ({v.label})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="max-h-40 overflow-y-auto space-y-0.5 rounded-lg border border-slate-800/80 bg-[#030710] p-2">
                  {diffPromptLines(agent.defaultSystemPrompt, systemPrompt).map((row, i) => (
                    <div
                      key={i}
                      className={
                        row.kind === 'added'
                          ? 'bg-emerald-500/15 px-1 text-emerald-200'
                          : row.kind === 'removed'
                            ? 'bg-rose-500/15 px-1 text-rose-200 line-through'
                            : 'px-1 text-slate-400'
                      }
                    >
                      {row.kind === 'added' ? '+ ' : row.kind === 'removed' ? '− ' : '  '}
                      {row.text}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {agent.capabilities.map((cap) => (
                <span
                  key={cap}
                  className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-cyan-200"
                >
                  ✓ {cap}
                </span>
              ))}
            </div>
          </div>
        )}

        {viewTab === 'zod' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                Contrat Zod v4 + Orchestration `@google/genai`
              </span>
              <button
                type="button"
                onClick={() => {
                  try {
                    void navigator.clipboard.writeText(fullTsSnippet);
                    setCopiedCode(true);
                    window.setTimeout(() => setCopiedCode(false), 1500);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] text-white"
              >
                {copiedCode ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                Copier TS
              </button>
            </div>
            <pre className="max-h-[340px] overflow-auto rounded-2xl border border-slate-800 bg-[#030710] p-4 font-mono text-[11px] leading-relaxed text-emerald-100">
              {fullTsSnippet}
            </pre>
          </div>
        )}

        {viewTab === 'output' && (
          <div className="space-y-3">
            {!result ? (
              <div className="rounded-2xl border border-dashed border-slate-700 p-8 text-center text-xs text-slate-400">
                Cliquez sur <strong>« Tester l’Agent »</strong> pour obtenir une sortie structurée validée par Zod sur « {project.name} ».
              </div>
            ) : (
              <>
                {fallbackNote && (
                  <div className="rounded-xl border border-amber-400/40 bg-amber-950/30 px-3 py-1.5 font-mono text-[10px] text-amber-200">
                    ℹ {fallbackNote}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-950/20 px-3.5 py-2.5 font-mono text-[10px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" /> ZOD OK ✓
                    </span>
                    <span className="text-slate-300">
                      mode: <strong className="text-white">{result.mode}</strong>
                    </span>
                    <span className="text-slate-300">
                      latence: <strong className="text-[#00F5D4]">{result.durationMs} ms</strong>
                    </span>
                    <span className="text-slate-300">
                      confiance: <strong className="text-amber-300">{Math.round(result.confidence * 100)}%</strong>
                    </span>
                    {result.estimatedTokens > 0 && (
                      <span className="text-slate-300">
                        ~{result.estimatedTokens} tok (${result.estimatedCostUsd})
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDownloadResult('md')}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-bold text-amber-200"
                    >
                      <Download className="h-3 w-3" /> .md
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadResult('json')}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-2 py-0.5 font-bold text-cyan-200"
                    >
                      <Download className="h-3 w-3" /> .json
                    </button>
                  </div>
                </div>

                <p className="rounded-2xl border border-slate-800 bg-slate-950/80 p-3 text-xs leading-relaxed text-slate-100">
                  {result.summary}
                </p>

                {result.formulasLatex.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {result.formulasLatex.map((fx, i) => (
                      <div
                        key={i}
                        className="overflow-x-auto rounded-xl border border-slate-800 bg-[#030710] px-3 py-2"
                      >
                        <MathFormula latex={fx} />
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  {result.findings.map((f, i) => (
                    <div
                      key={i}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                    >
                      <div className="flex items-start gap-2">
                        {f.severity === 'ok' ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <AlertTriangle
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              f.severity === 'critical'
                                ? 'text-rose-400'
                                : f.severity === 'warning'
                                  ? 'text-amber-300'
                                  : 'text-sky-300'
                            }`}
                          />
                        )}
                        <div>
                          <div className="font-bold text-white">{f.title}</div>
                          <div className="text-[11px] text-slate-300">{f.detail}</div>
                        </div>
                      </div>
                      {f.metric && (
                        <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-[#00F5D4]">
                          {f.metric}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {result.markdownReport && (
                  <details open className="rounded-2xl border border-amber-400/30 bg-[#030710] p-3">
                    <summary className="cursor-pointer font-mono text-[10px] font-bold uppercase text-amber-300">
                      Aperçu du rapport Markdown / TIPE
                    </summary>
                    <pre className="mt-2 max-h-[220px] overflow-auto whitespace-pre-wrap font-mono text-[10.5px] leading-relaxed text-slate-200">
                      {result.markdownReport}
                    </pre>
                  </details>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
