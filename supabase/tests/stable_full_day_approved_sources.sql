-- Read-only production-compatible regressions: no punches, wages or decisions mutated.
begin;
do $test$
declare r public.extra_day_overtime_review;src jsonb;ignored text[]:=array['fingerprint','daily_wage','proposed_premium','currency','configuration_error','special_end','qualifying_threshold','midnight_ownership'];row record;expected jsonb;actual jsonb;
begin
 if private.full_extra_day_checkout_qualifies('2026-12-01 23:30:00+01','2026-12-01')
 or not private.full_extra_day_checkout_qualifies('2026-12-01 23:30:01+01','2026-12-01') then raise exception 'Strict local boundary regression';end if;
 for r in select * from public.extra_day_overtime_review
 where decision='approved' and source_snapshot->>'eligibility_policy'='strict_after_2330_v1' loop
 src:=private.extra_day_source(r.rule_snapshot,r.worker_id,r.work_date);
 -- A policy-only difference after approval must not invalidate unchanged actual evidence.
 if (src-ignored)=(r.source_snapshot-ignored) and src->>'fingerprint'<>r.source_fingerprint then
 raise exception 'Approval changed evidence fingerprint: % / %',r.worker_id,r.work_date;end if;
 end loop;
 for row in select distinct worker_id,work_date from public.extra_day_overtime_review loop
 expected:=private.extra_day_payroll_sources(row.worker_id,row.work_date,row.work_date);
 select coalesce(jsonb_agg(e->'payroll_source' order by e->>'work_date') filter(where e->'payroll_source' is not null and e->'payroll_source'<>'null'::jsonb),'[]') into actual
 from jsonb_array_elements(private.payroll_extra_day_reviews(row.work_date,row.work_date))e where e->>'worker_id'=row.worker_id::text;
 if actual<>expected then raise exception 'Report payable DTO differs from protected payroll source: % / %',row.worker_id,row.work_date;end if;
 end loop;
 if has_function_privilege('anon','private.extra_day_before_independent_manual(jsonb,uuid,date)','execute')
 or has_function_privilege('authenticated','private.extra_day_before_independent_manual(jsonb,uuid,date)','execute') then raise exception 'Private helper exposed';end if;
end $test$;
rollback;
