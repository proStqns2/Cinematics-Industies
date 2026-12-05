import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type {
  AdversarialChallenge,
  AdversarialReviewReport,
  CopilotMessage,
  GeminiConfig,
  IngestedPayload,
  MechaProject,
  PipelineProgress,
  TelemetryAgent,
  TelemetryLevel,
  TelemetryLog,
  WorkshopId,
} from './types/mecha';
import { cloneProject, DEMO_SYSTEMS } from './data/demoSystems';
import {
  computeHealthMetrics,
  computeMechanicalAnalysis,
} from './utils/mechanicalCalc';
import {
  loadFullGeminiConfig,
  loadProjectSnapshot,
  purgeStoredApiKey,
  saveEncryptedApiKey,
  saveGeminiConfigMeta,
  saveProjectSnapshot,
} from './utils/cryptoStorage';
import {
  applyCopilotCorrection,
  runFourAgentPipeline,
} from './engine/geminiOrchestrator';
import {
  autoRepairSysMLModel,
  runSysMLQualityAudit,
} from './engine/sysmlAuditor';
import {
  applyAdversarialChallenge,
  runAdversarialReview,
} from './engine/adversarialReviewer';
import { parseMechaJson } from './engine/exportEngine';

import { HeaderHUD } from './components/HeaderHUD';
import { SidebarRail } from './components/SidebarRail';
import { TelemetryConsole } from './components/TelemetryConsole';
import { GeminiCommandModal } from './components/GeminiCommandModal';
import { CopilotDrawer, type CopilotDrawerTab } from './components/CopilotDrawer';

import { IngestionStudio } from './components/workshops/IngestionStudio';
import { KinematicWorkshop } from './components/workshops/KinematicWorkshop';
import { JointGraphWorkshop } from './components/workshops/JointGraphWorkshop';
import { SysMLReqWorkshop } from './components/workshops/SysMLReqWorkshop';
import { SysMLBddWorkshop } from './components/workshops/SysMLBddWorkshop';
import { SysMLIbdWorkshop } from './components/workshops/SysMLIbdWorkshop';
import { ExportDossierWorkshop } from './components/workshops/ExportDossierWorkshop';

function nowStamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

const INITIAL_PROGRESS: PipelineProgress = {
  running: false,
  stepIndex: -1,
  stepLabel: '',
  pct: 0,
  steps: [
    { key: 'vision', label: 'Vision', status: 'idle' },
    { key: 'kinematics', label: 'Cinématique', status: 'idle' },
    { key: 'sysml', label: 'SysML', status: 'idle' },
    { key: 'audit', label: 'Audit', status: 'idle' },
  ],
};

