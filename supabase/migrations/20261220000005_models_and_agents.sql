-- Replace legacy image-only app_agents with general-purpose app_models and app_agents

-- 1. Model List table
CREATE TABLE IF NOT EXISTS public.app_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  model TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  api_key TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'openai-compatible',
  type TEXT NOT NULL DEFAULT 'text' CHECK (type IN ('text', 'image', 'embedding', 'audio')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_models_active ON public.app_models (is_active);
CREATE INDEX IF NOT EXISTS idx_app_models_type ON public.app_models (type);

ALTER TABLE public.app_models ENABLE ROW LEVEL SECURITY;

-- Service role / admin only; no public/anon access since api_key is stored here
DROP POLICY IF EXISTS "app_models_service_all" ON public.app_models;
CREATE POLICY "app_models_service_all"
  ON public.app_models
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. Replace app_agents table
DROP TABLE IF EXISTS public.app_agent_history CASCADE;
DROP TABLE IF EXISTS public.app_agents CASCADE;

CREATE TABLE public.app_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  system_prompt TEXT NOT NULL DEFAULT '',
  model_id UUID REFERENCES public.app_models(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'general',
  is_active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_agents_category ON public.app_agents (category);
CREATE INDEX IF NOT EXISTS idx_app_agents_active ON public.app_agents (is_active);
CREATE INDEX IF NOT EXISTS idx_app_agents_model_id ON public.app_agents (model_id);

ALTER TABLE public.app_agents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_agents_service_all" ON public.app_agents;
CREATE POLICY "app_agents_service_all"
  ON public.app_agents
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
