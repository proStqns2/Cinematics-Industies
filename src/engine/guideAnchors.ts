/**
 * SI-STUDIO — REGISTRE DES ANCHES DE GUIDAGE (PROMPT TOTAL · §3.2)
 *
 * Identifiants stables `data-guide-id` auxquels l'agent Copilot / Message
 * peut se référer pour pointer visuellement un bouton RÉEL (halo/spotlight
 * non bloquant + infobulle numérotée). Aucune ancre fictive : chaque entrée
 * correspond à un attribut `data-guide-id` réellement posé dans le DOM.
 *
 * Statut « câblé » = l'attribut est présent dans le composant référencé.
 * Les entrées « à câbler » documentent les prochaines ancres à poser.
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
  // Ancres à poser dans les ateliers suivants (Phase 3.2 suite) :
  { id: 'guide-cinematique-solve', label: 'Lancer le solveur de mobilité', workshop: 'Cinématique', status: 'à câbler' },
  { id: 'guide-sicad-export', label: 'Exporter la géométrie 3D (GLB/STL/OBJ)', workshop: 'SI-CAD 3D', status: 'à câbler' },
  { id: 'guide-sysml-add', label: 'Ajouter un bloc / exigence SysML', workshop: 'SysML Advanced', status: 'à câbler' },
  { id: 'guide-ide-run', label: 'Recompiler et prévisualiser (IDE Pro 3D)', workshop: 'IDE Pro 3D', status: 'à câbler' },
];

export function getGuideAnchor(id: string): GuideAnchor | undefined {
  return GUIDE_ANCHORS.find((a) => a.id === id);
}

/** Renvoie uniquement les ancres réellement présentes dans le DOM. */
export function getWiredAnchors(): GuideAnchor[] {
  return GUIDE_ANCHORS.filter((a) => a.status === 'câblé');
}
