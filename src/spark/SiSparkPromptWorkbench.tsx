import React, { useEffect, useRef, useState } from 'react';
import { Activity, ArrowUp, BookOpen, Check, Globe2, ImagePlus, KeyRound, LoaderCircle, Presentation, Settings2, SlidersHorizontal, Sparkles, Video, X } from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type { SystemDesignBlueprint } from '../types/systemDesign';
import type { TelemetryEmitter } from '../engine/geminiOrchestrator';
import { buildTailoredLocalSystemDesign, readImageFile, runSparkMission1Mechanical, runSparkMission2SystemDesign, renderEngineeringBlueprintSvg, type UploadedImageInput } from '../engine/sparkMultimodalEngine';
import { generateQwenSparkEnvelope, type SparkEnvelope, type SparkQwenModel, type SparkQwenProvider, type SparkTarget } from '../engine/ai/qwenSparkEngine';
import { normalizeSparkResponse, type RawSparkResponse } from '../engine/sparkGenerator';
import { auditSiSparkProject } from './siSparkDeterministicAudit';
import { runAgentPipeline } from './agentExecutionPipeline';
import type { AgentStructuredOutput, SiSparkAgentId } from '../extensions/schemas/siStudioSchemas';

const SystemDesignVisualStudio = React.lazy(() =>
  import('../components/system-design/SystemDesignVisualStudio').then((module) => ({ default: module.SystemDesignVisualStudio }))
);
const FreeLlmRouterPanel = React.lazy(() =>
  import('../components/spark/FreeLlmRouterPanel').then((module) => ({ default: module.FreeLlmRouterPanel }))
);

type Stage = 'Analyse de la demande' | 'Génération JSON' | 'Validation Zod' | 'Auto-réparation' | 'Génération locale déterministe' | 'Revue par agents spécialisés' | 'Terminé' | 'Interrompu';
type RequestState = 'idle' | 'routing' | 'validating' | 'repairing' | 'local' | 'rendering' | 'done' | 'error' | 'aborted';
type WorkbenchArtifact = { kind: 'mechanism'; project: MechaProject } | { kind: 'architecture'; blueprint: SystemDesignBlueprint } | { kind: 'json'; data: unknown };

interface Props {
  geminiConfig: GeminiConfig;
  initialPrompt?: string;
  onOpenMechInEditor: (project: MechaProject, target: 'kinematics' | 'joints' | 'sysml-home' | 'sysml-stm', openBuilder?: boolean) => void;
  onOpenSystemDesign: (blueprint: SystemDesignBlueprint, dim: 'flow2d' | 'live3d') => void;
  onLog: TelemetryEmitter;
  onNotify: (message: string) => void;
}

const EXAMPLES = [
  'Système bielle-manivelle avec moteur',
  'Architecture SysML pour un drone autonome',
  'Backend microservices temps réel et résilient',
];
const TARGETS: Array<{ id: SparkTarget; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'kinematics', label: 'Cinématique ISO 3952' },
  { id: 'sysml', label: 'SysML MBSE' },
  { id: 'systemDesign', label: 'System Design 2D/3D' },
  { id: 'cad3d', label: 'Code 3D C#' },
];
const MODELS: Array<{ id: SparkQwenModel; label: string }> = [
  { id: 'qwen-coder', label: 'Qwen 2.5 Coder 32B · Free tier' },
  { id: 'qwen-vl', label: 'Qwen 2.5 VL Vision · Free tier' },
  { id: 'ollama', label: 'Qwen Local · Ollama (gateway requis)' },
  { id: 'gemini', label: 'Gemini 2.5 Flash' },
];


function normalizeRemoteSystemDesign(data: unknown, prompt: string): SystemDesignBlueprint {
  const fallback = buildTailoredLocalSystemDesign(prompt || 'Architecture SI-Spark');
  const remote = data && typeof data === 'object' ? data as Partial<SystemDesignBlueprint> : {};
  if (!Array.isArray(remote.nodes) || !Array.isArray(remote.edges)) {
    fallback.prompt = prompt;
    fallback.notes = `Architecture distante partielle — les champs absents conservent le canevas éditable.
Réponse fournisseur: ${JSON.stringify(data).slice(0, 5000)}`;
    return fallback;
  }
  return {
    ...fallback,
    ...remote,
    id: `sd-spark-${Date.now().toString(36)}`,
    name: typeof remote.name === 'string' ? remote.name : fallback.name,
    prompt,
    nodes: remote.nodes as SystemDesignBlueprint['nodes'],
    edges: remote.edges as SystemDesignBlueprint['edges'],
    functionalReqs: Array.isArray(remote.functionalReqs) ? remote.functionalReqs : fallback.functionalReqs,
    outOfScope: Array.isArray(remote.outOfScope) ? remote.outOfScope : fallback.outOfScope,
    flows: Array.isArray(remote.flows) ? remote.flows : fallback.flows,
    endpoints: Array.isArray(remote.endpoints) ? remote.endpoints : fallback.endpoints,
    tables: Array.isArray(remote.tables) ? remote.tables : fallback.tables,
    scalingItems: Array.isArray(remote.scalingItems) ? remote.scalingItems : fallback.scalingItems,
    tradeoffs: Array.isArray(remote.tradeoffs) ? remote.tradeoffs : fallback.tradeoffs,
    extensions10x: Array.isArray(remote.extensions10x) ? remote.extensions10x : fallback.extensions10x,
    notes: typeof remote.notes === 'string' ? remote.notes : fallback.notes,
  };
}

type QuickToolId = 'slides' | 'image' | 'video' | 'webpage' | 'playbook';
const QUICK_TOOLS: Array<{ id: QuickToolId; label: string; prompt: string; target: SparkTarget }> = [
  { id: 'slides', label: 'Slides', prompt: 'Prépare le plan d’une présentation technique claire sur :', target: 'systemDesign' },
  { id: 'image', label: 'Image', prompt: '', target: 'auto' },
  { id: 'video', label: 'Video', prompt: 'Élabore un storyboard textuel de démonstration technique pour :', target: 'systemDesign' },
  { id: 'webpage', label: 'Webpage', prompt: 'Conçois l’architecture d’une application web pour le besoin suivant :', target: 'systemDesign' },
  { id: 'playbook', label: 'Playbook', prompt: 'Établis un playbook opérationnel détaillé pour :', target: 'systemDesign' },
];

