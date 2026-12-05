-- Approved wage snapshots are immutable financial evidence. Re-resolve physical
-- evidence normally; retain the approved wage only when every other field agrees.
alter function private.extra_day_source(jsonb,uuid,date) rename to extra_day_before_approved_wage_snapshot;
create function private.extra_day_source(config jsonb,p_worker uuid,p_date date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare live jsonb; saved jsonb;
begin
 live:=private.extra_day_before_approved_wage_snapshot(config,p_worker,p_date);
 select source_snapshot into saved from public.extra_day_overtime_review
 where rule_id=(config->>'id')::uuid and worker_id=p_worker and work_date=p_date
  and decision='approved' and approved_amount>0;
 if saved is not null and (saved->>'daily_wage')::numeric>0
  and nullif(saved->>'currency','') is not null
  and (live-array['fingerprint','daily_wage','proposed_premium','currency','configuration_error'])
     =(saved-array['fingerprint','daily_wage','proposed_premium','currency','configuration_error']) then
  return saved;
 end if;
 return live;
end $$;
revoke all on function private.extra_day_source(jsonb,uuid,date),private.extra_day_before_approved_wage_snapshot(jsonb,uuid,date) from public,anon,authenticated;
notify pgrst,'reload schema';
