import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  HelpCircle,
  Info,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  CONVERSATION_STARTERS,
  SYSML_WORKFLOW_STAGES,
  type CopilotChatTurn,
  type SysmlCopilotMode,
  type SysmlWorkflowStage,
  type TrackedProposedOperation,
} from './sysmlCopilotSchema';

interface SysMLCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  activeDiagram: string;
  stage: SysmlWorkflowStage;
  onStageChange: (stage: SysmlWorkflowStage) => void;
  mode: SysmlCopilotMode;
  onModeChange: (mode: SysmlCopilotMode) => void;
  turns: CopilotChatTurn[];
  loading: boolean;
  onSend: (message: string, overrideStage?: SysmlWorkflowStage, overrideMode?: SysmlCopilotMode) => void;
  onCancel: () => void;
  onClearHistory: () => void;
  onApproveAndApply: (turnId: string, opId: string, editedPayload?: Record<string, unknown>) => void;
  onRejectOp: (turnId: string, opId: string) => void;
  onApplyAllPending: (turnId: string) => void;
  onUndoLastApply: () => void;
  canUndo: boolean;
  embedded?: boolean;
}

const MODE_OPTIONS: Array<{ id: SysmlCopilotMode; label: string }> = [
  { id: 'guided', label: 'Guidé MBSE' },
  { id: 'requirements', label: 'Exigences' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'diagram', label: 'Diagrammes' },
  { id: 'consistency', label: 'Cohérence' },
  { id: 'review', label: 'Revue Modèle' },
  { id: 'tutor', label: 'Tuteur SysML' },
  { id: 'evolution', label: 'Évolution' },
  { id: 'documentation', label: 'Doc SRS/SAD' },
];

