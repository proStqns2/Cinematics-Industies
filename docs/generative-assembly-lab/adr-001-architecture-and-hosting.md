# G0 — ADR-001 : architecture, licensing strategy and hosting

**Date:** 2026-12-05 UTC
**Status:** PROPOSED — no implementation authorization; requires written product and legal approval.
**Decision scope:** only architectural direction for a Generative Assembly Lab replacing the central purpose of “SysML Advanced”. Does not authorize a production code change or upstream code reuse.

## Context / product boundary

The target journey is requirements → structured design plan → assembly generation → verifiable checks → interactive 3D → revision/iteration/export. SysML is a traceability and text-based import/export format, not the primary diagram editor. Use a canonical, versioned, typed design contract; preserve evidence and provenance for every requirement, generated item, diagnostic, check result, and export. Results must explicitly distinguish **passed**, **failed**, **not run**, **not supported**, and **not proven**. An LLM can propose/edit a plan; deterministic validators and a human remain responsible for acceptance.

The current repository is a React/Vite SPA with an existing API and optional Vercel serverless endpoint. `sysml-advanced` has a Zod-validated JSON v1 semantic model, requirements and trace relationships, multiple diagram projections, local IndexedDB/localStorage persistence, revisions, JSON/PlantUML exports and analytic labs. It explicitly states that PlantUML is a read-only projection and ReqIF/XMI mappings and bidirectional parsing are not implemented. This is useful as a migration/traceability source, but **not** a completed assembly workbench. Detailed fact/non-fact matrix is in `ldraw-nova-technical-analysis.md`.

Upstream `ldraw-nova` offers an AGPL toolchain for LDraw plan-to-MPD construction/review but does not supply the target requirements model. Its companion Docker web/API has a local single-user trust boundary and is not acceptable as a public multi-tenant execution service without replacement/hardening and security review. Three example executions and Docker were blocked in this environment; see the report.

## Options

| Option | Description | Advantages | Material risks / cost drivers | G0 assessment |
|---|---|---|---|---|
| **A — Publish an AGPL-based service** | Deploy the upstream toolchain (modified or not) as a network-facing service, with notices/source obligations and a separate UI/orchestrator. | Fastest path to the existing LDraw plan, connector checks, examples and reports; less duplicate geometry work. | AGPL-3 §13 and combined-work boundary; GPL dependencies and CCAL/CC BY-SA part/content assets; operational cost and native render stack; upstream single-user sandbox is not SaaS-safe; no demonstrated generic requirements/trace contract. | Viable only if counsel approves exact architecture/obligations, assets are allowlisted, upstream is run in a hardened isolated worker, and product can embrace LDraw domain. Not approved yet. |
| **B — Clean-room permissive reimplementation** | Implement independent contracts, builder, validators and renderer using only independently written code and permissively licensed, documented inputs; no upstream code/prompts/docs/examples/assets. | Strongest control over product contract, provenance, deployment and permissive licensing; best fit for requirements-first architecture and existing React app. | Highest engineering effort; must independently create a parts/connector dataset and rigorous validators; risk of inaccurate/incomplete geometry and long path to parity; allowlist still needed for every dependency and asset. | Safest licensing default before counsel has ruled; deliver value incrementally, start with bounded subset and static preview, avoid claiming physical proof. |
| **C — Hybrid, clean boundary** | Keep app contracts/orchestration and product-facing model independently authored; isolate the AGPL toolchain behind a replaceable worker/service with explicit data interchange, source/notices compliance and a hardened sandbox; optional clean-room subset for permissive deployments. | Reuses existing mature LDraw capabilities where useful without making the MBSE contract depend on them; allows A/B capability comparison and gradual replacement. | Not automatically a legal firewall: network/API separation does not establish independence. Must obtain legal boundary opinion, publish compliant source where applicable, track assets, secure worker, maintain two interfaces/versions, and avoid distributing non-permissive assets through “clean” mode. | **Recommended direction, conditional**: architecturally C with clean-room contracts and an A-like isolated adapter only after written counsel clearance. If counsel finds the boundary unacceptable or no clear publication stance is chosen, ship no AGPL adapter and proceed B-only. |

## Recommendation and decision gates

Recommend **C as a staged, conditional architecture** because it retains the option of a useful LDraw adapter while keeping requirements, traceability, job lifecycle, evidence and UX as independently specified product contracts. This is a recommendation for review, not a legal conclusion. **B-only is the fallback** if counsel advises that A/C create unacceptable exposure or if the product requires proprietary closure incompatible with the chosen copyleft approach. Do not start production implementation until the user gives written approval of the option, counsel has reviewed relevant questions, and the execution/licensing acceptance gaps below are resolved or explicitly waived in writing.

