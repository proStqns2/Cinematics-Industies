# Registre des frameworks (P2 · §7.4)

> Source de vérité des dépendances autorisées. **La CI refuse toute dépendance absente de ce registre** (la règle sera activée en P2 avancé). Toute techno est évaluée via la procédure §7.4 (RFC courte → grille notée → spike mesuré → ADR chiffré → pilote derrière feature flag → entrée ici).

## Procédure d'ajout (obligatoire)
1. RFC courte (rôle, problème, alternatives).
2. Grille notée /5 : licence*, vulnérabilités*, maintenance*, poids livré + tree-shaking, SSR/hydratation, a11y, coût runtime, compat tokens, recouvrement, coût de sortie, qualité TS, effort migration. (* = éliminatoire.)
3. Spike mesuré sur branche isolée.
4. ADR avec chiffres (`docs/architecture/adr-*.md`).
5. Pilote derrière feature flag sur UNE route.
6. Entrée ci-dessous (rôle, version épinglée, propriétaire, budget, licence, plan de sortie).

## Stack actuelle (seed — issu de l'inventaire MASTER_PLAN §3 ; à confirmer/nettoyer en P2)
| Rôle | Techno | Version | Licence | Budget (cible) | Propriétaire | Statut |
|---|---|---|---|---|---|---|
| Build / dev | Vite | ^6.2.0 | MIT | — | Platform | actif |
| UI framework | React | ^19 | MIT | — | Frontend | actif |
| Langage | TypeScript (strict) | ^5.7.3 | Apache-2.0 | — | Tous | actif |
| CSS | Tailwind v4 | ^4.1.4 | MIT | CSS ≤ 40 Ko/route | Design | actif |
| État | Zustand | présent | MIT | à épingler | Frontend | à confirmer |
| Validation | Zod 4 | présent | MIT | — | Tous | à confirmer |
| HTTP serveur | Express 5 (1 fonction Vercel) | présent | MIT | — | Backend | à consolider (§7.1 déplace src/server → services/api) |
| Graphes/diag | Cytoscape + XYFlow + ELK + D3 | présents | mixtes | **UNE seule à choisir (§7.3)** | Viz | À CONSOLIDER |
| Physique | Matter.js + Rapier | présents | MIT | **UNE seule (§7.3)** | Physics | À CONSOLIDER |
| IA | Gemini direct + @ai-sdk + LangChain/LangGraph + Effect | présents | mixtes | **couche serveur unique (§7.3)** | AI | À CONSOLIDER |
| 3D | three | présent | MIT | chargement différé | 3D | à confirmer |
| Éditeur | Monaco (chargeur par défaut) | présent | MIT | CodeMirror 6 à évaluer (§7.3) | Editor | À ÉVALUER |
| e2e | Playwright | ^1.49.1 | Apache-2.0 | — | QA | actif (P1 COR-111) |
| Arch check | dependency-cruiser | ^16 | MIT | — | Architecture | actif (P2 M1) |

## Règles de dépendance (§7.1)
- `tokens ← ui ← features` : aucune feature n'importe une autre feature.
- Pas de cycle.
- Le serveur ne partage avec le client que schémas/types.
- Modules lourds uniquement via `import()`.
