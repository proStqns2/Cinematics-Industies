import type { RealtimeChannel, Session, User } from '@supabase/supabase-js';
import type { MechaProject } from '../types/mecha';
import { getSupabaseClient } from '../lib/supabaseClient';
import { computeMechanicalAnalysis } from '../utils/mechanicalCalc';

export interface UserProfile {
  id: string;
  email: string | null;
  display_name: string;
  title: string;
  avatar_color: string;
  created_at: string;
}

export interface CloudWorkspace {
  id: string;
  name: string;
  description: string;
  owner_id: string;
  invite_code: string;
  created_at: string;
  updated_at: string;
  role?: 'owner' | 'editor' | 'viewer';
}

export interface WorkspaceMemberRow {
  workspace_id: string;
  user_id: string;
  role: 'owner' | 'editor' | 'viewer';
  joined_at: string;
  profile?: {
    display_name: string;
    email: string | null;
    title: string;
    avatar_color: string;
  };
}

export interface CloudProjectRow {
  id: string;
  workspace_id: string;
  owner_id: string;
  title: string;
  subtitle: string;
  solver_kind: string;
  solids_count: number;
  joints_count: number;
  hyperstaticity: number;
  is_spark_generated: boolean;
  project_json: MechaProject;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CloudVersionRow {
  id: string;
  project_id: string;
  version_num: number;
  label: string;
  project_json: MechaProject;
  created_by: string | null;
  created_at: string;
}

export interface CloudCommentRow {
  id: string;
  project_id: string;
  author_id: string;
  author_name: string;
  target_ref: string;
  body: string;
  created_at: string;
}

export interface OnlineCollaborator {
  userId: string;
  displayName: string;
  color: string;
  workshop: string;
  projectTitle: string;
  lastSeen: string;
}

/** Local workspace tab representing an open project in Multi-Work tab strip. */
export interface OpenWorkTab {
  tabId: string;
  cloudId?: string;
  workspaceId?: string;
  project: MechaProject;
  dirty: boolean;
  isSpark?: boolean;
  lastSavedAt?: string;
}

/* ============================================================================
 * AUTHENTICATION
 * ========================================================================== */

export async function getInitialSession(): Promise<Session | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session ?? null;
}

export function onAuthChanged(cb: (session: Session | null) => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => {};
  const {
    data: { subscription },
  } = sb.auth.onAuthStateChange((_event, session) => {
    cb(session);
  });
  return () => subscription.unsubscribe();
}

export async function signUpAccount(
  email: string,
  password: string,
  displayName: string,
  title = 'Ingénieur Mécanique'
): Promise<{ user: User | null; session: Session | null; needsConfirmation: boolean }> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const cleanName = displayName.trim() || email.split('@')[0] || 'Ingénieur';
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { display_name: cleanName, title },
    },
  });
  if (error) throw new Error(translateAuthError(error.message));
  if (data.session && data.user) {
    await sb
      .from('profiles')
      .upsert({
        id: data.user.id,
        email: data.user.email,
        display_name: cleanName,
        title: title.trim() || 'Ingénieur Mécanique',
      })
      .select()
      .maybeSingle();
  }
  return {
    user: data.user,
    session: data.session,
    needsConfirmation: Boolean(data.user && !data.session),
  };
}

export async function signInAccount(email: string, password: string): Promise<Session> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { data, error } = await sb.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(translateAuthError(error.message));
  if (!data.session) throw new Error('Session introuvable après connexion.');
  return data.session;
}

export async function signOutAccount(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.auth.signOut();
}

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) return null;
  return data as UserProfile | null;
}

export async function updateUserProfile(
  userId: string,
  patch: Partial<Pick<UserProfile, 'display_name' | 'title' | 'avatar_color'>>
): Promise<UserProfile> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { data, error } = await sb
    .from('profiles')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as UserProfile;
}

