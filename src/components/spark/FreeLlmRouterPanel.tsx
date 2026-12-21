import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  Router,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  Zap,
} from 'lucide-react';
import {
  buildTransientProviderHeaders,
  callServerMultiProviderLlm,
  fetchServerLlmProviders,
  loadByokProviderTokens,
  loadPreferredProvider,
  purgeByokProviderTokens,
  saveByokProviderTokens,
  savePreferredProvider,
  type FreeLlmProviderInfo,
} from '../../engine/freeLlmGateway';
import {
  AI_RESOURCES,
  AI_RESOURCE_CAPABILITIES,
  groupResourcesByCapability,
} from '../../config/aiResources';

interface FreeLlmRouterPanelProps {
  onNotify: (msg: string) => void;
}

const DOCKER_SNIPPET = 'git clone https://github.com/tashfeenahmed/freellmapi.git && cd freellmapi && docker compose up -d';

/**
 * Panneau Doom Spark — Routeur Multi-Fournisseurs FreeLLMAPI (/v1) + Failover automatique.
 * Inspiré de https://github.com/tashfeenahmed/freellmapi (87 fournisseurs gratuits, 0 clé en dur).
 */
export const FreeLlmRouterPanel: React.FC<FreeLlmRouterPanelProps> = ({ onNotify }) => {
  const [providers, setProviders] = useState<FreeLlmProviderInfo[]>([]);
  const [serverCount, setServerCount] = useState(0);
  const [serverReachable, setServerReachable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [preferred, setPreferred] = useState<string>(() => loadPreferredProvider());
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try {
      const [snap, saved] = await Promise.all([
        fetchServerLlmProviders(),
        loadByokProviderTokens(),
      ]);
      setProviders(snap.providers);
      setServerCount(snap.configuredCount);
      setServerReachable(snap.serverReachable);
      setTokens(saved);
      setTestResult(snap.serverReachable ? null : { ok: false, text: snap.serverError || 'API IA injoignable.' });
    } catch (error) {
      setProviders([]);
      setServerCount(0);
      setServerReachable(false);
      setTestResult({ ok: false, text: error instanceof Error ? `Routeur indisponible : ${error.message}` : 'Routeur indisponible. Vérifiez la connexion au serveur.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveByokProviderTokens(tokens);
      savePreferredProvider(preferred);
      const count = Object.entries(tokens).filter(([k, v]) => k !== 'freellmapiBaseUrl' && v.trim()).length;
      onNotify(`Coffre de session AES-GCM mis à jour (${count} token(s) actif(s), priorité: ${preferred}).`);
      setTestResult({ ok: true, text: 'Clés et préférence enregistrées dans le coffre de session.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Impossible d’enregistrer le coffre local.';
      setTestResult({ ok: false, text: message });
      onNotify(`Échec de sauvegarde des clés : ${message}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePurge = () => {
    purgeByokProviderTokens();
    setTokens({});
    setTestResult(null);
    onNotify('Tous les tokens de session FreeLLMAPI ont été effacés.');
  };

  const handleHuggingFaceIdentity = async () => {
    setTestingId('huggingface-whoami');
    setTestResult(null);
    try {
      await saveByokProviderTokens(tokens);
      const headers = await buildTransientProviderHeaders();
      const response = await fetch('/api/v1/hf/whoami', {
        method: 'POST',
        headers: { ...headers },
        cache: 'no-store',
      });
      const data = await response.json();
      if (response.ok && data?.ok && data?.status === 'ACTIVE') {
        setTestResult({ ok: true, text: `Hugging Face ACTIF · compte ${String(data.username)} · vérifié via /api/whoami-v2.` });
      } else {
        setTestResult({ ok: false, text: String(data?.error || `Vérification HF échouée (HTTP ${response.status}).`) });
      }
    } catch {
      setTestResult({ ok: false, text: 'Impossible de vérifier le token Hugging Face; la passerelle API est injoignable.' });
    } finally {
      setTestingId(null);
    }
  };

  const handleTest = async (providerId: string) => {
    setTestingId(providerId);
    setTestResult(null);
    try {
      await saveByokProviderTokens(tokens);
      const res = await callServerMultiProviderLlm({
        systemInstruction: 'Return compact JSON: {"status":"ok","engine":"ready"}',
        userPrompt: 'Ping SI-STUDIO / SI-Spark router. Respond with JSON only.',
        expectJson: true,
        preferredProvider: providerId,
      });
      if (res.ok) {
        setTestResult({
          ok: true,
          text: `✓ Connecté via ${res.providerName || res.provider} (${res.model}) en ${res.latencyMs ?? 0} ms · source=${res.keySource} · failovers=${res.failovers ?? 0}`,
        });
      } else {
        setTestResult({
          ok: false,
          text: res.error || 'Échec du test de routage.',
        });
      }
    } catch (error) {
      setTestResult({ ok: false, text: error instanceof Error ? `Test routeur échoué : ${error.message}` : 'Test routeur échoué : réseau ou coffre indisponible.' });
    } finally {
      setTestingId(null);
    }
  };

  const localTokenCount = Object.entries(tokens).filter(
    ([k, v]) => k !== 'freellmapiBaseUrl' && v.trim().length > 0
  ).length;

  const groupedResources = groupResourcesByCapability();

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-2xl border border-emerald-400/30 bg-[#05100d]/84 p-5 shadow-[0_18px_50px_-14px_rgba(0,0,0,0.75)] backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="doom-mono inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-[#04140e]/85 px-3 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-amber-200">
              <Router className="h-3.5 w-3.5 text-[#2ee59d]" />
              FREELMMAPI MULTI-PROVIDER GATEWAY · FAILOVER AUTO
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Passerelle IA Unifiée <span className="text-[#2ee59d]">SI-Spark</span> &amp; SysML Copilot
            </h2>
            <p className="text-xs leading-relaxed text-[#AEB7C0]">
              Connecte <strong className="text-white">Google Gemini</strong>, un routeur auto-hébergé{' '}
              <a
                href="https://github.com/tashfeenahmed/freellmapi"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-[#20B879] underline decoration-[#20B879]/40 hover:text-[#7BF0BE]"
              >
                tashfeenahmed/freellmapi <ExternalLink className="h-2.5 w-2.5" />
              </a>{' '}
              (87 fournisseurs gratuits derrière <code className="text-[#C9AD72]">/v1</code>) et{' '}
              <strong className="text-white">12 API gratuites compatibles OpenAI</strong> avec bascule automatique sur quota (<code className="text-rose-300">429</code>) ou erreur.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              className="doom-mono inline-flex items-center gap-1.5 rounded border border-[#303943] bg-[#080A0D] px-2.5 py-1.5 text-[10px] text-[#AEB7C0] hover:border-[#20B879] hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <button
              type="button"
              disabled={testingId !== null}
              onClick={() => void handleTest('auto')}
              className="doom-mono inline-flex items-center gap-1.5 rounded border border-[#20B879]/75 bg-[#063C2C]/80 px-3 py-1.5 text-[10px] font-semibold text-[#7BF0BE] hover:bg-[#087A50]/50 cursor-pointer"
            >
              {testingId === 'auto' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Zap className="h-3 w-3" />
              )}
              Tester Failover Auto
            </button>
          </div>
        </div>

        {/* Security & Honesty Notice */}
        <div className="mt-4 flex flex-wrap items-start gap-2.5 rounded-lg border border-[#A88A50]/35 bg-[#080A0D]/85 p-3 text-[11px] text-[#AEB7C0]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#20B879]" />
          <div className="space-y-1">
            <div>
              <strong className="text-[#E6EDF3]">Sécurité stricte — zéro clé codée en dur :</strong> pour des raisons de sécurité, aucun token tiers privé n’est inclus dans le code GitHub. Configurez vos clés fournisseur soit dans{' '}
              <strong className="text-[#C9AD72]">Vercel → Settings → Environment Variables</strong> (ex. <code className="text-[#20B879]">GEMINI_API_KEY</code>, <code className="text-[#20B879]">GROQ_API_KEY</code>, <code className="text-[#20B879]">OPENROUTER_API_KEY</code>, <code className="text-[#20B879]">ARENA_API_KEY</code>), soit temporairement ci-dessous (chiffré <strong>AES-GCM</strong> en <code className="text-slate-300">sessionStorage</code>, effacé à la fermeture de l’onglet, jamais journalisé côté serveur).
            </div>
            <div className="doom-mono flex flex-wrap items-center gap-3 text-[10px] text-[#68737E]">
              <span>
                Serveur Vercel :{' '}
                <strong className={serverReachable ? (serverCount > 0 ? 'text-[#20B879]' : 'text-[#C9AD72]') : 'text-rose-300'}>
                  {loading ? 'Vérification…' : serverReachable ? `${serverCount}/${providers.length} fournisseur(s) configuré(s)` : 'API indisponible · configuration inconnue'}
                </strong>
              </span>
              <span>·</span>
              <span>
                Session BYOK (AES-GCM) :{' '}
                <strong className={localTokenCount > 0 ? 'text-[#20B879]' : 'text-[#AEB7C0]'}>
                  {localTokenCount} token(s)
                </strong>
              </span>
            </div>
          </div>
        </div>

        {testResult && (
          <div
            className={`doom-mono mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-[10.5px] ${
              testResult.ok
                ? 'border-[#20B879]/60 bg-[#063C2C]/60 text-[#7BF0BE]'
                : 'border-amber-500/50 bg-amber-950/35 text-amber-200'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{testResult.text}</span>
          </div>
        )}
      </div>

      {/* Self-hosted freellmapi Docker command */}
      <div className="doom-metal-panel rounded-xl p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="doom-mono text-[10px] text-[#AEB7C0]">
            <span className="mr-2 rounded bg-[#063C2C] px-1.5 py-0.5 text-[9px] font-semibold text-[#20B879]">
              SELF-HOST FREELMMAPI
            </span>
            <code className="text-[#C9AD72]">{DOCKER_SNIPPET}</code>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(DOCKER_SNIPPET).catch(() => {});
              setCopiedCmd(true);
              window.setTimeout(() => setCopiedCmd(false), 1600);
            }}
            className="doom-mono inline-flex items-center gap-1 rounded border border-[#303943] bg-[#080A0D] px-2 py-1 text-[9.5px] text-[#AEB7C0] hover:text-white cursor-pointer"
          >
            {copiedCmd ? <Check className="h-3 w-3 text-[#20B879]" /> : <Copy className="h-3 w-3" />}
            {copiedCmd ? 'Copié' : 'Copier'}
          </button>
        </div>
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="doom-mono text-[9.5px] text-[#68737E]">
              URL base FreeLLMAPI (/v1) — optionnel
            </span>
            <input
              type="url"
              value={tokens.freellmapiBaseUrl || ''}
              onChange={(e) => setTokens((t) => ({ ...t, freellmapiBaseUrl: e.target.value }))}
              placeholder="http://127.0.0.1:3000/v1 ou https://votre-router/v1"
              className="doom-mono w-full rounded border border-[#303943] bg-[#080A0D] px-2.5 py-1.5 text-[11px] text-[#E6EDF3] placeholder:text-[#4b5563] focus:border-[#20B879] focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="doom-mono text-[9.5px] text-[#68737E]">Fournisseur prioritaire</span>
            <select
              value={preferred}
              onChange={(e) => {
                setPreferred(e.target.value);
                savePreferredProvider(e.target.value);
              }}
              className="doom-mono w-full rounded border border-[#303943] bg-[#080A0D] px-2.5 py-1.5 text-[11px] text-[#E6EDF3] focus:border-[#20B879] focus:outline-none cursor-pointer"
            >
              <option value="auto">Auto (Cascade intelligente Gemini → FreeLLM → 12 API)</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.defaultModel})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="doom-mono text-[10px] uppercase tracking-wider text-[#68737E]">
          Catalogue des {providers.length} fournisseurs compatibles · failover automatique
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePurge}
            className="doom-mono inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-[10px] text-rose-300 hover:bg-rose-950/60 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Purger session
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="doom-mono inline-flex items-center gap-1.5 rounded border border-[#20B879]/80 bg-[#087A50] px-3.5 py-1.5 text-[10.5px] font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            <KeyRound className="h-3 w-3" />
            {saving ? 'Chiffrement…' : 'Enregistrer (AES-GCM session)'}
          </button>
        </div>
      </div>

      {/* Providers Grid */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((p) => {
          const hasLocal = Boolean(tokens[p.id]?.trim());
          const active = p.serverConfigured || hasLocal;
          return (
            <div
              key={p.id}
              className={`doom-metal-panel flex flex-col justify-between rounded-lg p-3 transition ${
                active ? 'border-[#087A50]/80' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[#E6EDF3]">{p.name}</div>
                    <div className="doom-mono truncate text-[9px] text-[#68737E]">
                      env: <span className="text-[#C9AD72]">{p.envKey}</span> · {p.defaultModel}
                    </div>
                  </div>
                  <span
                    className={`doom-mono shrink-0 rounded border px-1.5 py-0.5 text-[8.5px] font-semibold ${
                      p.serverConfigured
                        ? 'border-[#20B879]/60 bg-[#063C2C]/80 text-[#20B879]'
                        : hasLocal
                          ? 'border-cyan-400/50 bg-cyan-950/50 text-cyan-200'
                          : 'border-[#303943] bg-[#080A0D] text-[#68737E]'
                    }`}
                  >
                    {p.serverConfigured ? 'ENV OK' : hasLocal ? 'SESSION' : 'OFF'}
                  </span>
                </div>
                <p className="mt-1.5 text-[10.5px] text-[#AEB7C0]">{p.freeQuotaNote}</p>
              </div>

              <div className="mt-2.5 space-y-1.5">
                <input
                  type="password"
                  autoComplete="off"
                  value={tokens[p.id] || ''}
                  onChange={(e) => setTokens((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  placeholder={p.serverConfigured ? 'Configuré sur le serveur (surcharge opt.)' : `Coller votre clé ${p.envKey}…`}
                  className="doom-mono w-full rounded border border-[#303943] bg-[#080A0D] px-2 py-1 text-[10px] text-[#E6EDF3] placeholder:text-[#4b5563] focus:border-[#20B879] focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={p.signupUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="doom-mono inline-flex items-center gap-1 text-[9px] text-[#A88A50] hover:text-[#E5D5B0]"
                  >
                    {p.id === 'arena' ? 'Voir tarification Arena' : 'Obtenir une clé / quota'} <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                  <div className="flex items-center gap-1.5">
                    {p.id === 'huggingface' && (
                      <button
                        type="button"
                        disabled={testingId !== null || !active}
                        onClick={() => void handleHuggingFaceIdentity()}
                        className="doom-mono rounded border border-amber-400/40 bg-amber-950/20 px-2 py-0.5 text-[9px] text-amber-200 hover:border-amber-300 disabled:opacity-40 cursor-pointer"
                        title="Vérifie réellement le token via l’API officielle Hugging Face whoami-v2"
                      >
                        {testingId === 'huggingface-whoami' ? 'Vérification…' : 'Vérifier identité'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={testingId !== null || !active}
                      onClick={() => void handleTest(p.id)}
                      className="doom-mono rounded border border-[#303943] bg-[#101419] px-2 py-0.5 text-[9px] text-[#AEB7C0] hover:border-[#20B879] hover:text-[#20B879] disabled:opacity-40 cursor-pointer"
                    >
                      {testingId === p.id ? 'Ping…' : 'Ping'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* AI Resources catalog */}
      <div className="doom-metal-panel rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="doom-mono text-[10px] uppercase tracking-wider text-[#68737E]">
            Ressources IA disponibles · {AI_RESOURCES.length} modèles · {AI_RESOURCE_CAPABILITIES.length} capacités
          </div>
        </div>
        <div className="space-y-3">
          {AI_RESOURCE_CAPABILITIES.map((cap) => {
            const items = groupedResources[cap.id] || [];
            if (items.length === 0) return null;
            return (
              <div key={cap.id}>
                <div className="mb-1.5 text-[11px] font-semibold text-[#E6EDF3]">{cap.label}</div>
                <div className="flex flex-wrap gap-1.5">
                  {items.map((r) => (
                    <span
                      key={`${r.provider}/${r.id}`}
                      className="doom-mono inline-flex items-center gap-1 rounded border border-[#303943] bg-[#080A0D] px-2 py-0.5 text-[9px] text-[#AEB7C0]"
                      title={`${r.provider} · ${r.id}${r.contextWindowK ? ` · ${r.contextWindowK}k ctx` : ''}`}
                    >
                      {r.label}
                      {r.free && <span className="text-[#20B879]">·free</span>}
                      {r.supportsVision && <span className="text-[#2ee59d]">·👁</span>}
                      {r.capability.includes('reasoning') && <span className="text-[#C9AD72]">·Σ</span>}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
