export const APP_VERSION = '2.0.0';
export const BUILD_DATE = '2024-12-21';

export interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

/** Journal "Nouveautés" — affiché depuis le badge de version (Règle 3). */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.0.0',
    date: '2024-12-21',
    items: [
      'Bouton lampe 💡 (à côté de « SI-STUDIO ») → intro cinématique Docteur Doom → page créateur.',
      'Page créateur : bouton orbiculaire divisé 111 | 222 lisant les vidéos Google Drive réelles.',
      'Intro plein écran CENTRÉE par page (titre atelier + animation technique), jouée une fois par session.',
      'Routes serverless /api/gemini, /api/hf-text-to-3d, /api/arena — clés serveur, jamais en client (Règle 2).',
      'Badge de version + journal « Nouveautés » accessible en un clic.',
      'Vidéos 111.mp4 (12 Mo) et 2222.mp4 (8 Mo) déposées dans /public/videos (lecture réelle, zéro placeholder).',
    ],
  },
  {
    version: '1.0.0',
    date: '2024-12-20',
    items: [
      'SI-STUDIO : ateliers ISI CAD, SysML, SysML Advanced, Cinématique, System Design, SI-Spark.',
      'Moteur de génération SI-Spark (Gemini + fallback moteur local).',
    ],
  },
];
