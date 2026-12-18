import { z } from 'zod';

export const WORKBENCH_WORKSPACE_SCHEMA_VERSION = 1 as const;
const MAX_WORKSPACE_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 2_000;
const MAX_FILE_BYTES = 1_000_000;

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() => z.union([
  z.null(), z.boolean(), z.number().finite(), z.string(),
  z.array(JsonValueSchema), z.record(z.string(), JsonValueSchema),
]));

export const WorkbenchLanguageSchema = z.enum([
  'csharp', 'glsl', 'javascript', 'json', 'markdown', 'python', 'scad', 'typescript', 'plaintext',
]);
export type WorkbenchLanguage = z.infer<typeof WorkbenchLanguageSchema>;

export const WorkbenchFileSchema = z.object({
  id: z.string().min(1).max(4096),
  path: z.string().min(1).max(512),
  language: WorkbenchLanguageSchema,
  content: z.string().max(MAX_FILE_BYTES),
  revision: z.number().int().min(0).default(0),
  updatedAt: z.string().min(1),
}).strict();

export const WorkbenchTabGroupSchema = z.object({
  id: z.string().min(1).max(256),
  orientation: z.enum(['horizontal', 'vertical']).default('horizontal'),
  fileIds: z.array(z.string().min(1).max(4096)).max(MAX_FILES),
  activeFileId: z.string().min(1).max(4096).nullable(),
}).strict().superRefine((group, ctx) => {
  if (new Set(group.fileIds).size !== group.fileIds.length) {
    ctx.addIssue({ code: 'custom', path: ['fileIds'], message: 'A tab group cannot contain the same file twice.' });
  }
  if (group.activeFileId && !group.fileIds.includes(group.activeFileId)) {
    ctx.addIssue({ code: 'custom', path: ['activeFileId'], message: 'The active file must be present in its tab group.' });
  }
});

export const WorkbenchResourceSchema = z.object({
  id: z.string().min(1).max(512),
  kind: z.enum(['mecha-project', 'scene', 'si-cad-assembly', 'simlab-model', 'sysml-model', 'system-design']),
  schemaVersion: z.string().min(1).max(64),
  data: JsonValueSchema,
  updatedAt: z.string().min(1),
}).strict();

export const WorkbenchSettingsSchema = z.object({
  themeId: z.string().min(1).max(128).default('cinematic-dark'),
  autosave: z.boolean().default(true),
  units: z.enum(['mm', 'm', 'in']).default('mm'),
  panelHeight: z.number().min(120).max(1_200).default(280),
}).strict();

export const WorkbenchWorkspaceSchema = z.object({
  schemaVersion: z.literal(WORKBENCH_WORKSPACE_SCHEMA_VERSION),
  id: z.string().min(1).max(256),
  name: z.string().trim().min(1).max(160),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  files: z.array(WorkbenchFileSchema).max(MAX_FILES),
  groups: z.array(WorkbenchTabGroupSchema).min(1).max(16),
  activeGroupId: z.string().min(1).max(256),
  resources: z.array(WorkbenchResourceSchema).max(256),
  settings: WorkbenchSettingsSchema.default({ themeId: 'cinematic-dark', autosave: true, units: 'mm', panelHeight: 280 }),
}).strict().superRefine((workspace, ctx) => {
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const [index, file] of workspace.files.entries()) {
    if (ids.has(file.id)) ctx.addIssue({ code: 'custom', path: ['files', index, 'id'], message: `Duplicate file id: ${file.id}` });
    ids.add(file.id);
    const path = validateWorkspacePath(file.path);
    if (!path) ctx.addIssue({ code: 'custom', path: ['files', index, 'path'], message: `Unsafe workspace path: ${file.path}` });
    const key = file.path.toLocaleLowerCase('en-US');
    if (paths.has(key)) ctx.addIssue({ code: 'custom', path: ['files', index, 'path'], message: `Duplicate workspace path: ${file.path}` });
    paths.add(key);
  }
  const groupIds = new Set<string>();
  for (const [index, group] of workspace.groups.entries()) {
    if (groupIds.has(group.id)) ctx.addIssue({ code: 'custom', path: ['groups', index, 'id'], message: `Duplicate group id: ${group.id}` });
    groupIds.add(group.id);
    for (const fileId of group.fileIds) {
      if (!ids.has(fileId)) ctx.addIssue({ code: 'custom', path: ['groups', index, 'fileIds'], message: `Unknown file id in tab group: ${fileId}` });
    }
  }
  if (!groupIds.has(workspace.activeGroupId)) ctx.addIssue({ code: 'custom', path: ['activeGroupId'], message: 'The active editor group does not exist.' });
  const resourceIds = workspace.resources.map((resource) => resource.id);
  if (new Set(resourceIds).size !== resourceIds.length) ctx.addIssue({ code: 'custom', path: ['resources'], message: 'Resource IDs must be unique within a workspace.' });
  try {
    const encoded = JSON.stringify(workspace);
    if (encoded && new TextEncoder().encode(encoded).byteLength > MAX_WORKSPACE_BYTES) {
      ctx.addIssue({ code: 'custom', message: `Workspace exceeds ${MAX_WORKSPACE_BYTES} bytes.` });
    }
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Workspace data must be JSON serializable.' });
  }
});

