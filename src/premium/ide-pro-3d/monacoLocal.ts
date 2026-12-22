/**
 * Monaco LOCAL — npm `monaco-editor` auto-hébergé (§3.4 / ARCHITECTURE §1 : zéro CDN).
 *
 * `@monaco-editor/loader` pointe par défaut vers jsdelivr
 * (`…/monaco-editor@0.55.1/min/vs`) : hors-ligne / CSP strict, l'éditeur
 * retombe silencieusement sur le textarea de secours. Ici on re-pointe le
 * loader vers la copie LOCALE servie par le SPA :
 *
 *   public/monaco/vs/**  ← copié par scripts/copy-monaco.mjs (postinstall)
 *
 * Choix AMD auto-hébergé plutôt que bundle ESM : monaco ESM (~3000 modules)
 * fait échouer le rendu des chunks rollup en mémoire (build OOM sur 3,9 Go) ;
 * les fichiers statiques restent hors du graphe de build, chargés à la demande
 * uniquement par l'atelier IDE 3D Pro. Les workers Monaco (workerMain.js)
 * suivent le chemin `vs` configuré → même origine, aucun CDN.
 *
 * Importer CE MODULE avant tout rendu <Editor/> ( IdeCodeEditor le fait ).
 */
import { loader } from '@monaco-editor/react';

const baseUrl = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/');
const vsPath = `${baseUrl.replace(/\/$/, '')}/monaco/vs`;

loader.config({ paths: { vs: vsPath } });

export const MONACO_LOCAL_VS = vsPath;
