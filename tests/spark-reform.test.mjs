import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Réforme SI-Spark (session 2026-12-19) :
 *  - intro plein écran avec le NOUVEAU logo (logo.png fourni) ;
 *  - pipeline d'analyse 7 étapes ISO 3952 branché dans la Forge ;
 *  - sous-page Modeling Agents (n8n templates + APIs gratuites) dans System Design ;
 *  - extraction open source tracée (attribution dans le JSON).
 */
const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('nouveau logo SI-Spark embarqué et utilisé par l’intro plein écran', () => {
  const logo = path.join(ROOT, 'public/images/spark-logo.png');
  assert.ok(fs.existsSync(logo), 'public/images/spark-logo.png doit exister');
  const magic = fs.readFileSync(logo).subarray(0, 8);
  assert.deepEqual([...magic], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'logo = PNG valide');

  const intro = read('src/components/PageTitleIntro.tsx');
  assert.match(intro, /logo: '\/images\/spark-logo\.png'/, 'entry spark référence le logo');
  assert.match(intro, /fixed inset-0 z-intro/, 'intro plein écran (fixed inset-0)');
  assert.match(intro, /overflow-hidden/, 'intro sans débordement');
  assert.match(intro, /meta\.logo/, 'le logo est rendu dans l’intro');

  const workshop = read('src/components/workshops/CinematicsSparkWorkshop.tsx');
  assert.ok(
    (workshop.match(/\/images\/spark-logo\.png/g) ?? []).length >= 2,
    'le workshop affiche le nouveau logo aux 2 emplacements d’identité'
  );
});

test('pipeline d’analyse 7 étapes : composant réel + endpoint vision', () => {
  const pipeline = read('src/spark/KinematicAnalysisPipeline.tsx');
  const stepTitles = [
    'Analyse du rôle & repère',
    'Classes d’équivalence cinématique',
    'Contacts & liaisons normalisées',
    'Graphe des liaisons',
    'Simplification (schéma minimal)',
    'Schéma cinématique',
    'Vérification & simulation',
  ];
  for (const t of stepTitles) assert.ok(pipeline.includes(t), `étape manquante : ${t}`);
  assert.match(pipeline, /vision-to-schema/, 'analyse d’image via endpoint serveur');
  assert.match(pipeline, /computeSimplifications/, 'simplification série/parallèle réelle');
  assert.match(pipeline, /analysis\.(m|h|Ic|gamma)/, 'vérification = solveur de mobilité réel');
  assert.match(pipeline, /Lancer la simulation/, 'étape 7 déclenche l’animation');

  const workshop = read('src/components/workshops/CinematicsSparkWorkshop.tsx');
  assert.match(workshop, /\| 'analyse'/, 'mode analyse dans SparkStudioMode');
  assert.match(workshop, /Analyse ISO 7 Étapes/, 'entrée de navigation présente');
  assert.match(workshop, /studioMode === 'analyse'/, 'branche de rendu câblée');
  assert.match(workshop, /LazyKinematicAnalysisPipeline/, 'composant lazy importé');
});

test('sous-page Modeling Agents : données extraites + panneau câblé', () => {
  const data = JSON.parse(read('src/data/modelingAgents.json'));
  assert.ok(data.n8nAgentTemplates.length >= 40, `>=40 workflows n8n (got ${data.n8nAgentTemplates.length})`);
  assert.ok(data.freeLlmApis.length >= 15, `>=15 APIs gratuites (got ${data.freeLlmApis.length})`);
  assert.match(data.generatedFrom.n8n, /awesome-n8n-templates/, 'attribution n8n');
  assert.match(data.generatedFrom.freeLlm, /awesome-free-llm-apis/, 'attribution free-llm (CC0)');
  assert.match(data.generatedFrom.newflow, /newflow/, 'contexte newflow tracé');
  for (const t of data.n8nAgentTemplates) {
    assert.ok(t.name && t.nodeCount > 0, `workflow incomplet : ${JSON.stringify(t).slice(0, 80)}`);
  }

  const panel = read('src/components/system-design/ModelingAgentsPanel.tsx');
  assert.match(panel, /n8nAgentTemplates/, 'panneau lit les workflows');
  assert.match(panel, /freeLlmApis/, 'panneau lit les APIs');
  assert.match(panel, /aucun code copié/i, 'mention d’honnêteté d’extraction');

  const vs = read('src/components/system-design/SystemDesignVisualStudio.tsx');
  assert.match(vs, /ModelingAgentsPanel/, 'panneau importé');
  assert.match(vs, /asideTab/, 'onglet palette/agents');
  assert.match(vs, /addAgentNodeToCanvas/, 'ajout réel au canevas');
});

