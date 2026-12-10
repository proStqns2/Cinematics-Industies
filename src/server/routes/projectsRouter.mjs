import { Router } from 'express';
import { z } from 'zod';
import { createSupabaseUserMiddleware, SUPABASE_USER_ID_PATTERN } from '../middleware/supabaseUser.mjs';

const UuidSchema = z.string().regex(SUPABASE_USER_ID_PATTERN, 'UUID invalide.');
const ProjectPayloadSchema = z.record(z.string(), z.unknown());

const CreateProjectSchema = z.object({
  id: UuidSchema.optional(),
  workspaceId: UuidSchema,
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().max(2000).default(''),
  solverKind: z.string().max(100).default('generic'),
  solidsCount: z.number().int().min(0).max(100_000).default(0),
  jointsCount: z.number().int().min(0).max(100_000).default(0),
  hyperstaticity: z.number().int().min(-100_000).max(100_000).default(0),
  isSparkGenerated: z.boolean().default(false),
  projectJson: ProjectPayloadSchema,
}).strict();

const UpdateProjectSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  subtitle: z.string().max(2000).optional(),
  solverKind: z.string().max(100).optional(),
  solidsCount: z.number().int().min(0).max(100_000).optional(),
  jointsCount: z.number().int().min(0).max(100_000).optional(),
  hyperstaticity: z.number().int().min(-100_000).max(100_000).optional(),
  isSparkGenerated: z.boolean().optional(),
  projectJson: ProjectPayloadSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Au moins un champ modifiable est requis.');

const DB_FIELD_MAP = {
  title: 'title',
  subtitle: 'subtitle',
  solverKind: 'solver_kind',
  solidsCount: 'solids_count',
  jointsCount: 'joints_count',
  hyperstaticity: 'hyperstaticity',
  isSparkGenerated: 'is_spark_generated',
  projectJson: 'project_json',
};

function parseUuid(value) {
  return UuidSchema.safeParse(value);
}

function validationFailure(req, res, error) {
  return res.status(400).json({
    ok: false,
    error: 'Requête projet invalide.',
    issues: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    requestId: req.requestId || 'unknown',
  });
}

function databaseFailure(req, res, error) {
  // RLS intentionally hides inaccessible records. Never return SQL/provider details to callers.
  const code = String(error?.code || '');
  if (code === '42501' || code === 'PGRST301') {
    return res.status(403).json({ ok: false, error: 'Accès refusé par les règles du workspace.', requestId: req.requestId || 'unknown' });
  }
  console.error(JSON.stringify({
    level: 'error',
    event: 'project_database_operation_failed',
    requestId: req.requestId || 'unknown',
    code: code || 'unknown',
  }));
  return res.status(503).json({ ok: false, error: 'Stockage projet temporairement indisponible.', requestId: req.requestId || 'unknown' });
}

function mapCreatePayload(parsed, userId) {
  return {
    ...(parsed.id ? { id: parsed.id } : {}),
    workspace_id: parsed.workspaceId,
    owner_id: userId,
    title: parsed.title,
    subtitle: parsed.subtitle,
    solver_kind: parsed.solverKind,
    solids_count: parsed.solidsCount,
    joints_count: parsed.jointsCount,
    hyperstaticity: parsed.hyperstaticity,
    is_spark_generated: parsed.isSparkGenerated,
    project_json: parsed.projectJson,
    updated_by: userId,
  };
}

function mapUpdatePayload(parsed, userId) {
  const row = { updated_by: userId, updated_at: new Date().toISOString() };
  for (const [inputName, value] of Object.entries(parsed)) {
    row[DB_FIELD_MAP[inputName]] = value;
  }
  return row;
}

function missingProject(req, res) {
  return res.status(404).json({ ok: false, error: 'Projet introuvable.', requestId: req.requestId || 'unknown' });
}

