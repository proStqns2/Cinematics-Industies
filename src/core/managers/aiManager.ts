import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type {
  AgentStructuredOutput,
  SiSparkAgentId,
} from '../../extensions/schemas/siStudioSchemas';
import { SI_SPARK_AGENTS, executeSiSparkAgent } from '../../spark/siSparkAgents';
import {
  classifyEngineeringTask,
  runAgentPipeline,
  type AgentPipelineRunResult,
} from '../../spark/agentExecutionPipeline';

/* ============================================================================
 * SI-STUDIO CORE — AI MANAGER (`GPT · Gemini · Vercel AI SDK · LangGraph · Agents`)
 * Développement de RYAD YAZIDI
 *
 * Unifie en chargement paresseux (zéro surcoût sur index.js) :
 *   1. Les 12 agents spécialisés SI-SPARK & pipeline 8 étapes existant
 *   2. Vercel AI SDK (`ai` + `@ai-sdk/google`) pour appels structurés / streaming
 *   3. LangGraph (`@langchain/langgraph` `StateGraph`) pour workflows multi-agents
 *   4. Passerelle proxy serveur (`/api/v1/spark/execute`, clé privée côté serveur)
 * ========================================================================== */

export type AiProviderKind =
  | 'local-analytical'
  | 'gemini-genai'
  | 'vercel-ai-google'
  | 'server-proxy'
  | 'gpt-proxy';

export interface LangGraphWorkflowTraceStep {
  node: 'classify' | 'primary_agent' | 'verifier_agent' | 'synthesize';
  agentId?: SiSparkAgentId;
  summary: string;
  durationMs: number;
}

export interface LangGraphWorkflowReport {
  engine: 'langgraph-stategraph' | 'sequential-fallback';
  userQuery: string;
  selectedAgentId: SiSparkAgentId;
  verifierAgentId: SiSparkAgentId;
  primaryOutput: AgentStructuredOutput;
  verifierOutput: AgentStructuredOutput;
  combinedRecommendations: string[];
  trace: LangGraphWorkflowTraceStep[];
  totalDurationMs: number;
}

export class SiAiManager {
  readonly id = 'ai-manager';
  readonly label = 'AI Manager';
  readonly technologies = ['Gemini', 'Vercel AI SDK', 'LangGraph', 'GPT (proxy)', '12 Agents'];

  listAgents() {
    return SI_SPARK_AGENTS;
  }

  classify(userInput: string) {
    return classifyEngineeringTask(userInput);
  }

  /**
   * Délègue au pipeline 8 étapes existant (Zod in/out, cache LRU, retry, timeout, AbortSignal).
   */
  runSingleAgentPipeline(params: {
    userInput: string;
    forcedAgentId?: SiSparkAgentId;
    project: MechaProject;
    geminiConfig: GeminiConfig;
    preferLiveGemini?: boolean;
    useCache?: boolean;
    signal?: AbortSignal;
  }): Promise<AgentPipelineRunResult> {
    return runAgentPipeline({
      input: {
        userInput: params.userInput,
        forcedAgentId: params.forcedAgentId,
        preferLiveGemini: params.preferLiveGemini ?? false,
        useCache: params.useCache ?? true,
      },
      project: params.project,
      geminiConfig: params.geminiConfig,
      signal: params.signal,
    });
  }