function translateAuthError(msg: string): string {
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'Email ou mot de passe incorrect.';
  if (lower.includes('already registered')) return 'Un compte existe déjà avec cette adresse email.';
  if (lower.includes('password should be at least')) return 'Le mot de passe doit contenir au moins 6 caractères.';
  if (lower.includes('invalid email')) return 'Adresse email invalide.';
  if (lower.includes('email not confirmed')) return 'Email en attente de confirmation.';
  if (lower.includes('rate limit')) return 'Trop de tentatives. Patientez quelques instants.';
  return msg;
}

/* ============================================================================
 * WORKSPACES (MULTI-WORK)
 * ========================================================================== */

export async function listMyWorkspaces(userId: string): Promise<CloudWorkspace[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data: memberships, error: mErr } = await sb
    .from('workspace_members')
    .select('workspace_id, role')
    .eq('user_id', userId);
  if (mErr) throw new Error(mErr.message);

  const roleMap = new Map<string, 'owner' | 'editor' | 'viewer'>();
  for (const row of memberships ?? []) {
    roleMap.set(row.workspace_id as string, row.role as 'owner' | 'editor' | 'viewer');
  }

  const { data, error } = await sb
    .from('workspaces')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);

  return ((data ?? []) as CloudWorkspace[]).map((ws) => ({
    ...ws,
    role: roleMap.get(ws.id) ?? (ws.owner_id === userId ? 'owner' : 'editor'),
  }));
}

