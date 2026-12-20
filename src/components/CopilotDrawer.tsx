import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
  OctagonAlert,
  Send,
  Sparkles,
  Loader2,
  Wand2,
  ShieldCheck,
  Scale,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import type {
  AdversarialChallenge,
  AdversarialReviewReport,
  AmbiguityFlag,
  CopilotMessage,
  HealthMetrics,
  MechanicalAnalysis,
  SysMLAuditReport,
  WorkshopId,
} from '../types/mecha';
import { HealthGauge } from './HealthGauge';

import { useGuidance, GUIDANCE_GOALS } from '../guidance/guidance';

export type CopilotDrawerTab = 'audit' | 'qc' | 'adversarial' | 'chat' | 'guide';

interface CopilotDrawerProps {
  open: boolean;
  activeTab: CopilotDrawerTab;
  onChangeTab: (tab: CopilotDrawerTab) => void;
  health: HealthMetrics;
  analysis: MechanicalAnalysis;
  auditReport: SysMLAuditReport;
  lastRepairSummary?: { summary: string; fixes: string[]; mode: 'gemini' | 'local' } | null;
  repairBusy: boolean;
  adversarialReport: AdversarialReviewReport | null;
  adversarialBusy: boolean;
  ambiguities: AmbiguityFlag[];
  messages: CopilotMessage[];
  busy: boolean;
  hasApiKey: boolean;
  onClose: () => void;
  onSendMessage: (msg: string) => Promise<void>;
  onAutoRepairSysML: () => Promise<void>;
  onRunAdversarial: () => Promise<void>;
  onAdoptChallenge: (challenge: AdversarialChallenge) => void;
  onHighlightTarget: (targetId: string, workshopHint?: WorkshopId) => void;
}

