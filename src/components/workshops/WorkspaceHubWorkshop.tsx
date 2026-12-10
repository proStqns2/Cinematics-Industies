import React, { useEffect, useState } from 'react';
import {
  Users,
  Plus,
  Copy,
  Check,
  CloudUpload,
  FolderOpen,
  Trash2,
  History,
  MessageSquare,
  Send,
  UserPlus,
  Sparkles,
  RefreshCw,
  LogIn,
  GitBranch,
  Layers,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { MechaProject } from '../../types/mecha';
import {
  addProjectComment,
  createCloudWorkspace,
  createVersionSnapshot,
  deleteCloudProject,
  deleteProjectComment,
  joinWorkspaceByCode,
  listProjectComments,
  listProjectVersions,
  listWorkspaceMembers,
  type CloudCommentRow,
  type CloudProjectRow,
  type CloudVersionRow,
  type CloudWorkspace,
  type OnlineCollaborator,
  type OpenWorkTab,
  type UserProfile,
  type WorkspaceMemberRow,
} from '../../engine/supabaseWorkspace';
import { MiniKinematicPreview } from '../kinematics/MiniKinematicPreview';
import { LiveCollaborativeRoom } from '../live/LiveCollaborativeRoom';
import { createBlankKinematicProject, cloneProject } from '../../data/demoSystems';

interface WorkspaceHubWorkshopProps {
  userId: string | null;
  profile: UserProfile | null;
  workspaces: CloudWorkspace[];
  activeWorkspaceId: string | null;
  cloudProjects: CloudProjectRow[];
  openTabs: OpenWorkTab[];
  activeTabId: string;
  onlineUsers: OnlineCollaborator[];
  loading: boolean;
  onOpenAuthModal: () => void;
  onSelectWorkspace: (wsId: string) => void;
  onRefreshWorkspaces: (selectId?: string) => Promise<void>;
  onOpenCloudProjectInTab: (row: CloudProjectRow, openBuilder?: boolean) => void;
  onSaveActiveTabToCloud: () => Promise<void>;
  onCreateNewLocalTab: (proj: MechaProject, openBuilder?: boolean) => void;
  onSwitchTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onRestoreVersionIntoTab: (projectId: string, project: MechaProject) => void;
  onSyncRemoteProject?: (project: MechaProject, meta: { senderName: string; reason: string }) => void;
  onQuickAddSharedJoint?: (label: string) => void;
  onNotify: (msg: string) => void;
}

export const WorkspaceHubWorkshop: React.FC<WorkspaceHubWorkshopProps> = ({
  userId,
  profile,
  workspaces,
  activeWorkspaceId,
  cloudProjects,
  openTabs,
  activeTabId,
  onlineUsers,
  loading,
  onOpenAuthModal,
  onSelectWorkspace,
  onRefreshWorkspaces,
  onOpenCloudProjectInTab,
  onSaveActiveTabToCloud,
  onCreateNewLocalTab,
  onSwitchTab,
  onCloseTab,
  onRestoreVersionIntoTab,
  onSyncRemoteProject,
  onQuickAddSharedJoint,
  onNotify,
}) => {
  const [newWsName, setNewWsName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [members, setMembers] = useState<WorkspaceMemberRow[]>([]);
  const [inspectProject, setInspectProject] = useState<CloudProjectRow | null>(null);
  const [versions, setVersions] = useState<CloudVersionRow[]>([]);
  const [comments, setComments] = useState<CloudCommentRow[]>([]);
  const [versionLabel, setVersionLabel] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [commentRef, setCommentRef] = useState('');

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  useEffect(() => {
    if (!userId || !activeWs) {
      setMembers([]);
      return;
    }
    listWorkspaceMembers(activeWs.id)
      .then(setMembers)
      .catch(() => setMembers([]));
  }, [userId, activeWs?.id]);

  useEffect(() => {
    if (!inspectProject) {
      setVersions([]);
      setComments([]);
      return;
    }
    Promise.all([
      listProjectVersions(inspectProject.id).catch(() => []),
      listProjectComments(inspectProject.id).catch(() => []),
    ]).then(([vs, cs]) => {
      setVersions(vs);
      setComments(cs);
    });
  }, [inspectProject?.id]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !newWsName.trim() || busyAction) return;
    setBusyAction(true);
    try {
      const ws = await createCloudWorkspace(userId, newWsName.trim(), 'Espace collaboratif Multi-Work');
      setNewWsName('');
      await onRefreshWorkspaces(ws.id);
      onNotify(`Workspace « ${ws.name} » créé ! Code d’invitation : ${ws.invite_code}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur création workspace.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !joinCode.trim() || busyAction) return;
    setBusyAction(true);
    try {
      const wsId = await joinWorkspaceByCode(joinCode);
      setJoinCode('');
      await onRefreshWorkspaces(wsId);
      onNotify('Vous avez rejoint le workspace collaboratif !');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Code invalide.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!activeWs) return;
    try {
      await navigator.clipboard.writeText(activeWs.invite_code);
      setCopiedCode(true);
      onNotify(`Code ${activeWs.invite_code} copié ! Partagez-le à vos coéquipiers.`);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      onNotify(`Code d’invitation : ${activeWs.invite_code}`);
    }
  };

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !inspectProject) return;
    setBusyAction(true);
    try {
      const v = await createVersionSnapshot(
        inspectProject.id,
        userId,
        inspectProject.project_json,
        versionLabel.trim() || `Snapshot ${new Date().toLocaleDateString('fr-FR')}`
      );
      setVersions((prev) => [v, ...prev]);
      setVersionLabel('');
      onNotify(`Snapshot v${v.version_num} enregistré.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur snapshot.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !inspectProject || !commentBody.trim()) return;
    setBusyAction(true);
    try {
      const c = await addProjectComment(
        inspectProject.id,
        userId,
        profile?.display_name || 'Ingénieur',
        commentBody,
        commentRef
      );
      setComments((prev) => [...prev, c]);
      setCommentBody('');
      setCommentRef('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur commentaire.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteProject = async (row: CloudProjectRow) => {
    setBusyAction(true);
    try {
      await deleteCloudProject(row.id);
      if (inspectProject?.id === row.id) setInspectProject(null);
      await onRefreshWorkspaces(activeWs?.id);
      onNotify(`Projet « ${row.title} » supprimé du Cloud.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur suppression.');
    } finally {
      setBusyAction(false);
    }
  };

  const activeTabProject =
    openTabs.find((t) => t.tabId === activeTabId)?.project ?? openTabs[0]?.project;

  return (
    <div className="min-h-full bg-[#050810] px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-[1520px] space-y-6 pb-10">
        {/* True 2-User Simultaneous Yjs CRDT Live Room (works WITH or WITHOUT login!) */}
        {activeTabProject && (
          <LiveCollaborativeRoom
            activeProject={activeTabProject}
            userDisplayName={profile?.display_name || undefined}
            onSyncRemoteProject={(proj, meta) => {
              onSyncRemoteProject?.(proj, meta);
            }}
            onQuickAddSharedJoint={onQuickAddSharedJoint}
            onNotify={onNotify}
          />
        )}

        {/* Top Local Multi-Work Open Tabs Section (ALWAYS available even offline!) */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F5D4]">
                <Layers className="h-3.5 w-3.5" />
                MULTI-WORK · SESSIONS SIMULTANÉES ({openTabs.length})
              </div>
              <h1 className="mt-0.5 font-display text-xl font-bold text-white sm:text-2xl">
                Espaces &amp; Projets Cinématiques Collaboratifs
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onCreateNewLocalTab(createBlankKinematicProject(`Schéma ISO #${openTabs.length + 1}`), true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F5D4] px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Nouvel onglet vierge
              </button>
              {userId && (
                <button
                  type="button"
                  onClick={() => void onSaveActiveTabToCloud()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  Sauver l’onglet actif
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {openTabs.map((t) => {
              const isAct = t.tabId === activeTabId;
              return (
                <div
                  key={t.tabId}
                  onClick={() => onSwitchTab(t.tabId)}
                  className={`cursor-pointer rounded-2xl border p-3 transition ${
                    isAct
                      ? 'border-[#00F5D4]/70 bg-cyan-950/30 shadow-lg'
                      : 'border-slate-800 bg-slate-950/75 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-white">
                      {t.dirty && <span className="mr-1 text-amber-400">●</span>}
                      {t.project.name}
                    </span>
                    {openTabs.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCloseTab(t.tabId);
                        }}
                        className="rounded px-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>
                      {t.project.solids.length}S · {t.project.joints.length}L
                    </span>
                    <span className={t.cloudId ? 'text-emerald-400' : 'text-slate-500'}>
                      {t.cloudId ? '☁ Cloud' : 'Local'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Supabase Cloud Section */}
        {!userId ? (
          <section className="rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/25 via-slate-900/90 to-slate-950 p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/10">
              <Users className="h-7 w-7 text-emerald-300" />
            </div>
            <h2 className="mt-4 font-display text-2xl font-bold text-white">
              Activez la sauvegarde Cloud &amp; le travail en équipe Supabase
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-300">
              Connectez-vous ou créez un compte gratuit en 10 secondes pour synchroniser vos schémas cinématiques ISO 3952 dans PostgreSQL (RLS sécurisé), inviter vos collègues par code, voir qui est en ligne en temps réel, versionner vos modèles et annoter les liaisons.
            </p>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#00F5D4] to-emerald-400 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110"
            >
              <LogIn className="h-4 w-4" />
              Créer un compte / Se connecter
            </button>
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* LEFT 3 COLS: WORKSPACES LIST + CREATE + JOIN */}
            <aside className="space-y-4 xl:col-span-3">
              <div className="rounded-3xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Mes Workspaces ({workspaces.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => void onRefreshWorkspaces(activeWs?.id)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Rafraîchir"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {workspaces.map((ws) => {
                    const sel = ws.id === activeWs?.id;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => {
                          onSelectWorkspace(ws.id);
                          setInspectProject(null);
                        }}
                        className={`w-full rounded-2xl border p-3 text-left transition ${
                          sel
                            ? 'border-emerald-400/60 bg-emerald-500/15 text-white'
                            : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold">{ws.name}</span>
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] uppercase text-emerald-300">
                            {ws.role ?? 'editor'}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[9px] text-slate-500">
                          Code : {ws.invite_code}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Create Workspace */}
                <form onSubmit={handleCreateWorkspace} className="space-y-1.5 border-t border-slate-800 pt-3">
                  <span className="font-mono text-[9px] uppercase text-slate-400">Nouveau workspace</span>
                  <div className="flex gap-1.5">
                    <input
                      value={newWsName}
                      onChange={(e) => setNewWsName(e.target.value)}
                      placeholder="Ex. Équipe TIPE 2026"
                      className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      disabled={busyAction || !newWsName.trim()}
                      className="rounded-xl bg-cyan-500/20 px-2.5 py-1.5 text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </form>

                {/* Join via 8-char Invite Code */}
                <form onSubmit={handleJoinWorkspace} className="space-y-1.5 border-t border-slate-800 pt-3">
                  <span className="font-mono text-[9px] uppercase text-slate-400">Rejoindre par code</span>
                  <div className="flex gap-1.5">
                    <input
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="AB12CD34"
                      maxLength={12}
                      className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs uppercase text-amber-200 outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={busyAction || !joinCode.trim()}
                      className="rounded-xl bg-amber-500/20 px-2.5 py-1.5 text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
                      title="Rejoindre le workspace"
                    >
                      <UserPlus className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              </div>

              {/* Active Workspace Invite & Members + Live Presence */}
              {activeWs && (
                <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase text-slate-300">
                      Inviter un collaborateur
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[9px] text-emerald-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                      {Math.max(1, onlineUsers.length)} en ligne
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="flex w-full items-center justify-between rounded-xl border border-dashed border-amber-400/50 bg-amber-950/20 px-3 py-2 font-mono text-sm font-bold tracking-[0.2em] text-amber-200 hover:bg-amber-500/15"
                  >
                    <span>{activeWs.invite_code}</span>
                    {copiedCode ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  </button>

                  <div className="space-y-1.5 pt-1">
                    <div className="font-mono text-[9px] uppercase text-slate-500">
                      Membres ({members.length})
                    </div>
                    {members.map((m) => {
                      const isOnline = onlineUsers.some((u) => u.userId === m.user_id) || m.user_id === userId;
                      return (
                        <div key={m.user_id} className="flex items-center gap-2 rounded-xl bg-slate-950/60 px-2.5 py-1.5 text-xs">
                          <span
                            className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold text-slate-950"
                            style={{ backgroundColor: m.profile?.avatar_color ?? '#00F5D4' }}
                          >
                            {(m.profile?.display_name ?? 'I').slice(0, 1).toUpperCase()}
                            {isOnline && (
                              <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-slate-950" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium text-slate-200">
                              {m.profile?.display_name ?? 'Ingénieur'}
                            </div>
                            <div className="truncate text-[9px] text-slate-500">{m.role}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </aside>

            {/* CENTER/RIGHT 9 COLS: CLOUD PROJECTS GRID + VERSION & COMMENT DRAWER */}
            <div className="space-y-4 xl:col-span-9">
              <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      {activeWs?.name ?? 'Projets Cloud'} ({cloudProjects.length})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Synchronisation Supabase Realtime active · Cliquez un projet pour l’ouvrir ou gérer ses versions/commentaires.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onSaveActiveTabToCloud()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/45 hover:bg-emerald-500/30"
                  >
                    <CloudUpload className="h-3.5 w-3.5" />
                    Publier le schéma actif ici
                  </button>
                </div>

                {cloudProjects.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 py-12 text-center">
                    <p className="text-sm text-slate-400">
                      Aucun schéma enregistré dans ce workspace pour l’instant.
                    </p>
                    <button
                      type="button"
                      onClick={() => void onSaveActiveTabToCloud()}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#00F5D4] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      Sauvegarder mon schéma actif maintenant
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {cloudProjects.map((row) => {
                      const isInspected = inspectProject?.id === row.id;
                      return (
                        <div
                          key={row.id}
                          className={`overflow-hidden rounded-2xl border bg-[#070c17] transition ${
                            isInspected ? 'border-cyan-400 ring-1 ring-cyan-400/40' : 'border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <div
                            onClick={() => onOpenCloudProjectInTab(row, false)}
                            className="relative aspect-[16/10] cursor-pointer overflow-hidden border-b border-slate-800"
                          >
                            <MiniKinematicPreview
                              project={row.project_json}
                              width={380}
                              height={238}
                              animate={false}
                              showTrajectories
                            />
                            <div className="absolute left-2 top-2 flex gap-1">
                              {row.is_spark_generated && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-500/25 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200 ring-1 ring-amber-400/40">
                                  <Sparkles className="h-2.5 w-2.5" /> SPARK
                                </span>
                              )}
                              <span className="rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                                {row.solids_count}S · {row.joints_count}L · h={row.hyperstaticity}
                              </span>
                            </div>
                          </div>
                          <div className="p-3.5 space-y-2.5">
                            <div>
                              <h3 className="truncate font-display text-sm font-bold text-white">{row.title}</h3>
                              <p className="truncate text-[11px] text-slate-400">
                                Maj {new Date(row.updated_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenCloudProjectInTab(row, true)}
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#00F5D4]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#00F5D4] hover:bg-[#00F5D4] hover:text-slate-950"
                              >
                                <FolderOpen className="h-3.5 w-3.5" />
                                Ouvrir
                              </button>
                              <button
                                type="button"
                                onClick={() => setInspectProject(isInspected ? null : row)}
                                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium ${
                                  isInspected
                                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                                }`}
                                title="Historique des versions & commentaires équipe"
                              >
                                <History className="h-3.5 w-3.5" />
                                Revues
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleDeleteProject(row)}
                                className="rounded-xl border border-slate-800 p-1.5 text-slate-500 hover:border-rose-500/40 hover:text-rose-400"
                                title="Supprimer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* VERSION HISTORY & COLLABORATIVE COMMENTS PANEL */}
              {inspectProject && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Versions */}
                  <div className="rounded-3xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase text-amber-300">
                      <GitBranch className="h-4 w-4" />
                      Snapshots — {inspectProject.title}
                    </div>
                    <form onSubmit={handleCreateSnapshot} className="flex gap-1.5">
                      <input
                        value={versionLabel}
                        onChange={(e) => setVersionLabel(e.target.value)}
                        placeholder="Ex. v2 — Passage isostatique h=0"
                        className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="inline-flex items-center gap-1 rounded-xl bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                      >
                        {busyAction ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                        Figer
                      </button>
                    </form>
                    <div className="max-h-56 space-y-1.5 overflow-y-auto">
                      {versions.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-500">Aucun snapshot figé.</p>
                      ) : (
                        versions.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-amber-300">v{v.version_num}</span>{' '}
                              <span className="text-slate-200">{v.label}</span>
                              <div className="font-mono text-[9px] text-slate-500">
                                {new Date(v.created_at).toLocaleString('fr-FR')}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRestoreVersionIntoTab(inspectProject.id, cloneProject(v.project_json))}
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
                            >
                              <RotateCcw className="h-3 w-3" /> Restaurer
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Comments */}
                  <div className="rounded-3xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase text-[#00F5D4]">
                      <MessageSquare className="h-4 w-4" />
                      Annotations d’équipe ({comments.length})
                    </div>
                    <div className="max-h-48 space-y-1.5 overflow-y-auto">
                      {comments.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-500">
                          Aucune note sur ce schéma. Commentez une liaison (ex. L02) ci-dessous.
                        </p>
                      ) : (
                        comments.map((c) => (
                          <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-white">{c.author_name}</span>
                                {c.target_ref && (
                                  <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">
                                    {c.target_ref}
                                  </span>
                                )}
                              </div>
                              {c.author_id === userId && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deleteProjectComment(c.id);
                                    setComments((prev) => prev.filter((x) => x.id !== c.id));
                                  }}
                                  className="text-slate-600 hover:text-rose-400"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            <p className="mt-1 text-slate-300">{c.body}</p>
                          </div>
                        ))
                      )}
                    </div>
                    <form onSubmit={handleAddComment} className="flex gap-1.5">
                      <input
                        value={commentRef}
                        onChange={(e) => setCommentRef(e.target.value)}
                        placeholder="L01"
                        className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-cyan-200 outline-none"
                      />
                      <input
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Remarque sur le schéma…"
                        className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                      />
                      <button
                        type="submit"
                        disabled={busyAction || !commentBody.trim()}
                        className="rounded-xl bg-[#00F5D4] px-3 py-1.5 text-slate-950 hover:bg-cyan-300 disabled:opacity-40"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