export type WorkbenchFile = z.infer<typeof WorkbenchFileSchema>;
export type WorkbenchResource = z.infer<typeof WorkbenchResourceSchema>;
export type WorkbenchTabGroup = z.infer<typeof WorkbenchTabGroupSchema>;
export type WorkbenchWorkspace = z.infer<typeof WorkbenchWorkspaceSchema>;

export function validateWorkspacePath(path: string): boolean {
  if (!path || path.length > 512 || path.includes('\0') || path.includes('\\') || path.startsWith('/') || /^[a-zA-Z]:/.test(path)) return false;
  const segments = path.split('/');
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

export function inferWorkbenchLanguage(path: string): WorkbenchLanguage {
  const extension = path.split('.').at(-1)?.toLowerCase();
  switch (extension) {
    case 'cs': return 'csharp';
    case 'glsl': return 'glsl';
    case 'js': case 'jsx': case 'mjs': return 'javascript';
    case 'json': return 'json';
    case 'md': case 'markdown': return 'markdown';
    case 'py': return 'python';
    case 'scad': return 'scad';
    case 'ts': case 'tsx': return 'typescript';
    default: return 'plaintext';
  }
}

export function createWorkbenchWorkspace(input: {
  id: string;
  name: string;
  now?: string;
}): WorkbenchWorkspace {
  const now = input.now ?? new Date().toISOString();
  return WorkbenchWorkspaceSchema.parse({
    schemaVersion: WORKBENCH_WORKSPACE_SCHEMA_VERSION,
    id: input.id,
    name: input.name,
    createdAt: now,
    updatedAt: now,
    files: [],
    groups: [{ id: `group:${input.id}:main`, orientation: 'horizontal', fileIds: [], activeFileId: null }],
    activeGroupId: `group:${input.id}:main`,
    resources: [],
    settings: {},
  });
}

/** Deterministic identity for files upgraded from a path-based v0 workspace. */
export function legacyWorkbenchFileId(workspaceId: string, path: string): string {
  return `legacy-file:${encodeURIComponent(workspaceId)}:${encodeURIComponent(path)}`;
}

export interface LegacyWorkbenchV0 {
  schemaVersion?: 0;
  id: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
  files: Array<{ path: string; content: string; language?: string }>;
  activeFilePath?: string | null;
  resources?: WorkbenchResource[];
}

const LegacyWorkbenchV0Schema = z.object({
  schemaVersion: z.literal(0).optional(),
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  files: z.array(z.object({ path: z.string(), content: z.string(), language: z.string().optional() }).passthrough()).max(MAX_FILES),
  activeFilePath: z.string().nullable().optional(),
  resources: z.array(WorkbenchResourceSchema).optional(),
}).passthrough();

export function migrateWorkbenchV0(input: unknown, now = new Date().toISOString()): WorkbenchWorkspace {
  const legacy = LegacyWorkbenchV0Schema.parse(input);
  const files = legacy.files.map((file) => {
    if (!validateWorkspacePath(file.path)) throw new Error(`Unsafe legacy workspace path: ${file.path}`);
    const language = WorkbenchLanguageSchema.safeParse(file.language);
    return WorkbenchFileSchema.parse({
      id: legacyWorkbenchFileId(legacy.id, file.path),
      path: file.path,
      language: language.success ? language.data : inferWorkbenchLanguage(file.path),
      content: file.content,
      revision: 0,
      updatedAt: legacy.updatedAt ?? now,
    });
  });
  const activeFile = legacy.files.find((file) => file.path === legacy.activeFilePath);
  const groupId = `group:${legacy.id}:main`;
  return WorkbenchWorkspaceSchema.parse({
    schemaVersion: WORKBENCH_WORKSPACE_SCHEMA_VERSION,
    id: legacy.id,
    name: legacy.name,
    createdAt: legacy.createdAt ?? now,
    updatedAt: legacy.updatedAt ?? now,
    files,
    groups: [{ id: groupId, orientation: 'horizontal', fileIds: files.map((file) => file.id), activeFileId: activeFile ? legacyWorkbenchFileId(legacy.id, activeFile.path) : files[0]?.id ?? null }],
    activeGroupId: groupId,
    resources: legacy.resources ?? [],
    settings: {},
  });
}

/** Wrap an existing project without deleting or mutating its legacy snapshot. */
export function migrateLegacyMechaProject(input: unknown, now = new Date().toISOString()): WorkbenchWorkspace {
  const project = z.object({ id: z.string().min(1), name: z.string().min(1), solids: z.array(z.unknown()), joints: z.array(z.unknown()) }).passthrough().parse(input);
  const workspace = createWorkbenchWorkspace({ id: `mecha:${project.id}`, name: project.name, now });
  return WorkbenchWorkspaceSchema.parse({
    ...workspace,
    resources: [{ id: `mecha-project:${project.id}`, kind: 'mecha-project', schemaVersion: 'legacy-mecha-v1', data: project, updatedAt: now }],
  });
}
