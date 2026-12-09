import React, { useEffect, useRef, useState } from 'react';
import { Activity, ArrowUp, Check, Code2, ImagePlus, LoaderCircle, Settings2, Sparkles, X } from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type { SystemDesignBlueprint } from '../types/systemDesign';
import type { TelemetryEmitter } from '../engine/geminiOrchestrator';
import { readImageFile, runSparkMission1Mechanical, runSparkMission2SystemDesign, renderEngineeringBlueprintSvg, type UploadedImageInput } from '../engine/sparkMultimodalEngine';
import { generateQwenSparkEnvelope, type SparkEnvelope, type SparkQwenModel, type SparkQwenProvider, type SparkTarget } from '../engines/ai/qwenSparkEngine';

type Stage = 'Analyse de la demande' | 'Génération JSON' | 'Validation Zod' | 'Auto-réparation' | 'Génération locale déterministe' | 'Terminé';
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

function prettyJson(value: unknown) {
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

export const SiSparkPromptWorkbench: React.FC<Props> = ({ geminiConfig, initialPrompt = '', onOpenMechInEditor, onOpenSystemDesign, onLog, onNotify }) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [target, setTarget] = useState<SparkTarget>('auto');
  const [model, setModel] = useState<SparkQwenModel>('qwen-coder');
  const [provider, setProvider] = useState<SparkQwenProvider>('openrouter');
  const [image, setImage] = useState<UploadedImageInput | null>(null);
  const [artifact, setArtifact] = useState<WorkbenchArtifact | null>(null);
  const [envelope, setEnvelope] = useState<SparkEnvelope | null>(null);
  const [stage, setStage] = useState<Stage>('Analyse de la demande');
  const [busy, setBusy] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState('');
  const [showJson, setShowJson] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [providerStatus, setProviderStatus] = useState<{ configuredCount: number; totalProviders: number } | null>(null);
  const [conversation, setConversation] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageModel = model === 'gemini' ? 'gemini' : image && model !== 'ollama' ? 'qwen-vl' : model;

  useEffect(() => { if (initialPrompt.trim()) setPrompt(initialPrompt); }, [initialPrompt]);
  useEffect(() => {
    if (!busy) { setElapsedSeconds(0); return; }
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/llm/providers', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('provider status unavailable')))
      .then((status) => setProviderStatus({
        configuredCount: Number(status.configuredCount) || 0,
        totalProviders: Number(status.totalProviders) || 0,
      }))
      .catch(() => setProviderStatus({ configuredCount: 0, totalProviders: 0 }));
    return () => controller.abort();
  }, []);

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

  const generate = async (text = prompt) => {
    const query = text.trim();
    if ((!query && !image) || busy) return;
    setBusy(true);
    const requestController = new AbortController();
    const generationTimeout = window.setTimeout(() => requestController.abort(), 60_000);
    setError('');
    setArtifact(null);
    setEnvelope(null);
    setConversation((items) => [...items, { role: 'user', text: query || 'Analyser le croquis joint.' }]);
    let aiEnvelope: SparkEnvelope | null = null;
    let aiProvider = '';
    let aiError = '';
    try {
      const result = await generateQwenSparkEnvelope({
        prompt: query || 'Analyse ce croquis et propose un modèle d’ingénierie.',
        target,
        model: imageModel,
        provider: model === 'gemini' ? undefined : provider,
        imageDataUrl: image?.dataUrl,
        signal: requestController.signal,
        onStage: (s) => setStage(({ analysis: 'Analyse de la demande', generation: 'Génération JSON', validation: 'Validation Zod', repair: 'Auto-réparation' })[s] as Stage),
      });
      aiEnvelope = result.envelope;
      aiProvider = `${result.provider} · ${result.model}`;
      setEnvelope(result.envelope);
      onLog('COPILOTE', 'success', `[SI-Spark/Qwen] ${result.model} · ${result.latencyMs} ms · JSON validé Zod`);
    } catch (e) {
      aiError = e instanceof Error ? e.message : 'Moteur IA indisponible.';
      onLog('SYSTEM', 'warn', `[SI-Spark/Qwen] ${aiError}; génération locale déterministe utilisée.`);
    }

    try {
      const resolved = target === 'auto'
        ? (/(backend|microservice|architecture|service|cluster|système distribué|plateforme|application web)/i.test(query) ? 'systemDesign' : 'kinematics')
        : target;
      if (aiEnvelope) {
        // Show exactly the validated gateway response. Do not silently replace a successful
        // AI result with a second, unrelated local/Gemini generation.
        setArtifact({ kind: 'json', data: aiEnvelope.data });
        setEnvelope(aiEnvelope);
        setConversation((items) => [...items, {
          role: 'assistant',
          text: `Résultat JSON validé par ${aiProvider}. Consultez-le, téléchargez-le ou ajustez votre demande pour une nouvelle génération.`,
        }]);
        onNotify(`Résultat IA réel reçu de ${aiProvider} et validé.`);
      } else {
        setStage('Génération locale déterministe');
        const localOnlyConfig = { ...geminiConfig, apiKey: '' };
        if (resolved === 'systemDesign') {
          const generated = await runSparkMission2SystemDesign({ prompt: query, image, geminiConfig: localOnlyConfig, onLog });
          setArtifact({ kind: 'architecture', blueprint: generated.blueprint });
          setEnvelope({ type: 'systemDesign', summary: generated.summary, data: generated.blueprint });
        } else if (resolved === 'kinematics' || resolved === 'sysml' || resolved === 'cad3d') {
          const generated = await runSparkMission1Mechanical({
            prompt: query || 'Modèle mécanique dérivé du croquis joint.', image,
            options: { level: 'cpge', preferIsostatic: true }, generateRasterImage: false, geminiConfig: localOnlyConfig, onLog,
          });
          setArtifact({ kind: 'mechanism', project: generated.project });
          setEnvelope({
            type: resolved === 'sysml' ? 'sysml' : resolved,
            summary: generated.summary,
            data: generated.project,
          });
        } else {
          const data = { note: 'Aucun fournisseur IA configuré. Le résultat reste éditable après configuration du routeur.', prompt: query };
          setArtifact({ kind: 'json', data });
          setEnvelope({ type: 'systemDesign', summary: String(data.note), data });
        }
        const fallbackNote = image ? ' Le croquis joint n’a pas été interprété par le moteur local.' : '';
        setConversation((items) => [...items, {
          role: 'assistant',
          text: `Réponse IA indisponible (${aiError}). Résultat déterministe local préparé; il ne s’agit pas d’une réponse fournisseur.${fallbackNote}`,
        }]);
        onNotify(`Résultat local déterministe prêt. Configurez un fournisseur IA pour activer la génération distante.${fallbackNote}`);
      }
      setStage('Terminé');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'La génération a échoué.';
      setError(message);
      setConversation((items) => [...items, { role: 'assistant', text: message }]);
    } finally {
      window.clearTimeout(generationTimeout);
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

  return (
    <main className={`spark-innovation-workbench mx-auto w-full max-w-[1500px] px-3 pb-8 text-white sm:px-6 ${artifact ? 'min-h-[calc(100vh-112px)]' : 'flex min-h-[calc(100vh-112px)] flex-col justify-center'}`}>
      {!artifact ? (
        <section className="spark-workbench-empty mx-auto w-full max-w-5xl">
          <header className="spark-workbench-brand mb-7 text-center">
            <div className="spark-workbench-kicker"><span aria-hidden="true" /> ATELIER D’INGÉNIERIE MULTIMODALE <span className="spark-workbench-kicker-index">01 / 03</span></div>
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border border-emerald-300/40 bg-emerald-950/35 p-3 shadow-[0_0_40px_rgba(16,185,129,.28)] backdrop-blur-md">
              <img src="/si-spark-crest.svg" alt="Emblème SI-Spark" className="h-full w-full object-contain" />
            </div>
            <h1 className="text-4xl font-black tracking-[.12em] drop-shadow-[0_4px_28px_rgba(0,0,0,.9)] [text-shadow:0_0_35px_rgba(16,185,129,.45)] sm:text-6xl">SI-<span className="text-emerald-300">SPARK</span></h1>
            <p className="mt-3 text-sm text-white/90 drop-shadow-[0_2px_12px_rgba(0,0,0,.95)] sm:text-base">Décrivez un système ou importez un croquis pour générer le modèle d’ingénierie.</p>
            <div className="spark-workbench-capabilities" aria-label="Étapes de traitement">
              <span><b>01</b> Comprendre</span><i /> <span><b>02</b> Structurer</span><i /> <span><b>03</b> Valider</span>
            </div>
          </header>
          <form onSubmit={(e) => { e.preventDefault(); void generate(); }} className="rounded-3xl border border-emerald-300/30 bg-[rgba(3,14,10,.62)] p-3 shadow-[0_24px_70px_rgba(0,0,0,.55)] backdrop-blur-[18px] sm:p-5">
            <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
              <select aria-label="Cible de génération" value={target} onChange={(e) => setTarget(e.target.value as SparkTarget)} className="rounded-xl border border-emerald-300/25 bg-[#071711]/90 px-3 py-2 text-xs text-emerald-100 outline-none">
                {TARGETS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <span className={`rounded-lg border px-2 py-1.5 text-[10px] font-mono ${providerStatus?.configuredCount ? 'border-emerald-300/30 text-emerald-200' : 'border-amber-300/30 text-amber-200'}`} aria-live="polite">
                {providerStatus ? `${providerStatus.configuredCount}/${providerStatus.totalProviders} providers actifs` : 'Vérification IA…'}
              </span>
              <button type="button" onClick={() => setSettingsOpen((v) => !v)} title="Configuration fournisseur IA" aria-expanded={settingsOpen} className="rounded-xl border border-white/10 p-2 text-slate-200 hover:border-emerald-300/40"><Settings2 size={16} /></button>
              {settingsOpen && <div className="spark-provider-settings basis-full space-y-2 pt-1"><label className="flex items-center gap-2 text-xs text-emerald-100/85">Provider Qwen<select aria-label="Provider Qwen" value={provider} onChange={(e) => setProvider(e.target.value as SparkQwenProvider)} className="rounded-lg border border-white/15 bg-[#071711] px-2 py-1"><option value="openrouter">OpenRouter · Free models</option><option value="huggingface">Hugging Face · Inference API</option><option value="ollama">Ollama · serveur privé local</option></select></label><p className="text-xs text-emerald-100/65">{providerStatus?.configuredCount ? `${providerStatus.configuredCount} fournisseur(s) sont configurés côté serveur.` : 'Aucun provider serveur configuré : la requête IA distante échouera et SI-Spark signalera son repli local.'} Clés serveur possibles : OPENROUTER_API_KEY, HF_TOKEN, OLLAMA_BASE_URL ou GEMINI_API_KEY. Aucune clé serveur n’est intégrée au navigateur.</p></div>}
            </div>
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void generate(); } }} rows={4} placeholder="Décrivez le mécanisme, le système ou le résultat attendu…" className="mt-3 w-full resize-y bg-transparent px-2 py-2 text-base leading-relaxed outline-none placeholder:text-white/40" />
            <div className="spark-workbench-examples flex flex-wrap gap-2 pb-3">{EXAMPLES.map((example) => <button key={example} type="button" onClick={() => setPrompt(example)} className="rounded-full border border-white/10 bg-white/[.04] px-3 py-1.5 text-[11px] text-white/75 transition hover:border-emerald-300/40 hover:text-white">{example}</button>)}</div>
            {image && <div className="mb-3 inline-flex items-center gap-2 rounded-xl border border-emerald-300/30 bg-black/25 p-2"><img src={image.dataUrl} alt="Aperçu du croquis" className="h-12 w-12 rounded-lg object-cover" /><span className="max-w-48 truncate text-xs">{image.name}</span><button type="button" onClick={() => setImage(null)} aria-label="Retirer l'image"><X size={14} /></button></div>}
            <div className="spark-workbench-controls flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleImage(e.target.files?.[0])} />
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs text-white/85 hover:border-emerald-300/40"><ImagePlus size={15} /> + Croquis / Image</button>
              <select aria-label="Modèle IA" value={model} onChange={(e) => setModel(e.target.value as SparkQwenModel)} className="rounded-xl border border-white/15 bg-[#071711]/90 px-3 py-2 text-xs text-white outline-none">
                {MODELS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <button disabled={busy || (!prompt.trim() && !image)} type="submit" className="ml-auto inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-amber-300 px-5 py-2.5 text-sm font-black text-[#04110b] shadow-[0_0_25px_rgba(16,185,129,.25)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <LoaderCircle className="animate-spin" size={17} /> : <Sparkles size={17} />}Forger <span aria-hidden="true">↵</span></button>
            </div>
            {busy && <div className="mt-4 flex items-center gap-2 text-xs text-emerald-200"><Activity size={14} className="animate-pulse" />{stage}… {elapsedSeconds}s <span className="text-white/45">· réponse serveur non diffusée en continu · limite 60 s</span></div>}
            {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
          </form>
        </section>
      ) : (
        <section className="grid min-h-[72vh] gap-4 lg:grid-cols-[minmax(280px,35fr)_minmax(0,65fr)]">
          <aside className="flex min-h-[540px] flex-col rounded-3xl border border-emerald-300/25 bg-[rgba(3,14,10,.58)] p-4 backdrop-blur-[18px]">
            <div className="mb-4 flex items-center justify-between"><h2 className="font-bold">Conversation</h2><button type="button" onClick={() => { setArtifact(null); setEnvelope(null); setError(''); }} className="rounded-lg border border-white/10 p-2 text-xs hover:border-emerald-300/40">Nouveau</button></div>
            <div className="flex-1 space-y-3 overflow-y-auto">{conversation.map((entry, i) => <div key={`${i}-${entry.role}`} className={`rounded-2xl p-3 text-sm ${entry.role === 'user' ? 'ml-5 bg-white/10' : 'mr-3 border border-emerald-300/15 bg-emerald-950/30 text-emerald-50/90'}`}><div className="mb-1 text-[10px] uppercase tracking-widest text-emerald-300/70">{entry.role === 'user' ? 'Vous' : 'SI-Spark'}</div>{entry.text}</div>)}{busy && <div className="space-y-2 rounded-2xl border border-emerald-300/20 bg-black/20 p-3 text-xs">{['Analyse de la demande', 'Génération JSON', 'Validation Zod'].map((s) => <div key={s} className={`flex items-center gap-2 ${stage === s ? 'text-emerald-200' : 'text-white/40'}`}>{stage === s ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}{s}</div>)}</div>}</div>
            <form onSubmit={(e) => { e.preventDefault(); void generate(); }} className="mt-4 rounded-2xl border border-white/15 bg-black/25 p-2"><textarea aria-label="Affiner le résultat" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} placeholder="Affiner le résultat…" className="w-full resize-none bg-transparent p-2 text-sm outline-none placeholder:text-white/40" /><button disabled={busy || !prompt.trim()} className="ml-auto flex items-center gap-1 rounded-xl bg-emerald-400 px-3 py-2 text-xs font-bold text-black disabled:opacity-50"><ArrowUp size={14} /> Itérer</button></form>
          </aside>
          <article className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-emerald-300/25 bg-[rgba(3,14,10,.56)] backdrop-blur-[18px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 p-4"><div><div className="text-[10px] uppercase tracking-[.2em] text-emerald-300/70">Aperçu résultat · {envelope?.type ?? 'ingénierie'}</div><h2 className="mt-1 text-lg font-bold">{artifact.kind === 'mechanism' ? artifact.project.name : artifact.kind === 'architecture' ? artifact.blueprint.name : 'Modèle généré'}</h2></div><div className="flex gap-2"><button type="button" onClick={() => setShowJson((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs hover:border-emerald-300/40"><Code2 size={14} />{showJson ? 'Aperçu' : 'Voir JSON / Code'}</button><button type="button" onClick={exportResult} className="rounded-xl border border-white/15 px-3 py-2 text-xs hover:border-emerald-300/40">Exporter</button></div></div>
            {showJson ? <pre className="m-4 max-h-[65vh] flex-1 overflow-auto rounded-2xl bg-black/45 p-4 text-xs text-emerald-100">{prettyJson(envelope ?? artifactJson)}</pre> : (
              <div className="flex-1 overflow-auto p-4">
                {artifact.kind === 'mechanism' ? <div className="overflow-hidden rounded-2xl border border-emerald-300/15 bg-[#06110d]/80"><img alt="Schéma cinématique généré" className="h-auto w-full" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderEngineeringBlueprintSvg(artifact.project))}`} /></div> : artifact.kind === 'architecture' ? <div className="grid gap-3 sm:grid-cols-2">{artifact.blueprint.nodes.map((node) => <div key={node.id} className="rounded-2xl border border-white/10 bg-black/25 p-3"><div className="text-sm font-semibold">{node.label}</div><div className="mt-1 text-xs text-white/55">{node.kind} · {node.tech || node.role}</div></div>)}</div> : <pre className="whitespace-pre-wrap text-sm text-emerald-50">{prettyJson(artifact.data)}</pre>}
                <p className="mt-4 text-sm leading-relaxed text-white/75">{envelope?.summary ?? 'Résultat local calculé avec validation des modèles SI-Studio.'}</p>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 p-4">
              {artifact.kind === 'json' && <span className="mr-auto text-[11px] text-amber-100/75">JSON généré/exportable; conversion automatique vers l’éditeur non prise en charge pour ce format.</span>}
              <button type="button" onClick={() => { setArtifact(null); setEnvelope(null); setPrompt(''); }} className="rounded-xl border border-white/15 px-4 py-2 text-xs text-white/75">Réinitialiser</button>
              <button type="button" onClick={apply} disabled={artifact.kind === 'json'} title={artifact.kind === 'json' ? 'Ce résultat JSON n’est pas encore convertible en projet SI-Studio.' : undefined} className="rounded-xl bg-gradient-to-r from-emerald-400 to-amber-300 px-4 py-2 text-xs font-black text-[#04110b] disabled:cursor-not-allowed disabled:opacity-50">{artifact.kind === 'json' ? 'JSON exportable' : 'Appliquer à l’Atelier'}</button>
            </div>
          </article>
        </section>
      )}
    </main>
  );
};
