-- Add optional icon and description columns to app_models and app_agents

ALTER TABLE public.app_models
  ADD COLUMN IF NOT EXISTS icon TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';

ALTER TABLE public.app_agents
  ADD COLUMN IF NOT EXISTS icon TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
