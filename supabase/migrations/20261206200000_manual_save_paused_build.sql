-- 20261206200000_manual_save_paused_build.sql
--
-- Let a host hand-type a board over a question build that paused.
--
-- A build that failed or stalled leaves its category in 'generating', and
-- 0031's manual save refused every 'generating' category, so the host had no
-- way to save a typed board. This redefinition (same signature, return shape
-- and grants) accepts a PAUSED build -- job phase 'needs_attention', or a
-- heartbeat older than 90 seconds, the same staleness rule
-- claim_question_generation_resume uses -- and takes it over in the same
-- transaction: the job moves to a new attempt with phase 'ready' and a full
-- certified count, so the old worker's fenced writes become no-ops and a
-- resume claim built on the pre-takeover observation is refused (the
-- category is 'ready', which the app's resume path never claims). A LIVE
-- build is refused with
-- 55000 'question build still running'.
--
-- Lock order matches complete_question_generation and the resume claim: the
-- job row first, then the game (board-authoring lock), then the category
-- row. Any raise rolls the job takeover back with everything else.
--
-- SAFE: replaces one function body; no table, row or grant change.

create or replace function public.replace_category_with_manual_questions(
  p_category_id uuid,
  p_questions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_game_id uuid;
  v_state text;
  v_questions jsonb;
  v_job_phase text;
  v_job_heartbeat_at timestamptz;
  v_has_job boolean;
begin
  select j.phase, j.heartbeat_at
    into v_job_phase, v_job_heartbeat_at
    from public.question_generation_jobs j
   where j.category_id = p_category_id
   for update;
  v_has_job := found;

  select c.game_id
    into v_game_id
    from public.categories c
   where c.id = p_category_id;
  if not found then
    raise exception 'category % not found', p_category_id;
  end if;

  perform public._lock_board_authoring_game(v_game_id);

  select c.state
    into v_state
    from public.categories c
   where c.id = p_category_id
     and c.game_id = v_game_id
   for update;
  if not found then
    raise exception 'category % changed games; retry manual entry', p_category_id;
  end if;

  if v_state = 'generating' then
    if not v_has_job
       or not (
         v_job_phase = 'needs_attention'
         or v_job_heartbeat_at < now() - interval '90 seconds'
       ) then
      raise exception using
        errcode = '55000',
        message = 'question build still running';
    end if;

    -- Take the paused build over: a new attempt fences the old worker, and
    -- phase 'ready' with a full certified count leaves nothing to resume.
    update public.question_generation_jobs
       set attempt = attempt + 1,
           phase = 'ready',
           certified_count = target_count,
           written_count = greatest(written_count, target_count),
           last_error = null,
           heartbeat_at = now(),
           updated_at = now()
     where category_id = p_category_id;
  elsif v_state not in ('draft', 'review') then
    raise exception using
      errcode = '55000',
      message = 'category is not editable for manual entry';
  end if;

  if jsonb_typeof(p_questions) <> 'array'
     or jsonb_array_length(p_questions) <> 7
     or exists (
       select 1
         from jsonb_array_elements(p_questions) as value(item)
        where nullif(btrim(item->>'prompt'), '') is null
           or jsonb_typeof(item->'options') <> 'array'
           or jsonb_array_length(item->'options') <> 4
           or (item->>'correct_index')::integer not between 0 and 3
     ) then
    raise exception 'exactly seven valid manual questions are required';
  end if;

  delete from public.questions q
   where q.category_id = p_category_id;

  with payload as (
    select item, ordinal
      from jsonb_array_elements(p_questions)
           with ordinality as value(item, ordinal)
  ),
  inserted as (
    insert into public.questions (
      category_id,
      point_value,
      prompt,
      options,
      correct_index,
      image_url,
      image_attribution,
      image_source,
      difficulty,
      source,
      is_picked,
      fact_blurb
    )
    select
      p_category_id,
      (ordinal * 100)::smallint,
      item->>'prompt',
      item->'options',
      (item->>'correct_index')::smallint,
      nullif(btrim(item->>'image_url'), ''),
      null,
      case when nullif(btrim(item->>'image_url'), '') is null
        then null else 'upload' end,
      ordinal::smallint,
      'host-edit',
      true,
      nullif(item->>'fact_blurb', '')
    from payload
    order by ordinal
    returning id, point_value, difficulty, prompt
  )
  select coalesce(
      jsonb_agg(to_jsonb(inserted) order by inserted.point_value),
      '[]'::jsonb
    )
    into v_questions
    from inserted;

  update public.categories c
     set state = 'ready'
   where c.id = p_category_id;

  return jsonb_build_object('questions', v_questions);
end;
$$;

revoke all on function public.replace_category_with_manual_questions(uuid, jsonb)
  from public, authenticated, anon;
grant execute on function public.replace_category_with_manual_questions(uuid, jsonb)
  to service_role;
