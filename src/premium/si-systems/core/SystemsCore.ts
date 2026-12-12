import { LanguageRegistry } from './LanguageRegistry.ts';
import { RuntimeRegistry } from './RuntimeRegistry.ts';
import { SceneManager } from './SceneManager.ts';
import type { SceneDocument } from '../model/SceneSchema.ts';

/** Application-level composition root for SI-Systems; adapters register explicitly. */
export class SystemsCore {
  readonly languages = new LanguageRegistry();
  readonly runtimes = new RuntimeRegistry();
  readonly scene: SceneManager;

  constructor(initialScene: SceneDocument) {
    this.scene = new SceneManager(initialScene);
    this.registerInitialCapabilities();
  }

  private registerInitialCapabilities(): void {
    this.runtimes.register({ id: 'browser-javascript', languageId: 'javascript', displayName: 'JavaScript sandbox', version: 'phase-2', status: 'initializing', capabilities: ['execute', 'scene'], platforms: ['browser'], maxExecutionMs: 3_000, maxSourceBytes: 256_000, isolation: 'opaque-origin sandboxed iframe; CSP blocks network; cancellation removes frame' });
    this.runtimes.register({ id: 'browser-typescript', languageId: 'typescript', displayName: 'TypeScript transpile + JavaScript sandbox', version: '5.9.3', status: 'initializing', capabilities: ['syntax', 'compile', 'execute', 'scene'], platforms: ['browser'], maxExecutionMs: 3_000, maxSourceBytes: 256_000, isolation: 'worker transpilation and opaque-origin sandboxed iframe' });
    this.runtimes.register({ id: 'rapier-physics', languageId: 'physics', displayName: 'Rapier 3D WASM', version: '0.21.0', status: 'disabled', capabilities: ['execute', 'scene'], platforms: ['browser'], maxExecutionMs: 0, maxSourceBytes: 0, isolation: 'fixed-timestep Web Worker; lazy WASM initialization', detail: 'Initialized only when the user starts physics. Primitive collider approximations; not a validated engineering solver.' });
    this.runtimes.register({ id: 'webgl-glsl', languageId: 'glsl', displayName: 'WebGL shader compiler', version: 'WebGL context', status: 'disabled', capabilities: ['editor', 'compile'], platforms: ['browser'], maxExecutionMs: 0, maxSourceBytes: 64_000, isolation: 'existing IDE Pro 3D viewport only; not wired into the SI-Systems scene model', detail: 'The existing IDE compiles GLSL in WebGL; SI-Systems shader materials are not integrated yet.' });
    for (const [id, name] of [['csharp', 'C#'], ['gdscript', 'GDScript'], ['python', 'Python'], ['wgsl', 'WGSL']] as const) {
      this.runtimes.register({ id: `${id}-runtime`, languageId: id, displayName: `${name} runtime`, version: 'not-installed', status: 'unavailable', capabilities: ['editor'], platforms: [], maxExecutionMs: 0, maxSourceBytes: 0, isolation: 'not configured', detail: 'A genuine runtime adapter and deployment test are required before enabling this language.' });
    }
    this.languages.register({ id: 'javascript', displayName: 'JavaScript', extensions: ['.js', '.mjs'], editor: 'monaco', runtimeId: 'browser-javascript', capabilities: ['editor', 'execute', 'scene'], description: 'Browser execution in an opaque-origin sandbox; no direct DOM, credentials or network access.' });
    this.languages.register({ id: 'typescript', displayName: 'TypeScript', extensions: ['.ts'], editor: 'monaco', runtimeId: 'browser-typescript', capabilities: ['editor', 'syntax', 'compile', 'execute', 'scene'], description: 'TypeScript 5.9.3 transpilation in a Worker, then execution in the browser sandbox. This phase does not claim full project-wide semantic type checking.' });
    this.languages.register({ id: 'csharp', displayName: 'C#', extensions: ['.cs'], editor: 'monaco', runtimeId: 'csharp-runtime', capabilities: ['editor'], description: 'No .NET runner is enabled in SI-Systems. The pre-existing IDE Pro 3D has a separate restricted AST interpreter.' });
    this.languages.register({ id: 'gdscript', displayName: 'GDScript', extensions: ['.gd'], editor: 'monaco', runtimeId: 'gdscript-runtime', capabilities: ['editor'], description: 'No Godot runtime is configured.' });
    this.languages.register({ id: 'python', displayName: 'Python', extensions: ['.py'], editor: 'monaco', runtimeId: 'python-runtime', capabilities: ['editor'], description: 'No Pyodide or Python service is configured.' });
    this.languages.register({ id: 'glsl', displayName: 'GLSL', extensions: ['.vert', '.frag', '.glsl'], editor: 'monaco', runtimeId: 'webgl-glsl', capabilities: ['editor'], description: 'The legacy IDE has a WebGL fragment-shader compilation path; it is not integrated with SI-Systems scenes yet.' });
    this.languages.register({ id: 'wgsl', displayName: 'WGSL', extensions: ['.wgsl'], editor: 'monaco', runtimeId: 'wgsl-runtime', capabilities: ['editor'], description: 'No WebGPU adapter is configured.' });
  }
}
