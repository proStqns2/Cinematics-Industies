# SI-STUDIO — audit fonctionnel de session

Cet inventaire distingue les vérifications automatisées des parcours qui demandent un vrai navigateur. Aucun résultat Lighthouse, INP/LCP/CLS/TBT ou clic manuel n'est extrapolé à partir du code.

| Page / atelier | Comportement attendu | Réel observé cette session | Cause / statut |
|---|---|---|---|
| Accueil | navigation, lancement intro, contrôles accessibles | Revue de code uniquement; préchauffage vidéo ajouté au repos | Parcours utilisateur non exécuté; boutons individuels non audités |
| Cinématique | calculs, workers limités à l'atelier et à l'onglet visible | Exécution d'arrière-plan désormais opt-in, idle et filtrée par atelier | Tests d'atelier restent à passer dans navigateur |
| SysML | audit et navigation fonctionnels | Audit worker filtré à l'atelier, code inchangé ailleurs | Non vérifié manuellement |
| SysML Advanced | édition et solveurs actifs | Aucun clic navigateur | Non audité |
| System Design | canvas et actions d'édition | Aucun clic navigateur | Non audité |
| SI-CAD | opérations géométriques, export | Aucun clic navigateur | Non audité |
| Advanced Modeling | outils et IDE | Aucun clic navigateur | Non audité |
| SI-Spark | envoyer, annuler, appliquer, diagnostic fournisseur | Statut serveur sécurisé, délai client 27 s, erreurs explicites et actions de reprise ajoutés; tests serveur existants passent | Parcours production et « Appliquer à l'Atelier » non exécutés dans navigateur |
| SimLab | simulation et export | Tests SI-Systems associés disponibles, non exécutés tous ici | Non audité visuellement |
| Multi-Work | LIVE uniquement si transport distant connecté | Badges LIVE n'utilisent plus `enabled` / BroadcastChannel local; état local explique l'absence de transport | API Supabase db/rest/realtime rapportent ACTIVE_HEALTHY; le détail Realtime indique `db_connected=false`; connexion depuis l’app non testée |
| Paramètres | sauvegarde des réglages et fournisseurs | Aucun clic navigateur | Non audité |
| Page développeur | préchauffage, lecture, repli, skip, replay | Tests statiques intro passent; démarrage 4 s, préchauffage idle, fallback et cache configurés; les URLs versionnées ciblent les vidéos MMM réellement présentes (les clips `intro.v1.*` ne sont pas dans le dépôt) | Mesures Réseau/TTFB/Range/Cache-Control production impossibles ici |

**Conclusion des boutons :** l'exigence « aucun bouton mort » n'est pas certifiée. Un contrôle exhaustif demande de parcourir chaque atelier dans un navigateur instrumenté; ce test n'a pas été disponible dans cette session. Les contrôles automatiques actuels ne constituent pas une preuve de fonctionnement de chaque action.
