-- ============================================================================
-- SI-STUDIO — SCHÉMA POSTGRESQL / SUPABASE (Additif, avec RLS)
-- Développement de RYAD YAZIDI
-- Tables : si_projects, si_project_snapshots, si_live_rooms,
--          si_live_events, si_live_locks, si_agent_runs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Projets SI-Studio (ISO 3952 + Liaisons + SysML + config SI-SPARK)
CREATE TABLE IF NOT EXISTS public.si_projects (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT UNIQUE NOT NULL,
  owner_id     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  owner_name   TEXT NOT NULL DEFAULT 'RYAD YAZIDI',
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  tags         TEXT[] NOT NULL DEFAULT ARRAY['ISO-3952', 'SysML'],
  version      INTEGER NOT NULL DEFAULT 1,
  payload      JSONB NOT NULL,
  spark_config JSONB NOT NULL DEFAULT '{"doomBgEnabled":true,"doomIntensity":65,"activeTheme":"si-studio"}'::jsonb,
  is_public    BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_si_projects_owner ON public.si_projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_si_projects_updated ON public.si_projects(updated_at DESC);

-- 2. Snapshots versionnés immuables
CREATE TABLE IF NOT EXISTS public.si_project_snapshots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  UUID NOT NULL REFERENCES public.si_projects(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  label       TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT 'RYAD YAZIDI',
  payload     JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, version)
);

-- 3. Rooms collaboratives Live (Yjs CRDT + présence)
CREATE TABLE IF NOT EXISTS public.si_live_rooms (
  room_code         TEXT PRIMARY KEY,
  title             TEXT NOT NULL,
  project_id        UUID REFERENCES public.si_projects(id) ON DELETE SET NULL,
  host_name         TEXT NOT NULL DEFAULT 'RYAD YAZIDI',
  latest_yjs_state  BYTEA,
  shared_motor_q    DOUBLE PRECISION,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Journal des événements Live
CREATE TABLE IF NOT EXISTS public.si_live_events (
  id          BIGSERIAL PRIMARY KEY,
  room_code   TEXT NOT NULL REFERENCES public.si_live_rooms(room_code) ON DELETE CASCADE,
  client_id   TEXT NOT NULL,
  actor_name  TEXT NOT NULL,
  kind        TEXT NOT NULL,
  summary     TEXT NOT NULL,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_si_live_events_room ON public.si_live_events(room_code, id DESC);

-- 5. Verrouillage léger anti-écrasement (TTL)
CREATE TABLE IF NOT EXISTS public.si_live_locks (
  room_code     TEXT NOT NULL REFERENCES public.si_live_rooms(room_code) ON DELETE CASCADE,
  element_id    TEXT NOT NULL,
  element_label TEXT NOT NULL,
  owner_id      TEXT NOT NULL,
  owner_name    TEXT NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (room_code, element_id)
);

-- 6. Journalisation & suivi des coûts IA (Agents SI-SPARK / Gemini)
CREATE TABLE IF NOT EXISTS public.si_agent_runs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id         UUID REFERENCES public.si_projects(id) ON DELETE SET NULL,
  room_code          TEXT REFERENCES public.si_live_rooms(room_code) ON DELETE SET NULL,
  agent_id           TEXT NOT NULL,
  actor_name         TEXT NOT NULL,
  model              TEXT NOT NULL,
  mode               TEXT NOT NULL CHECK (mode IN ('gemini-live', 'dry-run-fallback', 'local-analytical')),
  prompt_preview     TEXT NOT NULL,
  zod_valid          BOOLEAN NOT NULL DEFAULT true,
  duration_ms        INTEGER NOT NULL DEFAULT 0,
  estimated_tokens   INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
  status             TEXT NOT NULL DEFAULT 'ok',
  error_message      TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_si_agent_runs_created ON public.si_agent_runs(created_at DESC);

-- ============================================================================
-- ROW-LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.si_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.si_project_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.si_live_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.si_live_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.si_live_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.si_agent_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "si_projects_read_own_or_public"
  ON public.si_projects FOR SELECT
  USING (is_public = true OR auth.uid() = owner_id);

CREATE POLICY "si_projects_write_own"
  ON public.si_projects FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "si_snapshots_read_via_project"
  ON public.si_project_snapshots FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.si_projects p
      WHERE p.id = project_id AND (p.is_public = true OR p.owner_id = auth.uid())
    )
  );

-- ============================================================================
-- MIGRATION INCRÉMENTALE V5 (additive — préserve intégralement les 6 tables ci-dessus)
-- ============================================================================

-- 7. Historique versionné des prompts système SI-SPARK (12 agents)
CREATE TABLE IF NOT EXISTS public.si_agent_prompt_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  agent_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  label TEXT NOT NULL DEFAULT 'Révision manuelle',
  prompt_text TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT 'RYAD YAZIDI',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_si_agent_prompt_ver
  ON public.si_agent_prompt_versions (agent_id, version DESC);

-- 8. Journal des simulations numériques (4R, Bielle-Manivelle, Willis, Monte-Carlo)
CREATE TABLE IF NOT EXISTS public.si_simulation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT REFERENCES public.si_projects(id) ON DELETE CASCADE,
  solver_kind TEXT NOT NULL, -- 'four-bar' | 'slider-crank' | 'screw-nut' | 'willis' | 'monte-carlo' | 'gauss-rank'
  params_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  executed_in_worker BOOLEAN NOT NULL DEFAULT false,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_si_simulation_runs_project
  ON public.si_simulation_runs (project_id, created_at DESC);

-- 9. Exports & audits SysML archivés
CREATE TABLE IF NOT EXISTS public.si_sysml_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT REFERENCES public.si_projects(id) ON DELETE CASCADE,
  valid BOOLEAN NOT NULL DEFAULT true,
  coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  coherence_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  warnings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.si_agent_prompt_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.si_simulation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.si_sysml_audits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "si_prompt_versions_owner_all"
  ON public.si_agent_prompt_versions FOR ALL
  USING (owner_id IS NULL OR auth.uid() = owner_id)
  WITH CHECK (owner_id IS NULL OR auth.uid() = owner_id);

CREATE POLICY "si_simulation_runs_read_via_project"
  ON public.si_simulation_runs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.si_projects p
      WHERE p.id = project_id AND (p.is_public = true OR p.owner_id = auth.uid())
    )
  );

