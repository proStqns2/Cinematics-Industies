/**
 * SI-STUDIO — REGISTRE DES ANCHES DE GUIDAGE (PROMPT TOTAL · §3.2)
 *
 * Identifiants stables `data-guide-id` auxquels l'agent Copilot / Message
 * peut se référer pour pointer visuellement un bouton RÉEL (halo/spotlight
 * non bloquant + infobulle numérotée). Aucune ancre fictive : chaque entrée
 * « câblé » correspond à un attribut `data-guide-id` réellement posé dans le DOM
 * (prouvé par tests/guide-anchors.test.mjs).
 */
export interface GuideAnchor {
  id: string;
  label: string;
  workshop: string;
  status: 'câblé' | 'à câbler';
}

export const GUIDE_ANCHORS: GuideAnchor[] = [
  { id: 'guide-lamp-doom', label: 'Bouton lampe / intro Doom + statut développeur', workshop: 'Global (TopNav)', status: 'câblé' },
  { id: 'guide-spark-generate', label: 'Lancer SI-Spark (génération)', workshop: 'SI-Spark', status: 'câblé' },
  { id: 'guide-cinematique-add-link', label: 'Ajouter une liaison ISO 3952', workshop: 'Cinématique', status: 'câblé' },
  { id: 'guide-sicad-export', label: 'Exporter la géométrie 3D (GLB)', workshop: 'SI-CAD 3D', status: 'câblé' },
  { id: 'guide-sysml-add', label: 'Ajouter un bloc (System Design / SysML)', workshop: 'System Design / SysML', status: 'câblé' },
  { id: 'guide-ide-run', label: 'Recompiler C# et générer la scène 3D (IDE Pro 3D)', workshop: 'IDE Pro 3D', status: 'câblé' },
];

export function getGuideAnchor(id: string): GuideAnchor | undefined {
  return GUIDE_ANCHORS.find((a) => a.id === id);
}

/** Renvoie uniquement les ancres réellement présentes dans le DOM. */
export function getWiredAnchors(): GuideAnchor[] {
  return GUIDE_ANCHORS.filter((a) => a.status === 'câblé');
}