Before any adapter work, obtain legal advice on: AGPL-3 §13 network interaction/source offer and scope of “work based on”; treatment of modified `ldraw-nova`, `ldraw-xray`, `ldraw-mujoco`, `jev-rerank`, GPL-3 `pyldraw3`, GPL-2 `lsynth-nova`, LeoCAD and combined/distributed images; CCAL 2.0 Parts Library and derivatives/outputs; per-file upstream model/reference licenses; CC BY-SA guidance/offLibShadow; whether and how MPD/GLB/renders/BOM inherit or carry third-party rights; third-party marks/patents; model/provider data terms; data protection/DPA and hosting residency.

### Approval checklist (written answers required)

- [ ] Choose A, B, or C (or reject all); confirm AGPL publication/product model.
- [ ] Counsel’s written review of exact dependency tree, service/image composition, assets, outputs and source-notice obligations.
- [ ] Approve the data/parts library and its license/provenance policy.
- [ ] Approve worker threat model, user authentication, quota, log/retention and geographic hosting policy.
- [ ] Approve a bounded benchmark and any external LLM provider/budget; otherwise keep runs offline/no-LLM.
- [ ] Approve product claim vocabulary and explicit physical-validity disclaimer.

## Proposed system shape (not implemented)

1. **Existing app UI and access control:** React/Vite SPA; authenticated project APIs only for team/cloud data. Vercel static hosting is already configured, but existing serverless persistence is read-only/fileless; an authoritative shared project/job store would need a selected managed DB (Supabase is present in repository ecosystem but not selected here). Supabase policies/RLS and migration are a separate security decision.
2. **Canonical contracts:** `Requirement`, `DesignPlan`, `Part/Assembly`, `VerificationCase`, `VerificationResult`, `Artifact`, `Revision`, `Job` with JSON Schema/Zod versioning, stable IDs, provenance and explicit units. SysML text adapters map a bounded subset and report unsupported content rather than silently dropping it. No diagram-centric SysML editor as scope anchor.
3. **Job control plane:** authenticated request → quota/idempotency → durable job metadata → queue → isolated worker → signed/artifact-manifest result → client poll/SSE. Web/API process never executes agent-generated shell/Python. API secrets remain server-side, narrowly scoped; they never enter job environments or logs.
4. **Worker:** short-lived, non-root container/image pinned by digest; read-only root, isolated per-job scratch, no network by default, no host/docker socket, minimal tool allowlist, seccomp/AppArmor, CPU/memory/PID/file/time/output limits, cleanup and audit logs. Add an explicit egress proxy only if a reviewed third-party API is needed, with domain allowlisting. The inspected upstream Docker sandbox is insufficient for this role.
5. **Geometry/render adapters:** select a browser renderer/GLB pipeline and a stable export contract. LDraw/MPD or another licensed geometry backend is a replaceable adapter. Separate “syntactic/connector/geometric heuristic” from simulation and physical claims. Never market AABB/no-collision heuristics as proof.
6. **Persistence:** metadata in a transactional DB; bulky geometry/reports in private object storage with lifecycle expiry; per-project ACL/RLS; job idempotency, audit, soft-delete and retention; encrypted transport/storage; no secrets in user-visible artifacts.
7. **Exports:** versioned JSON and evidence bundle first; GLB/MPD only when rights are cleared; text SysML import/export as a traceable secondary view. STEP/STL only when a real, tested implementation and licensing path exists.

## Hosting choices and operating-cost estimate

**Preferred initial topology (conditional, not selected vendor):** static SPA via current Vercel setup; managed PostgreSQL/object storage for projects/jobs/artifacts; private queued worker on a container host in the chosen region; no direct public access to worker; optional external LLM behind explicit consent/quotas. Keep app and worker deployables separate. Vercel alone cannot host the durable worker and current serverless handler sets `persistFile: null`; an external worker + persistent store is required for real jobs.

No current vendor price sheet was accessible through this study’s network, and there are no workload measurements. Consequently **a USD/month quote would be invented**. The following are budget formulas / scenario inputs for procurement, not observed or quoted prices:

