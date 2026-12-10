/**
 * Optional Rust / WebAssembly kernel bridge for SI-CAD & IDE Pro 3D.
 * Detects a compiled `wasm/si_cad_kernel` module if published under `/wasm/si_cad_kernel.js`,
 * otherwise falls back transparently and honestly to the TypeScript / Comlink worker kernel.
 */

export interface WasmKernelStatus {
  mode: 'rust-wasm' | 'ts-worker-fallback';
  version: string;
  note: string;
}

interface RawRustWasmExports {
  compute_grubler_3d?: (solids: number, joints: number, sumDof: number, mobility: number) => number;
  kernel_version?: () => string;
}

let cachedModule: RawRustWasmExports | null = null;
let probed = false;

export async function probeRustWasmKernel(): Promise<WasmKernelStatus> {
  if (probed) {
    return cachedModule
      ? {
          mode: 'rust-wasm',
          version: cachedModule.kernel_version?.() ?? '0.1.0-wasm',
          note: 'Module Rust/wasm-bindgen actif.',
        }
      : {
          mode: 'ts-worker-fallback',
          version: 'ts-kernel-1.0',
          note: 'Wasm Rust non compilé dans /public/wasm — repli Worker Comlink TS actif (zéro erreur).',
        };
  }

  probed = true;
  if (typeof window === 'undefined') {
    return {
      mode: 'ts-worker-fallback',
      version: 'ts-kernel-1.0',
      note: 'Environnement non-navigateur — noyau TypeScript actif.',
    };
  }

  try {
    const head = await fetch('/wasm/si_cad_kernel_bg.wasm', { method: 'HEAD' });
    if (!head.ok) {
      cachedModule = null;
      return {
        mode: 'ts-worker-fallback',
        version: 'ts-kernel-1.0',
        note: 'Repli local Comlink TS actif (compilez wasm/si_cad_kernel avec wasm-pack pour activer Rust Wasm).',
      };
    }
    const win = window as unknown as { __SI_CAD_WASM__?: RawRustWasmExports };
    if (win.__SI_CAD_WASM__) {
      cachedModule = win.__SI_CAD_WASM__;
      return {
        mode: 'rust-wasm',
        version: cachedModule.kernel_version?.() ?? '0.1.0-wasm',
        note: 'Noyau Rust/Wasm monté et actif.',
      };
    }
  } catch {
    // Graceful fallback
  }

  cachedModule = null;
  return {
    mode: 'ts-worker-fallback',
    version: 'ts-kernel-1.0',
    note: 'Repli local Comlink TS actif (source Rust prête dans wasm/si_cad_kernel/).',
  };
}

export function computeGrublerWithKernel(
  solids: number,
  joints: number,
  sumDof: number,
  mobility: number
): { gamma: number; hyperstatism: number; backend: 'rust-wasm' | 'ts-fallback' } {
  const gamma = Math.max(0, joints - solids + 1);
  if (cachedModule?.compute_grubler_3d) {
    return {
      gamma,
      hyperstatism: cachedModule.compute_grubler_3d(solids, joints, sumDof, mobility),
      backend: 'rust-wasm',
    };
  }
  return {
    gamma,
    hyperstatism: mobility - sumDof + 6 * gamma,
    backend: 'ts-fallback',
  };
}
