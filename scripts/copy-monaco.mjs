#!/usr/bin/env node
/**
 * Copie Monaco en LOCAL dans public/monaco/vs (§3.4 : zéro CDN).
 * - `monaco-editor` reste une dépendance npm (source de vérité) ;
 * - le build Vite ne bundle JAMAIS monaco (OOM rollup sur 3,9 Go) ;
 * - l'atelier IDE 3D Pro charge /monaco/vs/loader.js à la demande.
 * Lancé par le script `postinstall` (npm ci en CI inclus).
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, 'node_modules', 'monaco-editor', 'min', 'vs');
const dest = join(root, 'public', 'monaco', 'vs');

if (!existsSync(src)) {
  console.error('[copy-monaco] node_modules/monaco-editor/min/vs introuvable — lancer `npm install`.');
  process.exit(1);
}

rmSync(join(root, 'public', 'monaco'), { recursive: true, force: true });
mkdirSync(dirname(dest), { recursive: true });
cpSync(src, dest, { recursive: true });
console.log('[copy-monaco] Monaco local copié → public/monaco/vs (aucun CDN).');