- Monthly infra = `SPA plan` + `DB baseline + DB storage/IO` + `object-storage GB-month + egress` + `worker vCPU-hours + RAM GB-hours + ephemeral disk` + `queue/log/monitoring` + `backup/retention` + `LLM tokens` + `human review/support`.
- LLM line item = `input_tokens × provider input rate + output_tokens × provider output rate`; set a per-user hard cap and per-job timeout before enabling. No provider, model, token rate, token count or cost per assembly has been benchmarked; **LLM cost is unknown**.
- Benchmark scenario to measure before sizing: planning assumption (not demand forecast) of 100 monthly active users × 20 jobs/user = 2,000 jobs/month. Record worker-seconds/CPU/RAM peaks, generated artifact size, render retries, DB rows and input/output tokens per successful/failed job. At observed median and P95, forecast resources with 30% headroom and at least one worker failure test. Until measurement, no numerical compute/storage quote can responsibly be stated.
- Engineering effort (planning estimate; one experienced engineer, 5-day weeks, excludes legal queue time and design revisions): **A** roughly 4–8 engineer-weeks for hardened integration, contracts, review, CI/observability, asset/SBOM work, not production-ready security certification; **B** roughly 16–28 engineer-weeks for a tightly scoped first vertical slice (requirements/plan, limited parts/connectors, deterministic checks, viewer, export) before feature parity; **C** roughly 8–14 engineer-weeks to build the common contracts/queue/worker plus one adapter and demonstrate a legal/security-reviewed boundary. These are order-of-magnitude capacity estimates from the described work, not commitments or measured project history. Costs = weeks × approved fully loaded weekly rate plus legal/security assessment, infrastructure, assets and external APIs. Wider part catalogs, high confidence physics, collaboration and CAD-grade exports are outside those estimates.

**Cost gate:** before public beta collect three increasingly complex offline runs (and a no-LLM deterministic run), record full runtime resource/tokens/artifact size and all failures, then ask the user for a monthly cap and provider approval. Until then, disable paid model calls in any benchmark; no provider keys in source or logs.

## Security, privacy and brand constraints

- No arbitrary code execution in API or shared web process; no untrusted multi-tenancy in inspected upstream sandbox.
- Least privilege identities, separate deploy/runtime credentials, restricted egress and short secret lifetimes; never log keys or full sensitive prompts by default.
- Explicit user opt-in before sending requirements, project data, files or generated geometry to a model provider; retention and data residency documented.
- Apply per-user rate, token and job quotas, concurrency caps, abuse monitoring, upload limits, malware/content scanning where applicable and cancellation.
- Never use a third-party logo or product trade dress in the UI/exports; neutral product naming and a clear non-affiliation statement. Audit all pieces, tools, fonts, 3D libraries and sample data independently of code licenses.

## Consequences and acceptance criteria for a future phase

- Product-level G0 report remains no-production-code; only documents were added in this phase.
- Future proof-of-concept must have tests for contract validation/unsupported fields, trace coverage/evidence, worker isolation, permissions, quotas, job lifecycle, license manifest/export and physical-validity caveats.
- Three real cases must record input revision, tool/runtime versions, deterministic/non-deterministic settings, elapsed time, CPU/RAM, token counts/cost or “no LLM”, artifacts, failures and human review. A zero-cost setup failure is not a successful build.
- Acceptance must state every unsupported export/check and retain a human approval gate; a rendered preview alone is not validation.

## G0 audit limitations / outstanding evidence

- No application test suite, build, browser walkthrough, Vercel deployment inspection, or service health check was run for the current repository.
- Local source inspection is not proof of live route operation. `sysml-advanced` does have functional model editing/persistence/export code; it also has explicit omissions above and analytic estimates which are not full CFD/FEA or multi-domain simulation.
- No upstream setup/build/test or example plan ran; Python version and absent venv/library blocked launcher; Docker is not installed. No LLM calls and no cost/performance outcomes.
- Upstream dependency and asset review is targeted, not a resolved-lock SBOM or legal opinion. Fonts, full transitive tree, every model/data record, exact output rights, and current image contents require inventory.
- Clone snapshots and filesystem details were in `/tmp`, not committed; this report records the observed commit hashes and findings. Re-run in a reviewed environment before implementation.

## Decision

**PROPOSED: conditional option C; B-only fallback; no implementation is authorized by this ADR.** Product owner and legal review are still pending. G0 is not fully acceptance-complete until the blocked real-run criteria are performed on an authorized environment or are explicitly waived in writing. The next development phase must not begin until written approval is recorded on the project and the license decision is documented.