  /**
   * Exécute un appel texte via **Vercel AI SDK** (`ai` + `@ai-sdk/google`) chargé
   * dynamiquement. Repli honnête en local analytique si aucune clé API n'est fournie.
   */
  async generateWithVercelAiSdk(params: {
    prompt: string;
    system?: string;
    model?: string;
    apiKey?: string;
    project: MechaProject;
  }): Promise<{
    provider: AiProviderKind;
    model: string;
    text: string;
    sdkLoaded: boolean;
    usage?: { totalTokens?: number };
  }> {
    const modelName = params.model || 'gemini-2.5-flash';
    const [{ generateText }, { createGoogleGenerativeAI }] = await Promise.all([
      import('ai'),
      import('@ai-sdk/google'),
    ]);

    const key = (params.apiKey || '').trim();
    if (!key) {
      // Aucune clé : repli analytique transparent (ne prétend jamais avoir appelé Gemini)
      const cls = classifyEngineeringTask(params.prompt);
      const local = await executeSiSparkAgent({
        agentId: cls.recommendedAgentId,
        project: params.project,
        userPrompt: params.prompt,
        geminiConfig: {
          apiKey: '',
          model: modelName,
          temperature: 0.2,
          surface: 'auto',
          customBaseUrl: '',
          mode: 'flash',
          maxRetries: 1,
        },
        preferLiveGemini: false,
      });
      return {
        provider: 'local-analytical',
        model: `vercel-ai-sdk-ready / fallback:${local.output.modelUsed}`,
        text: `[Mode analytique local — clé API non fournie] ${local.output.summary}`,
        sdkLoaded: true,
      };
    }

    const google = createGoogleGenerativeAI({ apiKey: key });
    const res = await generateText({
      model: google(modelName),
      system:
        params.system ??
        'Tu es SI-SPARK, ingénieur expert en cinématique ISO 3952 et SysML v1.6 (Développement de RYAD YAZIDI).',
      prompt: params.prompt,
    });
    return {
      provider: 'vercel-ai-google',
      model: modelName,
      text: res.text,
      sdkLoaded: true,
      usage: { totalTokens: res.usage?.totalTokens },
    };
  }

