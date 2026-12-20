/// <reference types="vite/client" />

/**
 * Configuration des vidéos du créateur (prompt « Animations cinématiques duales »).
 * URLs fournies via variables d'environnement Vite (préfixe VITE_).
 * Aucune vidéo n'est téléchargée tant que l'utilisateur ne clique pas (lazy loading strict).
 */

export type VideoSource =
  | { type: 'none'; reason: string }
  | { type: 'direct'; url: string } // .mp4 / CDN / Supabase Storage / /videos/xxx.mp4
  | { type: 'drive'; embedUrl: string }; // Google Drive -> iframe preview

export type CreatorCharacter = 'ironman' | 'doom';

function extractDriveId(raw: string): string | null {
  const fileMatch = raw.match(/\/file\/d\/([A-Za-z0-9_-]{8,})/);
  if (fileMatch) return fileMatch[1];
  const idMatch = raw.match(/[?&]id=([A-Za-z0-9_-]{8,})/);
  if (idMatch) return idMatch[1];
  return null;
}

export function classifyVideo(raw: string | undefined): VideoSource {
  const url = (raw ?? '').trim();
  if (!url) {
    return { type: 'none', reason: 'URL non configurée (voir VITE_VIDEO_*_URL)' };
  }
  const driveId = extractDriveId(url);
  if (driveId) {
    // Google Drive : toujours via l'URL d'intégration preview (zéro CORS cassé).
    return { type: 'drive', embedUrl: `https://drive.google.com/file/d/${driveId}/preview` };
  }
  return { type: 'direct', url };
}

const env = import.meta.env as unknown as Record<string, string | undefined>;

export interface CreatorVideoConfig {
  ironman: VideoSource;
  doom: VideoSource;
}

/** Cinématique partagée de secours (présente dans /public/videos). */
export const SHARED_INTRO_VIDEO = '/videos/MMM.mp4';

/**
 * Résolution en cascade pour que les boutons jouent TOUJOURS une vidéo :
 *   1. URL d'environnement VITE_VIDEO_*_URL (Drive ou .mp4 direct)
 *   2. sinon fichier local /public/videos/<id>.mp4 (déposable à chaud)
 *   3. sinon la cinématique partagée MMM (l'overlay bascule aussi dessus en cas d'erreur 404)
 */
function resolveCreatorVideo(raw: string | undefined, localFile: string): VideoSource {
  const fromEnv = classifyVideo(raw);
  if (fromEnv.type !== 'none') return fromEnv;
  return { type: 'direct', url: localFile };
}

export const creatorVideos: CreatorVideoConfig = {
  ironman: resolveCreatorVideo(env['VITE_VIDEO_IRONMAN_1111_URL'], '/videos/ironman.mp4'),
  doom: resolveCreatorVideo(env['VITE_VIDEO_DOOM_2222_URL'], '/videos/doom.mp4'),
};
