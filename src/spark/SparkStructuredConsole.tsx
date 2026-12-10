import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Copy,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type {
  AgentStructuredOutput,
  SiSparkAgentId,
} from '../extensions/schemas/siStudioSchemas';
import {
  executeSiSparkAgent,
  getAgentById,
  loadSavedAgentPrompt,
  SI_SPARK_AGENTS,
  SPARK_PIPELINE_PRESETS,
} from './siSparkAgents';

export interface ConsoleLogLine {
  id: string;
  ts: string;
  kind: 'command' | 'info' | 'result' | 'error';
  text: string;
  output?: AgentStructuredOutput;
  zodValid?: boolean;
}

const SLASH_COMMANDS: Array<{
  cmd: string;
  desc: string;
  agentId?: SiSparkAgentId;
  pipelineId?: string;
}> = [
  { cmd: '/audit', desc: 'Orchestrateur global Gemini Manager', agentId: 'orchestre' },
  { cmd: '/iso', desc: 'Agent Cinématique ISO 3952', agentId: 'cinematique' },
  { cmd: '/hyperstatisme', desc: 'Agent Liaisons & Hyperstatisme', agentId: 'liaisons' },
  { cmd: '/req', desc: 'Auditeur SysML REQ', agentId: 'auditeur' },
  { cmd: '/bdd', desc: 'Architecte SysML BDD/IBD', agentId: 'architecte' },
  { cmd: '/vision', desc: 'Visionnaire Multimédia', agentId: 'visionnaire' },
  { cmd: '/sim', desc: 'Simulateur Cinématique & Dynamique', agentId: 'simulateur' },
  { cmd: '/singularites', desc: 'Détecteur Butées & Singularités', agentId: 'singularites' },
  { cmd: '/collisions', desc: 'Détecteur Collisions & Interférences', agentId: 'collisions' },
  { cmd: '/tipe', desc: 'Synthèse TIPE / Rapport Technique', agentId: 'tipe' },
  { cmd: '/optimise', desc: 'Optimiseur Sobriété / Isostatisme', agentId: 'optimiseur' },
  { cmd: '/tuteur', desc: 'Tuteur Ingénierie SI & Résolveur', agentId: 'tuteur' },
  { cmd: '/pipeline-full', desc: 'Pipeline complet 4 agents (ISO+SysML+Sing.+Orch.)', pipelineId: SPARK_PIPELINE_PRESETS[0]?.id },
  { cmd: '/pipeline-tipe', desc: 'Pipeline dossier TIPE & soutenance', pipelineId: SPARK_PIPELINE_PRESETS[1]?.id },
  { cmd: '/help', desc: 'Afficher toutes les commandes disponibles' },
  { cmd: '/clear', desc: 'Nettoyer la console' },
];

export function parseSparkSlashCommand(rawInput: string): {
  type: 'help' | 'clear' | 'agent' | 'pipeline';
  agentId?: SiSparkAgentId;
  pipelineId?: string;
  prompt: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed === '/help') {
    return { type: 'help', prompt: '' };
  }
  if (trimmed === '/clear') {
    return { type: 'clear', prompt: '' };
  }
  if (trimmed.startsWith('/')) {
    const [head, ...rest] = trimmed.split(/\s+/);
    const key = head.toLowerCase();
    const matched = SLASH_COMMANDS.find((c) => c.cmd === key);
    if (matched?.pipelineId) {
      return {
        type: 'pipeline',
        pipelineId: matched.pipelineId,
        prompt: rest.join(' ') || `Exécution du pipeline ${matched.cmd}`,
      };
    }
    if (matched?.agentId) {
      return {
        type: 'agent',
        agentId: matched.agentId,
        prompt:
          rest.join(' ') || getAgentById(matched.agentId).exampleUserPrompt,
      };
    }
  }
  return { type: 'agent', agentId: 'orchestre', prompt: trimmed };
}

interface SparkStructuredConsoleProps {
  project: MechaProject;
  geminiConfig: GeminiConfig;
  onRecordResult?: (params: {
    agentId: SiSparkAgentId;
    prompt: string;
    output: AgentStructuredOutput;
    zodValid: boolean;
    pipelineLabel?: string;
  }) => void;
  onInspectAgent?: (id: SiSparkAgentId) => void;
  onNotify: (msg: string) => void;
}

/**
 * Console d'exécution structurée `@google/genai` + `Zod` de la Home `SI-SPARK`.
 * Accepte le langage naturel ou des commandes slash (`/iso`, `/hyperstatisme`,
 * `/singularites`, `/tipe`, `/optimise`, `/pipeline-full`, etc.).
 */