export async function createCloudWorkspace(
  ownerId: string,
  name: string,
  description = ''
): Promise<CloudWorkspace> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { data, error } = await sb
    .from('workspaces')
    .insert({
      owner_id: ownerId,
      name: name.trim(),
      description: description.trim(),
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return { ...(data as CloudWorkspace), role: 'owner' };
}

export async function joinWorkspaceByCode(code: string): Promise<string> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { data, error } = await sb.rpc('join_workspace_by_code', {
    p_code: code.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function deleteCloudWorkspace(workspaceId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { error } = await sb.from('workspaces').delete().eq('id', workspaceId);
  if (error) throw new Error(error.message);
}

export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberRow[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data: rows, error } = await sb
    .from('workspace_members')
    .select('workspace_id, user_id, role, joined_at')
    .eq('workspace_id', workspaceId)
    .order('joined_at', { ascending: true });
  if (error) throw new Error(error.message);
  const memberRows = (rows ?? []) as WorkspaceMemberRow[];
  const ids = memberRows.map((r) => r.user_id);
  if (ids.length === 0) return [];
  const { data: profs } = await sb
    .from('profiles')
    .select('id, display_name, email, title, avatar_color')
    .in('id', ids);
  const profMap = new Map<string, WorkspaceMemberRow['profile']>();
  for (const p of profs ?? []) {
    profMap.set(p.id as string, {
      display_name: p.display_name as string,
      email: (p.email as string | null) ?? null,
      title: p.title as string,
      avatar_color: p.avatar_color as string,
    });
  }
  return memberRows.map((r) => ({ ...r, profile: profMap.get(r.user_id) }));
}

/* ============================================================================
 * KINEMATIC PROJECTS, VERSIONS & COMMENTS
 * ========================================================================== */

export async function listWorkspaceProjects(workspaceId: string): Promise<CloudProjectRow[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('kinematic_projects')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as CloudProjectRow[];
}

export async function saveCloudProject(opts: {
  workspaceId: string;
  userId: string;
  project: MechaProject;
  existingCloudId?: string;
  isSparkGenerated?: boolean;
}): Promise<CloudProjectRow> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const analysis = computeMechanicalAnalysis(opts.project);
  const payload = {
    title: opts.project.name || 'Schéma cinématique',
    subtitle: opts.project.subtitle || '',
    solver_kind: opts.project.kinematics.preset,
    solids_count: opts.project.solids.length,
    joints_count: opts.project.joints.length,
    hyperstaticity: analysis.h,
    project_json: opts.project,
    updated_by: opts.userId,
    updated_at: new Date().toISOString(),
  };

  if (opts.existingCloudId) {
    const { data, error } = await sb
      .from('kinematic_projects')
      .update(payload)
      .eq('id', opts.existingCloudId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as CloudProjectRow;
  }

  const { data, error } = await sb
    .from('kinematic_projects')
    .insert({
      ...payload,
      workspace_id: opts.workspaceId,
      owner_id: opts.userId,
      is_spark_generated: Boolean(opts.isSparkGenerated),
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CloudProjectRow;
}

export async function deleteCloudProject(cloudId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { error } = await sb.from('kinematic_projects').delete().eq('id', cloudId);
  if (error) throw new Error(error.message);
}

export async function listProjectVersions(projectId: string): Promise<CloudVersionRow[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('project_versions')
    .select('*')
    .eq('project_id', projectId)
    .order('version_num', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as CloudVersionRow[];
}

export async function createVersionSnapshot(
  projectId: string,
  userId: string,
  project: MechaProject,
  label: string
): Promise<CloudVersionRow> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { data: latest } = await sb
    .from('project_versions')
    .select('version_num')
    .eq('project_id', projectId)
    .order('version_num', { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextNum = ((latest?.version_num as number | undefined) ?? 0) + 1;
  const { data, error } = await sb
    .from('project_versions')
    .insert({
      project_id: projectId,
      version_num: nextNum,
      label: label.trim() || `Version v${nextNum}`,
      project_json: project,
      created_by: userId,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CloudVersionRow;
}

export async function listProjectComments(projectId: string): Promise<CloudCommentRow[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('project_comments')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as CloudCommentRow[];
}

export async function addProjectComment(
  projectId: string,
  authorId: string,
  authorName: string,
  body: string,
  targetRef = ''
): Promise<CloudCommentRow> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { data, error } = await sb
    .from('project_comments')
    .insert({
      project_id: projectId,
      author_id: authorId,
      author_name: authorName,
      target_ref: targetRef.trim(),
      body: body.trim(),
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CloudCommentRow;
}

export async function deleteProjectComment(commentId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Client Supabase indisponible.');
  const { error } = await sb.from('project_comments').delete().eq('id', commentId);
  if (error) throw new Error(error.message);
}

/* ============================================================================
 * REALTIME PRESENCE & MULTI-WORK LIVE SYNC
 * ========================================================================== */

export function subscribeWorkspaceRealtime(opts: {
  workspaceId: string;
  self: OnlineCollaborator;
  onPresenceChange: (users: OnlineCollaborator[]) => void;
  onRemoteProjectUpdate: (row: CloudProjectRow) => void;
  onRemoteComment: (comment: CloudCommentRow) => void;
}): { channel: RealtimeChannel | null; updateSelf: (next: OnlineCollaborator) => void; unsubscribe: () => void } {
  const sb = getSupabaseClient();
  if (!sb) {
    return { channel: null, updateSelf: () => {}, unsubscribe: () => {} };
  }

  const ch = sb.channel(`ci-ws-${opts.workspaceId}`, {
    config: { presence: { key: opts.self.userId } },
  });

  ch.on('presence', { event: 'sync' }, () => {
    const state = ch.presenceState<OnlineCollaborator>();
    const list: OnlineCollaborator[] = [];
    for (const key of Object.keys(state)) {
      const entries = state[key];
      if (entries && entries.length > 0) {
        list.push(entries[entries.length - 1]);
      }
    }
    opts.onPresenceChange(list);
  });

  ch.on(
    'postgres_changes',
    {
      event: '*',
      schema: 'public',
      table: 'kinematic_projects',
      filter: `workspace_id=eq.${opts.workspaceId}`,
    },
    (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        opts.onRemoteProjectUpdate(payload.new as CloudProjectRow);
      }
    }
  );

  ch.on(
    'postgres_changes',
    {
      event: 'INSERT',
      schema: 'public',
      table: 'project_comments',
    },
    (payload) => {
      opts.onRemoteComment(payload.new as CloudCommentRow);
    }
  );

  ch.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      try {
        await ch.track(opts.self);
      } catch {
        // ignore transient presence error
      }
    }
  });

  return {
    channel: ch,
    updateSelf: (next) => {
      try {
        void ch.track(next);
      } catch {
        // ignore
      }
    },
    unsubscribe: () => {
      void sb.removeChannel(ch);
    },
  };
}