test('Corrections visibles : bouton intro ancré, pastilles honnêtes, badge logo, blueprint démo', () => {
  // 1. Le bouton « Revoir l'intro » ne doit plus dériver en haut (calc CSS avec espaces valides).
  const gate = read('src/components/spark/SparkIntroGate.tsx');
  assert.ok(gate.includes("style={{ bottom: 'max(1rem, env(safe-area-inset-bottom, 0px))', right: 'max(1rem, env(safe-area-inset-right, 0px))' }}"), 'env() avec fallback 0px (valide hors iOS)');
  assert.ok(gate.includes('createPortal(') && gate.includes('document.body'), 'bouton porté vers document.body (immunisé backdrop-filter)');
  assert.ok(!gate.includes('bottom-[calc(env(safe-area-inset-bottom)+1rem)]'), 'ancien arbitrary invalide (sans espaces) retiré');
  // 2. État non configuré = ambre « non configuré », rouge réservé aux vraies erreurs.
  const pill = read('src/components/ApiStatusPill.tsx');
  assert.ok(pill.includes("stateOf"), 'fonction 3 états ok/unset/fail présente');
  assert.ok(pill.includes("'non configuré'"), 'libellé honnête « non configuré »');
  assert.ok(!pill.includes("'manquante'"), 'plus de « manquante » rouge');
  assert.ok(pill.includes('bg-[#FFB020]'), 'ambre pour non configuré');
  // 3. Le logo hexagonal (sans alpha) est posé sur un badge blanc partout.
  const intro = read('src/components/PageTitleIntro.tsx');
  assert.ok(intro.includes('rounded-full bg-white p-2.5'), 'badge blanc dans l\'intro');
  const workshop = read('src/components/workshops/CinematicsSparkWorkshop.tsx');
  assert.ok(workshop.includes('bg-white/95'), 'badges blancs dans l\'atelier (mini + carte)');
  // 4. System Design : blueprint de démonstration 5 blocs au premier chargement + bouton d'exemple.
  const vis = read('src/components/system-design/SystemDesignVisualStudio.tsx');
  assert.ok(vis.includes('export function createStarterSystemDesignBlueprint'), 'createStarterSystemDesignBlueprint exporté');
  assert.ok((vis.match(/kind: '/g) || []).length >= 5, 'au moins 5 blocs de démonstration');
  const canvas = read('src/components/workshops/SystemDesignCanvasWorkshop.tsx');
  assert.ok(canvas.includes('return createStarterSystemDesignBlueprint();'), 'premier chargement = exemple');
  assert.ok(canvas.includes('Charger l\u2019exemple d\u2019architecture'), 'bouton d\'exemple si canvas vide');
});

test('Simulation de flow : lecteur, highlights et scénario de démonstration branchés', () => {
  const vis = read('src/components/system-design/SystemDesignVisualStudio.tsx');
  // État + avance automatique
  assert.ok(vis.includes('const [simStep, setSimStep] = useState(-1)'), 'état simStep présent');
  assert.ok(vis.includes('setSimStep((s) => (s + 1 < simFlow.steps.length ? s + 1 : -1))'), 'avance auto puis arrêt en fin de scénario');
  // Nœud actif pulsé ambre
  assert.ok(vis.includes('simActive: n.id === simActiveNodeId'), 'rfNodes porte simActive');
  assert.ok(vis.includes("Boolean(data.simActive)"), 'SDCustomFlowNode lit simActive');
  assert.ok(vis.includes('0 0 32px -4px rgba(245,158,11,0.95)'), 'halo ambre sur nœud actif');
  // Arête active plus épaisse
  assert.ok(vis.includes('const isSim = e.id === simActiveEdgeId;'), 'arête active identifiée');
  assert.ok(vis.includes('strokeWidth: isSim ? 3.5'), 'arête active en surépaisseur');
  // Lecteur dans la toolbar + bannière d'étape
  assert.ok(vis.includes('aria-label="Scénario de flux à simuler"'), 'sélecteur de scénario');
  assert.ok(vis.includes("simStep >= 0 ? <Pause"), 'bouton play/pause');
  assert.ok(vis.includes('· étape {simStep + 1}/{simFlow.steps.length}'), 'bannière d\'étape');
  // Play/Pause exportés par le shim lucide
  const shim = read('src/lib/lucide-react-direct.ts');
  assert.ok(shim.includes("as Pause") && shim.includes("as Play"), 'shim lucide : Play + Pause');
  // Le scénario de démonstration porte ses edgeId (fallback arête source→cible sinon)
  assert.ok(vis.includes("edgeId: 'sd-st-e1'") && vis.includes("edgeId: 'sd-st-e3'"), 'starter : edgeId sur les étapes');
});

test('Pipeline ISO 3952 : lecture animée des 7 étapes (highlight + scroll + compteur)', () => {
  const pipe = read('src/spark/KinematicAnalysisPipeline.tsx');
  // État + avance 1,6 s/étape, arrêt en 7
  assert.ok(pipe.includes('const [activeStep, setActiveStep] = useState(1)'), 'état activeStep');
  assert.ok(pipe.includes('setActiveStep((s) => Math.min(7, s + 1))'), 'avance bornée à 7');
  assert.ok(pipe.includes('if (activeStep >= 7) {\n      setPlaying(false);'), 'arrêt en fin de course');
  // Scroll de la carte active en vue
  assert.ok(pipe.includes('scrollIntoView({ behavior: \'smooth\', block: \'center\' })'), 'scroll auto de l\'étape active');
  // Ancrage par carte + carte active en surbrillance
  assert.ok(pipe.includes('id={`ka-step-${step.n}`}'), 'id d\'ancrage par StepCard');
  assert.ok(pipe.includes('border-emerald-400/55 bg-[#03120b]/90'), 'carte active surbrillée');
  // Les 7 cartes branchées
  const wired = pipe.match(/active=\{activeStep === \d\}/g) || [];
  assert.ok(wired.length === 7, `7 cartes branchées (trouvé ${wired.length})`);
  // Bouton lecture + pause + compteur dans l'en-tête
  assert.ok(pipe.includes('onClick={togglePlay}'), 'bouton play/pause présent');
  assert.ok(pipe.includes("Pause className=\"h-3.5 w-3.5\""), 'icône Pause (shim lucide)');
  assert.ok(pipe.includes('{activeStep}/7'), 'compteur n/7');
  const shim = read('src/lib/lucide-react-direct.ts');
  assert.ok(shim.includes('as Pause'), 'shim : Pause exporté');
});

test('Page Spark fonctionnelle : drop d’image → vision + Modeling Agents enrichis', () => {
  const ws = read('src/components/workshops/CinematicsSparkWorkshop.tsx');
  // Drop + sélecteur d’image sur le bloc prompt
  assert.ok(ws.includes('onDrop={(e) => {'), 'zone de drop active');
  assert.ok(ws.includes('void handleVisionImage(e.dataTransfer.files?.[0])'), 'drop → handleVisionImage');
  assert.ok(ws.includes("accept=\"image/png,image/jpeg,image/webp\""), 'sélecteur PNG/JPEG/WebP');
  assert.ok(ws.includes('Déposez l’image — PNG · JPEG · WebP'), 'overlay de drop visible');
  assert.ok(ws.includes('visionFileRef.current?.click()'), 'bouton Image');
  // Appel du endpoint vision + remplissage du prompt + bannière honnête
  assert.ok(ws.includes("'/api/v1/spark/vision-to-schema'"), 'POST vision-to-schema');
  assert.ok(ws.includes('if (data.hintPrompt) setPrompt(data.hintPrompt)'), 'prompt rempli par la vision');
  assert.ok(ws.includes('repli honnête'), 'fallback honnête affiché');
  assert.ok(ws.includes('GEMINI_API_KEY serveur non configurée'), 'transparence clé serveur');
  // Modeling Agents : extraction intégrale + attribution correcte
  const data = JSON.parse(read('src/data/modelingAgents.json'));
  assert.ok(data.n8nAgentTemplates.length >= 300, `>=300 workflows n8n (got ${data.n8nAgentTemplates.length})`);
  assert.ok(data.generatedFrom.n8n.includes('CC-BY-4.0'), 'attribution licence CC-BY-4.0');
  const panel = read('src/components/system-design/ModelingAgentsPanel.tsx');
  assert.ok(panel.includes('n8nAgentTemplates'), 'panneau toujours branché');
});

test('IA moderne : gemini-4-hydrogen + Interactions API + clé hors URL', () => {
  // 1. Cascade serveur : hydrogène en tête, modèles morts retirés
  const gw = read('src/server/llmProviderGateway.mjs');
  assert.ok(gw.includes("'gemini-4-hydrogen'"), 'cascade serveur contient gemini-4-hydrogen');
  const cascade = gw.match(/export const GEMINI_MODEL_CASCADE = \[([\s\S]*?)\];/);
  assert.ok(cascade && cascade[1].trim().startsWith("'gemini-4-hydrogen'"), 'hydrogène en tête de cascade');
  assert.ok(!cascade[1].includes('gemini-1.5-pro') && !cascade[1].includes('gemini-2.0-flash'), 'modèles 1.5/2.0 morts retirés');
  // 2. Endpoint Interactions primaire + en-tête x-goog-api-key (jamais en URL)
  assert.ok(gw.includes('/v1beta/interactions'), 'endpoint Interactions appelé');
  assert.ok(gw.includes("x-goog-api-key"), 'clé via en-tête (R6 : jamais en URL)');
  assert.ok(gw.includes('extractInteractionsText'), 'parsing tolérant de la réponse Interactions');
  assert.ok(gw.includes('text = await callGeminiInteractions'), 'Interactions primaire dans la boucle gemini');
  // 3. Vision serveur : modèle moderne + clé hors URL
  const router = read('src/server/routes/v1ExpressRouter.mjs');
  assert.ok(router.includes("'gemini-4-hydrogen', 'gemini-4-argon'"), 'vision : modèles modernes');
  assert.ok(!router.includes('generateContent?key='), 'vision : clé retirée de l\'URL');
  // 4. Client : cascade + sélecteur + URL sans clé
  const orch = read('src/engine/geminiOrchestrator.ts');
  assert.ok(orch.includes("id: 'gemini-4-hydrogen'"), 'sélecteur : Gemini 4 Hydrogen recommandé');
  assert.ok(orch.includes("'gemini-4-hydrogen',\n  'gemini-4-argon'"), 'chaine fallback client moderne');
  assert.ok(orch.includes('`https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent`'), 'URL AI Studio par défaut sans clé');
  assert.ok(orch.includes('x-goog-api-key'), 'client : clé en en-tête');
  // 5. Catalogue + export
  const free = read('src/engine/freeLlmGateway.ts');
  assert.ok(free.includes("defaultModel: 'gemini-4-hydrogen'"), 'catalogue : modèle par défaut hydrogène');
  const dte = read('src/engine/diagramTextExport.ts');
  assert.ok(dte.includes("model = 'gemini-4-hydrogen'"), 'export diagramme : défaut hydrogène');
});
