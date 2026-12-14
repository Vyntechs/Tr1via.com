-- PROPOSED, NOT APPLIED. This file lives outside supabase/migrations on purpose
-- so nothing runs it by accident; the owner put it on hold on 2026-12-14. To use
-- it: pick a day with no show, move this into supabase/migrations with a fresh
-- timestamp, apply it, then restore the score call in
-- lib/host/loadTopicHistory.ts (removed in the commit that moved this file).
--
-- Powers the "Topics you've used" page: how many answers a host's rooms gave
-- on each category, and how many were right. Read-only (no writes), returns
-- ONE jsonb value so the API row cap cannot cut it short. Server key only.
-- Reads the legacy `answers` table only. On 2026-12-13 no host uses the newer
-- answer engine (question_play_answers is empty in production); if one ever
-- does, add those answers here the way 0024_game_scores_answer_engine does.

create or replace function public.host_topic_scores(p_host_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_object_agg(
      s.category_id,
      jsonb_build_object('answered', s.answered, 'correct', s.correct)
    ),
    '{}'::jsonb
  )
  from (
    select c.id as category_id,
           count(*)::int as answered,
           (count(*) filter (where a.is_correct = true))::int as correct
      from answers a
      join questions q on q.id = a.question_id
      join categories c on c.id = q.category_id
      join games g on g.id = c.game_id
      join nights n on n.id = g.night_id
     where n.host_id = p_host_id
     group by c.id
  ) s;
$$;

revoke all on function public.host_topic_scores(uuid) from public, anon, authenticated;
grant execute on function public.host_topic_scores(uuid) to service_role;
