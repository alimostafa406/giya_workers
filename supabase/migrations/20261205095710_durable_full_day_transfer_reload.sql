-- Read the durable worker/date destination on every hourly-review request.
-- No attendance/evidence mutation and no second transfer table/status.
create or replace function public.admin_get_biometric_overtime_review(p_start date,p_end date)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform private.extra_day_require_admin();
 if p_start is null or p_end is null or p_end<p_start or p_end>p_start+31 then raise exception 'Invalid review range';end if;
 return (
  select coalesce(jsonb_agg(item||jsonb_build_object(
   'extra_day_review_blocked',coalesce((item->>'extra_day_review_blocked')::boolean,false) or coalesce(link.decision in ('pending','approved'),false),
   'full_day_transfer',case when link.worker_id is not null then jsonb_build_object(
    'rule_id',link.rule_id,'worker_id',link.worker_id,'work_date',link.work_date,'decision',link.decision,
    'source_attendance_id',link.source_snapshot->'canonical_attendance_checkout'->'attendance_id',
    'biometric_source_fingerprint',link.source_snapshot->>'biometric_source_fingerprint','version',link.version) end
   ) order by ord),'[]'::jsonb)
  from jsonb_array_elements(private.viewer_payroll_reviews_core(p_start,p_end)) with ordinality rows(item,ord)
  left join lateral (
   select r.* from public.extra_day_overtime_review r
   where r.worker_id=(item->'worker'->>'id')::uuid and r.work_date=(item->'attendance'->>'attendance_date')::date
    and r.rule_snapshot->'session_settings'->>'mode'='manual_biometric_transfer'
   order by case r.decision when 'approved' then 0 when 'pending' then 1 else 2 end,r.version desc limit 1
  ) link on true
 );
end $$;
revoke all on function public.admin_get_biometric_overtime_review(date,date) from public,anon;
grant execute on function public.admin_get_biometric_overtime_review(date,date) to authenticated;
notify pgrst,'reload schema';
