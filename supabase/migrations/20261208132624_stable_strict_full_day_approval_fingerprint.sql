-- Keep the strict-policy source identical before and after approval.
-- Legacy approved/rejected snapshots retain their original compatibility path.
create or replace function private.extra_day_before_independent_manual(config jsonb,p_worker uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare src jsonb;body jsonb;saved public.extra_day_overtime_review;c jsonb;
begin
 select * into saved from public.extra_day_overtime_review
 where rule_id=(config->>'id')::uuid and worker_id=p_worker and work_date=p_date;
 if saved.decision in('approved','rejected')
   and saved.source_snapshot->>'eligibility_policy' is distinct from 'strict_after_2330_v1' then
   return private.extra_day_before_strict_2330(config,p_worker,p_date);
 end if;
 if config#>>'{session_settings,mode}'='midnight_canonical' then
   c:=jsonb_set(config,'{session_settings}',jsonb_build_object('mode','end_only_canonical','end','23:30:00','tolerance',0));
   src:=private.extra_day_before_strict_2330(c,p_worker,p_date);
 else
   src:=private.extra_day_before_strict_2330(config,p_worker,p_date);
 end if;
 body:=(src-'fingerprint')||jsonb_build_object('rule',config,
   'qualified',coalesce((src->>'qualified')::boolean,false)
     and private.full_extra_day_checkout_qualifies((src->>'end')::timestamptz,p_date),
   'eligibility_policy','strict_after_2330_v1',
   'qualifying_threshold',(p_date+time '23:30:00') at time zone 'Africa/Kinshasa');
 -- Preserve the approved wage snapshot only while the actual evidence/scope matches.
 -- Changed punches, identity, work date, rule or qualification still require re-review.
 if saved.decision='approved' and saved.approved_amount>0
   and (saved.source_snapshot->>'daily_wage')::numeric>0 and nullif(saved.source_snapshot->>'currency','') is not null
   and (body-array['fingerprint','daily_wage','proposed_premium','currency','configuration_error'])
     =(saved.source_snapshot-array['fingerprint','daily_wage','proposed_premium','currency','configuration_error']) then
   return saved.source_snapshot;
 end if;
 return body||jsonb_build_object('fingerprint',md5(body::text));
end $$;
revoke all on function private.extra_day_before_independent_manual(jsonb,uuid,date) from public,anon,authenticated;
notify pgrst,'reload schema';
