import React, { useState, useEffect } from 'react';
import {
  X,
  KeyRound,
  Eye,
  EyeOff,
  Trash2,
  Zap,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Loader2,
  Server,
  SlidersHorizontal,
} from 'lucide-react';
import type { GeminiConfig, GeminiSurface } from '../types/mecha';
import {
  RECOMMENDED_MODELS,
  testGeminiConnection,
  type ApiTestResult,
} from '../engine/geminiOrchestrator';
import { isWebCryptoAvailable } from '../utils/cryptoStorage';

interface GeminiCommandModalProps {
  open: boolean;
  config: GeminiConfig;
  onClose: () => void;
  onSave: (next: GeminiConfig) => Promise<void>;
  onPurgeKey: () => void;
}

export const GeminiCommandModal: React.FC<GeminiCommandModalProps> = ({
  open,
  config,
  onClose,
  onSave,
  onPurgeKey,
}) => {
  const [draft, setDraft] = useState<GeminiConfig>(config);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ApiTestResult | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(config);
      setTestResult(null);
    }
  }, [open, config]);

  if (!open) return null;

  const hasWebCrypto = isWebCryptoAvailable();

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiConnection(draft);
    setTestResult(res);
    setTesting(false);
    const updated: GeminiConfig = {
      ...draft,
      lastTestedAt: new Date().toISOString(),
      lastTestOk: res.ok,
      resolvedSurface: res.ok ? res.resolvedSurface : draft.resolvedSurface,
    };
    setDraft(updated);
    await onSave(updated);
  };

  const handleSave = async () => {
    setSaving(true);
    await onSave(draft);
    setSaving(false);
    onClose();
  };

  const handlePurge = () => {
    onPurgeKey();
    setDraft((prev) => ({
      ...prev,
      apiKey: '',
      lastTestOk: undefined,
      lastTestedAt: undefined,
      resolvedSurface: undefined,
    }));
    setTestResult(null);
  };

  const keyHint = draft.apiKey.trim().startsWith('AQ.')
    ? 'Clé format "AQ." détectée (compatible Google AI Studio & Vertex AI Express — mode Auto recommandé).'
    : draft.apiKey.trim().startsWith('AIza')
    ? 'Clé Google AI Studio ("AIza…") détectée.'
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl glass-panel-cyan shadow-2xl z-10">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#00F5D4]/15 border border-[#00F5D4]/45 flex items-center justify-center">
              <KeyRound className="w-4.5 h-4.5 text-[#00F5D4]" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-white">
                Panneau de Commandement API Gemini
              </h2>
              <p className="text-xs text-slate-400">
                Orchestration multi-agents 100 % côté client (aucun serveur intermédiaire)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* API Key Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-mono uppercase tracking-wider text-slate-300">
                Clé API Gemini
              </label>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                <ShieldCheck className="w-3 h-3" />
                {hasWebCrypto ? 'Chiffrement local AES-GCM 256' : 'Stockage local navigateur'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={draft.apiKey}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  placeholder="Collez votre clé (AIza… ou AQ.…)"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#060A12] border border-slate-700/80 focus:border-[#00F5D4] focus:outline-none font-mono text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#00F5D4] cursor-pointer"
                  title={showKey ? 'Masquer' : 'Afficher'}
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={handlePurge}
                disabled={!draft.apiKey && !config.apiKey}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 border border-rose-500/35 text-rose-300 text-xs font-medium transition-colors cursor-pointer"
                title="Purger immédiatement la clé du stockage local"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Purger</span>
              </button>
            </div>

            {keyHint && (
              <p className="mt-1.5 text-[11px] font-mono text-[#00F5D4]/85">{keyHint}</p>
            )}
            <p className="mt-1 text-[11px] text-slate-500">
              Votre clé reste strictement chiffrée dans le navigateur (<code className="text-slate-400">localStorage</code>) et n’est jamais enregistrée dans Git.
            </p>
          </div>

          {/* Model selector */}
          <div>
            <label className="text-xs font-mono uppercase tracking-wider text-slate-300 block mb-2">
              Modèle Gemini (Directeur Technique IA)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {RECOMMENDED_MODELS.map((m) => {
                const selected = draft.model === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, model: m.id, mode: m.mode })}
                    className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#00F5D4]/12 border-[#00F5D4]/55 text-white'
                        : 'bg-[#060A12]/80 border-slate-800 hover:border-slate-600 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{m.label}</span>
                      <span
                        className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
                          selected
                            ? 'bg-[#00F5D4] text-[#070B14] font-bold'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {m.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{m.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Custom model string */}
            <div className="mt-2.5 flex items-center gap-2">
              <span className="text-[11px] font-mono text-slate-400 shrink-0">ID exact :</span>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value, mode: 'custom' })}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#060A12] border border-slate-800 focus:border-[#00F5D4] focus:outline-none font-mono text-xs text-[#00F5D4]"
                placeholder="ex: gemini-3.8-flash"
              />
            </div>

            {testResult?.availableModels && testResult.availableModels.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="text-[10px] font-mono text-slate-400 mr-1 self-center">
                  Détectés sur votre compte :
                </span>
                {testResult.availableModels.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDraft({ ...draft, model: id, mode: 'custom' })}
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border cursor-pointer ${
                      draft.model === id
                        ? 'bg-[#00F5D4]/20 border-[#00F5D4] text-[#00F5D4]'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {id}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Endpoint surface selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="text-xs font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1.5 mb-1.5">
                <Server className="w-3.5 h-3.5 text-[#00F5D4]" />
                Surface API Google
              </label>
              <select
                value={draft.surface}
                onChange={(e) => setDraft({ ...draft, surface: e.target.value as GeminiSurface })}
                className="w-full px-3 py-2 rounded-xl bg-[#060A12] border border-slate-700/80 text-xs font-mono text-slate-200 focus:border-[#00F5D4] focus:outline-none"
              >
                <option value="auto">Auto (AI Studio → Vertex Express)</option>
                <option value="ai-studio">Google AI Studio (generativelanguage)</option>
                <option value="vertex-express">Vertex AI Express (aiplatform)</option>
                <option value="custom">Proxy / Endpoint personnalisé</option>
              </select>
              {draft.surface === 'custom' && (
                <input
                  type="url"
                  value={draft.customBaseUrl}
                  onChange={(e) => setDraft({ ...draft, customBaseUrl: e.target.value })}
                  placeholder="https://aiplatform.googleapis.com/v1beta1"
                  className="mt-2 w-full px-3 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 font-mono text-[11px] text-slate-200"
                />
              )}
            </div>

            <div>
              <label className="text-xs font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1.5 mb-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#00F5D4]" />
                Température & Retries
              </label>
              <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-[#060A12] border border-slate-800">
                <span className="text-[11px] font-mono text-slate-400">T={draft.temperature.toFixed(2)}</span>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={draft.temperature}
                  onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })}
                  className="hud-slider flex-1"
                />
                <select
                  value={draft.maxRetries}
                  onChange={(e) => setDraft({ ...draft, maxRetries: Number(e.target.value) })}
                  className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-200"
                  title="Nombre de tentatives en cas d'erreur transitoire"
                >
                  <option value={1}>1 retry</option>
                  <option value={2}>2 retries</option>
                  <option value={3}>3 retries</option>
                </select>
              </div>
            </div>
          </div>

          {/* Live test result banner */}
          {testResult && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                testResult.ok
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/40 text-rose-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="leading-relaxed font-mono text-[11px]">{testResult.message}</div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#060A12]/70 rounded-b-2xl">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || !draft.apiKey.trim()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 border border-slate-600 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00F5D4]" />
            ) : (
              <Zap className="w-3.5 h-3.5 text-[#00F5D4]" />
            )}
            Tester la liaison API
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#00F5D4] hover:bg-[#19ffdf] text-[#070B14] text-xs font-bold transition-all glow-cyan cursor-pointer"
            >
              {saving ? 'Chiffrement…' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