function prettyJson(value: unknown) {
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

export const SiSparkPromptWorkbench: React.FC<Props> = ({ geminiConfig, initialPrompt = '', onOpenMechInEditor, onOpenSystemDesign, onLog, onNotify }) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [target, setTarget] = useState<SparkTarget>('auto');
  const [model, setModel] = useState<SparkQwenModel>('qwen-coder');
  const [provider, setProvider] = useState<SparkQwenProvider>('auto');
  const [image, setImage] = useState<UploadedImageInput | null>(null);
  const [artifact, setArtifact] = useState<WorkbenchArtifact | null>(null);
  const [envelope, setEnvelope] = useState<SparkEnvelope | null>(null);
  const [specialistReports, setSpecialistReports] = useState<AgentStructuredOutput[]>([]);
  const [stage, setStage] = useState<Stage>('Analyse de la demande');
  const [requestState, setRequestState] = useState<RequestState>('idle');
  const [busy, setBusy] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState('');
  const [previewTab, setPreviewTab] = useState<'overview' | 'structure' | 'data'>('overview');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [providerStatus, setProviderStatus] = useState<{ configuredCount: number; totalProviders: number; apiReachable: boolean } | null>(null);
  const requestControllerRef = useRef<AbortController | null>(null);
  const [conversation, setConversation] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [selectedQuickTool, setSelectedQuickTool] = useState<QuickToolId | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const imageModel = model === 'gemini' ? 'gemini' : image && model !== 'ollama' ? 'qwen-vl' : model;

  useEffect(() => { if (initialPrompt.trim()) setPrompt(initialPrompt); }, [initialPrompt]);
  useEffect(() => {
    if (!busy) { setElapsedSeconds(0); return; }
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    if (provider === 'local') {
      setProviderStatus({ configuredCount: 0, totalProviders: 0, apiReachable: false });
      return;
    }
    const controller = new AbortController();
    fetch('/api/v1/llm/providers', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('provider status unavailable')))
      .then((status) => setProviderStatus({
        configuredCount: Number(status.configuredCount) || 0,
        totalProviders: Number(status.totalProviders) || 0,
        apiReachable: true,
      }))
      .catch(() => setProviderStatus({ configuredCount: 0, totalProviders: 0, apiReachable: false }));
    return () => controller.abort();
  }, [provider]);

  const handleImage = async (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('Formats acceptés : PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 3_000_000) {
      onNotify('Image trop volumineuse pour l’envoi sécurisé (maximum 3 Mo).');
      return;
    }
    try { setImage(await readImageFile(file)); }
    catch (e) { onNotify(e instanceof Error ? e.message : 'Lecture du croquis impossible.'); }
  };

  const stopGeneration = () => {
    requestControllerRef.current?.abort();
  };

  const reviewMechanicalProject = async (project: MechaProject, query: string, signal: AbortSignal) => {
    const agentIds: SiSparkAgentId[] = ['cinematique', 'liaisons', 'auditeur'];
    const reports: AgentStructuredOutput[] = [];
    setSpecialistReports([]);
    setStage('Revue par agents spécialisés');
    setRequestState('validating');
    onLog('COPILOTE', 'info', '[SI-Spark] Revue locale déterministe : cinématique ISO, liaisons/hyperstatisme, puis audit SysML.');

    for (const agentId of agentIds) {
      if (signal.aborted) throw new DOMException('Revue interrompue.', 'AbortError');
      const result = await runAgentPipeline({
        input: {
          userInput: `Revue du schéma généré. Demande initiale : ${query.slice(0, 3000)}`,
          forcedAgentId: agentId,
          preferLiveGemini: false,
          timeoutMs: 10_000,
          maxRetries: 0,
          useCache: false,
        },
        project,
        geminiConfig,
        signal,
      });
      if (result.ok && result.output) {
        reports.push(result.output);
        setSpecialistReports([...reports]);
        onLog('COPILOTE', 'success', `[SI-Spark/${agentId}] ${result.output.summary}`);
      } else if (result.cancelled || signal.aborted) {
        throw new DOMException('Revue interrompue.', 'AbortError');
      } else {
        onLog('COPILOTE', 'warn', `[SI-Spark/${agentId}] Revue indisponible : ${result.error ?? 'erreur inconnue'}`);
      }
    }
    return reports;
  };

  const generate = async (text = prompt) => {
    const query = text.trim();
    if ((!query && !image) || busy) return;
    if (provider === 'local' && !query && image) {
      setError('Le mode local ne peut pas interpréter les pixels. Ajoutez une description textuelle du plan, ou choisissez un fournisseur vision configuré.');
      return;
    }
    setBusy(true);
    setRequestState(provider === 'local' ? 'local' : 'routing');
    setStage(provider === 'local' ? 'Génération locale déterministe' : 'Analyse de la demande');
    setPreviewTab('overview');
    const requestController = new AbortController();
    requestControllerRef.current = requestController;
    const generationTimeout = window.setTimeout(() => requestController.abort(), 27_000);
    setError('');
    setArtifact(null);
    setEnvelope(null);
    setSpecialistReports([]);
    setConversation((items) => [...items, { role: 'user', text: query || 'Analyser le croquis joint.' }]);
    let aiEnvelope: SparkEnvelope | null = null;
    let aiProvider = '';
    let aiError = '';
    if (provider === 'local') {
      aiError = 'Mode local déterministe sélectionné : aucun appel réseau ni analyse d’image par IA.';
      onLog('SYSTEM', 'info', `[SI-Spark] ${aiError}`);
    } else {
      try {
        const result = await generateQwenSparkEnvelope({
          prompt: query || 'Analyse ce croquis et propose un modèle d’ingénierie.',
          target,
          model: imageModel,
          provider: model === 'gemini' ? undefined : provider,
          imageDataUrl: image?.dataUrl,
          signal: requestController.signal,
          onStage: (s) => {
            setStage(({ analysis: 'Analyse de la demande', generation: 'Génération JSON', validation: 'Validation Zod', repair: 'Auto-réparation' })[s] as Stage);
            const requestStateByStage: Record<'analysis' | 'generation' | 'validation' | 'repair', RequestState> = {
              analysis: 'routing', generation: 'routing', validation: 'validating', repair: 'repairing',
            };
            setRequestState(requestStateByStage[s]);
          },
        });
        aiEnvelope = result.envelope;
        aiProvider = `${result.provider} · ${result.model}`;
        setEnvelope(result.envelope);
        onLog('COPILOTE', 'success', `[SI-Spark/Qwen] ${result.model} · ${result.latencyMs} ms · JSON validé Zod`);
      } catch (e) {
        if (requestController.signal.aborted) {
          const message = 'Génération interrompue. Vous pouvez relancer la demande.';
          setError(message);
          setStage('Interrompu');
          setRequestState('aborted');
          setConversation((items) => [...items, { role: 'assistant', text: message }]);
          onLog('SYSTEM', 'warn', '[SI-Spark] Requête annulée par l’utilisateur ou par la limite alignée à 27 s.');
          window.clearTimeout(generationTimeout);
          requestControllerRef.current = null;
          setBusy(false);
          return;
        }
        aiError = e instanceof Error ? e.message : 'Moteur IA indisponible.';
        setError(`Échec du fournisseur « ${provider} » : ${aiError}. Le résultat local reste déterministe, pas une réponse IA. Réessayez ou choisissez un autre fournisseur.`);
        onLog('SYSTEM', 'warn', `[SI-Spark/Qwen] ${aiError}; génération locale déterministe utilisée.`);
      }
    }
    if (!aiEnvelope && image && !query) {
      const message = aiError
        ? `Aucun schéma n’a été produit : l’image n’a pas été analysée par un fournisseur vision. ${aiError} Ajoutez une description textuelle, ou configurez une clé BYOK / serveur puis réessayez.`
        : 'Aucun schéma n’a été produit : l’image seule ne permet pas au moteur local de lire les pixels. Ajoutez une description textuelle ou activez un fournisseur vision.';
      setError(message);
      setRequestState('error');
      setConversation((items) => [...items, { role: 'assistant', text: message }]);
      onLog('SYSTEM', 'warn', `[SI-Spark] ${message}`);
      window.clearTimeout(generationTimeout);
      requestControllerRef.current = null;
      setBusy(false);
      return;
    }

    setRequestState(aiEnvelope ? 'rendering' : 'local');

    try {
      const resolved = target === 'auto'
        ? (/(backend|microservice|architecture|service|cluster|système distribué|plateforme|application web)/i.test(query) ? 'systemDesign' : 'kinematics')
        : target;
      if (aiEnvelope?.type === 'systemDesign') {
        const blueprint = normalizeRemoteSystemDesign(aiEnvelope.data, query);
        setArtifact({ kind: 'architecture', blueprint });
        setEnvelope({ ...aiEnvelope, data: blueprint });
        setConversation((items) => [...items, {
          role: 'assistant',
          text: `Architecture système structurée reçue de ${aiProvider}, prête à être revue et ajustée dans l’atelier.`,
        }]);
        onNotify(`Architecture IA réelle reçue de ${aiProvider}.`);
      } else if (aiEnvelope && ['kinematics', 'sysml', 'cad3d'].includes(aiEnvelope.type)) {
        const project = auditSiSparkProject(normalizeSparkResponse(aiEnvelope.data as RawSparkResponse, query));
        project.sourceSummary = `Généré par ${aiProvider} · Prompt : ${query}`;
        await reviewMechanicalProject(project, query, requestController.signal);
        project.subtitle = `SI-Spark · ${aiEnvelope.type} · données IA validées`;
        setArtifact({ kind: 'mechanism', project });
        setEnvelope({ ...aiEnvelope, data: project });
        setConversation((items) => [...items, {
          role: 'assistant',
          text: `Mécanisme structuré reçu de ${aiProvider}, converti en projet atelier. ${project.ambiguities.filter((flag) => !flag.resolved).length} point(s) de revue déterministe sont affichés dans Structure; validation humaine requise avant toute approbation technique.`,
        }]);
        onNotify(`Mécanisme IA réel reçu de ${aiProvider}.`);
      } else if (aiEnvelope) {
        setArtifact({ kind: 'json', data: aiEnvelope.data });
        setEnvelope(aiEnvelope);
        setConversation((items) => [...items, {
          role: 'assistant',
          text: `Résultat JSON validé par ${aiProvider}. Consultez-le et téléchargez-le.`,
        }]);
        onNotify(`Résultat IA réel reçu de ${aiProvider} et validé.`);
      } else {
        setStage('Génération locale déterministe');
        const localOnlyConfig = { ...geminiConfig, apiKey: '' };
        // The local deterministic engine has no image understanding. Only a successfully
        // validated remote envelope may claim to have interpreted the attached pixels.
        const localImage = null;
        let mechanicalReviewNote = '';
        if (resolved === 'systemDesign') {
          const generated = await runSparkMission2SystemDesign({ prompt: query, image: localImage, geminiConfig: localOnlyConfig, onLog });
          setArtifact({ kind: 'architecture', blueprint: generated.blueprint });
          setEnvelope({ type: 'systemDesign', summary: generated.summary, data: generated.blueprint });
        } else if (resolved === 'kinematics' || resolved === 'sysml' || resolved === 'cad3d') {
          const generated = await runSparkMission1Mechanical({
            prompt: query || 'Modèle mécanique dérivé du croquis joint.', image: localImage,
            options: { level: 'cpge', preferIsostatic: true }, generateRasterImage: false, geminiConfig: localOnlyConfig, onLog,
          });
          const auditedProject = auditSiSparkProject(generated.project);
          await reviewMechanicalProject(auditedProject, query, requestController.signal);
          mechanicalReviewNote = ` ${auditedProject.ambiguities.filter((flag) => !flag.resolved).length} point(s) de revue déterministe sont affichés dans Structure; validation humaine requise.`;
          setArtifact({ kind: 'mechanism', project: auditedProject });
          setEnvelope({
            type: resolved === 'sysml' ? 'sysml' : resolved,
            summary: generated.summary,
            data: auditedProject,
          });
        } else {
          const data = { note: 'Aucun fournisseur IA configuré. Le résultat reste éditable après configuration du routeur.', prompt: query };
          setArtifact({ kind: 'json', data });
          setEnvelope({ type: 'systemDesign', summary: String(data.note), data });
        }
        const fallbackNote = image ? ' Le croquis joint n’a pas été analysé : ce résultat local est basé uniquement sur le texte, jamais sur les pixels.' : '';
        const providerNote = provider === 'local'
          ? ' Mode local choisi explicitement : aucun fournisseur distant n’a été appelé.'
          : aiError
            ? ` Aucun fournisseur distant n’a répondu (${aiError.slice(0, 220)}). Le résultat est un gabarit local déterministe, pas une réponse IA.`
            : ' Aucun fournisseur distant n’a été sélectionné.';
        setConversation((items) => [...items, {
          role: 'assistant',
          text: `Mode de synthèse locale activé : un modèle d’ingénierie éditable a été préparé à partir de votre demande.${providerNote}${mechanicalReviewNote}${fallbackNote}`,
        }]);
        onNotify(`Modèle local éditable prêt.${fallbackNote}`);
      }
      setStage('Terminé');
      setRequestState('done');
    } catch (e) {
      const cancelled = requestController.signal.aborted;
      const message = cancelled
        ? 'Génération ou revue interrompue. Vous pouvez relancer la demande.'
        : e instanceof Error ? e.message : 'La génération a échoué.';
      setRequestState(cancelled ? 'aborted' : 'error');
      if (cancelled) setStage('Interrompu');
      setError(message);
      setConversation((items) => [...items, { role: 'assistant', text: message }]);
    } finally {
      window.clearTimeout(generationTimeout);
      requestControllerRef.current = null;
      setBusy(false);
    }
  };

  const artifactJson = artifact?.kind === 'mechanism' ? artifact.project : artifact?.kind === 'architecture' ? artifact.blueprint : artifact?.data;
  const apply = () => {
    if (!artifact) return;
    if (artifact.kind === 'mechanism') {
      onOpenMechInEditor(artifact.project, target === 'sysml' ? 'sysml-home' : 'kinematics', true);
    } else if (artifact.kind === 'architecture') {
      try { window.localStorage.setItem('mecha_core_sd_blueprint_v1', JSON.stringify(artifact.blueprint)); } catch { /* storage may be disabled */ }
      onOpenSystemDesign(artifact.blueprint, 'flow2d');
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('si:load-sd-blueprint', { detail: { blueprint: artifact.blueprint, dim: 'flow2d' } })), 120);
    }
    onNotify('Résultat transmis à l’atelier SI-Studio.');
  };
  const exportResult = () => {
    if (!artifactJson) return;
    let content = prettyJson(artifactJson);
    let mime = 'application/json';
    let extension = 'json';
    if (artifact?.kind === 'mechanism') {
      content = renderEngineeringBlueprintSvg(artifact.project);
      mime = 'image/svg+xml';
      extension = 'svg';
    }
    const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
    const a = document.createElement('a'); a.href = url; a.download = `si-spark-resultat.${extension}`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const chooseQuickTool = (tool: (typeof QUICK_TOOLS)[number]) => {
    setSelectedQuickTool(tool.id);
    setTarget(tool.target);
    if (tool.id === 'image') {
      fileRef.current?.click();
      return;
    }
    if (tool.prompt) {
      setPrompt((current) => current.trim() ? current : tool.prompt);
      window.setTimeout(() => promptRef.current?.focus(), 0);
    }
  };

  return (
    <main className={`spark-innovation-workbench mx-auto w-full max-w-[1500px] px-3 pb-8 text-white sm:px-6 ${artifact ? 'min-h-[calc(100vh-112px)]' : 'flex min-h-[calc(100vh-112px)] flex-col justify-center'}`}>
      {settingsOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="spark-keys-title" className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-emerald-300/25 bg-[#07100f] shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div><p className="font-mono text-[9px] uppercase tracking-[.2em] text-emerald-300">SI-SPARK · ROUTEUR</p><h2 id="spark-keys-title" className="mt-1 text-base font-bold text-white">Clés Hugging Face &amp; API</h2></div>
              <button type="button" onClick={() => setSettingsOpen(false)} aria-label="Fermer les paramètres de clés" className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"><X size={17} /></button>
            </header>
            <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
              <p className="mb-4 rounded-xl border border-amber-300/15 bg-amber-300/[.04] p-3 text-[11px] leading-relaxed text-amber-100/80">Les clés BYOK sont chiffrées dans le coffre de session du navigateur et transmises au serveur uniquement pour la requête choisie. Pour un déploiement d’équipe, préférez les variables serveur. N’utilisez pas de secret dans une variable <code>VITE_*</code> : elle serait exposée au navigateur.</p>
              <React.Suspense fallback={<div className="flex min-h-40 items-center justify-center text-sm text-white/60">Chargement du coffre API…</div>}><FreeLlmRouterPanel onNotify={onNotify} /></React.Suspense>
            </div>
          </section>
        </div>
      )}
      {!artifact ? (
        <section className="spark-chat-home mx-auto flex w-full max-w-5xl flex-col justify-center">
          <header className="mb-7 flex flex-col items-center text-center">
            <div className="mb-4 flex h-[4.25rem] w-[4.25rem] items-center justify-center rounded-[1.35rem] border border-white/15 bg-gradient-to-br from-white/10 to-white/[.025] p-3 shadow-[0_16px_48px_rgba(0,0,0,.35)]">
              <img src="/si-studio-premium-mark.png" alt="Emblème SI Studio" className="h-full w-full object-contain drop-shadow-[0_0_18px_rgba(16,185,129,.2)]" />
            </div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-1 font-mono text-[9px] font-semibold uppercase tracking-[.2em] text-white/55">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.8)]" />
              Premium engineering workspace
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">Que concevons-nous aujourd’hui&nbsp;?</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/55">Décrivez un système, une architecture ou un mécanisme. SI-Spark structure votre demande et prépare un résultat vérifiable.</p>
          </header>

          {conversation.length > 0 && (
            <div aria-live="polite" className="mb-4 max-h-56 space-y-3 overflow-y-auto rounded-2xl border border-white/10 bg-black/20 p-4">
              {conversation.map((entry, index) => (
                <div key={`${index}-${entry.role}`} className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 ${entry.role === 'user' ? 'ml-auto bg-white/[.09] text-white' : 'border border-emerald-300/10 bg-emerald-950/30 text-emerald-50/90'}`}>
                  <div className="mb-1 text-[9px] font-semibold uppercase tracking-[.18em] text-white/40">{entry.role === 'user' ? 'Vous' : 'SI-Spark'}</div>
                  {entry.text}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); void generate(); }} className="spark-chat-composer rounded-[1.65rem] border border-white/[.13] bg-[#292a2d]/95 p-3 shadow-[0_24px_70px_rgba(0,0,0,.38)] backdrop-blur-2xl sm:p-4">
            <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
              <span className="mr-auto inline-flex items-center gap-2 text-[11px] font-medium text-white/50">
                <Sparkles size={14} className="text-emerald-300" />
                SI-Spark · Atelier de conception
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/25 bg-emerald-400/[.06] px-2 py-0.5 text-[9px] text-emerald-200/80" title="SI-Spark utilise la clé serveur Vercel (GEMINI_API_KEY / ARENA_API_KEY). Aucune clé navigateur requise — la génération fonctionne directement.">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2BFF88] shadow-[0_0_8px_#2BFF88]" /> clé serveur
                </span>
              </span>
              <select aria-label="Fournisseur IA" value={provider} onChange={(e) => {
                const nextProvider = e.target.value as SparkQwenProvider;
                setProvider(nextProvider);
                if (nextProvider === 'ollama') setModel('ollama');
                else if (model === 'ollama' || model === 'gemini') setModel('qwen-coder');
              }} className="max-w-[175px] rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-[10px] text-white/75 outline-none focus:border-emerald-300/40">
                <option value="auto">Auto · Smart Router</option>
                <option value="arena">Arena · coding-router-preview (peut être payant)</option>
                <option value="huggingface">Hugging Face Inference</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Ollama · passerelle privée</option>
                <option value="local">Local déterministe · sans clé</option>
              </select>
              <select aria-label="Modèle IA" value={provider === 'auto' ? 'auto' : provider === 'local' ? 'local' : provider === 'arena' ? 'arena' : model} disabled={provider === 'auto' || provider === 'local' || provider === 'arena'} title={provider === 'auto' ? 'Le Smart Router choisit le modèle configuré et disponible.' : provider === 'local' ? 'Le moteur déterministe local n’utilise pas de modèle IA.' : provider === 'arena' ? 'Arena utilise coding-router-preview; son coût dépend du workspace.' : 'Modèle envoyé uniquement au fournisseur choisi.'} onChange={(e) => {
                const nextModel = e.target.value as SparkQwenModel;
                setModel(nextModel);
                if (nextModel === 'ollama') setProvider('ollama');
                else if (provider === 'ollama') setProvider('openrouter');
                else if (nextModel === 'gemini') setProvider('auto');
              }} className="max-w-[195px] rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-[10px] text-white/75 outline-none focus:border-emerald-300/40 disabled:cursor-not-allowed disabled:opacity-55">
                <option value="auto">Modèle · Smart Router</option>
                <option value="local">Aucun modèle · synthèse déterministe</option>
                <option value="arena">Arena coding-router-preview</option>
                {MODELS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <button type="button" onClick={() => setSettingsOpen(true)} title="Clés HF & API" aria-label="Ouvrir les clés Hugging Face et API" aria-expanded={settingsOpen} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300/25 bg-emerald-400/[.06] px-2.5 py-1.5 text-[10px] text-emerald-100/80 transition hover:border-emerald-200/50 hover:text-white"><KeyRound size={13} /><span>Clés HF &amp; API</span><Settings2 size={13} /></button>
            </div>

            <textarea
              ref={promptRef}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onPaste={(e) => {
                const pastedImage = Array.from(e.clipboardData.files).find((file) => file.type.startsWith('image/'));
                if (pastedImage) void handleImage(pastedImage);
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void generate(); } }}
              rows={3}
              placeholder="Assignez une tâche ou demandez quelque chose à SI-Spark…"
              aria-label="Consigne pour SI-Spark"
              className="min-h-[94px] w-full resize-y bg-transparent px-3 py-2 text-[15px] leading-6 text-white outline-none placeholder:text-white/35"
            />

            {image && (
              <div className="mx-2 mb-2 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-2">
                <img src={image.dataUrl} alt="Aperçu du croquis joint" className="h-10 w-10 rounded-lg object-cover" />
                <span className="max-w-48 truncate text-xs text-white/75">{image.name}</span>
                <button type="button" onClick={() => setImage(null)} aria-label="Retirer l’image jointe" className="rounded-md p-1 text-white/55 hover:text-white"><X size={14} /></button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[.08] px-1 pt-3">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void handleImage(e.target.files?.[0]); e.currentTarget.value = ''; }} />
              <button type="button" onClick={() => fileRef.current?.click()} aria-label="Ajouter une image ou un plan 2D" title="Ajouter une image ou un plan 2D · PNG, JPG ou WebP · collage Ctrl+V" className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-white/10 px-3 text-[10px] text-white/65 transition hover:border-white/25 hover:bg-white/[.06] hover:text-white"><ImagePlus size={15} /><span>Image / plan 2D</span></button>
              <span className="h-5 w-px bg-white/10" aria-hidden="true" />
              <label className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/15 px-3 py-2 text-[10px] text-white/60">
                <SlidersHorizontal size={13} />
                <span className="sr-only">Cible de génération</span>
                <select aria-label="Cible de génération" value={target} onChange={(e) => setTarget(e.target.value as SparkTarget)} className="max-w-[165px] bg-transparent text-white/75 outline-none">
                  {TARGETS.map((item) => <option key={item.id} value={item.id} className="bg-[#202124]">{item.label}</option>)}
                </select>
              </label>
              <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] text-white/45" aria-live="polite">
                <span className={`h-1.5 w-1.5 rounded-full ${provider !== 'local' && providerStatus?.configuredCount && providerStatus.apiReachable ? 'bg-emerald-400' : 'bg-amber-300'}`} />
                {provider === 'local'
                  ? 'Local déterministe · sans clé / sans réseau'
                  : providerStatus?.apiReachable
                    ? providerStatus.configuredCount ? `${providerStatus.configuredCount} fournisseur(s) configuré(s) · non testé` : 'Aucune clé distante · local disponible'
                    : providerStatus ? 'Statut serveur indisponible · local disponible' : 'Vérification du statut…'}
              </span>
              <button data-guide-id="guide-spark-generate" disabled={busy || (!prompt.trim() && !image)} type="submit" aria-label={error ? 'Réessayer la génération' : 'Envoyer la consigne'} title={error ? 'Réessayer SI-Spark · Entrée' : 'Lancer SI-Spark · Entrée'} className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#191a1d] shadow-[0_3px_14px_rgba(0,0,0,.25)] transition hover:scale-[1.04] hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-35">
                {busy ? <LoaderCircle className="animate-spin" size={17} /> : <ArrowUp size={19} strokeWidth={2.3} />}
              </button>
            </div>

            {busy && <div role="status" data-request-state={requestState} className="mt-3 flex flex-wrap items-center gap-2 px-2 text-xs text-emerald-100/80"><Activity size={14} className="animate-pulse" />{stage} · {elapsedSeconds}s<span className="text-white/35">{stage === 'Génération locale déterministe' ? 'Calcul local déterministe, sans appel LLM.' : 'La requête distante est limitée à 27 s (fonction Vercel : 30 s).'}</span>{stage !== 'Génération locale déterministe' && <button type="button" onClick={stopGeneration} className="ml-auto rounded-lg border border-rose-300/25 px-2.5 py-1 text-[10px] text-rose-100 hover:border-rose-200/60" aria-label="Arrêter la génération distante">Arrêter</button>}</div>}
            {error && <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 px-2 text-sm text-rose-200"><p className="min-w-0 flex-1">{error}</p><button type="button" onClick={() => void generate()} disabled={busy} className="rounded-md border border-white/20 px-2.5 py-1 text-[10px] text-white/85 disabled:opacity-50">Réessayer</button><button type="button" onClick={() => { setProvider(provider === 'arena' ? 'auto' : 'openrouter'); setModel('qwen-coder'); }} className="rounded-md border border-emerald-200/25 px-2.5 py-1 text-[10px] text-emerald-100">Changer de fournisseur</button></div>}
          </form>

          <nav aria-label="Outils de création rapide" className="mt-5 flex flex-wrap justify-center gap-2.5">
            {QUICK_TOOLS.map((tool) => {
              const Icon = tool.id === 'slides' ? Presentation : tool.id === 'image' ? ImagePlus : tool.id === 'video' ? Video : tool.id === 'webpage' ? Globe2 : BookOpen;
              const active = selectedQuickTool === tool.id;
              return (
                <button key={tool.id} type="button" onClick={() => chooseQuickTool(tool)} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm transition ${active ? 'border-emerald-300/45 bg-emerald-400/10 text-emerald-100' : 'border-white/[.1] bg-[#202124]/65 text-white/70 hover:border-white/25 hover:bg-white/[.06] hover:text-white'}`}>
                  <Icon size={15} className="opacity-75" />{tool.label}
                </button>
              );
            })}
          </nav>
          <p className="mt-5 text-center text-[10px] text-white/45">Slides, Video, Webpage et Playbook préparent des consignes textuelles : aucun diaporama, site Web, image ou vidéo n’est rendu par ces boutons. Image / plan joint sert à l’analyse visuelle distante (PNG, JPG, WebP) ; le mode local ne lit pas les pixels.</p>
        </section>
      ) : (
        <section className="grid min-h-[72vh] gap-4 lg:grid-cols-[minmax(280px,35fr)_minmax(0,65fr)]">
          <aside
            className="spark-chat-platform flex min-h-[540px] flex-col rounded-3xl border border-emerald-300/30 p-4 backdrop-blur-[18px]"
            style={{
              backgroundImage: "linear-gradient(180deg, rgba(2, 12, 9, .58), rgba(2, 12, 9, .78)), url('/si-spark-chat-background.jpg')",
              backgroundPosition: 'center 48%',
              backgroundSize: 'cover',
            }}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200/35 bg-black/50 p-1 shadow-[0_0_18px_rgba(16,185,129,.18)]">
                  <img src="/si-studio-premium-mark.png" alt="" aria-hidden="true" className="h-full w-full object-contain drop-shadow-[0_0_5px_rgba(226,232,240,.3)]" />
                </span>
                <span className="min-w-0">
                  <h2 className="font-display text-sm font-bold tracking-wide text-white">Chat Platform</h2>
                  <span className="font-mono text-[8px] font-semibold uppercase tracking-[.16em] text-emerald-100/70">SI-Spark · Premium workspace</span>
                </span>
              </div>
              <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                <label className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/30 px-2 py-1.5 text-[10px] text-white/75" title="Choisir le moteur de génération">
                  <span className="sr-only">Moteur IA actif</span>
                  <select aria-label="Moteur IA actif" value={model === 'gemini' ? 'gemini' : provider} onChange={(event) => {
                    const value = event.target.value as SparkQwenProvider | 'gemini';
                    if (value === 'gemini') setModel('gemini');
                    else { setModel('qwen-coder'); setProvider(value); }
                  }} className="max-w-[min(150px,38vw)] bg-transparent text-white/85 outline-none">
                    <option value="auto" className="bg-[#07100f]">Auto · Smart Router</option>
                    <option value="arena" className="bg-[#07100f]">Arena · coding-router-preview (peut être payant)</option>
                    <option value="huggingface" className="bg-[#07100f]">Hugging Face Router</option>
                    <option value="openrouter" className="bg-[#07100f]">OpenRouter</option>
                    <option value="ollama" className="bg-[#07100f]">Ollama · privé</option>
                    <option value="gemini" className="bg-[#07100f]">Google Gemini</option>
                  </select>
                </label>
                <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Clés HF et API" title="Configurer Hugging Face et les clés API" className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300/25 bg-black/30 px-2.5 py-2 text-[10px] font-semibold text-emerald-100/90 transition hover:border-emerald-200/60 hover:bg-emerald-950/70"><KeyRound size={13} /><span className="hidden sm:inline">Clés HF &amp; API</span></button>
                <button type="button" onClick={() => { setArtifact(null); setEnvelope(null); setError(''); setConversation([]); setPrompt(''); setImage(null); setSelectedQuickTool(null); }} className="rounded-lg border border-white/20 bg-black/30 px-3 py-2 text-xs font-semibold text-white/85 transition hover:border-emerald-200/60 hover:bg-emerald-950/70">Nouveau</button>
              </div>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto">{conversation.map((entry, i) => <div key={`${i}-${entry.role}`} className={`rounded-2xl p-3 text-sm ${entry.role === 'user' ? 'ml-5 bg-white/10' : 'mr-3 border border-emerald-300/15 bg-emerald-950/30 text-emerald-50/90'}`}><div className="mb-1 text-[10px] uppercase tracking-widest text-emerald-300/70">{entry.role === 'user' ? 'Vous' : 'SI-Spark'}</div>{entry.text}</div>)}{busy && <div className="space-y-2 rounded-2xl border border-emerald-300/20 bg-black/20 p-3 text-xs">{['Analyse de la demande', 'Génération JSON', 'Validation Zod'].map((s) => <div key={s} className={`flex items-center gap-2 ${stage === s ? 'text-emerald-200' : 'text-white/40'}`}>{stage === s ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}{s}</div>)}</div>}</div>
            <form onSubmit={(e) => { e.preventDefault(); void generate(); }} className="mt-4 rounded-2xl border border-white/15 bg-black/25 p-2">
              <textarea aria-label="Affiner le résultat" value={prompt} onChange={(e) => setPrompt(e.target.value)} onPaste={(e) => { const pastedImage = Array.from(e.clipboardData.files).find((file) => file.type.startsWith('image/')); if (pastedImage) void handleImage(pastedImage); }} rows={2} placeholder="Affiner le résultat…" className="w-full resize-none bg-transparent p-2 text-sm outline-none placeholder:text-white/40" />
              {image && <div className="mx-2 mb-2 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 p-1.5"><img src={image.dataUrl} alt="Aperçu de l’image jointe" className="h-8 w-8 rounded object-cover" /><span className="max-w-36 truncate text-[10px] text-white/70">{image.name}</span><button type="button" onClick={() => setImage(null)} aria-label="Retirer l’image" className="p-1 text-white/55 hover:text-white"><X size={13} /></button></div>}
              <div className="flex items-center justify-between gap-2 border-t border-white/[.08] px-1 pt-2">
                <><input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { void handleImage(event.target.files?.[0]); event.currentTarget.value = ''; }} /><button type="button" onClick={() => fileRef.current?.click()} title="Joindre une image ou un plan · PNG, JPG, WebP" className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1.5 text-[10px] text-white/65 hover:border-emerald-200/40 hover:text-white"><ImagePlus size={13} />Image / plan</button></>
                <button disabled={busy || (!prompt.trim() && !image)} className="flex items-center gap-1 rounded-xl bg-emerald-400 px-3 py-2 text-xs font-bold text-black disabled:opacity-50"><ArrowUp size={14} /> Itérer</button>
              </div>
            </form>
          </aside>
          <article className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-emerald-300/25 bg-[rgba(3,14,10,.56)] backdrop-blur-[18px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 p-4"><div><div className="text-[10px] uppercase tracking-[.2em] text-emerald-300/70">Aperçu résultat · {envelope?.type ?? 'ingénierie'}</div><h2 className="mt-1 text-lg font-bold">{artifact.kind === 'mechanism' ? artifact.project.name : artifact.kind === 'architecture' ? artifact.blueprint.name : 'Modèle généré'}</h2></div><button type="button" onClick={exportResult} className="rounded-xl border border-white/15 px-3 py-2 text-xs hover:border-emerald-300/40">Exporter</button></div>
            <nav aria-label="Vues du résultat SI-Spark" className="flex flex-wrap gap-1.5 border-b border-white/10 px-4 py-3">
              {([{ id: 'overview', label: artifact.kind === 'mechanism' ? 'Schéma cinématique ISO' : 'Aperçu' }, { id: 'structure', label: artifact.kind === 'mechanism' ? 'Graphe des liaisons' : 'Structure' }, { id: 'data', label: 'JSON / Code' }] as const).map((tab) => <button key={tab.id} type="button" onClick={() => setPreviewTab(tab.id)} aria-pressed={previewTab === tab.id} className={`rounded-lg border px-3 py-2 text-[11px] font-semibold transition ${previewTab === tab.id ? 'border-emerald-300/35 bg-emerald-400/10 text-emerald-100' : 'border-white/10 text-white/55 hover:border-white/25 hover:text-white/85'}`}>{tab.label}</button>)}
            </nav>
            {previewTab === 'data' ? <pre className="m-4 max-h-[65vh] flex-1 overflow-auto rounded-2xl bg-black/45 p-4 text-xs text-emerald-100">{prettyJson(envelope ?? artifactJson)}</pre> : previewTab === 'structure' ? (
              <div className="flex-1 overflow-auto p-4">
                {artifact.kind === 'mechanism' ? <div className="space-y-4">
                  {specialistReports.length > 0 && <section className="rounded-xl border border-emerald-300/20 bg-emerald-950/15 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-bold text-emerald-100">Chaîne de revue · agents spécialisés</h3><span className="font-mono text-[9px] uppercase tracking-wider text-emerald-100/50">Analytique locale · sans appel IA additionnel</span></div><ol className="mt-3 space-y-2">{specialistReports.map((report, index) => <li key={report.agentId} className="rounded-lg border border-white/[.06] bg-black/15 p-2.5"><div className="flex items-center gap-2"><span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-400/10 font-mono text-[10px] text-emerald-200">{index + 1}</span><strong className="text-xs text-white/85">{report.agentName}</strong><span className="ml-auto font-mono text-[9px] text-white/35">{Math.round(report.confidence * 100)} %</span></div><p className="mt-1 text-[11px] leading-5 text-white/65">{report.summary}</p>{report.findings.slice(0, 2).map((finding, findingIndex) => <p key={`${report.agentId}-${findingIndex}`} className="mt-1 text-[10px] leading-4 text-white/45">{finding.severity.toUpperCase()} · {finding.title}: {finding.detail}</p>)}</li>)}</ol><p className="mt-2 text-[10px] text-amber-100/60">Ces contrôles déterministes facilitent la revue; ils ne constituent ni une certification ISO ni une validation physique.</p></section>}
                  {artifact.project.ambiguities.length > 0 && <section className="rounded-xl border border-amber-300/25 bg-amber-950/15 p-3"><h3 className="mb-2 text-xs font-bold text-amber-100">Revue déterministe · décision humaine requise</h3><ul className="space-y-2">{artifact.project.ambiguities.map((flag) => <li key={flag.id} className="rounded-lg border border-white/[.06] bg-black/15 p-2"><div className="flex flex-wrap items-center gap-2"><span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${flag.severity === 'critical' ? 'bg-rose-400/15 text-rose-200' : flag.severity === 'warning' ? 'bg-amber-300/15 text-amber-100' : 'bg-sky-300/15 text-sky-100'}`}>{flag.resolved ? 'Résolu' : flag.severity}</span><strong className="text-xs text-white/85">{flag.title}</strong></div><p className="mt-1 text-[11px] leading-5 text-white/60">{flag.description}</p>{flag.targetIds.length > 0 && <p className="mt-1 font-mono text-[9px] text-white/40">Cibles : {flag.targetIds.join(', ')}</p>}</li>)}</ul><p className="mt-2 text-[10px] text-amber-100/65">Ce contrôle vérifie la cohérence des données, pas la validité physique du mécanisme.</p></section>}
                  <div className="grid gap-2 sm:grid-cols-3"><div className="rounded-xl border border-white/10 bg-black/20 p-3"><div className="text-[9px] uppercase tracking-wider text-white/45">Classes solides</div><div className="mt-1 text-xl font-bold text-emerald-200">{artifact.project.solids.length}</div></div><div className="rounded-xl border border-white/10 bg-black/20 p-3"><div className="text-[9px] uppercase tracking-wider text-white/45">Liaisons</div><div className="mt-1 text-xl font-bold text-emerald-200">{artifact.project.joints.length}</div></div><div className="rounded-xl border border-white/10 bg-black/20 p-3"><div className="text-[9px] uppercase tracking-wider text-white/45">Cycles estimés · γ = L − N + 1</div><div className="mt-1 text-xl font-bold text-emerald-200">{Math.max(0, artifact.project.joints.length - artifact.project.solids.length + 1)}</div></div></div>
                  <div className="grid gap-4 xl:grid-cols-2"><section className="rounded-xl border border-white/10 bg-black/20 p-3"><h3 className="mb-2 text-xs font-bold text-emerald-100">Solides / classes d’équivalence</h3><ul className="space-y-2">{artifact.project.solids.map((solid) => <li key={solid.id} className="flex items-start gap-2 rounded-lg bg-white/[.035] p-2 text-xs"><span className="shrink-0 rounded bg-emerald-400/10 px-1.5 py-0.5 font-mono text-emerald-200">{solid.id}</span><span><strong>{solid.name}</strong>{solid.role && <span className="block mt-0.5 text-white/50">{solid.role}</span>}</span>{solid.isGround && <span className="ml-auto text-[9px] uppercase tracking-wider text-amber-200">Bâti</span>}</li>)}</ul></section><section className="rounded-xl border border-white/10 bg-black/20 p-3"><h3 className="mb-2 text-xs font-bold text-emerald-100">Liaisons cinématiques</h3><ul className="space-y-2">{artifact.project.joints.map((joint) => <li key={joint.id} className="rounded-lg bg-white/[.035] p-2 text-xs"><div className="flex items-center gap-2"><span className="rounded bg-amber-300/10 px-1.5 py-0.5 font-mono text-amber-100">{joint.id}</span><strong>{joint.name}</strong></div><div className="mt-1 text-white/50">{joint.solid1} ↔ {joint.solid2} · {joint.type}</div></li>)}</ul></section></div>
                </div> : artifact.kind === 'architecture' ? <div className="grid gap-3 md:grid-cols-2"><section className="rounded-xl border border-white/10 bg-black/20 p-3"><h3 className="mb-2 text-xs font-bold text-emerald-100">Composants · {artifact.blueprint.nodes.length}</h3><ul className="space-y-2">{artifact.blueprint.nodes.map((node) => <li key={node.id} className="rounded-lg bg-white/[.035] p-2 text-xs"><strong>{node.label}</strong><span className="block text-white/50">{node.kind} · {node.tech}</span></li>)}</ul></section><section className="rounded-xl border border-white/10 bg-black/20 p-3"><h3 className="mb-2 text-xs font-bold text-emerald-100">Flux · {artifact.blueprint.edges.length}</h3><ul className="space-y-2">{artifact.blueprint.edges.map((edge) => <li key={edge.id} className="rounded-lg bg-white/[.035] p-2 text-xs">{edge.from} → {edge.to}<span className="block text-white/50">{edge.protocol} · {edge.label}</span></li>)}</ul></section></div> : <pre className="overflow-auto rounded-xl bg-black/30 p-4 text-xs text-emerald-100">{prettyJson(artifact.data)}</pre>}
              </div>
            ) : (
              <div className="flex-1 overflow-auto p-4">
                {artifact.kind === 'mechanism' ? <div className="overflow-hidden rounded-2xl border border-emerald-300/15 bg-[#06110d]/80"><img alt="Schéma cinématique généré" className="h-auto w-full" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderEngineeringBlueprintSvg(artifact.project))}`} /></div> : artifact.kind === 'architecture' ? (
                  <div className="spark-workflow-preview overflow-hidden rounded-2xl border border-white/10 bg-[#060b12]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
                      <div className="flex items-center gap-2 text-[10px] font-semibold text-white/70"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Architecture canvas <span className="font-mono text-white/35">{artifact.blueprint.nodes.length} nœuds · {artifact.blueprint.edges.length} flux</span></div>
                      <span className="font-mono text-[9px] uppercase tracking-[.14em] text-white/35">Glisser · relier · inspecter</span>
                    </div>
                    <React.Suspense fallback={<div className="flex h-[470px] items-center justify-center text-xs text-white/45">Préparation du canvas d’architecture…</div>}>
                      <SystemDesignVisualStudio
                        blueprint={artifact.blueprint}
                        compact
                        onChangeBlueprint={(updater) => setArtifact((previous) => previous?.kind === 'architecture' ? { ...previous, blueprint: updater(previous.blueprint) } : previous)}
                        onNotify={onNotify}
                      />
                    </React.Suspense>
                  </div>
                ) : <pre className="whitespace-pre-wrap text-sm text-emerald-50">{prettyJson(artifact.data)}</pre>}
                <p className="mt-4 text-sm leading-relaxed text-white/75">{envelope?.summary ?? 'Résultat local calculé avec validation des modèles SI-Studio.'}</p>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 p-4">
              {artifact.kind === 'json' && <span className="mr-auto text-[11px] text-amber-100/75">JSON généré/exportable; conversion automatique vers l’éditeur non prise en charge pour ce format.</span>}
              <button type="button" onClick={() => { setArtifact(null); setEnvelope(null); setPrompt(''); setImage(null); setConversation([]); setSelectedQuickTool(null); }} className="rounded-xl border border-white/15 px-4 py-2 text-xs text-white/75">Nouvelle conversation</button>
              <button type="button" onClick={apply} disabled={artifact.kind === 'json'} title={artifact.kind === 'json' ? 'Ce résultat JSON n’est pas encore convertible en projet SI-Studio.' : undefined} className="rounded-xl bg-gradient-to-r from-emerald-400 to-amber-300 px-4 py-2 text-xs font-black text-[#04110b] disabled:cursor-not-allowed disabled:opacity-50">{artifact.kind === 'json' ? 'JSON exportable' : 'Appliquer à l’Atelier'}</button>
            </div>
          </article>
        </section>
      )}
    </main>
  );
};
