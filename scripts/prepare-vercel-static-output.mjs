import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const builtSite = join(repositoryRoot, 'dist');
const nestedProjectOutput = join(repositoryRoot, 'services', 'hf-ai-engine', 'dist');

if (!existsSync(join(builtSite, 'index.html'))) {
  throw new Error(`Vite output is missing: ${join(builtSite, 'index.html')}`);
}

// The Vercel hf-ai-engine project is rooted at services/hf-ai-engine, while Nx
// builds the actual site from the repository root. Mirror the static output
// into that project's configured output directory without moving the main dist.
rmSync(nestedProjectOutput, { recursive: true, force: true });
mkdirSync(nestedProjectOutput, { recursive: true });
cpSync(builtSite, nestedProjectOutput, { recursive: true });
console.log(`Prepared Vercel static output at ${nestedProjectOutput}`);