/** User-scoped project CRUD. Every query uses the caller JWT so Supabase RLS remains authoritative. */
export function createProjectsRouter(options = {}) {
  const router = Router();
  router.use(createSupabaseUserMiddleware({
    env: options.env || process.env,
    createClientImpl: options.createSupabaseClient,
    resolveContext: options.resolveSupabaseContext,
  }));

  router.get('/', async (req, res) => {
    const workspace = parseUuid(req.query.workspaceId);
    if (!workspace.success) return validationFailure(req, res, { issues: [{ path: ['workspaceId'], message: 'workspaceId doit être un UUID.' }] });
    const limitParsed = Number.parseInt(String(req.query.limit || '50'), 10);
    const offsetParsed = Number.parseInt(String(req.query.offset || '0'), 10);
    const limit = Number.isFinite(limitParsed) ? Math.max(1, Math.min(100, limitParsed)) : 50;
    const offset = Number.isFinite(offsetParsed) ? Math.max(0, Math.min(1_000_000, offsetParsed)) : 0;

    try {
      const { data, error, count } = await req.supabase
        .from('kinematic_projects')
        .select('*', { count: 'exact' })
        .eq('workspace_id', workspace.data)
        .order('updated_at', { ascending: false })
        .range(offset, offset + limit - 1);
      if (error) return databaseFailure(req, res, error);
      const projects = data || [];
      return res.json({
        ok: true,
        count: projects.length,
        total: count ?? projects.length,
        projects,
        pagination: { limit, offset, hasMore: count == null ? projects.length === limit : offset + projects.length < count },
      });
    } catch (error) {
      return databaseFailure(req, res, error);
    }
  });

  router.post('/', async (req, res) => {
    const parsed = CreateProjectSchema.safeParse(req.body ?? {});
    if (!parsed.success) return validationFailure(req, res, parsed.error);
    try {
      const { data, error } = await req.supabase
        .from('kinematic_projects')
        .insert(mapCreatePayload(parsed.data, req.user.id))
        .select('*')
        .single();
      if (error) return databaseFailure(req, res, error);
      return res.status(201).json({ ok: true, project: data });
    } catch (error) {
      return databaseFailure(req, res, error);
    }
  });

  router.get('/:id', async (req, res) => {
    const id = parseUuid(req.params.id);
    if (!id.success) return missingProject(req, res);
    try {
      const { data, error } = await req.supabase
        .from('kinematic_projects')
        .select('*')
        .eq('id', id.data)
        .maybeSingle();
      if (error) return databaseFailure(req, res, error);
      if (!data) return missingProject(req, res);
      return res.json({ ok: true, project: data });
    } catch (error) {
      return databaseFailure(req, res, error);
    }
  });

  router.patch('/:id', async (req, res) => {
    const id = parseUuid(req.params.id);
    if (!id.success) return missingProject(req, res);
    const parsed = UpdateProjectSchema.safeParse(req.body ?? {});
    if (!parsed.success) return validationFailure(req, res, parsed.error);
    try {
      const { data, error } = await req.supabase
        .from('kinematic_projects')
        .update(mapUpdatePayload(parsed.data, req.user.id))
        .eq('id', id.data)
        .select('*')
        .maybeSingle();
      if (error) return databaseFailure(req, res, error);
      if (!data) return missingProject(req, res);
      return res.json({ ok: true, project: data });
    } catch (error) {
      return databaseFailure(req, res, error);
    }
  });

  router.delete('/:id', async (req, res) => {
    const id = parseUuid(req.params.id);
    if (!id.success) return missingProject(req, res);
    try {
      const { data, error } = await req.supabase
        .from('kinematic_projects')
        .delete()
        .eq('id', id.data)
        .select('id')
        .maybeSingle();
      if (error) return databaseFailure(req, res, error);
      if (!data) return missingProject(req, res);
      return res.json({ ok: true, deleted: data.id });
    } catch (error) {
      return databaseFailure(req, res, error);
    }
  });

  return router;
}