export const App: React.FC = () => {
  const [project, setProject] = useState<MechaProject>(() => {
    return loadProjectSnapshot() ?? cloneProject(DEMO_SYSTEMS[0]);
  });
  const [activeWorkshop, setActiveWorkshop] = useState<WorkshopId>('kinematics');
  const [selectedSolidId, setSelectedSolidId] = useState<string | null>(null);
  const [selectedJointId, setSelectedJointId] = useState<string | null>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotTab, setCopilotTab] = useState<CopilotDrawerTab>('audit');
  const [apiModalOpen, setApiModalOpen] = useState(false);

  // R&D Lab state: live QC re-verification pulse + adversarial 2nd opinion
  const [justReverified, setJustReverified] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);
  const [lastRepairSummary, setLastRepairSummary] = useState<{
    summary: string;
    fixes: string[];
    mode: 'gemini' | 'local';
  } | null>(null);
  const [adversarialReport, setAdversarialReport] =
    useState<AdversarialReviewReport | null>(null);
  const [adversarialBusy, setAdversarialBusy] = useState(false);

  const [geminiConfig, setGeminiConfig] = useState<GeminiConfig>({
    apiKey: '',
    surface: 'auto',
    customBaseUrl: '',
    model: 'gemini-3.8-flash',
    mode: 'flash',
    temperature: 0.25,
    maxRetries: 2,
  });

  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const [logs, setLogs] = useState<TelemetryLog[]>(() => [
    {
      id: 'boot-1',
      timestamp: nowStamp(),
      agent: 'SYSTEM',
      level: 'humor',
      message: 'Initialisation du cortex mécanique… Calibration des axes (O, x⃗, y⃗, z⃗) nominal.',
    },
    {
      id: 'boot-2',
      timestamp: nowStamp(),
      agent: 'CINÉMATIQUE',
      level: 'success',
      message: 'Banc d’essai chargé — cliquez sur un solide Sᵢ pour synchroniser les 6 ateliers.',
    },
  ]);

  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([]);
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const pushLog = useCallback(
    (agent: TelemetryAgent, level: TelemetryLevel, message: string, detail?: string) => {
      setLogs((prev) => [
        ...prev.slice(-140),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowStamp(),
          agent,
          level,
          message,
          detail,
        },
      ]);
    },
    []
  );

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Hydrate encrypted Gemini API key & config on mount
  useEffect(() => {
    loadFullGeminiConfig().then((cfg) => {
      setGeminiConfig(cfg);
      if (cfg.apiKey) {
        pushLog('SYSTEM', 'info', `Clé API Gemini déchiffrée localement (${cfg.model}).`);
      }
    });
  }, [pushLog]);

  // Persist active project snapshot cleanly on updates
  useEffect(() => {
    saveProjectSnapshot(project);
  }, [project]);

  const analysis = useMemo(() => computeMechanicalAnalysis(project), [project]);
  const health = useMemo(() => computeHealthMetrics(project, analysis), [project, analysis]);
  const auditReport = useMemo(
    () => runSysMLQualityAudit(project, justReverified),
    [project, justReverified]
  );
  const openAmbiguitiesCount = useMemo(
    () => project.ambiguities.filter((a) => !a.resolved).length,
    [project.ambiguities]
  );

  // Brief "• RE-VERIFIED" status flash after model repairs or edits (debounced)
  const reverifyTimerRef = useRef<number | null>(null);
  const triggerReverifyPulse = useCallback(() => {
    setJustReverified(true);
    if (reverifyTimerRef.current !== null) {
      window.clearTimeout(reverifyTimerRef.current);
    }
    reverifyTimerRef.current = window.setTimeout(() => {
      setJustReverified(false);
      reverifyTimerRef.current = null;
    }, 6000);
  }, []);

  useEffect(() => {
    return () => {
      if (reverifyTimerRef.current !== null) window.clearTimeout(reverifyTimerRef.current);
    };
  }, []);

  const handleSaveGeminiConfig = async (next: GeminiConfig) => {
    const mode = await saveEncryptedApiKey(next.apiKey);
    const { apiKey: _ignore, ...meta } = next;
    saveGeminiConfigMeta(meta);
    setGeminiConfig(next);
    if (next.apiKey.trim()) {
      pushLog(
        'SYSTEM',
        'success',
        `Configuration Gemini enregistrée (${next.model} · ${
          mode === 'aes-gcm' ? 'AES-GCM 256' : 'local'
        }).`
      );
      notify('Clé & configuration Gemini sauvegardées localement.');
    }
  };

  const handlePurgeKey = () => {
    purgeStoredApiKey();
    setGeminiConfig((prev) => ({
      ...prev,
      apiKey: '',
      lastTestOk: undefined,
      lastTestedAt: undefined,
      resolvedSurface: undefined,
    }));
    pushLog('SYSTEM', 'warn', 'Clé API Gemini purgée du coffre local.');
    notify('Clé API purgée.');
  };

  const handleSelectDemo = (demoId: string) => {
    const found = DEMO_SYSTEMS.find((d) => d.id === demoId);
    if (!found) return;
    const fresh = cloneProject(found);
    setProject(fresh);
    setSelectedSolidId(null);
    setSelectedJointId(null);
    setCopilotMessages([]);
    setLastRepairSummary(null);
    setAdversarialReport(null);
    setJustReverified(false);
    const a = computeMechanicalAnalysis(fresh);
    pushLog(
      'CINÉMATIQUE',
      'humor',
      `Démo chargée : ${fresh.name} — N=${a.N}, L=${a.L}, γ=${a.gamma}, h=${a.h}${
        a.h > 0 ? ' (le bureau des méthodes sort les comparateurs !)' : ' (isostatisme parfait !)'
      }`
    );
    notify(`Système chargé : ${fresh.name}`);
  };

  const handleImportMechaJson = async (file: File) => {
    const text = await file.text();
    const loaded = parseMechaJson(text);
    setProject(loaded);
    setSelectedSolidId(null);
    setSelectedJointId(null);
    setLastRepairSummary(null);
    setAdversarialReport(null);
    setActiveWorkshop('kinematics');
    pushLog('SYSTEM', 'success', `Projet importé : ${loaded.name} (${file.name}).`);
    notify(`Projet "${loaded.name}" chargé.`);
  };

  const handleRunPipeline = async (payload: IngestedPayload) => {
    setConsoleOpen(true);
    setProgress({
      running: true,
      stepIndex: 0,
      stepLabel: 'Initialisation…',
      pct: 5,
      steps: INITIAL_PROGRESS.steps.map((s, i) => ({
        ...s,
        status: i === 0 ? 'active' : 'idle',
      })),
    });

    try {
      const { project: built, resolvedSurface } = await runFourAgentPipeline(
        payload,
        geminiConfig,
        {
          onLog: pushLog,
          onStep: (idx, label, pct) => {
            setProgress((prev) => ({
              running: idx < 4,
              stepIndex: idx,
              stepLabel: label,
              pct,
              steps: prev.steps.map((s, i) => ({
                ...s,
                status: i < idx ? 'done' : i === idx && idx < 4 ? 'active' : idx >= 4 ? 'done' : 'idle',
              })),
            }));
          },
        }
      );

      // Remember working Google surface for future calls
      if (resolvedSurface !== geminiConfig.resolvedSurface) {
        const updatedCfg: GeminiConfig = {
          ...geminiConfig,
          resolvedSurface,
          lastTestOk: true,
          lastTestedAt: new Date().toISOString(),
        };
        setGeminiConfig(updatedCfg);
        const { apiKey: _k, ...meta } = updatedCfg;
        saveGeminiConfigMeta(meta);
      }

      setProject(built);
      setSelectedSolidId(null);
      setSelectedJointId(null);
      setCopilotMessages([]);
      setLastRepairSummary(null);
      setAdversarialReport(null);
      setActiveWorkshop('kinematics');
      setCopilotTab('audit');
      setCopilotOpen(true);
      notify(`Modèle "${built.name}" reconstruit par Gemini !`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur pipeline Gemini.';
      pushLog('SYSTEM', 'error', `Échec orchestration : ${msg}`);
      setProgress((prev) => ({
        ...prev,
        running: false,
        steps: prev.steps.map((s) => (s.status === 'active' ? { ...s, status: 'error' } : s)),
      }));
      notify('Erreur API Gemini — vérifiez la console de télémétrie.');
    }
  };

  const handleCopilotSend = async (msg: string) => {
    const userEntry: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      timestamp: nowStamp(),
      content: msg,
    };
    setCopilotMessages((prev) => [...prev, userEntry]);
    setCopilotBusy(true);
    try {
      const res = await applyCopilotCorrection(project, msg, geminiConfig, pushLog);
      setProject(res.updatedProject);
      setCopilotMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          timestamp: nowStamp(),
          content: res.reply,
          appliedChanges: res.appliedChanges,
          mode: res.mode,
        },
      ]);
      if (res.appliedChanges.length > 0) {
        triggerReverifyPulse();
        notify(`${res.appliedChanges.length} modification(s) appliquée(s) !`);
      }
    } finally {
      setCopilotBusy(false);
    }
  };

  const handleAutoRepairSysML = async () => {
    if (repairBusy) return;
    setRepairBusy(true);
    try {
      const res = await autoRepairSysMLModel(project, auditReport, geminiConfig, pushLog);
      setProject(res.updatedProject);
      setLastRepairSummary({
        summary: res.summary,
        fixes: res.appliedFixes,
        mode: res.mode,
      });
      triggerReverifyPulse();
      notify(`QC SysML : ${res.appliedFixes.length} correctif(s) appliqué(s) !`);
    } finally {
      setRepairBusy(false);
    }
  };

  const handleRunAdversarial = async () => {
    if (adversarialBusy) return;
    setAdversarialBusy(true);
    try {
      const rep = await runAdversarialReview(project, geminiConfig, pushLog);
      setAdversarialReport(rep);
      notify(`Contre-expertise : ${rep.challenges.length} variante(s) proposée(s).`);
    } finally {
      setAdversarialBusy(false);
    }
  };

  const handleAdoptChallenge = (challenge: AdversarialChallenge) => {
    const res = applyAdversarialChallenge(project, challenge);
    setProject(res.updatedProject);
    setAdversarialReport((prev) =>
      prev
        ? {
            ...prev,
            challenges: prev.challenges.map((c) =>
              c.id === challenge.id ? { ...c, adopted: true } : c
            ),
          }
        : null
    );
    pushLog(
      'LABO',
      'success',
      `Variante adoptée (${challenge.id}) : ${res.changeLog}`
    );
    triggerReverifyPulse();
    notify(`Variante adoptée : ${challenge.title}`);
  };

  const handleHighlightTarget = (targetId: string, workshopHint?: WorkshopId) => {
    if (workshopHint) {
      setActiveWorkshop(workshopHint);
    }
    if (!targetId) return;
    if (project.solids.some((s) => s.id === targetId)) {
      setSelectedSolidId(targetId);
      setSelectedJointId(null);
    } else if (project.joints.some((j) => j.id === targetId)) {
      setSelectedJointId(targetId);
      setActiveWorkshop('joints');
    } else if (project.requirements.some((r) => r.id === targetId)) {
      setActiveWorkshop('sysml-req');
    } else if (project.bddBlocks.some((b) => b.id === targetId)) {
      const blk = project.bddBlocks.find((b) => b.id === targetId);
      if (blk?.solidIds?.[0]) setSelectedSolidId(blk.solidIds[0]);
      if (!workshopHint) setActiveWorkshop('sysml-bdd');
    } else if (project.ibd.connectors.some((c) => c.id === targetId)) {
      setActiveWorkshop('sysml-ibd');
    }
  };

  const handleUpdateProject = useCallback(
    (updater: (p: MechaProject) => MechaProject) => {
      setProject((prev) => updater(prev));
      triggerReverifyPulse();
    },
    [triggerReverifyPulse]
  );

  const openAuditTab = () => {
    setCopilotTab('qc');
    setCopilotOpen(true);
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#070B14] text-slate-100">
      {/* Top Aerospace HUD Header */}
      <HeaderHUD
        project={project}
        analysis={analysis}
        health={health}
        auditReport={auditReport}
        geminiConfig={geminiConfig}
        openAmbiguitiesCount={openAmbiguitiesCount}
        copilotOpen={copilotOpen}
        onSelectDemo={handleSelectDemo}
        onOpenIngestion={() => setActiveWorkshop('ingestion')}
        onOpenApiModal={() => setApiModalOpen(true)}
        onToggleCopilot={() => setCopilotOpen((v) => !v)}
        onOpenAuditTab={openAuditTab}
        onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
      />

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <SidebarRail
          activeWorkshop={activeWorkshop}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileNavOpen}
          solids={project.solids}
          selectedSolidId={selectedSolidId}
          consoleOpen={consoleOpen}
          logCount={logs.length}
          onSelectWorkshop={setActiveWorkshop}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onCloseMobile={() => setMobileNavOpen(false)}
          onSelectSolid={(id) => {
            setSelectedSolidId(id);
            if (id) setSelectedJointId(null);
          }}
          onToggleConsole={() => setConsoleOpen((v) => !v)}
        />

        {/* Active Workshop Stage */}
        <main className="flex-1 min-w-0 h-full overflow-hidden relative">
          {activeWorkshop === 'ingestion' && (
            <IngestionStudio
              hasApiKey={geminiConfig.apiKey.trim().length > 0}
              progress={progress}
              activeProjectId={project.id}
              onRunPipeline={handleRunPipeline}
              onSelectDemo={handleSelectDemo}
              onImportMechaJson={handleImportMechaJson}
              onOpenApiModal={() => setApiModalOpen(true)}
              onGoToKinematics={() => setActiveWorkshop('kinematics')}
            />
          )}

          {activeWorkshop === 'kinematics' && (
            <KinematicWorkshop
              project={project}
              analysis={analysis}
              selectedSolidId={selectedSolidId}
              selectedJointId={selectedJointId}
              onSelectSolid={(id) => {
                setSelectedSolidId(id);
                if (id) setSelectedJointId(null);
              }}
              onSelectJoint={(id) => {
                setSelectedJointId(id);
                if (id) setSelectedSolidId(null);
              }}
              onOpenJointWorkshop={(jid) => {
                setSelectedJointId(jid);
                setActiveWorkshop('joints');
              }}
              onNotify={notify}
            />
          )}

          {activeWorkshop === 'joints' && (
            <JointGraphWorkshop
              project={project}
              analysis={analysis}
              selectedSolidId={selectedSolidId}
              selectedJointId={selectedJointId}
              onSelectSolid={setSelectedSolidId}
              onSelectJoint={setSelectedJointId}
              onUpdateProject={handleUpdateProject}
              onNotify={notify}
            />
          )}

          {activeWorkshop === 'sysml-req' && (
            <SysMLReqWorkshop
              project={project}
              selectedSolidId={selectedSolidId}
              onUpdateProject={handleUpdateProject}
              onRunAuditPrompt={(prompt) => {
                setCopilotTab('chat');
                setCopilotOpen(true);
                handleCopilotSend(prompt);
              }}
              onOpenQcAudit={openAuditTab}
              onNotify={notify}
            />
          )}

          {activeWorkshop === 'sysml-bdd' && (
            <SysMLBddWorkshop
              project={project}
              selectedSolidId={selectedSolidId}
              onSelectSolid={setSelectedSolidId}
              onUpdateProject={handleUpdateProject}
              onNotify={notify}
            />
          )}

          {activeWorkshop === 'sysml-ibd' && (
            <SysMLIbdWorkshop
              project={project}
              selectedSolidId={selectedSolidId}
              onSelectSolid={setSelectedSolidId}
              onUpdateProject={handleUpdateProject}
              onNotify={notify}
            />
          )}

          {activeWorkshop === 'export' && (
            <ExportDossierWorkshop
              project={project}
              analysis={analysis}
              health={health}
              onImportMechaJson={handleImportMechaJson}
              onNavigateWorkshop={setActiveWorkshop}
              onNotify={notify}
            />
          )}

          {/* Sleek floating toast pill */}
          {toast && (
            <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full glass-panel-cyan text-xs font-mono text-[#00F5D4] shadow-2xl pointer-events-none">
              ✓ {toast}
            </div>
          )}
        </main>

        {/* Collapsible Right Copilot & Auditor Drawer */}
        <CopilotDrawer
          open={copilotOpen}
          activeTab={copilotTab}
          onChangeTab={setCopilotTab}
          health={health}
          analysis={analysis}
          auditReport={auditReport}
          lastRepairSummary={lastRepairSummary}
          repairBusy={repairBusy}
          adversarialReport={adversarialReport}
          adversarialBusy={adversarialBusy}
          ambiguities={project.ambiguities}
          messages={copilotMessages}
          busy={copilotBusy}
          hasApiKey={geminiConfig.apiKey.trim().length > 0}
          onClose={() => setCopilotOpen(false)}
          onSendMessage={handleCopilotSend}
          onAutoRepairSysML={handleAutoRepairSysML}
          onRunAdversarial={handleRunAdversarial}
          onAdoptChallenge={handleAdoptChallenge}
          onHighlightTarget={handleHighlightTarget}
        />
      </div>

      {/* Bottom Live Telemetry Console */}
      <TelemetryConsole
        logs={logs}
        open={consoleOpen}
        progress={progress}
        onToggle={() => setConsoleOpen((v) => !v)}
        onClear={() => setLogs([])}
      />

      {/* Gemini API Command Panel Modal */}
      <GeminiCommandModal
        open={apiModalOpen}
        config={geminiConfig}
        onClose={() => setApiModalOpen(false)}
        onSave={handleSaveGeminiConfig}
        onPurgeKey={handlePurgeKey}
      />
    </div>
  );
};

export default App;
