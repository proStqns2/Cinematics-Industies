/**
 * SI-Spark V8 — Automated Test Suite (13 end-to-end tests):
 *  - SYSML COPILOT — POWERED BY GEMINI (/api/sysml-copilot & /api/v1/sysml-copilot)
 *  - Multi-provider FreeLLMAPI router (/api/v1/llm/providers, /route, /usage)
 *  - 8-stage MBSE workflow, Zod schema rejection, PAR future extension guard,
 *    missing API key graceful fallback, invalid credentials (401), rate limit (429),
 *    network failure recovery, secret redaction, SSRF host guard.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createExpressApp } from '../src/server/expressServer.mjs';
import {
  buildDeterministicSysmlFallback,
  CONTROLLED_COPILOT_TOOLS,
  FUTURE_SYSML_DIAGRAMS,
  runSysmlCopilotServer,
  SUPPORTED_SYSML_DIAGRAMS,
  SysmlCopilotOutputSchema,
} from '../src/server/sysmlCopilotEngine.mjs';
import {
  extractJsonObjectText,
  FREE_LLM_PROVIDERS,
  listPublicProviders,
  probeLlmProvider,
  routeLlmCompletion,
  sanitizeErrorMessage,
} from '../src/server/llmProviderGateway.mjs';

async function startTempServer(opts = {}) {
  const app = createExpressApp({ persistFile: null, serveStatic: false, ...opts });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const SAMPLE_PROJECT_CONTEXT = {
  id: 'proj-drone-med',
  name: 'Drone Livraison Médicale',
  description: 'Quadricoptère électrique 2 kg charge utile, autonomie 25 min, retour base auto.',
  solidsCount: 4,
  jointsCount: 4,
  requirements: [
    {
      id: 'REQ-1.0',
      title: 'Autonomie vol',
      text: 'Le drone doit voler rapidement avec une bonne autonomie de 25 min.',
      type: 'Performance',
      criterion: '>= 25 min',
      status: 'À vérifier',
      satisfiedBy: [],
      verifiedBy: 'Essai en vol',
    },
  ],
  blocks: [
    { id: 'BLK-SYS', name: 'Drone Médical', stereotype: 'system', description: 'Système principal' },
    { id: 'BLK-BAT', name: 'Batterie LiPo', stereotype: 'power', description: 'Source énergie' },
  ],
  bddRelations: [],
  ibdParts: [
    { id: 'PRT-1', name: 'bat', blockId: 'BLK-BAT', chain: 'energie', chainRole: 'alimenter' },
    { id: 'PRT-2', name: 'fc', blockId: 'BLK-SYS', chain: 'information', chainRole: 'traiter' },
  ],
  ibdConnectors: [],
};

test('1. Provider catalog exposes 18 providers with zero secret leakage', () => {
  assert.equal(FREE_LLM_PROVIDERS.length, 18);
  const pub = listPublicProviders({ GEMINI_API_KEY: 'AIzaSyFAKE_SECRET_DO_NOT_LEAK_123456' });
  const raw = JSON.stringify(pub);
  assert.equal(raw.includes('AIzaSyFAKE'), false, 'API key leaked into public provider list!');
  const gemini = pub.find((p) => p.id === 'gemini');
  assert.equal(gemini.serverConfigured, true);
  assert.equal(pub.find((p) => p.id === 'groq').serverConfigured, false);
  const arena = pub.find((p) => p.id === 'arena');
  assert.equal(arena.serverConfigured, false);
  assert.equal(arena.supportsVision, false, 'unverified Arena model modalities are not advertised');
  assert.match(arena.freeQuotaNote, /aucune gratuité garantie/i);
});

test('provider health probe distinguishes a missing key and a successful server-only check', async () => {
  let calls = 0;
  const missing = await probeLlmProvider({ providerId: 'groq', env: {}, fetchImpl: async () => { calls += 1; } });
  assert.equal(missing.status, 'missing_key');
  assert.equal(calls, 0, 'a missing provider key must not trigger an upstream request');

  const secret = 'groq-test-secret-not-real';
  const healthy = await probeLlmProvider({
    providerId: 'groq',
    env: { GROQ_API_KEY: secret },
    fetchImpl: async (url, init) => {
      calls += 1;
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
      assert.equal(init.headers.Authorization, `Bearer ${secret}`);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 });
    },
  });
  assert.equal(healthy.status, 'ok');
  assert.equal(calls, 1, 'a probe sends exactly one request without provider failover');
  assert.equal(JSON.stringify(healthy).includes(secret), false, 'probe response must never include the key');
});

test('provider health probe maps quota, invalid credentials, and timeout without exposing upstream bodies', async () => {
  const env = { GROQ_API_KEY: 'groq-test-secret-not-real' };
  const limited = await probeLlmProvider({
    providerId: 'groq', env,
    fetchImpl: async () => new Response('{"error":"private upstream detail"}', { status: 429 }),
  });
  assert.equal(limited.status, 'quota');
  assert.doesNotMatch(JSON.stringify(limited), /private upstream detail|groq-test-secret/);

  const invalid = await probeLlmProvider({
    providerId: 'groq', env,
    fetchImpl: async () => new Response('{"error":"unauthorized"}', { status: 401 }),
  });
  assert.equal(invalid.status, 'invalid_key');

  const timedOut = await probeLlmProvider({
    providerId: 'groq', env, timeoutMs: 5,
    fetchImpl: async (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    }),
  });
  assert.equal(timedOut.status, 'timeout');
});

test('Arena credentials are not called by Auto routing, even when configured', async () => {
  let calls = 0;
  const result = await routeLlmCompletion({
    userPrompt: 'return json only',
    preferredProvider: 'auto',
    env: { ARENA_API_KEY: 'arena-test-secret-not-real' },
    customFetchImpl: async () => { calls += 1; return new Response('{}'); },
  });
  assert.equal(calls, 0);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no_provider_configured');
});

test('Explicit Arena errors do not silently cascade into a different provider', async () => {
  const providersCalled = [];
  const result = await routeLlmCompletion({
    userPrompt: 'Return JSON only.',
    preferredProvider: 'arena',
    env: { ARENA_API_KEY: 'arena-test-secret-not-real', GROQ_API_KEY: 'groq-test-secret-not-real' },
    customFetchImpl: async (url) => {
      providersCalled.push(url);
      return new Response('{"error":"unauthorized"}', { status: 401 });
    },
  });
  assert.equal(result.ok, false);
  assert.deepEqual(providersCalled, ['https://api.arena.ai/v1/chat/completions']);
  assert.deepEqual(result.attempts.map((attempt) => attempt.provider), ['arena']);
});

test('Arena is not treated as a verified vision model for image requests', async () => {
  let calls = 0;
  const result = await routeLlmCompletion({
    userPrompt: 'Analyze this drawing.',
    imageDataUrl: 'data:image/png;base64,AA==',
    preferredProvider: 'arena',
    env: { ARENA_API_KEY: 'arena-test-secret-not-real' },
    customFetchImpl: async () => { calls += 1; return new Response('{}'); },
  });
  assert.equal(calls, 0);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no_vision_provider_configured');
});

test('LLM upstream request receives browser cancellation and stops provider failover', async () => {
  const controller = new AbortController();
  let upstreamAborted = false;
  const request = routeLlmCompletion({
    userPrompt: 'cancel me',
    preferredProvider: 'arena',
    env: { ARENA_API_KEY: 'arena-test-secret-not-real' },
    signal: controller.signal,
    customFetchImpl: async (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => { upstreamAborted = true; reject(new Error('aborted')); }, { once: true });
    }),
  });
  setTimeout(() => controller.abort(new Error('caller cancelled')), 5);
  const result = await request;
  assert.equal(upstreamAborted, true);
  assert.equal(result.ok, false);
  assert.equal(result.attempts.length, 1);
});

test('Explicit Arena routing uses one server-side completion, no strict-JSON claim, and no secret leakage', async () => {
  const seen = [];
  const secret = 'arena-test-secret-not-real';
  const result = await routeLlmCompletion({
    systemInstruction: 'Return JSON.',
    userPrompt: 'Build a crank-slider JSON model.',
    preferredProvider: 'arena',
    preferredModel: 'coding-router-preview',
    env: { ARENA_API_KEY: secret },
    customFetchImpl: async (url, init) => {
      seen.push({ url, init, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, 'arena');
  assert.equal(result.model, 'coding-router-preview');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://api.arena.ai/v1/chat/completions');
  assert.equal(seen[0].init.headers.Authorization, `Bearer ${secret}`);
  assert.equal('response_format' in seen[0].body, false);
  assert.equal(JSON.stringify(result).includes(secret), false);
  assert.equal(JSON.stringify(result.attempts).includes(secret), false);
});

test('2. sanitizeErrorMessage redacts Google/OpenAI/Groq/HF bearer tokens', () => {
  const dirty =
    'Auth failed for key AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz123456 and sk-proj-9999999999999999999999 and gsk_1234567890abcdefghij and hf_abcdef1234567890';
  const clean = sanitizeErrorMessage(dirty);
  assert.equal(clean.includes('AIzaSy'), false);
  assert.equal(clean.includes('sk-proj-'), false);
  assert.equal(clean.includes('gsk_123'), false);
  assert.equal(clean.includes('hf_abc'), false);
});

test('3. extractJsonObjectText strips markdown fences & extra prose cleanly', () => {
  const raw = 'Voici la sortie:\n```json\n{"summary":"ok","facts":["f1"]}\n```\nMerci.';
  const parsed = JSON.parse(extractJsonObjectText(raw));
  assert.equal(parsed.summary, 'ok');
  assert.deepEqual(parsed.facts, ['f1']);
});

test('4. Controlled tool registry has 10 tools; 7 supported diagrams & par marked future', () => {
  assert.equal(CONTROLLED_COPILOT_TOOLS.length, 10);
  assert.deepEqual(SUPPORTED_SYSML_DIAGRAMS, ['req', 'bdd', 'ibd', 'stm', 'seq', 'uc', 'act']);
  assert.deepEqual(FUTURE_SYSML_DIAGRAMS, ['par']);
});

test('5. Deterministic fallback covers all 8 MBSE guided stages cleanly when GEMINI_API_KEY is missing', async () => {
  const actions = [
    'discover',
    'discover',
    'requirements',
    'functional',
    'structural',
    'chat',
    'recommend_diagram',
    'review',
  ];
  for (let stage = 1; stage <= 8; stage += 1) {
    const res = await runSysmlCopilotServer(
      {
        stage,
        action: actions[stage - 1],
        message: 'Analyse mon drone de livraison médicale et propose les éléments SysML adaptés.',
        projectContext: SAMPLE_PROJECT_CONTEXT,
      },
      { env: {}, transientKeys: {} }
    );
    assert.equal(res.statusCode, 200, `Stage ${stage} failed`);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.mode, 'deterministic-fallback');
    const valid = SysmlCopilotOutputSchema.safeParse(res.body.data);
    assert.equal(valid.success, true, `Zod output validation failed on stage ${stage}`);
    assert.ok(res.body.data.verificationNotice.length > 10);
  }
});

test('6. Parametric diagram (par) request is forced supported=false (future extension)', async () => {
  const res = await runSysmlCopilotServer(
    {
      stage: 7,
      action: 'recommend_diagram',
      message: 'Génère un diagramme paramétrique (par) pour les équations de portance.',
      projectContext: SAMPLE_PROJECT_CONTEXT,
    },
    { env: {}, transientKeys: {} }
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.futureDiagrams, ['par']);
  const parDiag = (res.body.data.recommendedDiagrams || []).find((d) => d.code === 'par');
  if (parDiag) {
    assert.equal(parDiag.supported, false);
  }
  // Never claims `par` is supported
  assert.equal(
    (res.body.data.recommendedDiagrams || []).some((d) => d.code === 'par' && d.supported === true),
    false
  );
});

test('7. Invalid request payload returns HTTP 400 with Zod issues', async () => {
  const res = await runSysmlCopilotServer(
    { stage: 99, message: '' },
    { env: {} }
  );
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.ok, false);
  assert.ok(Array.isArray(res.body.issues) && res.body.issues.length > 0);
});

test('8. Malformed upstream LLM JSON triggers safe Zod rejection & deterministic fallback (never corrupts state)', async () => {
  const brokenFetch = async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: 'NOT VALID JSON {{{{ <script>alert(1)</script>' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  const res = await runSysmlCopilotServer(
    {
      stage: 3,
      action: 'requirements',
      message: 'Propose des exigences.',
      providerPreference: 'groq',
      projectContext: SAMPLE_PROJECT_CONTEXT,
    },
    { env: { GROQ_API_KEY: 'gsk_test_fake_token_1234567890' }, customFetchImpl: brokenFetch }
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.mode, 'deterministic-fallback');
  assert.equal(res.body.fallbackReason, 'invalid_ai_json');
  assert.equal(SysmlCopilotOutputSchema.safeParse(res.body.data).success, true);
});

test('9. Valid mocked OpenAI-compat provider returns live Zod-validated operations & forces PAR unsupported', async () => {
  const liveFetch = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: 'Exigence charge utile et garde-fou PAR générés.',
                reasoning: 'Basé sur les 2 kg explicitement indiqués.',
                recommendedNextStage: 4,
                toolUsed: 'propose_requirements',
                facts: ['Charge utile confirmée : 2 kg'],
                assumptions: ['Température nominale 20 °C'],
                missingInfo: ['Altitude maximale de vol'],
                clarifyingQuestions: ['Quelle est la norme IP souhaitée ?'],
                recommendations: ['Lier REQ-2.0 au bloc propulsion.'],
                recommendedDiagrams: [
                  { code: 'req', supported: true, reason: 'Traçabilité exigences' },
                  { code: 'par', supported: true, reason: 'LLM hallucine true — serveur doit forcer false' },
                ],
                proposedOperations: [
                  {
                    id: 'op-req-1',
                    tool: 'propose_requirements',
                    kind: 'add_requirement',
                    title: 'REQ-2.0 — Charge utile médicale',
                    rationale: 'Issue du besoin explicite 2 kg.',
                    confidence: 'confirmed',
                    payload: {
                      id: 'REQ-2.0',
                      title: 'Charge utile médicale',
                      text: 'Transporter au moins 2 kg de matériel médical.',
                      type: 'Performance',
                      criterion: '>= 2.0 kg',
                      status: 'À vérifier',
                    },
                  },
                  {
                    id: 'op-par-attempt',
                    tool: 'generate_supported_diagram',
                    kind: 'recommend_diagram',
                    title: 'Diagramme PAR',
                    rationale: 'Test garde-fou serveur.',
                    confidence: 'suggestion',
                    payload: { code: 'par', supported: true },
                  },
                ],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const res = await runSysmlCopilotServer(
    {
      stage: 3,
      action: 'requirements',
      message: 'Ajoute REQ charge utile et génère PAR.',
      providerPreference: 'groq',
      projectContext: SAMPLE_PROJECT_CONTEXT,
    },
    { env: { GROQ_API_KEY: 'gsk_valid_mock_key_00000000' }, customFetchImpl: liveFetch }
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.mode, 'live-ai');
  assert.equal(res.body.provider, 'groq');
  const parDiag = res.body.data.recommendedDiagrams.find((d) => d.code === 'par');
  assert.equal(parDiag.supported, false, 'PAR recommendedDiagrams entry MUST be forced false!');
  assert.equal(
    res.body.data.proposedOperations[1].payload.supported,
    false,
    'PAR operation payload.supported MUST be forced false!'
  );
});

test('10. Invalid upstream credentials (401) & network errors degrade gracefully without crashing or leaking key', async () => {
  const unauthorizedFetch = async () =>
    new Response(
      JSON.stringify({ error: { message: 'Invalid key gsk_supersecret_9999999999999999' } }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  const r401 = await routeLlmCompletion({
    userPrompt: 'ping',
    preferredProvider: 'groq',
    env: { GROQ_API_KEY: 'gsk_supersecret_9999999999999999' },
    customFetchImpl: unauthorizedFetch,
  });
  assert.equal(r401.ok, false);
  assert.equal(
    JSON.stringify(r401).includes('gsk_supersecret'),
    false,
    'Upstream secret token must be redacted!'
  );

  const netErrFetch = async () => {
    throw new Error('ECONNREFUSED upstream with gsk_supersecret_9999999999999999');
  };
  const rNet = await runSysmlCopilotServer(
    {
      stage: 8,
      action: 'review',
      message: 'Audit',
      providerPreference: 'groq',
      projectContext: SAMPLE_PROJECT_CONTEXT,
    },
    { env: { GROQ_API_KEY: 'gsk_supersecret_9999999999999999' }, customFetchImpl: netErrFetch }
  );
  assert.equal(rNet.statusCode, 200);
  assert.equal(rNet.body.mode, 'deterministic-fallback');
  assert.equal(JSON.stringify(rNet).includes('gsk_supersecret'), false);
});

test('11. SSRF guard rejects cloud metadata endpoint for FreeLLMAPI custom baseUrl (zero upstream request)', async () => {
  let called = false;
  const res = await routeLlmCompletion({
    userPrompt: 'ping',
    preferredProvider: 'freellmapi',
    env: {
      FREELMMAPI_API_KEY: 'test-token',
      FREELMMAPI_BASE_URL: 'http://169.254.169.254/latest/meta-data',
    },
    customFetchImpl: async () => {
      called = true;
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(res.ok, false);
  assert.equal(called, false, 'SSRF target 169.254.169.254 must never be fetched!');
  assert.equal(res.reason, 'no_provider_configured');
});

test('12. Consistency fallback detects unsatisfied requirements & orphan BDD blocks', () => {
  const out = buildDeterministicSysmlFallback({
    stage: 8,
    action: 'review',
    message: 'Check consistency',
    projectContext: SAMPLE_PROJECT_CONTEXT,
    history: [],
  });
  assert.equal(SysmlCopilotOutputSchema.safeParse(out).success, true);
  assert.ok(out.facts.length >= 1);
  assert.ok(out.recommendations.length >= 1 || out.missingInfo.length >= 1);
});

test('operator AI health probe is disabled without server token and reports real provider results with it', async () => {
  const disabled = await startTempServer();
  try {
    const response = await fetch(`${disabled.baseUrl}/api/ai/health`, { method: 'POST' });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /AI_PROVIDER_HEALTH_TOKEN/);
  } finally {
    await disabled.close();
  }

  const token = 'operator-test-token-not-real';
  const secret = 'groq-test-secret-not-real';
  const configured = await startTempServer({
    env: { AI_PROVIDER_HEALTH_TOKEN: token, GROQ_API_KEY: secret },
    apiToken: 'separate-global-api-token-not-real',
    customCopilotFetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 }),
  });
  try {
    const unauthorized = await fetch(`${configured.baseUrl}/api/ai/health`, { method: 'POST' });
    assert.equal(unauthorized.status, 401);

    const response = await fetch(`${configured.baseUrl}/api/ai/health`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.equal(data.totalProviders, 18);
    assert.equal(data.configuredCount, 1);
    assert.equal(data.checkedCount, 18);
    assert.equal(data.probedCount, 1);
    assert.equal(data.healthyCount, 1);
    assert.equal(data.providers.find((item) => item.provider === 'groq').status, 'ok');
    assert.equal(data.providers.find((item) => item.provider === 'gemini').status, 'missing_key');
    assert.equal(JSON.stringify(data).includes(secret), false);
    assert.equal(JSON.stringify(data).includes(token), false);
  } finally {
    await configured.close();
  }
});

test('13. Express 5 HTTP integration: /api/sysml-copilot alias, /api/v1/llm/providers, /usage, and 429 rate limit', async () => {
  const srv = await startTempServer({ aiRateLimitMax: 2 });
  try {
    const pRes = await fetch(`${srv.baseUrl}/api/v1/llm/providers`);
    assert.equal(pRes.status, 200);
    const pJson = await pRes.json();
    assert.equal(pJson.ok, true);
    assert.equal(pJson.totalProviders, 18);

    const uRes = await fetch(`${srv.baseUrl}/api/v1/llm/usage`);
    assert.equal(uRes.status, 200);
    const uJson = await uRes.json();
    assert.equal(uJson.ok, true);

    const body = JSON.stringify({
      stage: 1,
      action: 'discover',
      message: 'Aide-moi à définir mon projet.',
      projectContext: SAMPLE_PROJECT_CONTEXT,
    });
    const r1 = await fetch(`${srv.baseUrl}/api/sysml-copilot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(r1.status, 200);
    const r1j = await r1.json();
    assert.equal(r1j.ok, true);

    const r2 = await fetch(`${srv.baseUrl}/api/v1/sysml-copilot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(r2.status, 200);

    const r3 = await fetch(`${srv.baseUrl}/api/sysml-copilot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(r3.status, 429, 'AI rate limiter should enforce 429 on 3rd request');

    // Manual endpoints remain fully healthy when AI hits 429
    const hRes = await fetch(`${srv.baseUrl}/api/v1/health`);
    assert.equal(hRes.status, 200);
  } finally {
    await srv.close();
  }
});