export const OperationApprovalCard: React.FC<{
  op: TrackedProposedOperation;
  onApproveAndApply: (editedPayload?: Record<string, unknown>) => void;
  onReject: () => void;
}> = ({ op, onApproveAndApply, onReject }) => {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftJson, setDraftJson] = useState(() => JSON.stringify(op.payload, null, 2));
  const [jsonErr, setJsonErr] = useState<string | null>(null);

  const isUnsupported = !op.supported || op.kind === 'unsupported_extension';
  const isFinding = op.kind === 'validation_finding';
  const isDone = op.status === 'applied' || op.status === 'rejected';

  const statusBadge =
    op.status === 'applied'
      ? 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300'
      : op.status === 'rejected'
        ? 'border-slate-600 bg-slate-900 text-slate-400 line-through'
        : op.status === 'failed'
          ? 'border-rose-500/60 bg-rose-950/50 text-rose-300'
          : isUnsupported
            ? 'border-amber-500/50 bg-amber-950/40 text-amber-300'
            : 'border-cyan-400/50 bg-cyan-950/40 text-cyan-200';

  const handleApply = () => {
    if (editing) {
      try {
        const parsed = JSON.parse(draftJson) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setJsonErr('Le payload doit être un objet JSON.');
          return;
        }
        setJsonErr(null);
        setEditing(false);
        onApproveAndApply(parsed);
        return;
      } catch (e) {
        setJsonErr(e instanceof Error ? e.message : 'JSON invalide.');
        return;
      }
    }
    onApproveAndApply();
  };

  return (
    <div className="rounded-lg border border-slate-700/90 bg-[#0b1017] p-2.5 text-[11px] shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-start gap-1.5 text-left cursor-pointer"
        >
          {expanded ? (
            <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          ) : (
            <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[9px] uppercase tracking-wider text-amber-300">
                {op.kind}
              </span>
              <span className="font-mono text-[9px] text-slate-500">· conf:{op.confidence}</span>
            </div>
            <div className="font-semibold text-slate-100 leading-snug">{op.title}</div>
          </div>
        </button>

        <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[8.5px] uppercase ${statusBadge}`}>
          {isUnsupported
            ? 'FUTURE EXT.'
            : isFinding
              ? 'CONSTAT'
              : op.status === 'applied'
                ? 'APPLIQUÉ'
                : op.status === 'rejected'
                  ? 'REJETÉ'
                  : op.status === 'failed'
                    ? 'ERREUR'
                    : 'EN ATTENTE'}
        </span>
      </div>

      {op.rationale && (
        <p className="mt-1 pl-5 text-[10.5px] leading-relaxed text-slate-400">{op.rationale}</p>
      )}

      {op.validationIssues && op.validationIssues.length > 0 && (
        <div className="mt-1.5 ml-5 rounded border border-amber-500/35 bg-amber-950/25 px-2 py-1 text-[10px] text-amber-200">
          {op.validationIssues.join(' ')}
        </div>
      )}

      {op.appliedMessage && (
        <div
          className={`mt-1.5 ml-5 rounded border px-2 py-1 text-[10px] ${
            op.status === 'applied'
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
          }`}
        >
          {op.appliedMessage}
        </div>
      )}

      {expanded && (
        <div className="mt-2 ml-5 space-y-1.5">
          {editing ? (
            <>
              <textarea
                rows={6}
                value={draftJson}
                onChange={(e) => setDraftJson(e.target.value)}
                className="w-full rounded border border-cyan-500/60 bg-black/80 p-2 font-mono text-[10px] text-cyan-100 focus:outline-none"
              />
              {jsonErr && <div className="text-[10px] text-rose-300">{jsonErr}</div>}
            </>
          ) : (
            <pre className="max-h-36 overflow-auto rounded border border-slate-800 bg-black/70 p-2 font-mono text-[9.5px] text-slate-300">
              {JSON.stringify(op.payload, null, 2)}
            </pre>
          )}
        </div>
      )}

      {!isDone && !isUnsupported && !isFinding && (
        <div className="mt-2 ml-5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1 rounded border border-emerald-400/70 bg-emerald-900/50 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-200 hover:bg-emerald-800/70 cursor-pointer"
          >
            <Check className="h-3 w-3" />
            {editing ? 'Valider JSON & Appliquer' : 'Approuver & Appliquer'}
          </button>
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setEditing((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[9.5px] text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200 cursor-pointer"
          >
            <Edit3 className="h-3 w-3" />
            {editing ? 'Annuler édit.' : 'Éditer'}
          </button>
          <button
            type="button"
            onClick={onReject}
            className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/30 px-2 py-0.5 font-mono text-[9.5px] text-rose-300 hover:bg-rose-950/60 cursor-pointer"
          >
            <XCircle className="h-3 w-3" />
            Rejeter
          </button>
        </div>
      )}
    </div>
  );
};

export const SysMLCopilotDrawer: React.FC<SysMLCopilotDrawerProps> = ({
  open,
  onClose,
  activeDiagram,
  stage,
  onStageChange,
  mode,
  onModeChange,
  turns,
  loading,
  onSend,
  onCancel,
  onClearHistory,
  onApproveAndApply,
  onRejectOp,
  onApplyAllPending,
  onUndoLastApply,
  canUndo,
  embedded = false,
}) => {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns.length, loading]);

  if (!open && !embedded) return null;

  const submit = () => {
    const clean = input.trim();
    if (!clean || loading) return;
    setInput('');
    onSend(clean);
  };

  return (
    <aside
      aria-label="SYSML COPILOT — POWERED BY GEMINI"
      className={
        embedded
          ? 'flex h-[680px] flex-col overflow-hidden rounded-xl border border-[#087A50]/55 bg-[#0a0f15] shadow-xl'
          : 'fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-[#087A50]/65 bg-[#080c12]/98 shadow-2xl backdrop-blur-xl'
      }
    >
      {/* Header */}
      <div className="border-b border-slate-800 bg-[#0d131c] px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#20B879]/60 bg-[#063C2C]/80 text-[#20B879]">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#E6EDF3]">
                SYSML COPILOT <span className="text-[#20B879]">— GEMINI</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[9px] text-slate-400">
                <ShieldCheck className="h-2.5 w-2.5 text-[#20B879]" />
                <span>Vue: {activeDiagram.toUpperCase()}</span>
                <span>·</span>
                <span className="text-[#C9AD72]">Approbation humaine</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {canUndo && (
              <button
                type="button"
                title="Annuler la dernière application Copilot (rollback)"
                onClick={onUndoLastApply}
                className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/40 px-1.5 py-1 font-mono text-[9px] text-amber-200 hover:bg-amber-950/70 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Undo
              </button>
            )}
            <button
              type="button"
              title="Effacer la conversation"
              onClick={onClearHistory}
              className="rounded border border-slate-800 bg-slate-900/70 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            {!embedded && (
              <button
                type="button"
                title="Fermer le panneau Copilot"
                onClick={onClose}
                className="rounded border border-slate-800 bg-slate-900/70 p-1 text-slate-400 hover:border-slate-600 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Stage & Capability selector */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <select
            value={stage}
            onChange={(e) => onStageChange(e.target.value as SysmlWorkflowStage)}
            className="rounded border border-slate-700 bg-[#080c12] px-2 py-1 font-mono text-[9.5px] text-slate-200 focus:border-[#20B879] focus:outline-none cursor-pointer"
          >
            {SYSML_WORKFLOW_STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shortLabel}
              </option>
            ))}
          </select>
          <select
            value={mode}
            onChange={(e) => onModeChange(e.target.value as SysmlCopilotMode)}
            className="rounded border border-slate-700 bg-[#080c12] px-2 py-1 font-mono text-[9.5px] text-slate-200 focus:border-[#20B879] focus:outline-none cursor-pointer"
          >
            {MODE_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                Mode : {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {turns.length === 0 && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#087A50]/40 bg-[#063C2C]/20 p-3 text-[11px] leading-relaxed text-slate-300">
              <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#20B879]">
                <Sparkles className="h-3.5 w-3.5" />
                Ingénieur Systèmes &amp; MBSE Assisté
              </div>
              Posez une question ou démarrez une étape. Le copilote distingue{' '}
              <strong className="text-white">faits confirmés</strong>,{' '}
              <strong className="text-amber-200">hypothèses</strong> et{' '}
              <strong className="text-cyan-200">informations manquantes</strong>. Aucune modification n’est appliquée sans votre clic{' '}
              <strong className="text-emerald-300">Approuver &amp; Appliquer</strong>.
            </div>

            <div className="space-y-1.5">
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                Amorces de conversation
              </div>
              {CONVERSATION_STARTERS.map((st) => (
                <button
                  key={st.label}
                  type="button"
                  onClick={() => onSend(st.prompt, st.stage, st.mode)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0f1621] px-2.5 py-2 text-left text-[11px] text-slate-200 transition hover:border-[#20B879]/60 hover:bg-[#131d2b] cursor-pointer"
                >
                  <span>{st.label}</span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((turn) => {
          if (turn.role === 'user') {
            return (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-[90%] rounded-xl rounded-tr-sm border border-[#20B879]/40 bg-[#063C2C]/55 px-3 py-2 text-[11.5px] leading-relaxed text-emerald-50">
                  <div className="mb-0.5 font-mono text-[8.5px] uppercase tracking-wider text-[#7BF0BE]/80">
                    Vous · {turn.stage.replace('_', ' ')}
                  </div>
                  <div className="whitespace-pre-wrap">{turn.text}</div>
                </div>
              </div>
            );
          }

          if (turn.role === 'error') {
            return (
              <div
                key={turn.id}
                className="rounded-xl border border-rose-500/45 bg-rose-950/30 p-3 text-[11px] text-rose-200"
              >
                <div className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Erreur Copilot (mode manuel intact)
                </div>
                <p className="mt-1 leading-relaxed">{turn.text}</p>
              </div>
            );
          }

          const out = turn.output;
          const ops = turn.operations || [];
          const actionablePending = ops.filter(
            (o) =>
              o.status === 'pending' &&
              o.supported &&
              o.kind !== 'unsupported_extension' &&
              o.kind !== 'validation_finding'
          );

          return (
            <div
              key={turn.id}
              className="space-y-2.5 rounded-xl border border-slate-800 bg-[#0e141e] p-3 text-[11.5px] text-slate-200"
            >
              {/* Meta badge */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800/80 pb-1.5 font-mono text-[8.5px] uppercase tracking-wider">
                <span
                  className={
                    turn.meta?.engine === 'gemini-live'
                      ? 'text-[#20B879]'
                      : 'text-amber-300'
                  }
                >
                  {turn.meta?.engine === 'gemini-live'
                    ? `● LIVE ${turn.meta.providerName || turn.meta.provider} (${turn.meta.model})`
                    : '◐ MODE GUIDÉ LOCAL (fallback sans clé)'}
                </span>
                {typeof turn.meta?.latencyMs === 'number' && turn.meta.latencyMs > 0 && (
                  <span className="text-slate-500">{turn.meta.latencyMs} ms</span>
                )}
              </div>

              {/* Summary */}
              <p className="leading-relaxed text-slate-100 whitespace-pre-wrap">
                {out?.summary || turn.text}
              </p>

              {/* Facts / Assumptions / Missing Info */}
              {out && out.facts.length > 0 && (
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-2 text-[10.5px]">
                  <div className="mb-1 flex items-center gap-1 font-mono text-[9px] font-bold uppercase text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Faits confirmés ({out.facts.length})
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-slate-300">
                    {out.facts.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}

              {out && out.assumptions.length > 0 && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-950/20 p-2 text-[10.5px]">
                  <div className="mb-1 flex items-center gap-1 font-mono text-[9px] font-bold uppercase text-amber-300">
                    <Info className="h-3 w-3" /> Hypothèses à valider ({out.assumptions.length})
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-amber-100/85">
                    {out.assumptions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}

              {out && out.missingInfo.length > 0 && (
                <div className="rounded-lg border border-cyan-500/25 bg-cyan-950/20 p-2 text-[10.5px]">
                  <div className="mb-1 flex items-center gap-1 font-mono text-[9px] font-bold uppercase text-cyan-300">
                    <HelpCircle className="h-3 w-3" /> Informations manquantes ({out.missingInfo.length})
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-cyan-100/85">
                    {out.missingInfo.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              {out && out.clarifyingQuestions.length > 0 && (
                <div className="space-y-1">
                  <div className="font-mono text-[9px] font-bold uppercase text-slate-400">
                    Questions de clarification (cliquer pour répondre)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {out.clarifyingQuestions.map((q, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setInput((prev) => (prev ? `${prev}\n${q} -> ` : `${q} -> `))}
                        className="rounded border border-slate-700 bg-slate-900/90 px-2 py-1 text-left text-[10px] text-slate-300 hover:border-cyan-400/60 hover:text-cyan-100 cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {out && out.warnings.length > 0 && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-2 text-[10px] text-rose-200">
                  {out.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Proposed Operations with Human Approval */}
              {ops.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#C9AD72]">
                      Opérations proposées ({ops.length})
                    </span>
                    {actionablePending.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onApplyAllPending(turn.id)}
                        className="rounded border border-emerald-400/60 bg-emerald-950/60 px-2 py-0.5 font-mono text-[9px] font-semibold text-emerald-200 hover:bg-emerald-900 cursor-pointer"
                      >
                        Tout approuver ({actionablePending.length})
                      </button>
                    )}
                  </div>
                  {ops.map((op) => (
                    <OperationApprovalCard
                      key={op.opId}
                      op={op}
                      onApproveAndApply={(edited) => onApproveAndApply(turn.id, op.opId, edited)}
                      onReject={() => onRejectOp(turn.id, op.opId)}
                    />
                  ))}
                </div>
              )}

              {/* Honest Heuristic Notice */}
              {out?.verificationNotice && (
                <div className="border-t border-slate-800/80 pt-1.5 font-mono text-[8.5px] leading-relaxed text-slate-500">
                  {out.verificationNotice}
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center justify-between rounded-xl border border-[#20B879]/40 bg-[#063C2C]/25 px-3 py-2.5 text-[11px] text-[#7BF0BE]">
            <div className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Analyse MBSE en cours via /api/sysml-copilot…</span>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 rounded border border-rose-500/50 bg-rose-950/40 px-2 py-0.5 font-mono text-[9px] text-rose-200 hover:bg-rose-950/70 cursor-pointer"
            >
              <Square className="h-2.5 w-2.5" />
              Stop
            </button>
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-slate-800 bg-[#0d131c] p-3">
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Décrivez votre système, demandez des exigences, une architecture BDD/IBD ou un audit… (Entrée = envoyer)"
            className="flex-1 resize-none rounded-lg border border-slate-700 bg-[#080c12] px-2.5 py-2 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:border-[#20B879] focus:outline-none"
          />
          <button
            type="button"
            disabled={loading || !input.trim()}
            onClick={submit}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#20B879]/75 bg-[#087A50] text-white hover:brightness-110 disabled:opacity-40 cursor-pointer"
            title="Envoyer au SysML Copilot"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between font-mono text-[8.5px] text-slate-500">
          <span>Clé serveur GEMINI_API_KEY (zéro exposition client)</span>
          <span>PAR = extension future</span>
        </div>
      </div>
    </aside>
  );
};
