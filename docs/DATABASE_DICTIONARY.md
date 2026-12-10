# MindScape database dictionary

**Scope:** checked-in SQL and TypeScript types. This does not inventory a live Supabase project. If type output and migrations disagree, record the difference and reconcile against the intended environment before changing schema or app assumptions.

## Read this alongside the code

| Domain | Repository objects and use |
| --- | --- |
| Identity and settings | `users`, `user_settings`, and `user_profiles` are distinct. See [auth context](../src/lib/auth-context.tsx), [settings/data helpers](../src/lib/supabase-db.ts), and [admin aggregation](ADMIN_DATA_FLOW.md). |
| Maps and source material | `mindmaps` holds user map content; `map_sources` stores source material for applicable flows. `public_mindmaps` and `shared_mindmaps` are separate Community and share-link paths. |
| Chat, feedback, telemetry | `chat_sessions`, `feedback`, `feedback_counters`, `analytics_events`, `user_events`, `admin_activity_log`, and `ai_calls` have separate callers and permissions. |
| Learning | `concepts`, `map_concepts`, `concept_edges`, `concept_embeddings`, `learning_events`, `user_mastery`, and `review_schedules` support indexing and study flows. See [learning actions](../src/app/actions/learning-actions.ts). |
| Caches, limits, stats | `map_cache`, `platform_stats` and migration-defined `rate_limits` serve different purposes. See [rate limits](../src/lib/rate-limit.ts) and [caching ADR](adr/ADR-003-Caching-Strategy.md). |
| Historical points objects | `user_points`, `point_transactions`, and `user_daily_challenges` still appear in the type snapshot. That does not imply an active XP product; the [legacy award implementation](../src/lib/points-engine.ts) is a no-op. |

## Typed public schema

The inventory below comes from [the checked-in generated types](../src/lib/database.types.ts). Column lists describe the Row contract, not implicit defaults, policies, indexes, or production schema.

### Tables