export const SparkStructuredConsole: React.FC<SparkStructuredConsoleProps> = ({
  project,
  geminiConfig,
  onRecordResult,
  onInspectAgent,
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<SiSparkAgentId>('orchestre');
  const [preferLive, setPreferLive] = useState<boolean>(Boolean(geminiConfig.apiKey.trim()));
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<ConsoleLogLine[]>([
    {
      id: 'BOOT-1',
      ts: new Date().toLocaleTimeString('fr-FR'),
      kind: 'info',
      text: `SI-SPARK Console v2 prête · Projet actif : « ${project.name} » (${project.solids.length} solides, ${project.joints.length} liaisons, ${project.requirements.length} REQ). Tapez /help ou cliquez une commande rapide.`,
    },
  ]);
  const [showJsonId, setShowJsonId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const hasApiKey = Boolean(geminiConfig.apiKey.trim());

  const pushLine = (line: Omit<ConsoleLogLine, 'id' | 'ts'>) => {
    setLines((prev) => [
      ...prev.slice(-40),
      {
        ...line,
        id: `L-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        ts: new Date().toLocaleTimeString('fr-FR'),
      },
    ]);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  };

  const quickChips = useMemo(
    () => [
      { label: '/iso', full: '/iso Vérifie la conformité ISO 3952 du mécanisme' },
      { label: '/hyperstatisme', full: '/hyperstatisme Calcule mobilité, γ et hyperstatisme h' },
      { label: '/req', full: '/req Audite la couverture de traçabilité SysML' },
      { label: '/singularites', full: '/singularites Détecte butées et points morts' },
      { label: '/tipe', full: '/tipe Génère une fiche de synthèse TIPE' },
      { label: '/optimise', full: '/optimise Propose un allègement isostatique' },
      { label: '/pipeline-full', full: '/pipeline-full' },
    ],
    []
  );

  const executeCommand = async (raw: string) => {
    const cmdText = raw.trim();
    if (!cmdText || busy) return;
    pushLine({ kind: 'command', text: cmdText });
    setInput('');

    const parsed = parseSparkSlashCommand(cmdText);
    if (parsed.type === 'clear') {
      setLines([]);
      return;
    }
    if (parsed.type === 'help') {
      pushLine({
        kind: 'info',
        text: SLASH_COMMANDS.map((c) => `${c.cmd} → ${c.desc}`).join('\n'),
      });
      return;
    }

    setBusy(true);
    try {
      if (parsed.type === 'pipeline') {
        const preset =
          SPARK_PIPELINE_PRESETS.find((p) => p.id === parsed.pipelineId) ??
          SPARK_PIPELINE_PRESETS[0];
        pushLine({
          kind: 'info',
          text: `Lancement du pipeline « ${preset.title} » (${preset.agents.length} agents)…`,
        });
        for (const aid of preset.agents) {
          const { output, zodValid, fallbackReason } = await executeSiSparkAgent({
            agentId: aid,
            project,
            userPrompt: parsed.prompt,
            systemPromptOverride: loadSavedAgentPrompt(aid),
            geminiConfig,
            preferLiveGemini: preferLive && hasApiKey,
          });
          pushLine({
            kind: 'result',
            text: fallbackReason ? `${output.summary} (${fallbackReason})` : output.summary,
            output,
            zodValid,
          });
          onRecordResult?.({
            agentId: aid,
            prompt: parsed.prompt,
            output,
            zodValid,
            pipelineLabel: preset.title,
          });
        }
        onNotify(`Pipeline « ${preset.title} » terminé.`);
      } else {
        const targetAgent = cmdText.startsWith('/')
          ? (parsed.agentId ?? selectedAgent)
          : selectedAgent;
        const { output, zodValid, fallbackReason } = await executeSiSparkAgent({
          agentId: targetAgent,
          project,
          userPrompt: parsed.prompt,
          systemPromptOverride: loadSavedAgentPrompt(targetAgent),
          geminiConfig,
          preferLiveGemini: preferLive && hasApiKey,
        });
        pushLine({
          kind: 'result',
          text: fallbackReason ? `${output.summary} (${fallbackReason})` : output.summary,
          output,
          zodValid,
        });
        onRecordResult?.({
          agentId: targetAgent,
          prompt: parsed.prompt,
          output,
          zodValid,
        });
      }
    } catch (err) {
      pushLine({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erreur inattendue dans la console SI-SPARK.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-amber-400/30 bg-[#080c15]/90 backdrop-blur-xl">
      {/* Header console */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/85 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-amber-400" />
          <span className="font-display text-xs font-bold tracking-wide text-white">
            Console Structurée SI-SPARK
          </span>
          <span className="rounded border border-emerald-400/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
            @google/genai + Zod v4
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
          <select
            value={selectedAgent}
            onChange={(e) => setSelectedAgent(e.target.value as SiSparkAgentId)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 focus:border-amber-400 focus:outline-none"
            title="Agent cible pour les requêtes en langage naturel"
          >
            {SI_SPARK_AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                Agent : {a.shortTitle}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setPreferLive((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold transition cursor-pointer ${
              preferLive && hasApiKey
                ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                : 'border-cyan-400/35 bg-cyan-500/10 text-cyan-200'
            }`}
          >
            <Zap className="h-3 w-3" />
            {preferLive && hasApiKey ? 'Gemini Live' : 'Local Zod'}
          </button>

          <button
            type="button"
            onClick={() => setLines([])}
            title="Effacer la console"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Quick command chips */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-slate-800/70 bg-slate-950/50 px-3 py-1.5">
        <Sparkles className="h-3 w-3 shrink-0 text-amber-400/80" />
        {quickChips.map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={busy}
            onClick={() => void executeCommand(chip.full)}
            className="shrink-0 whitespace-nowrap rounded-md border border-slate-700/90 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-amber-200 transition hover:border-amber-400/60 hover:bg-amber-500/15 disabled:opacity-40 cursor-pointer"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Stream output */}
      <div className="max-h-[340px] min-h-[190px] space-y-2.5 overflow-y-auto p-3.5 font-mono text-[11px]">
        {lines.map((line) => (
          <div key={line.id}>
            {line.kind === 'command' && (
              <div className="flex items-center gap-1.5 text-amber-300">
                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                <span className="font-bold">{line.text}</span>
                <span className="ml-auto text-[9.5px] text-slate-500">{line.ts}</span>
              </div>
            )}
            {line.kind === 'info' && (
              <pre className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[10.5px] leading-relaxed text-slate-300">
                {line.text}
              </pre>
            )}
            {line.kind === 'error' && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-200">
                [ERREUR] {line.text}
              </div>
            )}
            {line.kind === 'result' && line.output && (
              <div className="rounded-xl border border-emerald-400/25 bg-slate-950/90 p-3 font-sans">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    <strong className="text-white">{line.output.agentName}</strong>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-cyan-300">
                      {line.output.mode}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                      Zod {line.zodValid ? 'OK' : 'WARN'}
                    </span>
                    <span className="text-slate-400">{line.output.durationMs} ms</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {onInspectAgent && (
                      <button
                        type="button"
                        onClick={() => onInspectAgent(line.output!.agentId)}
                        className="rounded border border-amber-400/35 px-1.5 py-0.5 text-[9.5px] text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                      >
                        Éditer prompt
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setShowJsonId((prev) => (prev === line.id ? null : line.id))
                      }
                      className="rounded border border-slate-700 px-1.5 py-0.5 text-[9.5px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      {showJsonId === line.id ? 'Masquer JSON' : 'JSON'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(JSON.stringify(line.output, null, 2));
                        onNotify('Sortie Zod copiée.');
                      }}
                      className="rounded border border-slate-700 p-0.5 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <p className="mt-1.5 text-xs text-slate-200">{line.text}</p>

                {line.output.findings.length > 0 && (
                  <div className="mt-2 grid gap-1 sm:grid-cols-2">
                    {line.output.findings.slice(0, 4).map((f, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 text-[10.5px]"
                      >
                        <span
                          className={`mr-1 font-mono text-[9px] font-bold uppercase ${
                            f.severity === 'critical'
                              ? 'text-rose-300'
                              : f.severity === 'warning'
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          [{f.severity}]
                        </span>
                        <span className="font-medium text-white">{f.title}</span>
                      </div>
                    ))}
                  </div>
                )}

                {showJsonId === line.id && (
                  <pre className="mt-2 max-h-48 overflow-auto rounded-lg border border-slate-800 bg-black/70 p-2 font-mono text-[10px] text-cyan-200">
                    {JSON.stringify(line.output, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Prompt input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executeCommand(input);
        }}
        className="flex items-center gap-2 border-t border-slate-800 bg-slate-950/90 px-3 py-2"
      >
        <span className="font-mono text-xs font-bold text-amber-400">spark&gt;</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
          placeholder="Ex: /hyperstatisme Analyser h et proposer une solution isostatique..."
          className="flex-1 bg-transparent font-mono text-xs text-white placeholder-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
          Exécuter
        </button>
      </form>
    </div>
  );
};
