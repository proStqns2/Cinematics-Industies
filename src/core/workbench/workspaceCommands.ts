import { z } from 'zod';
import { WorkbenchFileSchema, WorkbenchWorkspaceSchema, type WorkbenchWorkspace } from './workspaceSchema';

const Meta = z.object({
  protocolVersion: z.literal(1),
  workspaceId: z.string().min(1).max(256),
  transactionId: z.string().min(1).max(256),
  operationId: z.string().min(1).max(256),
}).strict();

export const WorkspaceCommandSchema = z.discriminatedUnion('type', [
  Meta.extend({ type: z.literal('ADD_FILE'), file: WorkbenchFileSchema }),
  Meta.extend({ type: z.literal('DELETE_FILE'), fileId: z.string().min(1).max(4096) }),
  Meta.extend({ type: z.literal('UPDATE_FILE'), fileId: z.string().min(1).max(4096), content: z.string().max(1_000_000), updatedAt: z.string().min(1) }),
  Meta.extend({ type: z.literal('SET_ACTIVE_FILE'), groupId: z.string().min(1).max(256), fileId: z.string().min(1).max(4096).nullable() }),
  Meta.extend({ type: z.literal('SET_ACTIVE_GROUP'), groupId: z.string().min(1).max(256) }),
]);
export type WorkspaceCommand = z.infer<typeof WorkspaceCommandSchema>;

export class WorkspaceCommandManager {
  private workspace: WorkbenchWorkspace;
  private past: WorkbenchWorkspace[] = [];
  private future: WorkbenchWorkspace[] = [];
  private readonly limit: number;

  constructor(initial: unknown, limit = 100) {
    this.workspace = WorkbenchWorkspaceSchema.parse(initial);
    this.limit = Math.max(1, Math.min(500, Math.floor(limit)));
  }

  getSnapshot(): WorkbenchWorkspace { return structuredClone(this.workspace); }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  applyBatch(input: unknown[]): WorkbenchWorkspace {
    if (input.length > 2_000) throw new Error('Workspace command batch exceeds the 2000 operation limit.');
    const commands = input.map((command) => WorkspaceCommandSchema.parse(command));
    if (!commands.length) return this.getSnapshot();
    const transactionId = commands[0].transactionId;
    const operationIds = new Set<string>();
    for (const command of commands) {
      if (command.workspaceId !== this.workspace.id) throw new Error('Command workspace does not match the active workspace.');
      if (command.transactionId !== transactionId) throw new Error('A batch cannot contain multiple transaction IDs.');
      if (operationIds.has(command.operationId)) throw new Error(`Duplicate operation ID in transaction: ${command.operationId}`);
      operationIds.add(command.operationId);
    }

    const before = this.getSnapshot();
    let next = this.getSnapshot();
    for (const command of commands) next = applyOne(next, command);
    next.updatedAt = new Date().toISOString();
    next = WorkbenchWorkspaceSchema.parse(next);
    this.past = [...this.past, before].slice(-this.limit);
    this.future = [];
    this.workspace = next;
    return this.getSnapshot();
  }

  undo(): WorkbenchWorkspace | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(this.getSnapshot());
    this.workspace = WorkbenchWorkspaceSchema.parse(previous);
    return this.getSnapshot();
  }

  redo(): WorkbenchWorkspace | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(this.getSnapshot());
    this.workspace = WorkbenchWorkspaceSchema.parse(next);
    return this.getSnapshot();
  }

  replaceWorkspace(input: unknown): WorkbenchWorkspace {
    this.workspace = WorkbenchWorkspaceSchema.parse(input);
    this.past = [];
    this.future = [];
    return this.getSnapshot();
  }
}

function applyOne(workspace: WorkbenchWorkspace, command: WorkspaceCommand): WorkbenchWorkspace {
  switch (command.type) {
    case 'ADD_FILE': {
      if (workspace.files.some((file) => file.id === command.file.id)) throw new Error(`File already exists: ${command.file.id}`);
      if (workspace.files.some((file) => file.path.toLowerCase() === command.file.path.toLowerCase())) throw new Error(`File path already exists: ${command.file.path}`);
      const file = WorkbenchFileSchema.parse(command.file);
      const groupIndex = workspace.groups.findIndex((group) => group.id === workspace.activeGroupId);
      const groups = workspace.groups.map((group, index) => index === groupIndex
        ? { ...group, fileIds: [...group.fileIds, file.id], activeFileId: file.id }
        : group);
      return { ...workspace, files: [...workspace.files, file], groups };
    }
    case 'DELETE_FILE': {
      if (!workspace.files.some((file) => file.id === command.fileId)) throw new Error(`Unknown workspace file: ${command.fileId}`);
      const files = workspace.files.filter((file) => file.id !== command.fileId);
      const groups = workspace.groups.map((group) => {
        if (!group.fileIds.includes(command.fileId)) return group;
        const fileIds = group.fileIds.filter((id) => id !== command.fileId);
        return { ...group, fileIds, activeFileId: group.activeFileId === command.fileId ? fileIds[0] ?? null : group.activeFileId };
      });
      return { ...workspace, files, groups };
    }
    case 'UPDATE_FILE': {
      if (!workspace.files.some((file) => file.id === command.fileId)) throw new Error(`Unknown workspace file: ${command.fileId}`);
      return { ...workspace, files: workspace.files.map((file) => file.id === command.fileId
        ? { ...file, content: command.content, revision: file.revision + 1, updatedAt: command.updatedAt }
        : file) };
    }
    case 'SET_ACTIVE_FILE': {
      const group = workspace.groups.find((item) => item.id === command.groupId);
      if (!group) throw new Error(`Unknown tab group: ${command.groupId}`);
      if (command.fileId && !group.fileIds.includes(command.fileId)) throw new Error('The active file must belong to its tab group.');
      return { ...workspace, groups: workspace.groups.map((item) => item.id === group.id ? { ...item, activeFileId: command.fileId } : item) };
    }
    case 'SET_ACTIVE_GROUP':
      if (!workspace.groups.some((group) => group.id === command.groupId)) throw new Error(`Unknown tab group: ${command.groupId}`);
      return { ...workspace, activeGroupId: command.groupId };
  }
}
