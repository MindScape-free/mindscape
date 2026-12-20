-- Preserve custom Admin Agent persona names in user_profiles.persona_breakdown
-- instead of bucketing every non-preset persona into 'Teacher'.

create or replace function increment_user_profile(
  p_user_id          uuid,
  p_maps             int default 0,
  p_compare_maps     int default 0,
  p_multi_maps       int default 0,
  p_chats            int default 0,
  p_nodes            int default 0,
  p_images           int default 0,
  p_expansions       int default 0,
  p_study_minutes    int default 0,
  p_map_mode         text default null,
  p_map_depth        text default null,
  p_map_source       text default null,
  p_map_persona      text default null,
  p_is_map_deleted   boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today text := to_char(now(), 'YYYY-MM-DD');
  v_sign int := 1;
  v_mode_key text;
  v_mode_adj int;
  v_compare_adj int;
  v_multi_adj int;
  v_current_maps int;
  v_current_compare int;
  v_current_multi int;
  v_result jsonb;
begin
  -- P0: only service_role may operate on another user's profile; anon and
  -- cross-user authenticated callers are blocked.
  if auth.role() <> 'service_role' and (auth.uid() is null or auth.uid() <> p_user_id) then
    raise exception 'Not authorized to modify another user''s profile';
  end if;

  if p_is_map_deleted then
    v_sign := -1;
  end if;

  -- Upsert a row first to ensure it exists
  insert into user_profiles (user_id, preferences, api_settings, updated_at)
  values (p_user_id, '{}'::jsonb, '{}'::jsonb, now())
  on conflict (user_id) do nothing;

  -- Atomic counter updates
  update user_profiles set
    total_maps         = greatest(0, total_maps         + (p_maps * v_sign)),
    total_compare_maps = greatest(0, total_compare_maps + (p_compare_maps * v_sign)),
    total_multi_maps   = greatest(0, total_multi_maps   + (p_multi_maps * v_sign)),
    total_chats        = greatest(0, total_chats        + p_chats),
    total_nodes        = greatest(0, total_nodes        + (p_nodes * v_sign)),
    total_images       = greatest(0, total_images       + p_images),
    total_expansions   = greatest(0, total_expansions   + p_expansions),
    study_time_minutes = greatest(0, study_time_minutes + p_study_minutes),
    last_active_date   = now()::date,
    current_streak     = case
      when last_active_date = now()::date then current_streak
      when last_active_date = now()::date - 1 then current_streak + 1
      else 1
    end,
    longest_streak     = greatest(longest_streak, case
      when last_active_date = now()::date then current_streak
      when last_active_date = now()::date - 1 then current_streak + 1
      else 1
    end),
    updated_at         = now()
  where user_id = p_user_id;

  -- Update mode breakdown
  if p_map_mode is not null then
    v_mode_key := case
      when p_map_mode = 'compare' then 'compare'
      when p_map_mode = 'multi' then 'multi'
      else 'single'
    end;

    update user_profiles
    set mode_breakdown = jsonb_set(
      mode_breakdown,
      array[v_mode_key],
      to_jsonb(greatest(0, coalesce((mode_breakdown->>v_mode_key)::int, 0) + v_sign)),
      true
    )
    where user_id = p_user_id;
  end if;

  -- Update depth breakdown
  if p_map_depth is not null then
    declare
      v_depth_key text;
    begin
      v_depth_key := case
        when p_map_depth in ('deep', 'detailed') then 'deep'
        when p_map_depth in ('medium', 'balanced') then 'medium'
        else 'low'
      end;

      update user_profiles
      set depth_breakdown = jsonb_set(
        depth_breakdown,
        array[v_depth_key],
        to_jsonb(greatest(0, coalesce((depth_breakdown->>v_depth_key)::int, 0) + v_sign)),
        true
      )
      where user_id = p_user_id;
    end;
  end if;

  -- Update source breakdown
  if p_map_source is not null then
    update user_profiles
    set source_breakdown = jsonb_set(
      source_breakdown,
      array[p_map_source],
      to_jsonb(greatest(0, coalesce((source_breakdown->>p_map_source)::int, 0) + v_sign)),
      true
    )
    where user_id = p_user_id;
  end if;

  -- Update persona breakdown (preserve custom Agent persona names)
  if p_map_persona is not null then
    declare
      v_trimmed text := btrim(p_map_persona);
      v_lower text := lower(btrim(p_map_persona));
      v_per_key text;
    begin
      v_per_key := case
        when v_trimmed = '' or v_lower in ('teacher', 'standard') then 'Teacher'
        when v_lower = 'concise' then 'Concise'
        when v_lower = 'creative' then 'Creative'
        when v_lower = 'sage' or v_lower like '%sage%' then 'Sage'
        else v_trimmed
      end;

      update user_profiles
      set persona_breakdown = jsonb_set(
        persona_breakdown,
        array[v_per_key],
        to_jsonb(greatest(0, coalesce((persona_breakdown->>v_per_key)::int, 0) + v_sign)),
        true
      )
      where user_id = p_user_id;
    end;
  end if;

  -- Update daily activity heatmap
  if p_maps > 0 or p_chats > 0 or p_images > 0 or p_expansions > 0 or p_study_minutes > 0 then
    update user_profiles
    set daily_activity = jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(
              coalesce(daily_activity, '{}'::jsonb),
              array[v_today, 'maps'],
              to_jsonb(greatest(0, coalesce((daily_activity->v_today->>'maps')::int, 0) + (p_maps * v_sign))),
              true
            ),
            array[v_today, 'chats'],
            to_jsonb(greatest(0, coalesce((daily_activity->v_today->>'chats')::int, 0) + p_chats)),
            true
          ),
          array[v_today, 'images'],
          to_jsonb(greatest(0, coalesce((daily_activity->v_today->>'images')::int, 0) + p_images)),
          true
        ),
        array[v_today, 'expansions'],
        to_jsonb(greatest(0, coalesce((daily_activity->v_today->>'expansions')::int, 0) + p_expansions)),
        true
      ),
      array[v_today, 'study_minutes'],
      to_jsonb(greatest(0, coalesce((daily_activity->v_today->>'study_minutes')::int, 0) + p_study_minutes)),
      true
    )
    where user_id = p_user_id;
  end if;

  -- Sync preferences from users table (lightweight, only if changed)
  update user_profiles up
  set preferences = coalesce(u.preferences, '{}'::jsonb),
      api_settings = coalesce((
        select jsonb_build_object(
          'pollinationsApiKey', us.pollinations_api_key,
          'imageModel', us.image_model,
          'textModel', us.text_model
        ) from public.user_settings us where us.user_id = p_user_id
      ), '{}'::jsonb),
      email = u.email,
      display_name = u.display_name,
      photo_url = u.photo_url
  from public.users u
  where up.user_id = p_user_id
    and u.id = p_user_id;

  -- Return current counters for achievement check
  select jsonb_build_object(
    'total_maps', total_maps,
    'total_compare_maps', total_compare_maps,
    'total_multi_maps', total_multi_maps,
    'total_chats', total_chats,
    'total_nodes', total_nodes,
    'total_images', total_images,
    'total_expansions', total_expansions,
    'study_time_minutes', study_time_minutes,
    'current_streak', current_streak,
    'longest_streak', longest_streak
  ) into v_result
  from user_profiles
  where user_id = p_user_id;

  return v_result;
end;
$$;