| Table | Row columns |
| --- | --- |
| `admin_activity_log` | `details`, `id`, `metadata`, `performed_by`, `performed_by_email`, `target_id`, `target_type`, `timestamp`, `type` |
| `ai_calls` | `capability`, `created_at`, `duration_ms`, `error_class`, `error_message`, `id`, `input_tokens`, `is_shadow`, `latency_ms`, `metadata`, `model`, `output_tokens`, `prompt`, `provider`, `repair_applied`, `salvaged`, `success`, `task_type`, `user_id`, `was_error` |
| `analytics_events` | `category`, `date`, `duration`, `event_name`, `id`, `metadata`, `month`, `properties`, `received_at`, `session_id`, `timestamp`, `user_id` |
| `chat_sessions` | `created_at`, `id`, `map_id`, `map_title`, `messages`, `quiz_history`, `title`, `updated_at`, `user_id`, `weak_tags` |
| `concept_edges` | `created_at`, `id`, `metadata`, `relation_type`, `source_concept_id`, `target_concept_id`, `updated_at`, `user_id`, `weight` |
| `concept_embeddings` | `concept_id`, `content_hash`, `created_at`, `dimensions`, `embedding`, `model`, `updated_at`, `user_id` |
| `concepts` | `aliases`, `canonical_key`, `created_at`, `deleted_at`, `description`, `domain`, `fts`, `id`, `name`, `status`, `updated_at`, `user_id` |
| `feedback` | `admin_notes`, `created_at`, `id`, `message`, `priority`, `status`, `tracking_id`, `type`, `updated_at`, `upvotes` |
| `feedback_counters` | `id`, `last_number`, `last_updated` |
| `learning_events` | `cognitive_tier`, `concept_id`, `created_at`, `event_type`, `id`, `map_id`, `metadata`, `node_id`, `rating`, `response_time_ms`, `user_id` |
| `map_cache` | `content`, `created_at`, `id`, `query_key` |
| `map_concepts` | `concept_id`, `created_at`, `id`, `map_id`, `node_id`, `user_id` |
| `map_sources` | `created_at`, `id`, `map_id`, `metadata`, `raw_content`, `source_title`, `source_type`, `source_url`, `user_id` |
| `mindmaps` | `ai_persona`, `content`, `created_at`, `depth`, `fork_count`, `forked_from`, `id`, `is_public`, `is_sub_map`, `mode`, `node_count`, `parent_map_id`, `pinned_messages`, `search_sources`, `search_timestamp`, `source_file_type`, `source_url`, `summary`, `thumbnail_prompt`, `thumbnail_url`, `topic`, `updated_at`, `user_id` |
| `platform_stats` | `active_users_24h`, `active_users_7d`, `avg_maps_per_user`, `avg_nodes_per_map`, `daily_snapshot`, `engagement_rate`, `health_score`, `id`, `new_maps_24h`, `new_maps_7d`, `new_users_24h`, `new_users_7d`, `top_persona`, `top_source_type`, `total_chats`, `total_events`, `total_images`, `total_maps`, `total_maps_ever`, `total_nodes`, `total_users`, `updated_at` |
| `point_transactions` | `base_points`, `bonus_points`, `id`, `metadata`, `multiplier`, `timestamp`, `total_points`, `type`, `user_id` |
| `public_mindmaps` | `author_name`, `content`, `id`, `is_public`, `original_author_id`, `public_categories`, `public_views`, `published_at`, `summary`, `topic`, `updated_at`, `views` |
| `review_schedules` | `algorithm_version`, `box_level`, `concept_id`, `consecutive_successes`, `created_at`, `difficulty`, `due_at`, `id`, `interval_days`, `last_reviewed_at`, `scheduled_at`, `stability`, `updated_at`, `user_id` |
| `shared_mindmaps` | `content`, `id`, `is_shared`, `original_author_id`, `original_map_id`, `shared_at`, `updated_at` |
| `user_daily_challenges` | `completed_at`, `date_string`, `id`, `map_id`, `user_id`, `xp_awarded` |
| `user_events` | `created_at`, `event_data`, `event_type`, `id`, `ip_address`, `session_id`, `source`, `user_agent`, `user_id` |
| `user_mastery` | `algorithm_version`, `attempts_count`, `concept_id`, `correct_count`, `created_at`, `id`, `last_attempt_at`, `last_rating`, `mastery_score`, `updated_at`, `user_id` |
| `user_points` | `daily_caps`, `history_days`, `ledger`, `updated_at`, `user_id` |
| `user_profiles` | `api_settings`, `created_at`, `current_streak`, `daily_activity`, `depth_breakdown`, `display_name`, `email`, `last_active_date`, `longest_streak`, `mode_breakdown`, `persona_breakdown`, `photo_url`, `preferences`, `source_breakdown`, `study_time_minutes`, `total_chats`, `total_compare_maps`, `total_expansions`, `total_images`, `total_maps`, `total_multi_maps`, `total_nodes`, `unlocked_achievements`, `updated_at`, `user_id` |
| `user_settings` | `api_key_created_at`, `api_key_last_used`, `freellmapi_api_key`, `freellmapi_base_url`, `image_model`, `nvidia_api_key`, `openrouter_api_key`, `pollinations_api_key`, `provider`, `text_model`, `updated_at`, `user_id` |
| `users` | `activity`, `created_at`, `display_name`, `email`, `id`, `is_admin`, `last_active`, `photo_url`, `preferences`, `statistics`, `unlocked_achievements`, `updated_at` |

### Views

- `ai_intelligence_view`

### Functions

- `award_user_points_atomic`
- `check_if_admin`
- `complete_card_review`
- `get_concept_prerequisites`
- `get_concept_subgraph`
- `get_user_review_queue`
- `hybrid_search_user_concepts`
- `increment_fork_count`
- `increment_public_map_views`
- `increment_stat`
- `increment_user_profile`
- `is_admin`
- `match_user_concepts`
- `project_concept_mastery`
- `project_review_schedule`
- `rebuild_all_review_schedules`
- `rebuild_all_user_mastery`
- `recompute_active_user_profiles`
- `recompute_all_user_profiles`
- `recompute_platform_stats`
- `recompute_user_profile`
- `recompute_user_profile_impl`
- `refresh_platform_analytics`
- `search_user_concepts`

## Migration evidence

- [RLS scoping migration](../supabase/migrations/20260801000004_scope_all_rls_policies.sql) changes access rules for maps and related tables. Read later migrations before relying on any individual policy.
- [Atomic review migration](../supabase/migrations/20260919000001_complete_card_review.sql) defines the review completion RPC. [Global concept ownership](../supabase/migrations/20261002000007_global_concept_ownership.sql) is a later learning schema change.
- [Shared rate-limit migration](../supabase/migrations/20261002000003_stateless_rate_limiter.sql), [credential migrations](../supabase/migrations/20260920000001_p18_synoptic_credentials.sql) and [trust additions](../supabase/migrations/20260920000002_p19_credential_trust.sql) should be checked even where the type snapshot is incomplete.
- [FreeLLMAPI key migration](../supabase/migrations/20261205000001_add_freellmapi_key.sql) is present in this working tree. Do not infer that it is applied remotely.

Use [migration files](../supabase/migrations) for SQL definitions, constraints, triggers, grants, function bodies, and checks. Compare the staging or production migration record read-only before changing an operational claim.