  /**
   * Orchestre un vrai graphe multi-agents **LangGraph** (`StateGraph` + `Annotation`
   * de `@langchain/langgraph`) en 4 nœuds :
   *   `START → classify → primary_agent → verifier_agent → synthesize → END`
   * S'exécute 100 % localement (ou en live Gemini si clé configurée).
   */
  async runLangGraphEngineeringWorkflow(params: {
    userQuery: string;
    project: MechaProject;
    geminiConfig: GeminiConfig;
    preferLiveGemini?: boolean;
  }): Promise<LangGraphWorkflowReport> {
    const tStart = Date.now();
    const trace: LangGraphWorkflowTraceStep[] = [];
    const preferLive = Boolean(params.preferLiveGemini && params.geminiConfig.apiKey.trim());

    try {
      const { Annotation, END, START, StateGraph } = await import('@langchain/langgraph');

      const WorkflowState = Annotation.Root({
        query: Annotation<string>(),
        primaryAgent: Annotation<SiSparkAgentId>(),
        verifierAgent: Annotation<SiSparkAgentId>(),
        primaryOutput: Annotation<AgentStructuredOutput | null>(),
        verifierOutput: Annotation<AgentStructuredOutput | null>(),
        recommendations: Annotation<string[]>(),
      });

      const graph = new StateGraph(WorkflowState)
        .addNode('classify', async (state) => {
          const t0 = Date.now();
          const cls = classifyEngineeringTask(state.query);
          const primary = cls.recommendedAgentId;
          // Choisit un vérificateur croisé distinct
          const verifier: SiSparkAgentId =
            primary === 'auditeur'
              ? 'liaisons'
              : primary === 'collisions'
                ? 'singularites'
                : 'auditeur';
          trace.push({
            node: 'classify',
            agentId: primary,
            summary: `Routé vers ${primary} (vérificateur : ${verifier}, confiance ${Math.round(cls.confidence * 100)} %).`,
            durationMs: Math.max(1, Date.now() - t0),
          });
          return { primaryAgent: primary, verifierAgent: verifier };
        })
        .addNode('primary_agent', async (state) => {
          const t0 = Date.now();
          const r = await executeSiSparkAgent({
            agentId: state.primaryAgent,
            project: params.project,
            userPrompt: state.query,
            geminiConfig: params.geminiConfig,
            preferLiveGemini: preferLive,
          });
          trace.push({
            node: 'primary_agent',
            agentId: state.primaryAgent,
            summary: r.output.summary,
            durationMs: Math.max(1, Date.now() - t0),
          });
          return { primaryOutput: r.output };
        })
        .addNode('verifier_agent', async (state) => {
          const t0 = Date.now();
          const r = await executeSiSparkAgent({
            agentId: state.verifierAgent,
            project: params.project,
            userPrompt: `Vérification croisée suite à ${state.primaryAgent} : ${state.query}`,
            geminiConfig: params.geminiConfig,
            preferLiveGemini: preferLive,
          });
          trace.push({
            node: 'verifier_agent',
            agentId: state.verifierAgent,
            summary: r.output.summary,
            durationMs: Math.max(1, Date.now() - t0),
          });
          return { verifierOutput: r.output };
        })
        .addNode('synthesize', async (state) => {
          const t0 = Date.now();
          const merged = Array.from(
            new Set([
              ...(state.primaryOutput?.recommendations ?? []),
              ...(state.verifierOutput?.recommendations ?? []),
            ])
          ).slice(0, 8);
          trace.push({
            node: 'synthesize',
            summary: `${merged.length} recommandation(s) dédupliquées & consolidées.`,
            durationMs: Math.max(1, Date.now() - t0),
          });
          return { recommendations: merged };
        })
        .addEdge(START, 'classify')
        .addEdge('classify', 'primary_agent')
        .addEdge('primary_agent', 'verifier_agent')
        .addEdge('verifier_agent', 'synthesize')
        .addEdge('synthesize', END)
        .compile();

      const finalState = await graph.invoke({
        query: params.userQuery,
        primaryAgent: 'orchestre',
        verifierAgent: 'auditeur',
        primaryOutput: null,
        verifierOutput: null,
        recommendations: [],
      });

      if (!finalState.primaryOutput || !finalState.verifierOutput) {
        throw new Error('État LangGraph incomplet.');
      }

      return {
        engine: 'langgraph-stategraph',
        userQuery: params.userQuery,
        selectedAgentId: finalState.primaryAgent,
        verifierAgentId: finalState.verifierAgent,
        primaryOutput: finalState.primaryOutput,
        verifierOutput: finalState.verifierOutput,
        combinedRecommendations: finalState.recommendations,
        trace,
        totalDurationMs: Math.max(1, Date.now() - tStart),
      };
    } catch {
      // Fallback séquentiel garanti si le runtime bloque un appel LangGraph
      const cls = classifyEngineeringTask(params.userQuery);
      const primary = cls.recommendedAgentId;
      const verifier: SiSparkAgentId = primary === 'auditeur' ? 'liaisons' : 'auditeur';
      const r1 = await executeSiSparkAgent({
        agentId: primary,
        project: params.project,
        userPrompt: params.userQuery,
        geminiConfig: params.geminiConfig,
        preferLiveGemini: preferLive,
      });
      const r2 = await executeSiSparkAgent({
        agentId: verifier,
        project: params.project,
        userPrompt: `Vérification croisée : ${params.userQuery}`,
        geminiConfig: params.geminiConfig,
        preferLiveGemini: preferLive,
      });
      const combined = Array.from(
        new Set([...r1.output.recommendations, ...r2.output.recommendations])
      ).slice(0, 8);
      return {
        engine: 'sequential-fallback',
        userQuery: params.userQuery,
        selectedAgentId: primary,
        verifierAgentId: verifier,
        primaryOutput: r1.output,
        verifierOutput: r2.output,
        combinedRecommendations: combined,
        trace: [
          { node: 'classify', agentId: primary, summary: cls.rationale, durationMs: 1 },
          { node: 'primary_agent', agentId: primary, summary: r1.output.summary, durationMs: r1.output.durationMs },
          { node: 'verifier_agent', agentId: verifier, summary: r2.output.summary, durationMs: r2.output.durationMs },
          { node: 'synthesize', summary: `${combined.length} recommandations`, durationMs: 1 },
        ],
        totalDurationMs: Math.max(1, Date.now() - tStart),
      };
    }
  }
}