export const CopilotDrawer: React.FC<CopilotDrawerProps> = ({
  open,
  activeTab,
  onChangeTab,
  health,
  analysis,
  auditReport,
  lastRepairSummary,
  repairBusy,
  adversarialReport,
  adversarialBusy,
  ambiguities,
  messages,
  busy,
  hasApiKey,
  onClose,
  onSendMessage,
  onAutoRepairSysML,
  onRunAdversarial,
  onAdoptChallenge,
  onHighlightTarget,
}) => {
  const [input, setInput] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'chat' && feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages, activeTab]);

  const { guideTo, navigate } = useGuidance();
  if (!open) return null;

  const openFlags = ambiguities.filter((a) => !a.resolved);
  const fixableCount = auditReport.issues.filter((i) => i.autoFixable).length;
  const qcAlertCount = auditReport.errorCount + auditReport.warningCount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput('');
    onChangeTab('chat');
    await onSendMessage(trimmed);
  };

  const triggerPrompt = (prompt: string) => {
    setInput(prompt);
    onChangeTab('chat');
  };

  return (
    <aside className="fixed lg:static inset-y-14 right-0 w-[372px] max-w-[94vw] shrink-0 glass-panel border-y-0 border-r-0 flex flex-col z-30 shadow-2xl lg:shadow-none no-print">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#00F5D4]" />
          <span className="font-display font-bold text-xs tracking-wide text-white uppercase">
            Agent 4 · Audit & Labo IA
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
          aria-label="Fermer le copilote"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 4 Compact Progressive Sub-tabs */}
      <div className="px-2.5 pt-2 pb-2 border-b border-slate-800/70 grid grid-cols-5 gap-1">
        {(
          [
            { id: 'audit', label: `Santé${openFlags.length ? ` (${openFlags.length})` : ''}` },
            { id: 'qc', label: `QC${qcAlertCount ? ` (${qcAlertCount})` : ' ✓'}` },
            { id: 'adversarial', label: '2e Avis' },
            { id: 'chat', label: `Chat${messages.length ? ` (${messages.length})` : ''}` },
            { id: 'guide', label: 'Guide' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => onChangeTab(t.id)}
            className={`py-1.5 px-1 rounded-lg text-[10px] font-mono font-semibold border transition-colors cursor-pointer truncate ${
              activeTab === t.id
                ? 'bg-[#00F5D4]/14 border-[#00F5D4]/50 text-[#00F5D4]'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: HEALTH & AMBIGUITIES */}
      {activeTab === 'audit' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
          <div className="p-3 rounded-xl bg-[#060A12]/90 border border-slate-800">
            <div className="flex items-center gap-3">
              <HealthGauge score={health.overall} size={72} strokeWidth={5.5} label="SCORE" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Indice Confiance & Santé
                </div>
                <div className="text-xs font-semibold text-white mt-0.5 leading-snug">
                  {health.verdict}
                </div>
                <div className="mt-1.5 text-[10px] font-mono text-slate-400">
                  h = <span className="text-[#00F5D4] font-bold">{analysis.h}</span> · γ ={' '}
                  {analysis.gamma} · Ic = {analysis.Ic}
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {[
                { label: 'Clarté source', value: health.sourceClarity, color: '#38BDF8' },
                { label: 'Cohérence cinématique', value: health.kinematicCoherence, color: '#00F5D4' },
                { label: 'Équilibre isostatique', value: health.isostaticScore, color: '#10B981' },
                { label: 'Traçabilité SysML', value: health.sysmlTraceability, color: '#A78BFA' },
              ].map((bar) => (
                <div key={bar.label}>
                  <div className="flex justify-between text-[10px] font-mono mb-0.5">
                    <span className="text-slate-400">{bar.label}</span>
                    <span className="text-slate-200">{bar.value}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${bar.value}%`, backgroundColor: bar.color }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Quick actions into Labo tabs */}
            <div className="mt-3 pt-2.5 border-t border-slate-800/80 grid grid-cols-2 gap-1.5">
              <button
                onClick={() => onChangeTab('qc')}
                className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-semibold cursor-pointer"
              >
                <ShieldCheck className="w-3 h-3" />
                QC SysML ({auditReport.score}%)
              </button>
              <button
                onClick={() => {
                  onChangeTab('adversarial');
                  if (!adversarialReport && !adversarialBusy) onRunAdversarial();
                }}
                className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-amber-300 text-[10px] font-mono font-semibold cursor-pointer"
              >
                <Scale className="w-3 h-3" />
                Contre-Expertise
              </button>
            </div>
          </div>

          {/* Ambiguity Flags */}
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-400 mb-2">
              Zones d’ambiguïté & Hypothèses IA
            </div>
            <div className="space-y-2.5">
              {ambiguities.length === 0 && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                  Aucune ambiguïté active. Modèle 100 % verrouillé.
                </div>
              )}
              {ambiguities.map((amb) => {
                const style = amb.resolved
                  ? {
                      border: 'border-emerald-500/30 bg-emerald-500/5 opacity-75',
                      icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />,
                      badge: 'RÉSOLU',
                      badgeCls: 'text-emerald-300 bg-emerald-500/15',
                    }
                  : amb.severity === 'critical'
                  ? {
                      border: 'border-rose-500/35 bg-rose-500/8',
                      icon: <OctagonAlert className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />,
                      badge: 'CRITIQUE',
                      badgeCls: 'text-rose-300 bg-rose-500/15',
                    }
                  : amb.severity === 'warning'
                  ? {
                      border: 'border-amber-500/35 bg-amber-500/8',
                      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />,
                      badge: 'HYPOTHÈSE',
                      badgeCls: 'text-amber-300 bg-amber-500/15',
                    }
                  : {
                      border: 'border-sky-500/30 bg-sky-500/8',
                      icon: <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />,
                      badge: 'NOTE',
                      badgeCls: 'text-sky-300 bg-sky-500/15',
                    };

                return (
                  <div key={amb.id} className={`p-2.5 rounded-xl border ${style.border}`}>
                    <div className="flex items-start gap-2">
                      {style.icon}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-100 leading-tight">
                            {amb.title}
                          </span>
                          <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0 ${style.badgeCls}`}>
                            {style.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300/90 mt-1 leading-relaxed">
                          {amb.description}
                        </p>
                        {amb.targetIds.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-2">
                            {amb.targetIds.map((tid) => (
                              <button
                                key={tid}
                                onClick={() => onHighlightTarget(tid)}
                                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-700 hover:border-[#00F5D4] text-slate-300 hover:text-[#00F5D4] transition-colors cursor-pointer"
                              >
                                {tid}
                              </button>
                            ))}
                          </div>
                        )}
                        {!amb.resolved && (
                          <button
                            onClick={() => triggerPrompt(amb.suggestedPrompt)}
                            className="mt-2 inline-flex items-center gap-1 text-[10px] font-mono text-[#00F5D4] hover:underline cursor-pointer"
                          >
                            <Wand2 className="w-3 h-3" />
                            Corriger avec le Copilote →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MODE CONTRÔLE QUALITÉ SYSML (AUTOMATED AUDITOR + AUTO-REPAIR) */}
      {activeTab === 'qc' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* SysModeler-style Proof & Sync Header Card */}
          <div className="p-3 rounded-xl bg-[#060A12] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#00F5D4]" />
                <span className="text-[11px] font-display font-bold text-white uppercase">
                  Contrôle Qualité SysML
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold ${
                  auditReport.status === 'RE-VERIFIED'
                    ? 'verify-pill-reverified'
                    : auditReport.status === 'IN SYNC'
                    ? 'verify-pill-sync'
                    : 'verify-pill-drift'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                {auditReport.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex justify-between">
                <span className="text-slate-400">req «satisfy»</span>
                <span className={auditReport.metrics.reqSatisfied === auditReport.metrics.reqTotal ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                  {auditReport.metrics.reqSatisfied}/{auditReport.metrics.reqTotal}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex justify-between">
                <span className="text-slate-400">req «verify»</span>
                <span className={auditReport.metrics.reqVerified === auditReport.metrics.reqTotal ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                  {auditReport.metrics.reqVerified}/{auditReport.metrics.reqTotal}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex justify-between">
                <span className="text-slate-400">bdd → ibd</span>
                <span className={auditReport.metrics.bddInIbd === auditReport.metrics.bddTotal ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                  {auditReport.metrics.bddInIbd}/{auditReport.metrics.bddTotal}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex justify-between">
                <span className="text-slate-400">flux MEI OK</span>
                <span className={auditReport.metrics.ibdConnectorsValid === auditReport.metrics.ibdConnectorsTotal ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                  {auditReport.metrics.ibdConnectorsValid}/{auditReport.metrics.ibdConnectorsTotal}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>Score QC : <strong className="text-white">{auditReport.score}/100</strong></span>
              <span>
                <span className="text-rose-300">{auditReport.errorCount} err.</span> ·{' '}
                <span className="text-amber-300">{auditReport.warningCount} avert.</span> ·{' '}
                <span className="text-sky-300">{auditReport.infoCount} info</span>
              </span>
            </div>

            <button
              onClick={onAutoRepairSysML}
              disabled={repairBusy || fixableCount === 0}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#00F5D4] hover:bg-[#24ffe2] disabled:opacity-40 text-[#070B14] font-display font-bold text-[11px] transition-all cursor-pointer"
            >
              {repairBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Réparation & re-vérification…
                </>
              ) : fixableCount > 0 ? (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  Auto-Réparer {hasApiKey ? 'avec Gemini' : '(Moteur local)'} ({fixableCount})
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Traçabilité 100 % cohérente
                </>
              )}
            </button>
          </div>

          {lastRepairSummary && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-[11px] space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[9.5px] text-emerald-300 font-bold">
                <span>• RE-VERIFIED ({lastRepairSummary.mode === 'gemini' ? 'GEMINI' : 'LOCAL'})</span>
                <span>{lastRepairSummary.fixes.length} correctif(s)</span>
              </div>
              <p className="text-emerald-100 leading-snug">{lastRepairSummary.summary}</p>
              {lastRepairSummary.fixes.length > 0 && (
                <ul className="space-y-0.5 text-[10px] font-mono text-emerald-200/90 border-t border-emerald-500/20 pt-1">
                  {lastRepairSummary.fixes.map((f, i) => (
                    <li key={i}>✓ {f}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Issue list */}
          <div className="space-y-2">
            {auditReport.issues.length === 0 ? (
              <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Aucune incohérence entre req, bdd, ibd et classes Sᵢ.
              </div>
            ) : (
              auditReport.issues.map((issue) => {
                const st =
                  issue.severity === 'error'
                    ? 'border-rose-500/40 bg-rose-500/8'
                    : issue.severity === 'warning'
                    ? 'border-amber-500/35 bg-amber-500/8'
                    : 'border-sky-500/25 bg-sky-500/6';
                return (
                  <div
                    key={issue.id}
                    onClick={() =>
                      onHighlightTarget(issue.targetIds[0] || '', issue.targetWorkshop)
                    }
                    className={`p-2.5 rounded-xl border cursor-pointer hover:brightness-110 transition-all ${st}`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-[11px] font-semibold text-white leading-tight">
                        {issue.title}
                      </span>
                      <span className="text-[8.5px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-950/80 text-slate-300 shrink-0">
                        {issue.category}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-300 mt-1 leading-relaxed">
                      {issue.description}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[9.5px] font-mono">
                      <span className="text-[#00F5D4] truncate max-w-[230px]">
                        → {issue.suggestedFix}
                      </span>
                      <span className="text-slate-400 shrink-0">
                        {issue.targetWorkshop.replace('sysml-', '')} ↗
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MODE DOUBLE AVIS / CONTRE-EXPERTISE IA */}
      {activeTab === 'adversarial' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="p-3 rounded-xl bg-[#060A12] border border-amber-500/30 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-amber-400" />
                <span className="text-[11px] font-display font-bold text-white uppercase">
                  Double Avis / Contre-Expertise
                </span>
              </div>
              {adversarialReport && (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 uppercase">
                  {adversarialReport.mode}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Un rôle d’ingénieur critique remet en cause les hypothèses actuelles (pivot vs rotule, appartenance aux classes Sᵢ, mobilités, exigences) pour éviter l’excès de confiance.
            </p>
            <button
              onClick={onRunAdversarial}
              disabled={adversarialBusy}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-[#070B14] font-display font-bold text-[11px] transition-all cursor-pointer"
            >
              {adversarialBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Contre-expertise critique en cours…
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  {adversarialReport
                    ? 'Relancer la Contre-Expertise (2e Avis)'
                    : 'Lancer la Contre-Expertise (2e Avis)'}
                </>
              )}
            </button>
          </div>

          {adversarialReport && (
            <>
              <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-[10.5px] text-slate-300 leading-relaxed">
                <span className="font-mono text-[9.5px] text-amber-300 font-bold uppercase mr-1.5">
                  Risque {adversarialReport.overallRisk} :
                </span>
                {adversarialReport.reviewerSummary}
              </div>

              <div className="space-y-2.5">
                {adversarialReport.challenges.map((ch) => {
                  const deltaLabel =
                    ch.deltaH === 0
                      ? 'Δh = 0'
                      : ch.deltaH > 0
                      ? `Δh = +${ch.deltaH} (→ ${ch.projectedH})`
                      : `Δh = ${ch.deltaH} (→ ${ch.projectedH})`;
                  const deltaCls =
                    ch.projectedH === 0 && ch.deltaH < 0
                      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
                      : ch.deltaH > 0
                      ? 'text-rose-300 bg-rose-500/15 border-rose-500/35'
                      : 'text-sky-300 bg-sky-500/15 border-sky-500/35';

                  return (
                    <div
                      key={ch.id}
                      className={`p-2.5 rounded-xl border space-y-2 ${
                        ch.adopted
                          ? 'bg-emerald-500/8 border-emerald-500/40 opacity-85'
                          : 'bg-[#060A12] border-slate-800 hover:border-amber-500/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-[11.5px] font-semibold text-white leading-snug">
                          {ch.title}
                        </span>
                        <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${deltaCls}`}>
                          {deltaLabel}
                        </span>
                      </div>

                      {/* Side-by-side / Stacked Initial vs Counter-Claim comparison */}
                      <div className="grid grid-cols-1 gap-1.5 text-[10.5px]">
                        <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                          <div className="text-[8.5px] font-mono uppercase text-slate-500 font-bold">
                            Analyse initiale
                          </div>
                          <div className="text-slate-300 mt-0.5 leading-snug">
                            {ch.initialClaim}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-amber-500/8 border border-amber-500/30">
                          <div className="flex items-center justify-between text-[8.5px] font-mono uppercase text-amber-300 font-bold">
                            <span>Contre-expertise (2e avis)</span>
                            <span>plausib. {ch.confidenceAlt}%</span>
                          </div>
                          <div className="text-amber-100 mt-0.5 leading-snug">
                            {ch.counterClaim}
                          </div>
                        </div>
                      </div>

                      <p className="text-[10px] text-slate-400 leading-snug">
                        <strong className="text-slate-300">Impact :</strong> {ch.mechanicalImpact}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                        <div className="flex flex-wrap gap-1">
                          {ch.targetIds.slice(0, 3).map((tid) => (
                            <button
                              key={tid}
                              onClick={() => onHighlightTarget(tid)}
                              className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 hover:border-[#00F5D4] cursor-pointer"
                            >
                              {tid}
                            </button>
                          ))}
                        </div>
                        {ch.adopted ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Adoptée
                          </span>
                        ) : (
                          <button
                            onClick={() => onAdoptChallenge(ch)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00F5D4]/15 hover:bg-[#00F5D4]/28 border border-[#00F5D4]/45 text-[#00F5D4] text-[10px] font-mono font-bold cursor-pointer shrink-0"
                          >
                            Adopter la variante
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: INTERACTIVE NATURAL-LANGUAGE COPILOT CHAT */}
      {activeTab === 'guide' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <p className="text-[11px] leading-relaxed text-slate-400">
            Choisissez un objectif : le copilote vous emmène au bon endroit et le met en évidence.
          </p>
          <div className="grid grid-cols-1 gap-2">
            {GUIDANCE_GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  if (g.navigateTo) navigate?.(g.navigateTo);
                  guideTo(g.id);
                }}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-left transition-colors hover:border-[#00F5D4]/50 hover:bg-[#00F5D4]/10"
              >
                <span className="block text-xs font-semibold text-slate-100">{g.label}</span>
                <span className="mt-0.5 block text-[10px] leading-snug text-slate-400">{g.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'chat' && (
        <div ref={feedRef} className="flex-1 overflow-y-auto p-3 space-y-2.5">
          <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 leading-relaxed">
            Corrigez une hypothèse en langage naturel : tous les schémas, torseurs, hyperstatisme{' '}
            <span className="font-mono text-[#00F5D4]">h</span> et diagrammes SysML sont recalculés instantanément.
            <div className="mt-1 text-[10px] font-mono text-slate-500">
              Moteur :{' '}
              <span className={hasApiKey ? 'text-emerald-400' : 'text-amber-400'}>
                {hasApiKey ? 'Gemini API Live' : 'Règles locales (ajoutez une clé Gemini pour mode libre)'}
              </span>
            </div>
          </div>

          {messages.map((m) => (
            <div
              key={m.id}
              className={`p-2.5 rounded-xl text-xs leading-relaxed border ${
                m.role === 'user'
                  ? 'ml-5 bg-[#00F5D4]/12 border-[#00F5D4]/35 text-slate-100'
                  : 'mr-3 bg-[#060A12] border-slate-800 text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 mb-1">
                <span>
                  {m.role === 'user'
                    ? 'INGÉNIEUR'
                    : `COPILOTE (${m.mode === 'gemini' ? 'GEMINI' : 'LOCAL'})`}
                </span>
                <span>{m.timestamp}</span>
              </div>
              <p>{m.content}</p>
              {m.appliedChanges && m.appliedChanges.length > 0 && (
                <ul className="mt-2 pt-1.5 border-t border-slate-800 space-y-0.5 text-[10px] font-mono text-emerald-300">
                  {m.appliedChanges.map((c, idx) => (
                    <li key={idx}>✓ {c}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}

          {busy && (
            <div className="p-2.5 rounded-xl bg-[#060A12] border border-[#00F5D4]/30 text-[11px] font-mono text-[#00F5D4] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Recalcul cinématique & SysML en cours…
            </div>
          )}
        </div>
      )}

      {/* Quick prompt input bar always visible at bottom */}
      <form onSubmit={handleSubmit} className="p-2.5 border-t border-slate-800 bg-[#060A12]/80">
        <div className="flex items-end gap-1.5">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            rows={2}
            placeholder="Ex: Passe L12 en pivot d’axe z…"
            className="flex-1 resize-none px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700/80 focus:border-[#00F5D4] focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!input.trim() || busy}
            className="p-2.5 rounded-lg bg-[#00F5D4] hover:bg-[#19ffdf] disabled:opacity-40 text-[#070B14] transition-colors cursor-pointer shrink-0"
            title="Recalculer le modèle"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
};
